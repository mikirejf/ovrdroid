import { describe, expect, test } from 'bun:test';

import { parseTimers } from '../timers.ts';

const LOG = [
  '1000\t50\tarm\tinterval\t1000\t() => tick()',
  '2000\t50\tfire\tinterval\t1000\t() => tick()',
  '3000\t50\tfire\tinterval\t1000\t() => tick()',
  '3000\t50\tfire\ttimeout\t400\t() => startWatching()',
  '4000\t50\tfire\tinterval\t1000\t() => tick()',
].join('\n');

describe('parseTimers groups fires by the code that armed them', () => {
  const report = parseTimers(LOG);

  test('a 2s window of 3 fires becomes 90 wake-ups a minute', () => {
    expect(report.costs.at(0)?.firesPerMinute).toBe(90);
  });

  test('a one-shot timeout is kept apart from the interval', () => {
    const once = report.costs.find((cost) => cost.kind === 'timeout');
    expect(once?.fires).toBe(1);
    expect(once?.delayMs).toBe(400);
  });
});
