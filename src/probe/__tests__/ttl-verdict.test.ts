import { describe, expect, test } from 'bun:test';

import { clockTestDecides, verdict } from '../ttl-verdict.ts';
import { SCHEDULES } from '../ttl.ts';
import { outcomes, read, wrote } from './usage.test-support.ts';

describe('clockTestDecides says whether a clock-start run can separate the two clocks', () => {
  const TTL = 300;

  test('a short answer inside the gap leaves both clocks predicting a hit', () => {
    expect(clockTestDecides(39, 240, TTL)).toBe(false);
  });

  test('an answer that pushes the total past the TTL separates them', () => {
    expect(clockTestDecides(150, 240, TTL)).toBe(true);
  });
});

describe('the verdict states the answer the schedule was built for', () => {
  test('cliff names the longest gap that held and the first that missed', () => {
    const steps = SCHEDULES.cliff({ minutes: [3, 4, 5] });
    const report = verdict(
      'cliff',
      outcomes([wrote(27_000), read(27_000), read(27_000), wrote(27_000)]),
      steps,
    );
    expect(report).toBe('the cache held through a 4m gap and missed at 5m');
  });

  test('clock-start refuses a verdict when a short answer left both clocks agreeing', () => {
    const steps = SCHEDULES['clock-start']({ minutes: [] });
    const quick = outcomes([wrote(100), read(100)], [39]);
    const report = verdict('clock-start', quick, steps);
    expect(report).toContain('the run decides nothing');
    expect(report).not.toContain('the clock starts');
  });
});
