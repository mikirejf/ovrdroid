import { describe, expect, test } from 'bun:test';

import { WARM_MESSAGE_ID_PREFIX } from '../../patch/warmer-patches.ts';
import type { BodyRow, Json, JsonObject } from '../bodies.ts';
import { divergence, pairBodies, parseBodies, pathText } from '../bodies.ts';

const TOOLS = [
  { type: 'function', name: 'Read', parameters: {} },
  { type: 'function', name: 'Execute', parameters: {} },
];
const REMINDER = {
  role: 'user',
  content: [
    { type: 'input_text', text: '<system-reminder>subagents running: 1</system-reminder>' },
  ],
};
const ASK = { role: 'user', content: [{ type: 'input_text', text: 'run sleep' }] };
const ANSWER = { role: 'assistant', content: [{ type: 'output_text', text: 'ok' }] };

function body(input: readonly Json[], extra: JsonObject = {}): JsonObject {
  return { model: 'gpt', instructions: 'be brief', tools: TOOLS, input, stream: true, ...extra };
}

function row(assistantMessageId: string, payload: JsonObject): BodyRow {
  return {
    t: 0,
    sessionId: 's1',
    assistantMessageId,
    route: 'openai_responses',
    body: payload,
  };
}

describe('divergence finds where a request stops extending the one before', () => {
  test('a pure append extends the old prompt', () => {
    expect(divergence(body([REMINDER, ASK]), body([REMINDER, ASK, ANSWER]))).toBeUndefined();
  });

  test('a changed early message points into its text and says how far in', () => {
    const changedReminder = {
      role: 'user',
      content: [
        { type: 'input_text', text: '<system-reminder>subagents running: 0</system-reminder>' },
      ],
    };
    const found = divergence(body([REMINDER, ASK]), body([changedReminder, ASK, ANSWER]));
    expect(pathText(found?.path ?? [])).toBe('input[0].content[0].text');
    expect(found?.label).toBe('input[0] (the reminder block)');
    expect(found?.old).toContain('running: 1');
    expect(found?.new).toContain('running: 0');
    expect(found?.share).toBeGreaterThan(0.5);
    expect(found?.share).toBeLessThan(1);
  });
});

describe('pairBodies', () => {
  const rows = [
    row('a1', body([REMINDER, ASK])),
    row('a2', body([REMINDER, ASK, ANSWER])),
    row(`${WARM_MESSAGE_ID_PREFIX}1`, body([REMINDER, ASK, ANSWER])),
    row(`${WARM_MESSAGE_ID_PREFIX}2`, body([REMINDER, ASK, ANSWER])),
    row('a3', body([REMINDER, ASK, ANSWER, ASK])),
  ];

  test('each warm is paired with the last real request, never with a warm', () => {
    expect(pairBodies(rows).map((pairing) => `${pairing.newName}<${pairing.oldName}`)).toEqual([
      'request 2<request 1',
      'warm 1<request 2',
      'warm 2<request 2',
      'request 3<request 2',
    ]);
  });

  test('a one-shot request neither pairs nor becomes the base', () => {
    const shots = [
      row('a1', body([REMINDER, ASK])),
      row('oneshot-title', { model: 'gpt', input: [ASK], instructions: 'title it' }),
      row('a2', body([REMINDER, ASK, ANSWER])),
    ];
    const pairings = pairBodies(shots);
    expect(pairings.map((pairing) => `${pairing.newName}<${pairing.oldName}`)).toEqual([
      'request 2<request 1',
    ]);
    expect(pairings[0]?.divergence).toBeUndefined();
  });
});

describe('parseBodies', () => {
  test('reads the lines the patch writes and skips blanks', () => {
    const line = JSON.stringify(row('a1', body([ASK])));
    expect(parseBodies(`${line}\n\n${line}\n`)).toHaveLength(2);
  });
});
