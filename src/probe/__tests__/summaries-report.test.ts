import { describe, expect, test } from 'bun:test';

import { compactionsOf, parseCompactRow } from '../summaries-report.ts';

const SUMMARY = [
  '## 1. Chronological Play-by-Play',
  'The user asked for a fix.',
  '## 2. Approach',
  'Read the parser.',
  '## 3. Next Steps',
  'Run the tests.',
].join('\n');

const NOON = Date.parse('2026-10-11T12:00:00.000Z');
const NOON_ISO = '2026-10-11T12:00:00.000Z';

function stored(fields: { summaryKind?: string; timestamp?: string } = {}): string {
  return JSON.stringify({
    type: 'compaction_state',
    summaryKind: 'llm_summary',
    timestamp: NOON_ISO,
    summaryText: SUMMARY,
    ...fields,
  });
}

const MAIN_HEADER = JSON.stringify({ type: 'session_start', id: 'sess-a' });

describe('parseCompactRow reads compaction rows only', () => {
  test('a compact row keeps time, session, model and path', () => {
    const line = '{"t":1792060989138,"s":"abc","m":"custom:x:haiku","compact":"reuse"}';
    expect(parseCompactRow(line)).toEqual({
      at: 1_792_060_989_138,
      sessionId: 'abc',
      model: 'custom:x:haiku',
      path: 'reuse',
      head: '',
    });
  });
});

describe('compactionsOf reads stored summaries from a session file', () => {
  test('a main session yields a main record with the summary text', () => {
    const text = [MAIN_HEADER, '{"type":"message"}', stored()].join('\n');
    expect(compactionsOf('sess-a', text)).toEqual([
      { sessionId: 'sess-a', subagent: false, timestamp: NOON_ISO, text: SUMMARY },
    ]);
  });

  test('--since drops earlier compactions and keeps the one at the boundary', () => {
    const text = [
      MAIN_HEADER,
      stored({ timestamp: '2026-10-11T11:59:59.999Z' }),
      stored({ timestamp: NOON_ISO }),
    ].join('\n');
    expect(compactionsOf('sess-a', text, NOON).map((record) => record.timestamp)).toEqual([
      NOON_ISO,
    ]);
  });
});
