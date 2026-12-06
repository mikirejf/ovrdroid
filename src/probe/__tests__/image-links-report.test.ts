import { describe, expect, test } from 'bun:test';

import { IMAGE_LINK_DIRECTIVE } from '../../patch/file-link-patches.ts';
import { anyFailed } from '../busy-signal-report.ts';
import type { ImageLinksEvidence } from '../image-links-report.ts';
import { imageLinksVerdicts } from '../image-links-report.ts';

const ESC = String.fromCodePoint(0x1b);
const BEL = String.fromCodePoint(0x07);
const FILE_URL = 'file:///tmp/image-links/shot%20one%232.png';

function link(url = FILE_URL, label = 'Screenshot', end = BEL): string {
  return `${ESC}]8;;${url}${end}${label}${ESC}]8;;${end}`;
}

const PASSING: ImageLinksEvidence = {
  request: JSON.stringify({ system: [{ type: 'text', text: IMAGE_LINK_DIRECTIVE }] }),
  output: link(),
  fileUrl: FILE_URL,
};

function failures(evidence: ImageLinksEvidence): string[] {
  return imageLinksVerdicts(evidence)
    .filter((verdict) => !verdict.pass)
    .map((verdict) => verdict.text);
}

describe('imageLinksVerdicts', () => {
  test('the real prompt and encoded OSC8 link pass', () => {
    expect(anyFailed(imageLinksVerdicts(PASSING))).toBe(false);
  });

  test('no request fails rather than passing on absence', () => {
    expect(failures({ ...PASSING, request: undefined })).toHaveLength(3);
  });
});
