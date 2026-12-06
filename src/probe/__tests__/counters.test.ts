import { describe, expect, test } from 'bun:test';

import type { CounterSample, CounterWindows } from '../counters.ts';
import { busiestProcess, parseCounters, windowOf, windowsOf } from '../counters.ts';

const MICROS = 1000;

function sample(t: number, over: Partial<CounterSample> = {}): CounterSample {
  return {
    t,
    pid: 10,
    commit: 0,
    build: 0,
    frame: 0,
    frameMs: 0,
    root: 0,
    list: 0,
    md: 0,
    bytes: 0,
    cpuUser: 0,
    cpuSystem: 0,
    ...over,
  };
}

const RUN = [
  sample(1000),
  sample(1200, { commit: 3, build: 2, frame: 2, frameMs: 5, root: 1, bytes: 100 }),
  sample(1400, {
    commit: 10,
    build: 8,
    frame: 6,
    frameMs: 40,
    root: 2,
    list: 1,
    md: 4,
    bytes: 900,
    cpuUser: 30 * MICROS,
    cpuSystem: 10 * MICROS,
  }),
  sample(1600, {
    commit: 30,
    build: 20,
    frame: 12,
    frameMs: 100.5,
    root: 5,
    list: 3,
    md: 9,
    bytes: 4000,
    cpuUser: 100 * MICROS,
    cpuSystem: 20 * MICROS,
  }),
  sample(1800, {
    commit: 31,
    build: 21,
    frame: 13,
    frameMs: 103,
    root: 5,
    list: 3,
    md: 9,
    bytes: 4100,
    cpuUser: 110 * MICROS,
    cpuSystem: 20 * MICROS,
  }),
];

describe('parseCounters', () => {
  test('reads one sample per JSON line', () => {
    const text = RUN.map((entry) => JSON.stringify(entry)).join('\n');
    expect(parseCounters(text)).toEqual(RUN);
  });
});

describe('windowOf', () => {
  test('subtracts the sample at the start from the sample at the end', () => {
    const window = windowOf(RUN, 1200, 1600);
    expect(window.commit).toBe(27);
    expect(window.build).toBe(18);
    expect(window.frame).toBe(10);
    expect(window.root).toBe(4);
    expect(window.list).toBe(3);
    expect(window.md).toBe(9);
    expect(window.bytes).toBe(3900);
    expect(window.frameMs).toBeCloseTo(95.5);
    expect(window.spanMs).toBe(400);
  });

  test('refuses a window that ends before it starts', () => {
    expect(() => windowOf(RUN, 1600, 1200)).toThrow('before it starts');
  });
});

describe('busiestProcess', () => {
  test('keeps the process that wrote the most samples', () => {
    const mixed = [sample(1, { pid: 11 }), sample(2), sample(3), sample(4, { pid: 11 }), sample(5)];
    expect(busiestProcess(mixed).map((entry) => entry.t)).toEqual([2, 3, 5]);
  });
});

function commitsIn(windows: CounterWindows | undefined, name: string): number | undefined {
  return windows?.[name]?.commit;
}

describe('windowsOf', () => {
  const text = RUN.map((entry) => JSON.stringify(entry)).join('\n');

  test('cuts one window per named span', () => {
    const windows = windowsOf(text, {
      early: { from: 1000, to: 1200 },
      late: { from: 1600, to: 1800 },
    });
    expect(commitsIn(windows, 'early')).toBe(3);
    expect(commitsIn(windows, 'late')).toBe(1);
  });

  test('reads the busiest process when children write to the same file', () => {
    const mixed = [...RUN, sample(1100, { pid: 99, commit: 500 })];
    const windows = windowsOf(mixed.map((entry) => JSON.stringify(entry)).join('\n'), {
      all: { from: 1000, to: 1800 },
    });
    expect(commitsIn(windows, 'all')).toBe(31);
  });
});
