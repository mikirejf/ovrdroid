import { describe, expect, test } from 'bun:test';

import { describeDrift } from '../../binary/apply.ts';
import { heapPatches } from '../heap-patches.ts';
import { lagPatches } from '../lag-patches.ts';
import { applies, rebaseAll } from '../rebase.ts';
import { scopeDiagPatches } from '../scope-diag-patches.ts';
import { timerPatches } from '../timer-patches.ts';
import { watchPatches } from '../watch-patches.ts';
import { describeStrayNames } from './payload.test-support.ts';
import { stockDroid } from './stock-scanner.test-support.ts';

const SETS = [
  ['heap', heapPatches],
  ['lag', lagPatches],
  ['timers', timerPatches],
  ['scope', scopeDiagPatches],
  ['watch', watchPatches],
] as const;

for (const [, list] of SETS) {
  describeStrayNames(list);
}

const rebases = rebaseAll(
  SETS.flatMap(([, list]) => list),
  (stockDroid ?? []).map((module) => module.text),
);

describe.skipIf(stockDroid === undefined)('the probe sets find their place in stock Droid', () => {
  test.each(rebases.map((rebase) => [rebase.name, rebase] as const))(
    '%s applies once',
    (_name, rebase) => {
      expect(applies(rebase) ? [] : [describeDrift(rebase)]).toEqual([]);
      expect(rebase.matches).toBe(1);
    },
  );
});
