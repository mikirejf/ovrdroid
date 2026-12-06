import { describe, expect, test } from 'bun:test';

import type { ArmName, Crossing } from '../quota.ts';
import {
  buildRequest,
  checkArm,
  countedTokens,
  crossings,
  freshFiller,
  HEADER_5H,
  HEADER_7D,
  parseUtilization,
  verdict,
} from '../quota.ts';
import { usage } from './usage.test-support.ts';

const STEP_TOKENS = 30_204;
const FIRST_CROSSING = 181_224;
const SPAN = 211_428;
const SENDS_BEFORE_FIRST = 6;
const SENDS_PER_SPAN = 7;

function observed(spans: number): Crossing[] {
  const levels: number[] = Array.from({ length: SENDS_BEFORE_FIRST - 1 }, () => 0.16);
  for (let index = 0; index <= spans; index += 1) {
    const level = 0.17 + index / 100;
    const runLength = index === spans ? 1 : SENDS_PER_SPAN;
    for (let step = 0; step < runLength; step += 1) {
      levels.push(level);
    }
  }
  return levels.map((h5) => ({ tokens: STEP_TOKENS, h5 }));
}

function headerGet(map: Record<string, string>) {
  return (name: string): string | null => map[name] ?? null;
}

function blocksFor(arm: ArmName) {
  return buildRequest({ model: 'm', arm, text: 'filler' }).system;
}

describe('crossings turns a run of utilization readings into tokens per 1%', () => {
  test('the observed 1h run crosses at 181224 and spans 211428', () => {
    const result = crossings(observed(1));
    expect(result.crossings).toEqual([FIRST_CROSSING, FIRST_CROSSING + SPAN]);
    expect(result.spans).toEqual([SPAN]);
    expect(result.tokensPerPercent).toBe(SPAN);
  });

  test('one crossing yields no span and no mean', () => {
    const result = crossings(observed(0));
    expect(result.crossings).toEqual([FIRST_CROSSING]);
    expect(result.spans).toEqual([]);
    expect(result.tokensPerPercent).toBeUndefined();
  });
});

describe('countedTokens picks the token kind the arm is measuring', () => {
  test('the 1h and 5m arms count cache writes', () => {
    const wrote = usage({ write: 27_000, write1h: 27_000 });
    expect(countedTokens('1h', wrote)).toBe(27_000);
    expect(countedTokens('5m', wrote)).toBe(27_000);
  });

  test('the read arm counts cache reads', () => {
    expect(countedTokens('read', usage({ read: 27_000 }))).toBe(27_000);
  });
});

describe('checkArm proves the send did what the arm claims', () => {
  test('a 1h arm billed entirely at 1h passes', () => {
    expect(checkArm('1h', usage({ write: 27_000, write1h: 27_000 }))).toBeUndefined();
  });

  test('a 1h arm billed at 5m fails', () => {
    expect(checkArm('1h', usage({ write: 27_000, write5m: 27_000 }))).toContain(
      'did not write at 1h',
    );
  });
});

describe('parseUtilization reads both meters off the response headers', () => {
  test('both headers come back as floats', () => {
    const get = headerGet({ [HEADER_5H]: '0.16', [HEADER_7D]: '0.05' });
    expect(parseUtilization(get)).toEqual({ h5: 0.16, h7: 0.05 });
  });

  test('a missing 5h header throws with the header name in the message', () => {
    const get = headerGet({ [HEADER_7D]: '0.05' });
    expect(() => parseUtilization(get)).toThrow(HEADER_5H);
  });
});

describe('buildRequest places cache_control where the arm needs it', () => {
  test('the 1h and read arms cache the filler at 1h', () => {
    expect(blocksFor('1h')[1]?.cache_control).toEqual({ type: 'ephemeral', ttl: '1h' });
    expect(blocksFor('read')[1]?.cache_control).toEqual({ type: 'ephemeral', ttl: '1h' });
  });

  test('the plain arm carries no cache_control key at all', () => {
    const blocks = blocksFor('plain');
    expect(blocks[1]).toEqual({ type: 'text', text: 'filler' });
    expect(JSON.stringify(blocks[1])).not.toContain('cache_control');
  });
});

describe('freshFiller never repeats, so no send can hit the cache', () => {
  test('two fillers of the same size differ', () => {
    expect(freshFiller(1000)).not.toBe(freshFiller(1000));
  });
});

describe('the verdict says what a percent of the quota costs', () => {
  test('four crossings report every span and the mean', () => {
    expect(verdict('1h', 'claude-fable-5-1', crossings(observed(3)))).toBe(
      'ARM 1h claude-fable-5-1: 4 crossings; tokens per 1% of the 5h quota: 211428, 211428, 211428; mean 211428',
    );
  });

  test('a run where the meter fell says so after the numbers', () => {
    const fell = [
      { tokens: 100, h5: 0.1 },
      { tokens: 100, h5: 0.09 },
      { tokens: 100, h5: 0.11 },
      { tokens: 100, h5: 0.12 },
    ];
    expect(verdict('read', 'm', crossings(fell))).toBe(
      'ARM read m: 2 crossings; tokens per 1% of the 5h quota: 100; mean 100; the meter fell during the run, so older usage aged out and the spans read high',
    );
  });
});
