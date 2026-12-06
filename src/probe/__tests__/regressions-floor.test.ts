import { describe, expect, test } from 'bun:test';

import type { Measure } from '../regressions.ts';
import { verdictOf } from './regression-verdict.test-support.ts';

const STOCK = [6, 6, 5, 6, 7, 6];
const A_LITTLE_WORSE = [7, 7, 6, 8, 8, 7];
const MUCH_WORSE = [11, 11, 10, 12, 12, 11];

function echo(patched: number[], floor: number): Measure {
  return {
    label: 'echo',
    floor,
    series: [
      ['stock', STOCK],
      ['patched', patched],
    ],
  };
}

describe('the floor', () => {
  test('a resolved difference whose lower bound stays under the floor passes', () => {
    const verdict = verdictOf([echo(A_LITTLE_WORSE, 3)]);
    expect(verdict.failed).toBe(false);
    expect(verdict.reports).toHaveLength(1);
    expect(verdict.regressions).toEqual([]);
  });

  test('the same floor fails a difference whose lower bound clears it', () => {
    const verdict = verdictOf([echo(MUCH_WORSE, 3)]);
    expect(verdict.failed).toBe(true);
    expect(verdict.regressions).toEqual(['echo']);
  });
});
