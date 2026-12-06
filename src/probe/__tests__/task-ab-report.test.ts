import { describe, expect, test } from 'bun:test';

import { describeRun, describeTotals, reportLines, totalsOf } from '../task-ab-report.ts';
import { row } from './task-ab-rows-harness.test-support.ts';

describe('totalsOf and describeTotals', () => {
  const rows = [
    row(),
    row({ rep: 2, requests: 3, seconds: 20, costUsd: 0.25, toolErrors: 1 }),
    row({ rep: 3, correct: false, requests: 7 }),
  ];

  test('sums the counts and keeps per-run lists for the medians', () => {
    const totals = totalsOf(rows);
    expect(totals.correct).toBe(2);
    expect(totals.requests).toEqual([2, 3, 7]);
    expect(totals.costUsd).toBeCloseTo(1.25);
    expect(totals.counts.nested).toBe(9);
    expect(totals.counts.toolErrors).toBe(1);
  });

  test('keeps a run without a result out of the medians but counts it wrong', () => {
    const lines = describeTotals(
      'x',
      totalsOf([row(), row({ error: 'timed out', correct: false })]),
    );
    expect(lines).toContain('1/2 correct');
    expect(lines).toContain('2 requests (median 2 per run)');
    expect(lines).toContain('1 run without a result, counted as wrong');
  });
});

describe('reportLines', () => {
  test('says price unknown for a model without a cost and still totals the priced one', () => {
    const free = 'custom:openrouter:inkling-free';
    const mixed = reportLines([
      row(),
      row({ rep: 2, costUsd: 0.25 }),
      row({ model: free, costUsd: null }),
      row({ model: free, rep: 2, costUsd: null }),
    ]);
    expect(
      mixed.some(
        (line) => line.startsWith('  opus-5-5, direct-on:') && line.includes('$0.7500 in total'),
      ),
    ).toBe(true);
    const unpriced = mixed.filter((line) => line.includes('custom:openrouter:inkling-free'));
    expect(unpriced.length).toBeGreaterThan(0);
    for (const line of unpriced) {
      expect(line).toContain('price unknown');
      expect(line).not.toContain('$');
    }
    expect(describeRun(row({ model: free, costUsd: null }))).toContain('price unknown');
  });
});
