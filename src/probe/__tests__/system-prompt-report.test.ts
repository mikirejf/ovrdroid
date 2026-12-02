import { describe, expect, test } from 'bun:test';

import type { JsonObject } from '../bodies.ts';
import {
  describePrompt,
  outputStyleId,
  promptRequest,
  readPrompt,
  systemTexts,
} from '../system-prompt-report.ts';

const COMMUNICATION =
  '# Communication\nThese rules cover prose.\n\n- Report validation faithfully.';
const SENTENCE = 'In user-facing prose, avoid mannered phrasing.';

function request(system: JsonObject['system']): JsonObject {
  return { model: 'm', system, messages: [] };
}

const BLOCKS = request([
  { type: 'text', text: 'You are Droid.' },
  { type: 'text', text: `# Tools\nuse them\n\n${COMMUNICATION}\n\n# Other\nlater` },
  { type: 'text', text: SENTENCE },
]);

describe('systemTexts', () => {
  test('reads every text block of a system array', () => {
    expect(systemTexts(BLOCKS)).toHaveLength(3);
  });

  test('reads a system prompt sent as one string', () => {
    expect(systemTexts(request('plain'))).toEqual(['plain']);
  });

  test('reads nothing from a request without a system prompt', () => {
    expect(systemTexts({ messages: [] })).toEqual([]);
  });
});

describe('promptRequest', () => {
  test('skips requests whose system prompt has no Communication section, like a title request', () => {
    const title = request([{ type: 'text', text: 'Write a title.' }]);
    expect(promptRequest([title, BLOCKS])).toBe(BLOCKS);
  });

  test('is undefined when no request carries one', () => {
    expect(promptRequest([request('plain')])).toBeUndefined();
  });
});

describe('readPrompt', () => {
  test('cuts the Communication section at the next heading', () => {
    expect(readPrompt(BLOCKS, []).communication).toBe(COMMUNICATION);
  });

  test('looks for each phrase across every block', () => {
    const reading = readPrompt(BLOCKS, ['mannered phrasing', 'not in the prompt']);
    expect(reading.phrases).toEqual([
      { phrase: 'mannered phrasing', present: true },
      { phrase: 'not in the prompt', present: false },
    ]);
  });

  test('fails loudly when there is no Communication section', () => {
    expect(() => readPrompt(request('plain'), [])).toThrow('no Communication section');
  });
});

describe('the output style block', () => {
  const styled = request([
    { type: 'text', text: COMMUNICATION },
    { type: 'text', text: '# Output style: Mine\n\nmy rules' },
  ]);

  test('is read from its heading line', () => {
    expect(readPrompt(styled, []).outputStyle).toBe('# Output style: Mine');
  });

  test('is undefined when no block carries one', () => {
    expect(readPrompt(BLOCKS, []).outputStyle).toBeUndefined();
  });
});

describe('describePrompt', () => {
  test('prints the section, the output style line, then one line per phrase', () => {
    expect(describePrompt(readPrompt(BLOCKS, ['mannered phrasing', 'absent']))).toBe(
      `${COMMUNICATION}\n\nsystem prompt carries no output style block\nsystem prompt contains: mannered phrasing\nsystem prompt does not contain: absent`,
    );
  });
});

describe('outputStyleId', () => {
  test('names a style file by the hash of its .factory folder and its file name without .md', () => {
    expect(
      outputStyleId('/tmp/work/.factory', '/tmp/work/.factory/output-styles/my style.md'),
    ).toBe('file:960b923c1334d5d9410bdd08c2a838b50ec6771cc1051239c74c8bee44600ead/my%20style');
  });
});
