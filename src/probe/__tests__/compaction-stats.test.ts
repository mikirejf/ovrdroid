import { describe, expect, test } from 'bun:test';

import { fisherTwoSided, wilson } from '../compaction-stats.ts';

describe('wilson gives the 95% interval for a share', () => {
  test('3 of 40 matches the textbook interval', () => {
    const { low, high } = wilson(3, 40);
    expect(low).toBeCloseTo(0.0257, 3);
    expect(high).toBeCloseTo(0.1988, 3);
  });

  test('no replies means no information', () => {
    expect(wilson(0, 0)).toEqual({ low: 0, high: 1 });
  });
});

describe('fisherTwoSided tests two refusal counts against each other', () => {
  test('the tea-tasting table gives 0.4857', () => {
    expect(fisherTwoSided({ hits: 3, misses: 1 }, { hits: 1, misses: 3 })).toBeCloseTo(0.4857, 4);
  });

  test('a clear gap is far below 0.001', () => {
    expect(fisherTwoSided({ hits: 3, misses: 37 }, { hits: 21, misses: 19 })).toBeLessThan(0.001);
  });
});
