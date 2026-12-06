import { describe, expect, test } from 'bun:test';

import { parseHeap, summariseHeap, typeGrowth } from '../heap.ts';

const MB = 1024 * 1024;

interface RowOptions {
  t: number;
  pid?: number;
  rss: number;
  top?: Record<string, number>;
  objects?: number;
}

function row(options: RowOptions): string {
  return JSON.stringify({
    t: options.t,
    pid: options.pid ?? 1,
    rss: options.rss * MB,
    heapUsed: 10 * MB,
    heapTotal: 20 * MB,
    external: 5 * MB,
    arrayBuffers: MB,
    jscHeap: options.rss * MB * 0.5,
    ...(options.top !== undefined && { top: options.top, objects: options.objects ?? 0 }),
    costMs: 2,
  });
}

const LOG = [
  row({ t: 0, rss: 300, top: { string: 100, Object: 50 }, objects: 150 }),
  row({ t: 1000, rss: 310 }),
  row({ t: 2000, rss: 800, top: { string: 600, Object: 60, Promise: 5 }, objects: 665 }),
  row({ t: 3000, rss: 450, top: { string: 400, Object: 60 }, objects: 460 }),
  JSON.stringify({ t: 2500, pid: 1, snapshot: '/tmp/h.1.0.heapsnapshot', ms: 3000 }),
  row({ t: 500, pid: 2, rss: 80 }),
].join('\n');

describe('parseHeap splits one file into a series per process', () => {
  const log = parseHeap(LOG);

  test('each pid gets its own rows, in time order', () => {
    expect(log.series.get(1)?.map((entry) => entry.t)).toEqual([0, 1000, 2000, 3000]);
    expect(log.series.get(2)).toHaveLength(1);
  });

  test('junk and truncated lines are dropped', () => {
    const junk = parseHeap(['not json', '{"t":1', '{"pid":1}', ''].join('\n'));
    expect(junk.series.size).toBe(0);
  });
});

describe('summariseHeap names the baseline, the peak and the end', () => {
  const rows = parseHeap(LOG).series.get(1) ?? [];
  const summary = summariseHeap(rows, 1000);

  test('the baseline is the mean of the first seconds', () => {
    expect(summary?.rss.baseline).toBe(305 * MB);
  });

  test('no rows means no summary', () => {
    expect(summariseHeap([])).toBeUndefined();
  });
});

describe('typeGrowth lists the types that grew between two moments', () => {
  const rows = parseHeap(LOG).series.get(1) ?? [];

  test('the biggest count delta comes first', () => {
    const growth = typeGrowth(rows, { fromMs: 0, toMs: 2000 });
    expect(growth.map((entry) => entry.type)).toEqual(['string', 'Object', 'Promise']);
    expect(growth[0]).toEqual({ type: 'string', from: 100, to: 600, delta: 500 });
  });

  test('a type that shrank is not listed', () => {
    expect(typeGrowth(rows, { fromMs: 2000, toMs: 3000 })).toEqual([]);
  });
});
