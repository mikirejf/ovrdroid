import { describe, expect, test } from 'bun:test';

import { describeBlankLog, parseBlankLog, parseSince } from '../blank-log.ts';

const BASE = Date.parse('2026-11-07T00:12:00.000Z');

type Extra = Readonly<Record<string, string | number | boolean>>;

function line(offsetMs: number, event: string, extra: Extra = {}): string {
  return JSON.stringify({
    t: new Date(BASE + offsetMs).toISOString(),
    pid: 42,
    event,
    sid: 'tui-session',
    agentScope: null,
    ...extra,
  });
}

function story(...lines: string[]): string[] {
  return describeBlankLog(parseBlankLog(lines.join('\n')));
}

describe('parseBlankLog', () => {
  test('rows come back in time order with their extra fields as detail, and torn lines are counted', () => {
    const log = parseBlankLog(
      [
        line(2000, 'static-reset', { kind: 'clear' }),
        '{"t":',
        line(1000, 'compaction', { phase: 'start' }),
        '',
      ].join('\n'),
    );
    expect(log.unreadable).toBe(1);
    expect(log.rows.map((row) => row.event)).toEqual(['compaction', 'static-reset']);
    expect([...(log.rows[1]?.detail ?? [])]).toEqual([['kind', 'clear']]);
  });
});

describe('parseSince', () => {
  test('a duration counts back from now, and a date is taken as it is', () => {
    expect(parseSince('30m', BASE)).toBe(BASE - 1_800_000);
    expect(parseSince('2026-11-07T00:00:00Z', BASE)).toBe(Date.parse('2026-11-07T00:00:00Z'));
  });

  test('anything else is refused', () => {
    expect(() => parseSince('yesterday-ish', BASE)).toThrow('--since');
  });
});

describe('describeBlankLog', () => {
  test('a clear shortly after a compaction ended says how long after, and an unknown cause says so', () => {
    const lines = story(
      line(0, 'compaction', { phase: 'start', path: 'manual' }),
      line(1000, 'compaction', { phase: 'end', path: 'manual', outcome: 'failed' }),
      line(4000, 'static-reset', { kind: 'clear', cause: 'unattributed' }),
    );
    expect(lines[1]).toContain('with no recorded cause');
    expect(lines[1]).toContain('3.0s after a manual compaction ended (failed)');
  });

  test('context older than five seconds is left out', () => {
    const lines = story(
      line(0, 'session-drop', { via: 'evictCachedSession', target: 'old' }),
      line(6000, 'static-reset', { kind: 'clear-reset', cause: 'resize:repaintTranscript' }),
    );
    expect(lines[1]).not.toContain('session drop');
    expect(lines[1]).toContain('static output reset');
    expect(lines[1]).toContain('for resize:repaintTranscript');
  });
});
