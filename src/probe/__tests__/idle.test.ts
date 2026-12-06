import { describe, expect, test } from 'bun:test';

import { formatIdle, parseCpuTime, parsePs, readIdle } from '../idle.ts';

describe('parseCpuTime reads every shape ps prints', () => {
  test('minutes, seconds and hundredths', () => {
    expect(parseCpuTime('0:01.50')).toBe(1500);
    expect(parseCpuTime('2:00.00')).toBe(120_000);
  });

  test('junk is rejected rather than read as zero', () => {
    expect(parseCpuTime('TIME')).toBeUndefined();
    expect(parseCpuTime('')).toBeUndefined();
  });
});

describe('parsePs turns the listing into samples', () => {
  test('user and system time are summed', () => {
    const [sample] = parsePs('  100   0:01.00   0:00.50   4096', 0);
    expect(sample?.pid).toBe(100);
    expect(sample?.cpuMs).toBe(1500);
    expect(sample?.rssKib).toBe(4096);
  });

  test('a header line is skipped rather than parsed', () => {
    expect(parsePs('  PID     UTIME     STIME    RSS', 0)).toEqual([]);
  });
});

const WINDOW = [
  ...parsePs('100  0:01.00  0:00.00  1024\n200  0:00.50  0:00.00  2048', 0),
  ...parsePs('100  0:02.00  0:00.00  2048\n200  0:00.50  0:00.00  2048', 30_000),
];

const NAMES = new Map([
  [100, 'droid'],
  [200, 'droid exec --input-format stream-jsonrpc'],
]);

const FOOTPRINTS = new Map([
  [100, 900],
  [200, 800],
]);

const INPUTS = { names: NAMES, footprints: FOOTPRINTS };

describe('readIdle charges cost per minute, not per window', () => {
  const reading = readIdle(WINDOW, INPUTS);

  test('a half-minute window doubles into a per-minute rate', () => {
    expect(reading.cpuMsPerMinute).toBe(2000);
  });
});

describe('readIdle refuses to invent a rate', () => {
  test('one sample of a process is not a rate, so it is dropped', () => {
    const reading = readIdle(parsePs('100  0:01.00  0:00.00  1024', 0));
    expect(reading.processes).toEqual([]);
    expect(reading.cpuMsPerMinute).toBe(0);
  });
});

describe('the report reads as plain text', () => {
  test('a process ps never named is still reported, not dropped', () => {
    expect(formatIdle(readIdle(WINDOW), 0)).toContain('unknown');
  });
});
