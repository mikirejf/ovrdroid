import { describe, expect, test } from 'bun:test';

import type { Reopen, ResumeMarker, UsageRow } from '../reopens.ts';
import { causeOf, findReopens } from '../reopens.ts';

const LJUBLJANA = 'Europe/Ljubljana';
const OPUS = 'claude-opus-5-5';

interface Row {
  session?: string;
  read?: number;
  model?: string;
}

function usageAt(iso: string, spec: Row = {}): UsageRow {
  return {
    at: Date.parse(iso),
    sessionId: spec.session ?? 's1',
    model: spec.model ?? OPUS,
    input: 2,
    cacheRead: spec.read ?? 0,
    cacheWrite: 0,
  };
}

function markerAt(iso: string, session = 's1'): ResumeMarker {
  return { sessionId: session, at: Date.parse(iso), file: `/t/${session}.jsonl`, line: 7 };
}

function only(reopens: readonly Reopen[]): Reopen {
  const [first, ...rest] = reopens;
  if (first === undefined || rest.length > 0) {
    throw new Error(`expected one reopen, got ${reopens.length}`);
  }
  return first;
}

function crossing(previous: string, next: string, zone: string): Reopen {
  const middle = new Date((Date.parse(previous) + Date.parse(next)) / 2).toISOString();
  return only(findReopens([usageAt(previous), usageAt(next)], [markerAt(middle)], zone));
}

describe('a reopen is flagged when it crossed midnight in the given time zone', () => {
  test('23:59 and 00:01 local are on different days', () => {
    const reopen = crossing('2026-09-30T21:59:00Z', '2026-09-30T22:01:00Z', LJUBLJANA);

    expect(reopen.crossedMidnight).toBe(true);
    expect(causeOf(reopen)).toBe('crossed midnight');
  });

  test('a pair that straddles UTC midnight but not local midnight is not flagged', () => {
    const reopen = crossing('2026-09-30T23:30:00Z', '2026-10-01T00:30:00Z', LJUBLJANA);

    expect(reopen.crossedMidnight).toBe(false);
    expect(causeOf(reopen)).toBe('unexplained');
  });
});
