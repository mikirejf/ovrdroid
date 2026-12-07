import { describe, expect, test } from 'bun:test';

import { TIMER_VARIABLE, timerPatches } from '../timer-patches.ts';
import { payloadFunction } from './payload.test-support.ts';

type Callback = () => number;
type Arm = (work: Callback, ms: number) => Callback;

interface Timers {
  setInterval: Arm;
  setTimeout: Arm;
}

function censused() {
  const rows: string[] = [];
  const timers: Timers = { setInterval: (work) => work, setTimeout: (work) => work };
  const fileSystem = {
    openSync: () => 7,
    writeSync: (_fd: number, row: string) => rows.push(row),
  };
  const [patch] = timerPatches;
  payloadFunction<[object, () => typeof fileSystem, object, Timers], undefined>(
    ['process', 'require', 'performance', 'globalThis'],
    patch?.replace ?? '',
  )(
    { env: { [TIMER_VARIABLE]: 'timers.tsv' }, pid: 42 },
    () => fileSystem,
    { now: () => 5 },
    timers,
  );
  return { rows, timers };
}

describe('timer census payload', () => {
  test('logs the arm and each fire of a timer with its kind, delay and work source', () => {
    const { rows, timers } = censused();
    const armed = timers.setInterval(() => 3, 1000);
    expect(rows).toEqual(['5\t42\tarm\tinterval\t1000\t() => 3\n']);
    expect(armed()).toBe(3);
    expect(rows.at(-1)).toBe('5\t42\tfire\tinterval\t1000\t() => 3\n');
    timers.setTimeout(() => 4, 20);
    expect(rows.at(-1)).toBe('5\t42\tarm\ttimeout\t20\t() => 4\n');
  });

  test('writes nothing when no log file is named', () => {
    const rows: string[] = [];
    const timers: Timers = { setInterval: (work) => work, setTimeout: (work) => work };
    const [patch] = timerPatches;
    payloadFunction<[object, () => object, object, Timers], undefined>(
      ['process', 'require', 'performance', 'globalThis'],
      patch?.replace ?? '',
    )(
      { env: {}, pid: 1 },
      () => ({ writeSync: (_fd: number, row: string) => rows.push(row) }),
      { now: () => 0 },
      timers,
    );
    timers.setInterval(() => 1, 5)();
    expect(rows).toEqual([]);
  });
});
