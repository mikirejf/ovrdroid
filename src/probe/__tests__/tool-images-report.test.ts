import { describe, expect, test } from 'bun:test';
import { inflateSync } from 'node:zlib';

import { anyFailed } from '../busy-signal-report.ts';
import {
  imageDisplayCount,
  TOOL_IMAGE_ARMS,
  toolImageScript,
  toolImagesVerdicts,
} from '../tool-images-report.ts';
import type { ToolImagesEvidence } from '../tool-images-report.ts';
import { toolImagePng } from '../tool-images.ts';

const ESC = String.fromCodePoint(0x1b);
const BEL = String.fromCodePoint(0x07);
const FILE_URL = 'file:///tmp/tool-images/shot%20one%232.png';
const FILE = '/tmp/tool-images/shot one#2.png';
const LINK = `${ESC}]8;;${FILE_URL}${BEL}Screenshot${ESC}]8;;${BEL}`;
const DISPLAY = `${ESC}_Ga=T,U=1,f=32,s=64,v=64;AAAA${ESC}\\`;
const QUERY = `${ESC}_Gi=31,s=1,v=1,a=q,t=d,f=24;AAAA${ESC}\\`;
const IMAGE = {
  type: 'image',
  source: { type: 'base64', media_type: 'image/png', data: toolImagePng().toString('base64') },
};

type ResultContent = string | readonly (typeof IMAGE | { type: string; text: string })[];

function request(id: string, content: ResultContent = [IMAGE], isError = false) {
  const name = id.endsWith('script') ? 'Script' : 'Read';
  return {
    messages: [
      {
        role: 'assistant',
        content: [
          {
            type: 'tool_use',
            id,
            name,
            input: name === 'Read' ? { file_path: FILE } : { script: toolImageScript(FILE) },
          },
        ],
      },
      {
        role: 'user',
        content: [{ type: 'tool_result', tool_use_id: id, is_error: isError, content }],
      },
    ],
  };
}

function passing(): ToolImagesEvidence[] {
  return TOOL_IMAGE_ARMS.map((arm) => ({
    arm,
    toolOutput: { Read: arm === 'on' ? DISPLAY : '', Script: arm === 'on' ? DISPLAY : '' },
    requests: [
      request(`${arm}-read`),
      request(`${arm}-script`, [{ type: 'text', text: 'Script completed' }, IMAGE]),
    ],
    output: QUERY + LINK + (arm === 'on' ? DISPLAY + DISPLAY : ''),
    fileUrl: FILE_URL,
  }));
}

function failing(evidence: readonly ToolImagesEvidence[]): string[] {
  return toolImagesVerdicts(evidence)
    .filter((verdict) => !verdict.pass)
    .map((verdict) => verdict.text);
}

function change(
  arm: ToolImagesEvidence['arm'],
  edits: Partial<ToolImagesEvidence>,
): ToolImagesEvidence[] {
  return passing().map((item) => (item.arm === arm ? Object.assign(item, edits) : item));
}

describe('toolImagesVerdicts', () => {
  test('all three arms preserve image inspection and links, with graphics only in the control', () => {
    expect(anyFailed(toolImagesVerdicts(passing()))).toBe(false);
  });

  test('no graphics in the on control fails rather than passing vacuously on queries', () => {
    expect(
      failing(change('on', { output: QUERY + LINK, toolOutput: { Read: QUERY, Script: '' } })),
    ).toEqual([
      'on: image displays Read=0, Script=0, total=0 (both control paths must display; queries excluded)',
    ]);
  });

  test('non-image terminal queries do not count, actual protocols do', () => {
    expect(imageDisplayCount(`${QUERY}${ESC}P$qm${ESC}\\`)).toBe(0);
    expect(imageDisplayCount(`${ESC}_Ga=t,f=32;AAAA${ESC}\\`)).toBe(0);
    for (const display of [
      DISPLAY,
      `${ESC}_Ga=p,i=42;${ESC}\\`,
      `${ESC}]1337;File=inline=1:AAAA${BEL}`,
      `${ESC}P0;1qAAAA${ESC}\\`,
    ]) {
      expect(imageDisplayCount(display)).toBe(1);
    }
  });

  test('the PNG is large enough for real terminal placement and has valid checksums and pixels', () => {
    const png = toolImagePng();
    expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
    expect(png.readUInt32BE(16)).toBe(64);
    expect(png.readUInt32BE(20)).toBe(64);
    const pixels: number[] = [];
    for (let offset = 8; offset < png.length;) {
      const end = offset + 8 + png.readUInt32BE(offset);
      expect(Bun.hash.crc32(png.subarray(offset + 4, end))).toBe(png.readUInt32BE(end));
      if (png.toString('ascii', offset + 4, offset + 8) === 'IDAT') {
        pixels.push(inflateSync(png.subarray(offset + 8, end)).length);
      }
      offset = end + 4;
    }
    expect(pixels).toEqual([64 * (64 * 3 + 1)]);
  });
});
