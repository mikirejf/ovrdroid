import { describe, expect, test } from 'bun:test';

import type { CompactionRecord, CompactRow } from '../summaries-report.ts';
import {
  compactionsOf,
  JOIN_WINDOW_MS,
  NO_LOG_LINE,
  parseCompactRow,
  summariesReport,
  UNKNOWN_MODEL,
} from '../summaries-report.ts';

const SUMMARY = [
  '## 1. Chronological Play-by-Play',
  'The user asked for a fix.',
  '## 2. Approach',
  'Read the parser.',
  '## 3. Next Steps',
  'Run the tests.',
].join('\n');

const REFUSAL = "I won't write that summary.\n  I'm still in the middle of the exploration.";

const NOON = Date.parse('2026-10-11T12:00:00.000Z');
const NOON_ISO = '2026-10-11T12:00:00.000Z';

function compaction(overrides: Partial<CompactionRecord> = {}): CompactionRecord {
  return {
    sessionId: 'sess-a',
    subagent: false,
    timestamp: NOON_ISO,
    text: SUMMARY,
    ...overrides,
  };
}

function row(overrides: Partial<CompactRow> = {}): CompactRow {
  return { at: NOON, sessionId: 'sess-a', model: 'model-x', path: 'reuse', head: '', ...overrides };
}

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

describe('summariesReport joins each compaction to its compact row', () => {
  test('a row at the same instant names the model and path', () => {
    const lines = summariesReport(
      [compaction({ text: REFUSAL })],
      [row({ model: 'haiku', path: 'reuse' })],
    );
    expect(lines.find((line) => line.startsWith('sess-a'))).toContain('  haiku  reuse  ');
  });

  test('a row up to two minutes earlier matches, one millisecond more does not', () => {
    const inside = summariesReport(
      [compaction({ text: REFUSAL })],
      [row({ at: NOON - JOIN_WINDOW_MS })],
    );
    const outside = summariesReport(
      [compaction({ text: REFUSAL })],
      [row({ at: NOON - JOIN_WINDOW_MS - 1 })],
    );
    expect(inside.join('\n')).not.toContain(NO_LOG_LINE);
    expect(outside.join('\n')).toContain(`${UNKNOWN_MODEL}  ${NO_LOG_LINE}`);
  });
});
