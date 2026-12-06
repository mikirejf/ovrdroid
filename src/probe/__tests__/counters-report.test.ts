import { describe, expect, test } from 'bun:test';

import type { Counted } from '../counter-file.ts';
import { countVerdict, formatCounters, medianWindow } from '../counters-report.ts';
import type { CounterWindow } from '../counters.ts';

function window(commit: number, over: Partial<CounterWindow> = {}): CounterWindow {
  return {
    commit,
    build: commit,
    frame: commit,
    frameMs: commit,
    root: commit,
    list: commit,
    md: commit,
    bytes: 100,
    spanMs: 2000,
    cpuMs: 50,
    ...over,
  };
}

function counted(...commits: number[]): Counted[] {
  return commits.map((commit) => ({ counters: { typing: window(commit) } }));
}

describe('medianWindow', () => {
  test('takes the median of every field', () => {
    const median = medianWindow([window(1), window(9, { bytes: 300 }), window(5)]);
    expect(median.commit).toBe(5);
    expect(median.bytes).toBe(100);
  });
});

describe('countVerdict', () => {
  test('names the binary that is lower when the interval clears zero', () => {
    const text = countVerdict(
      [
        ['/tmp/a', [40, 42, 41]],
        ['/tmp/b', [20, 21, 22]],
      ],
      'commits',
    );
    expect(text).toContain('paired commits (/tmp/b minus /tmp/a, n=3): mean -20.0');
    expect(text).toContain('/tmp/b is lower by 20.0');
  });

  test('says when the interval holds zero', () => {
    const text = countVerdict(
      [
        ['/tmp/a', [10, 20, 30]],
        ['/tmp/b', [12, 18, 31]],
      ],
      'commits',
    );
    expect(text).toContain('not resolved, the interval contains zero');
  });
});

describe('formatCounters', () => {
  test('two binaries with counters get a verdict for every metric in every window', () => {
    const lines = formatCounters([
      ['/tmp/a', counted(40, 42, 41)],
      ['/tmp/b', counted(20, 21, 22)],
    ]);
    const verdicts = lines.filter((line) => line.startsWith('paired'));
    expect(verdicts).toHaveLength(6);
    expect(verdicts[0]).toContain('paired typing commits');
    expect(verdicts[0]).toContain('/tmp/b is lower');
    expect(verdicts.some((line) => line.includes('ms building frames'))).toBe(true);
  });
});
