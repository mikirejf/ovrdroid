import { describe, expect, test } from 'bun:test';

import type { JsonObject } from '../bodies.ts';
import type { ARMS } from '../compaction-replay-plan.ts';
import { compactionRows, planJobs } from '../compaction-replay-plan.ts';
import { reuseBody, stockCaptured } from './compaction-replay-harness.test-support.ts';

const PLAIN: JsonObject = { model: 'm', system: [], messages: [] };

function line(body: JsonObject): string {
  return JSON.stringify({
    t: 1,
    sessionId: 's',
    assistantMessageId: 'm',
    route: 'anthropic',
    body,
  });
}

describe('compactionRows reads a bodies file that may still be growing', () => {
  test('rows keep their 0-based line numbers, blank lines included', () => {
    const rows = compactionRows(`${line(reuseBody())}\n\n${line(stockCaptured())}\n`);
    expect(rows.map((entry) => entry.index)).toEqual([0, 2]);
  });

  test('a broken line in the middle is an error', () => {
    expect(() => compactionRows(`{"t":1,\n${line(reuseBody())}`)).toThrow();
  });
});

describe('planJobs picks rows and arms', () => {
  const rows = compactionRows([line(PLAIN), line(reuseBody()), line(stockCaptured())].join('\n'));

  const names = (runs: number, arms?: readonly (typeof ARMS)[number][]): string[] =>
    planJobs(rows, { runs, arms }).jobs.map((job) => `${job.row}:${job.arm}:${job.run}`);

  test('by default a reuse row gets every arm and a stock row only its own request', () => {
    const jobs = names(1);
    expect(jobs.filter((job) => job.startsWith('1:')).toSorted()).toEqual([
      '1:no-claim:1',
      '1:no-mention:1',
      '1:reuse:1',
      '1:stock:1',
      '1:system:1',
    ]);
    expect(jobs.filter((job) => job.startsWith('2:'))).toEqual(['2:stock-captured:1']);
  });

  test('--rows limits the replay and refuses a row that is not a compaction', () => {
    expect(planJobs(rows, { runs: 1, rows: [2] }).jobs.map((job) => job.arm)).toEqual([
      'stock-captured',
    ]);
    expect(() => planJobs(rows, { runs: 1, rows: [0] })).toThrow('row 0 is not a compaction');
    expect(() => planJobs(rows, { runs: 1, rows: [9] })).toThrow('row 9 is not a compaction');
  });
});
