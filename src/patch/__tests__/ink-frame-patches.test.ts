import { describe, expect, test } from 'bun:test';

import { SHARED_CACHE_LINES, WRAP_CACHE_ENTRIES } from '../ink-frame-patches.ts';
import {
  moduleHolding,
  rebased,
  renamed,
  sourceApp,
  STOCK,
  textOf,
} from './ink-frame-harness.test-support.ts';
import { FRAMES, wrappers } from './ink-frame-wrap.test-support.ts';
import { closureOf } from './module-closure.test-support.ts';
import type { Stand } from './session-mention-harness.test-support.ts';
import { evaluateProgram } from './stream-render-harness.test-support.ts';

interface Caches {
  styledChars: Map<string, Stand>;
  getStyledChars: (line: string) => Stand;
  getWidestLine: (block: string) => Stand;
}

function outputClass(): new () => { caches: Caches } {
  const rebase = rebased('ink-output-caches-shared');
  const text = textOf(sourceApp(), moduleHolding(sourceApp(), rebase.find));
  return evaluateProgram<{ $ODholder: new () => { caches: Caches } }>({
    moduleText: text,
    source: `${closureOf(text, [renamed(rebase, 'BC')])};class $ODholder{${rebase.replace}}`,
    returns: ['$ODholder'],
    overrides: new Map(),
  }).$ODholder;
}

describe.skipIf(STOCK === undefined)('ink-output-caches-shared', () => {
  test('the caches start over once they hold too many lines', () => {
    const Output = outputClass();
    const full = new Output().caches;
    for (let index = 0; index < SHARED_CACHE_LINES; index += 1) {
      full.getStyledChars(`line ${index}`);
    }
    const fresh = new Output().caches;
    expect(fresh).not.toBe(full);
    expect(fresh.styledChars.size).toBe(0);
    expect(new Output().caches).toBe(fresh);
  });
});

describe.skipIf(STOCK === undefined)('ink-frame-wrap-cache', () => {
  test('every frame wraps to the same rows as stock, on the first pass and the cached ones', () => {
    const { stockWrap, patchedWrap } = wrappers();
    for (let pass = 0; pass < 3; pass += 1) {
      for (const width of [10, 40, 10, 17]) {
        for (const rows of [1, 5, 24, 100]) {
          for (const frame of FRAMES) {
            expect(patchedWrap.wrapper(frame, width, rows)).toEqual(
              stockWrap.wrapper(frame, width, rows),
            );
          }
        }
      }
    }
  });

  test('an unchanged line is wrapped once', () => {
    const { patchedWrap } = wrappers();
    const frame = 'first line\nsecond line\nthird line';
    patchedWrap.wrapper(frame, 40, 10);
    const afterFirst = patchedWrap.calls();
    expect(afterFirst).toBe(3);
    patchedWrap.wrapper(frame, 40, 10);
    patchedWrap.wrapper(`${frame}\nfourth line`, 40, 10);
    expect(patchedWrap.calls()).toBe(afterFirst + 1);
  });

  test('the cache stays bounded and still answers like stock past its limit', () => {
    const { stockWrap, patchedWrap } = wrappers();
    const many = Array.from(
      { length: WRAP_CACHE_ENTRIES * 2 + 10 },
      (_row, index) => `line ${index}`,
    );
    const frame = many.join('\n');
    const rows = many.length + 5;
    expect(patchedWrap.wrapper(frame, 40, rows)).toEqual(stockWrap.wrapper(frame, 40, rows));
    expect(patchedWrap.wrapper.$ODwraps?.size).toBeLessThanOrEqual(WRAP_CACHE_ENTRIES);
    expect(patchedWrap.wrapper(frame, 40, rows)).toEqual(stockWrap.wrapper(frame, 40, rows));
  });
});
