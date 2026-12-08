import { describe, expect, test } from 'bun:test';

import { parseCpuTime, parsePs } from '../idle.ts';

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
