import { describe, expect, test } from 'bun:test';

import type { CpuProfile } from '../cpuprofile.ts';
import { selfTimes } from '../cpuprofile.ts';

const nodes = [
  { id: 1, callFrame: { functionName: 'root', url: 'a.js', lineNumber: 0 }, children: [2] },
  {
    id: 2,
    callFrame: { functionName: 'render', url: 'react-reconciler.js', lineNumber: 4 },
    children: [3, 4],
  },
  { id: 3, callFrame: { functionName: 'work', url: 'b.js', lineNumber: 9 } },
  { id: 4, callFrame: { functionName: 'spike', url: 'c.js', lineNumber: 19 } },
];

const profile: CpuProfile = {
  nodes,
  samples: [4, 3, 3, 3, 3, 3, 1],
  timeDeltas: [5000, 1500, 1500, 1500, 1500, 1500, 200],
  startTime: 0,
  endTime: 12_700,
};

const outlier: CpuProfile = {
  nodes,
  samples: [4, 3, 3, 3, 3, 3, 1],
  timeDeltas: [500_000, 1500, 1500, 1500, 1500, 1500, 200],
  startTime: 0,
  endTime: 507_700,
};

describe('selfTimes', () => {
  test('estimates a node cost from its sample count and the derived period', () => {
    const { entries } = selfTimes(profile, 10);
    const work = entries.find((entry) => entry.stack[0] === 'work@b.js:10');
    expect(work?.samples).toBe(5);
    expect(work?.micros).toBe(7500);
    expect(work?.rawMicros).toBe(7500);
    expect(work?.inflation).toBe(1);
  });

  test('flags the single-sample stall as inflated', () => {
    const spike = selfTimes(outlier, 10).entries.find(
      (entry) => entry.stack[0] === 'spike@c.js:20',
    );
    expect(spike?.rawMicros).toBe(500_000);
    expect(spike?.micros).toBe(1500);
    expect(spike?.inflation).toBeCloseTo(333.33, 1);
  });
});
