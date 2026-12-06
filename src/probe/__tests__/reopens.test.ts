import { describe, expect, test } from 'bun:test';

import type { Reopen, ResumeMarker, UsageRow } from '../reopens.ts';
import {
  familyOf,
  findReopens,
  parseResumeAt,
  parseUsageLine,
  providerOf,
  resumeMarkersOf,
  summariseReopens,
  tallyFamilies,
} from '../reopens.ts';

const MINUTE = 60_000;
const OPUS = 'claude-opus-5-5';
const GPT = 'gpt-6-sol';
const ZONE = 'UTC';
const START = Date.parse('2026-09-18T12:00:00.000Z');

interface Row {
  session?: string;
  model?: string;
  input?: number;
  read?: number;
  write?: number;
}

function row(minute: number, spec: Row = {}): UsageRow {
  return {
    at: START + minute * MINUTE,
    sessionId: spec.session ?? 's1',
    model: spec.model ?? OPUS,
    input: spec.input ?? 2,
    cacheRead: spec.read ?? 0,
    cacheWrite: spec.write ?? 0,
  };
}

function reopensIn(usage: readonly UsageRow[], markers: readonly ResumeMarker[]): Reopen[] {
  return findReopens(usage, markers, ZONE);
}

function summaryOf(reopens: readonly Reopen[]): string {
  return summariseReopens(reopens, ZONE);
}

function marker(minute: number, session = 's1', line = 7): ResumeMarker {
  return { sessionId: session, at: START + minute * MINUTE, file: `/t/${session}.jsonl`, line };
}

function resumeLine(timestamp: string, matcher = 'resume', event = 'SessionStart'): string {
  return JSON.stringify({
    type: 'message',
    timestamp,
    message: { role: 'user', hookEventName: event, hookMatcher: matcher },
  });
}

function reopened(previous: Row, next: Row, gap: number): Reopen[] {
  return reopensIn([row(0, previous), row(gap, next)], [marker(gap - 0.5)]);
}

function only(reopens: readonly Reopen[]): Reopen {
  const [first, ...rest] = reopens;
  if (first === undefined || rest.length > 0) {
    throw new Error(`expected one reopen, got ${reopens.length}`);
  }
  return first;
}

function fresh(minute: number, spec: Row): UsageRow {
  return row(minute, { session: 'fresh', ...spec });
}

function setupChangedBy(...others: UsageRow[]): boolean {
  const rows = [row(0, { read: 30_000 }), row(20, { read: 29_940 }), ...others];
  return only(reopensIn(rows, [marker(19.5)])).setupChanged;
}

describe('a usage line is read from the log, and lines without token counts are skipped', () => {
  test('a full line parses', () => {
    const line = '{"t":5,"s":"abc","m":"gpt-6-sol","in":1,"cr":2,"cw":3,"out":4,"th":0}';

    expect(parseUsageLine(line)).toEqual({
      at: 5,
      sessionId: 'abc',
      model: 'gpt-6-sol',
      input: 1,
      cacheRead: 2,
      cacheWrite: 3,
    });
  });
});

describe('a reopen marker is a SessionStart hook with the resume matcher', () => {
  test('the timestamp is returned', () => {
    expect(parseResumeAt(resumeLine('2026-09-18T13:20:19.126Z'))).toBe(
      Date.parse('2026-09-18T13:20:19.126Z'),
    );
  });

  test('the startup matcher, other hook events and a missing timestamp are not markers', () => {
    expect(parseResumeAt(resumeLine('2026-09-18T13:20:19.126Z', 'startup'))).toBeUndefined();
    expect(parseResumeAt(resumeLine('2026-09-18T13:20:19.126Z', 'resume', 'Stop'))).toBeUndefined();
    expect(parseResumeAt(resumeLine(''))).toBeUndefined();
    expect(parseResumeAt('not json')).toBeUndefined();
  });

  test('a transcript yields one marker per resume line, numbered from 1', () => {
    const text = [
      '{"type":"session_start","id":"s1"}',
      resumeLine('2026-09-18T12:00:00.000Z', 'startup'),
      resumeLine('2026-09-18T13:00:00.000Z'),
      '{"type":"message","message":{"role":"user"}}',
      resumeLine('2026-09-18T14:00:00.000Z'),
    ].join('\n');

    expect(resumeMarkersOf('s1', '/t/s1.jsonl', text)).toEqual([
      { sessionId: 's1', at: Date.parse('2026-09-18T13:00:00.000Z'), file: '/t/s1.jsonl', line: 3 },
      { sessionId: 's1', at: Date.parse('2026-09-18T14:00:00.000Z'), file: '/t/s1.jsonl', line: 5 },
    ]);
  });
});

describe('a reopen pairs the last request before the marker with the first after it', () => {
  test('the nearest rows on each side win, and other sessions are ignored', () => {
    const rows = [
      row(0, { read: 100 }),
      row(10, { input: 4, read: 800, write: 196 }),
      row(12, { session: 'other', read: 5 }),
      row(20, { read: 900 }),
      row(21, { read: 1 }),
    ];

    const reopen = only(reopensIn(rows, [marker(15)]));

    expect(reopen.previousTotal).toBe(1000);
    expect(reopen.cacheRead).toBe(900);
    expect(reopen.gapMinutes).toBe(10);
    expect(reopen.ratio).toBeCloseTo(0.9);
  });
});

describe('a reopen is flagged when a session started then read what it read', () => {
  test('a fresh read within 500 tokens of the reopen flags it, either side', () => {
    expect(setupChangedBy(fresh(22, { read: 29_940 }))).toBe(true);
    expect(setupChangedBy(fresh(22, { read: 29_440 }))).toBe(true);
    expect(setupChangedBy(fresh(22, { read: 30_440 }))).toBe(true);
  });
});

describe('model names collapse into a family and a provider', () => {
  test('versions are dropped from the family', () => {
    expect(familyOf('claude-opus-5-5')).toBe('claude-opus');
    expect(familyOf('gpt-5.6-luna')).toBe('gpt-luna');
    expect(familyOf('custom:droidproxy:gpt-6-sol')).toBe('gpt-sol');
  });

  test('claude model names, bare or prefixed, share one provider', () => {
    expect(providerOf('claude-fable-5-1')).toBe('claude');
    expect(providerOf('custom:droidproxy:opus-5-5')).toBe('claude');
    expect(providerOf('gpt-6-luna')).toBe('gpt');
  });
});

describe('the tally counts full reads and reopens per family and gap bucket', () => {
  test('each reopen lands in the bucket its gap falls in', () => {
    const reopens = [
      ...reopened({ read: 100 }, { read: 100 }, 3),
      ...reopensIn(
        [row(0, { session: 'a', read: 100 }), row(7, { session: 'a', read: 0 })],
        [marker(6, 'a')],
      ),
      ...reopensIn(
        [
          row(0, { session: 'b', model: GPT, read: 100 }),
          row(60, { session: 'b', model: GPT, read: 100 }),
        ],
        [marker(30, 'b')],
      ),
    ];

    expect(tallyFamilies(reopens)).toEqual([
      { family: 'claude-opus', full: [1, 0, 0, 0, 0], total: [1, 1, 0, 0, 0] },
      { family: 'gpt-sol', full: [0, 0, 0, 0, 1], total: [0, 0, 0, 0, 1] },
    ]);
  });
});

describe('the summary says the headline, the table and each miss in words', () => {
  test('misses are listed newest first', () => {
    const newest = summaryOf(
      reopensIn(
        [
          row(0, { session: 'old' }),
          row(10, { session: 'old' }),
          row(100, { session: 'new' }),
          row(110, { session: 'new' }),
        ],
        [marker(5, 'old'), marker(105, 'new')],
      ),
    );

    expect(newest.indexOf('/t/new.jsonl')).toBeLessThan(newest.indexOf('/t/old.jsonl'));
    expect(newest).not.toContain('the setup changed');
  });
});
