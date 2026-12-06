import { describe, expect, test } from 'bun:test';

import type { JsonObject } from '../bodies.ts';
import { promptRequest, readPrompt } from '../system-prompt-report.ts';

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

describe('promptRequest', () => {
  test('skips requests whose system prompt has no Communication section, like a title request', () => {
    const title = request([{ type: 'text', text: 'Write a title.' }]);
    expect(promptRequest([title, BLOCKS])).toBe(BLOCKS);
  });
});

describe('readPrompt', () => {
  test('cuts the Communication section at the next heading', () => {
    expect(readPrompt(BLOCKS, []).communication).toBe(COMMUNICATION);
  });

  test('fails loudly when there is no Communication section', () => {
    expect(() => readPrompt(request('plain'), [])).toThrow('no Communication section');
  });
});
