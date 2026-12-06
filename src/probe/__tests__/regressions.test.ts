import { describe, expect, test } from 'bun:test';

import type { Series } from '../ab.ts';
import type { IdleResult } from '../idle-report.ts';
import { idleMeasures } from '../idle-report.ts';
import type { KeysResult } from '../keys.ts';
import { keysMeasures } from '../keys.ts';
import type { Measure } from '../regressions.ts';
import type { ResumeRun } from '../resume-report.ts';
import { resumeMeasures } from '../resume-report.ts';
import type { StreamReading } from '../stream-report.ts';
import { streamMeasures } from '../stream-report.ts';
import { verdictOf } from './regression-verdict.test-support.ts';

const STEADY = [100, 102, 98, 101];
const SLOWER = [150, 149, 152, 151];
const FASTER = [60, 61, 59, 60];
function labels(measures: readonly Measure[]): string[] {
  return verdictOf(measures).regressions;
}

describe('failOnRegressions', () => {
  test('a patched series worse with the whole interval above zero is a regression', () => {
    const verdict = verdictOf([
      {
        label: 'paint',
        floor: 0,
        series: [
          ['stock', STEADY],
          ['patched', SLOWER],
        ],
      },
    ]);
    expect(verdict.failed).toBe(true);
    expect(verdict.regressions).toEqual(['paint']);
    expect(verdict.reports).toHaveLength(1);
    expect(verdict.reports[0]).toStartWith(
      'REGRESSION paint: patched is worse than stock by 50.3 (95% CI',
    );
  });

  test('a patched series better than stock passes', () => {
    expect(
      verdictOf([
        {
          label: 'paint',
          floor: 0,
          series: [
            ['stock', STEADY],
            ['patched', FASTER],
          ],
        },
      ]),
    ).toEqual({ failed: false, reports: [], regressions: [] });
  });
});

function keysRun(echoMs: number[], lagMs: number): KeysResult {
  return { echoMs, lagMs, chunks: 10 };
}

function pairOf<T>(stock: T[], patched: T[]): Series<T> {
  return [
    ['stock', stock],
    ['patched', patched],
  ];
}

const ECHO = 'echo (median per run)';

describe('keys verdict', () => {
  const stock = [0, 1, 2, 3, 4, 5].map((at) => keysRun([4 + (at % 2), 5, 5, 6, 4], 20 + at));
  const shifted = (echo: number, lag: number) =>
    stock.map((run) =>
      keysRun(
        run.echoMs.map((ms) => ms + echo),
        run.lagMs + lag,
      ),
    );

  test('slower echo alone fails', () => {
    expect(labels(keysMeasures(pairOf(stock, shifted(8, 0))))).toEqual([ECHO]);
  });

  test('echo a millisecond slower in every run, the gate failure on 0.245.0, passes', () => {
    expect(labels(keysMeasures(pairOf(stock, shifted(1, 0))))).toEqual([]);
  });

  test('faster echo and less lag pass', () => {
    expect(labels(keysMeasures(pairOf(stock, shifted(-2, -10))))).toEqual([]);
  });
});

function idleRun(cpuMsPerMinute: number, footprintMib: number): IdleResult {
  return {
    reading: {
      windowMs: 60_000,
      processes: [],
      cpuMsPerMinute,
      rssKib: 0,
      footprintKib: footprintMib * 1024,
      rssGrowthKibPerMinute: 0,
    },
    bytes: 0,
  };
}

describe('idle verdict', () => {
  const stock = [520, 540, 500, 530].map((cpu, at) => idleRun(cpu, 300 + at));

  test('more idle CPU alone fails', () => {
    const patched = stock.map((run) =>
      idleRun(run.reading.cpuMsPerMinute + 400, run.reading.footprintKib / 1024),
    );
    expect(labels(idleMeasures(pairOf(stock, patched)))).toEqual(['idle cpu']);
  });

  test('less of both passes', () => {
    const patched = stock.map((run) =>
      idleRun(run.reading.cpuMsPerMinute - 200, run.reading.footprintKib / 1024 - 20),
    );
    expect(labels(idleMeasures(pairOf(stock, patched)))).toEqual([]);
  });
});

function resumeRun(at: number, overrides: Partial<ResumeRun> = {}): ResumeRun {
  return {
    paintMs: 230 + (at % 2),
    landedMs: 650 + (at % 3),
    settledMs: 800 + (at % 2),
    frames: 40,
    bytes: 260_000,
    cpuMs: 2100 + at,
    redraw: { settledMs: 500 + at, frames: 3, bytes: 290_000, cpuMs: 480 },
    ...overrides,
  };
}

describe('resume verdict', () => {
  const stock = [0, 1, 2, 3].map((at) => resumeRun(at));

  test('an identical patched build passes', () => {
    expect(
      labels(
        resumeMeasures(
          pairOf(
            stock,
            stock.map((_, at) => resumeRun(at)),
          ),
        ),
      ),
    ).toEqual([]);
  });

  test.each([
    ['input box', { paintMs: 330 }],
    ['transcript shown', { landedMs: 850 }],
    ['settled', { settledMs: 1000 }],
    ['resume cpu', { cpuMs: 2600 }],
  ] as const)('%s worse alone fails only that metric', (label, override) => {
    const patched = stock.map((_, at) => resumeRun(at, override));
    expect(labels(resumeMeasures(pairOf(stock, patched)))).toEqual([label]);
  });
});

function streamRun(at: number, overrides: Partial<StreamReading> = {}): StreamReading {
  return {
    cpuMs: 930 + at * 3,
    wallMs: 4000,
    askMs: 50,
    lagMs: 30,
    frames: 160 + (at % 2),
    bytes: 120_000 + at * 10,
    streamMs: 2400,
    ...overrides,
  };
}

describe('stream verdict', () => {
  const stock = [0, 1, 2, 3].map((at) => streamRun(at));

  test('an identical patched build passes', () => {
    expect(
      labels(
        streamMeasures(
          pairOf(
            stock,
            stock.map((_, at) => streamRun(at)),
          ),
        ),
      ),
    ).toEqual([]);
  });

  test('more CPU alone fails', () => {
    const patched = stock.map((_, at) => streamRun(at, { cpuMs: 1300 + at * 3 }));
    expect(labels(streamMeasures(pairOf(stock, patched)))).toEqual(['stream cpu']);
  });
});
