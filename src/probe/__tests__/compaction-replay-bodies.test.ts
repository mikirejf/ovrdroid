import { describe, expect, test } from 'bun:test';

import { SUMMARIZE_LINE } from '../../patch/compaction-patches.ts';
import {
  compactionKind,
  flatten,
  noClaimBody,
  noMentionBody,
  stockBody,
  systemBody,
  THINKING_CHARS,
} from '../compaction-replay-bodies.ts';
import {
  askText,
  pick,
  responsesBody,
  responsesInput,
  reuseBody,
  reuseMessages,
  stockCaptured,
  textAt,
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

describe('flatten follows the labels and layout of the summarizer transcript', () => {
  test('tool calls and results carry their wire labels', () => {
    const text = flatten([
      { role: 'assistant', content: [{ type: 'tool_use', name: 'Read', input: { file: 'a.ts' } }] },
      {
        role: 'user',
        content: [
          { type: 'tool_result', content: 'plain' },
          { type: 'tool_result', content: [{ type: 'text', text: 'one' }, { type: 'image' }] },
        ],
      },
    ]);
    expect(text).toBe(
      'ASSISTANT: TOOL_CALL: Read input={"file":"a.ts"}\n\n---\n\nUSER: TOOL_RESULT: plain\nTOOL_RESULT: one\n[Image]',
    );
  });

  test('thinking is cut at 500 characters and empty thinking is dropped', () => {
    const long = 'x'.repeat(THINKING_CHARS + 1);
    const text = flatten([
      {
        role: 'assistant',
        content: [
          { type: 'thinking', thinking: '' },
          { type: 'thinking', thinking: long },
          { type: 'redacted_thinking' },
          { type: 'image' },
          { type: 'mystery' },
        ],
      },
    ]);
    expect(text).toBe(
      `ASSISTANT: [Thinking: ${'x'.repeat(THINKING_CHARS)}...]\n[Redacted thinking]\n[Image attached]\n[Unknown block type: mystery]`,
    );
  });
});

describe('stockBody rebuilds the request the stock path would send', () => {
  test('one cached user message holds every message but the last, flattened', () => {
    const body = stockBody(reuseBody());
    expect(pick(body, 'messages')).toHaveLength(1);
    expect(pick(body, 'messages', 0, 'role')).toBe('user');
    expect(pick(body, 'messages', 0, 'content', 0, 'cache_control')).toEqual({ type: 'ephemeral' });
    const text = textAt(body, 'messages', 0, 'content', 0, 'text');
    expect(text).toContain('USER: Fix the parser.');
    expect(text).toContain('TOOL_CALL: Read input={"file":"a.ts"}');
    expect(text).toContain('TOOL_RESULT: contents');
    expect(text).not.toContain(SUMMARIZE_LINE);
  });

  test('a body that is not a reuse compaction is refused', () => {
    expect(() => stockBody(stockCaptured())).toThrow('not a reuse compaction');
  });
});

describe('systemBody sends the ask as a system message that removes every tool', () => {
  test('the last message is a system message: the ask text, then one tool_removal per tool', () => {
    const body = systemBody(reuseBody());
    expect(pick(body, 'messages', 3, 'role')).toBe('system');
    expect(pick(body, 'messages', 3, 'content')).toEqual([
      { type: 'text', text: askText() },
      { type: 'tool_removal', tool: { type: 'tool_reference', name: 'Read' } },
    ]);
    expect(pick(body, 'messages')).toHaveLength(4);
    expect(body['tools']).toEqual([{ name: 'Read' }]);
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

  test('a variant of a body whose ask is not one input_text block is refused', () => {
    const block = { type: 'input_text', text: askText() };
    const input = [...responsesInput().slice(0, 3), { role: 'user', content: [block, block] }];
    expect(() => noMentionBody(responsesBody('', input))).toThrow('exactly one text block');
    const messagesBlock = [{ type: 'text', text: askText() }];
    const wrong = [...responsesInput().slice(0, 3), { role: 'user', content: messagesBlock }];
    expect(() => noClaimBody(responsesBody('', wrong))).toThrow('exactly one text block');
  });
});

describe('a variant never sends the unchanged ask', () => {
  const builders = [noMentionBody, noClaimBody, systemBody];

  test('a last message that is not a user message is refused', () => {
    const messages = [...reuseMessages().slice(0, 3), { role: 'assistant', content: 'ok' }];
    for (const build of builders) {
      expect(() => build(reuseBody('', messages))).toThrow('exactly one text block');
    }
  });

  test('a text block without the summarize line is refused', () => {
    const messages = [
      ...reuseMessages().slice(0, 3),
      { role: 'user', content: [{ type: 'text', text: 'Summarize.' }] },
    ];
    for (const build of builders) {
      expect(() => build(reuseBody('', messages))).toThrow('summarize line');
    }
  });
});
