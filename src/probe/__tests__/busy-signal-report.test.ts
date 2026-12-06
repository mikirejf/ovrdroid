import { describe, expect, test } from 'bun:test';

import {
  anyFailed,
  BUSY,
  busyVerdicts,
  chipVerdict,
  IDLE,
  progressEvents,
} from '../busy-signal-report.ts';
import type { BusyEvidence, Chunk, Recording } from '../busy-signal-report.ts';

const MODEL = 'Stub Stream';
const ESC = String.fromCodePoint(0x1b);
const BEL = String.fromCodePoint(0x07);

function osc(payload: string): string {
  return `${ESC}]9;${payload}${BEL}`;
}

function chunk(atMs: number, text: string): Chunk {
  return { atMs, text };
}

const MARKS = { prompt: 100, turnEnded: 2000, viewOpen: 3000, finished: 5000, exited: 5500 };

function healthy(): Recording {
  return {
    chunks: [
      chunk(110, `paint ${osc(BUSY)}`),
      chunk(1500, osc(BUSY)),
      chunk(4000, osc(BUSY)),
      chunk(4800, osc(IDLE)),
      chunk(5400, 'bye'),
    ],
    marks: MARKS,
  };
}

function evidence(overrides: Partial<BusyEvidence> = {}): BusyEvidence {
  return {
    finish: healthy(),
    switched: undefined,
    quit: undefined,
    view: ['Droids View', '› Kept · Stub Stream (Dynamic)'],
    ...overrides,
  };
}

const OPTIONAL = { requireView: false };

describe('progressEvents', () => {
  test('reads each progress payload with the time of the chunk that carried it', () => {
    expect(progressEvents(healthy().chunks)).toEqual([
      { atMs: 110, payload: BUSY },
      { atMs: 1500, payload: BUSY },
      { atMs: 4000, payload: BUSY },
      { atMs: 4800, payload: IDLE },
    ]);
  });

  test('joins a payload that was split across two chunks', () => {
    const chunks = [chunk(5, `x${ESC}]9;4;`), chunk(9, `3;${BEL}y`)];
    expect(progressEvents(chunks)).toEqual([{ atMs: 5, payload: BUSY }]);
  });
});

describe('anyFailed decides the exit code', () => {
  test('a healthy run has no failure', () => {
    expect(anyFailed(busyVerdicts(evidence(), MODEL, OPTIONAL))).toBe(false);
  });

  test('one FAIL among passes is a failure', () => {
    const finish = {
      ...healthy(),
      chunks: [chunk(110, osc(BUSY)), chunk(4900, osc(BUSY))],
    };
    expect(anyFailed(busyVerdicts(evidence({ finish }), MODEL, OPTIONAL))).toBe(true);
  });
});

describe('busyVerdicts', () => {
  test('passes when the progress stays busy until the sub-agent ends and clears after', () => {
    const verdicts = busyVerdicts(evidence(), MODEL, OPTIONAL);
    expect(verdicts.map((entry) => entry.pass)).toEqual([true, true, true, true, true, true, true]);
  });

  test('fails when no busy payload arrived during the turn', () => {
    const finish = { ...healthy(), chunks: [chunk(4800, osc(IDLE))] };
    const [first] = busyVerdicts(evidence({ finish }), MODEL, OPTIONAL);
    expect(first?.pass).toBe(false);
  });
});

describe('chipVerdict', () => {
  test('passes when a row carries the model', () => {
    expect(chipVerdict(['Droids View', `› Kept · ${MODEL} (Dynamic)`], MODEL).pass).toBe(true);
  });

  test('fails when no row does', () => {
    expect(chipVerdict(['Droids View', '› Kept'], MODEL).pass).toBe(false);
  });
});
