import { describe, expect, test } from 'bun:test';

import { compactionKind } from '../compaction-replay-bodies.ts';
import {
  responsesBody,
  responsesInput,
  reuseBody,
} from './compaction-replay-harness.test-support.ts';

describe('compactionKind tells the two compaction paths apart', () => {
  test('a last user text block holding the summarize line is a reuse compaction', () => {
    expect(compactionKind(reuseBody())).toBe('reuse');
    expect(compactionKind(reuseBody('focus on tests'))).toBe('reuse');
  });

  test('an ordinary request is neither, with or without a system prompt', () => {
    const messages = [{ role: 'user', content: 'hello' }];
    expect(
      compactionKind({ system: [{ type: 'text', text: 'Be brief.' }], messages }),
    ).toBeUndefined();
    expect(compactionKind({ messages })).toBeUndefined();
  });
});

describe('Responses bodies', () => {
  test('a last user input_text block holding the summarize line is a reuse compaction', () => {
    expect(compactionKind(responsesBody())).toBe('reuse');
    expect(compactionKind(responsesBody('focus on tests'))).toBe('reuse');
  });

  test('an ordinary request, or an ask in an earlier item, is not a compaction', () => {
    const input = [
      { role: 'user', content: [{ type: 'input_text', text: 'hello' }] },
      { role: 'assistant', content: [{ type: 'output_text', text: 'hi' }] },
    ];
    expect(compactionKind(responsesBody('', input))).toBeUndefined();
    expect(compactionKind(responsesBody('', [...responsesInput(), ...input]))).toBeUndefined();
  });
});
