import { describe, expect, test } from 'bun:test';

import type { SavedReply } from '../compaction-saved.ts';
import { parseSaved, savedJson } from '../compaction-saved.ts';

const THINKING = { type: 'thinking', thinking: 'I should keep working.', signature: 'abc' };

const SAVED: SavedReply = {
  row: 3,
  arm: 'no-mention',
  run: 2,
  warm: false,
  model: 'claude-haiku-5-5',
  latencyMs: 4200,
  content: [THINKING, { type: 'text', text: 'I will not.' }],
  stopReason: 'end_turn',
  usage: {
    inputTokens: 5,
    cacheRead: 100,
    cacheWrite: 7,
    write5m: 7,
    write1h: 0,
    outputTokens: 20,
  },
  error: undefined,
};

describe('a saved reply keeps what the API returned', () => {
  test('it reads back as it was written, thinking blocks included', () => {
    expect(parseSaved(JSON.parse(savedJson(SAVED)))).toEqual(SAVED);
  });
});

describe('parseSaved refuses files it cannot read as a reply', () => {
  test('a file from the older replay, with no content array, is refused', () => {
    expect(() => parseSaved({ row: 0, arm: 'reuse', run: 1, outcome: 'summary' })).toThrow(
      'not a saved compaction reply',
    );
  });
});
