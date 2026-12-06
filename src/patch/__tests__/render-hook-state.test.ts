import { describe, expect, test } from 'bun:test';

import { MESSAGES_HOOK, STATE_HOOK } from '../render-profile-patches.ts';
import type { Fiber } from './render-fibers.test-support.ts';
import { root } from './render-fibers.test-support.ts';
import type { Explain, HookState } from './render-walker.test-support.ts';
import { newWalker, updated } from './render-walker.test-support.ts';

type Snapshot = number | string | readonly object[] | null;

interface StoreQueue {
  value: null;
  getSnapshot: () => Snapshot;
}

function hooks(...states: readonly HookState[]): HookState | null {
  let next: HookState | null = null;
  for (const state of states.toReversed()) {
    next = { ...state, next };
  }
  return next;
}

function storeReading(snapshot: () => Snapshot): StoreQueue {
  return { value: null, getSnapshot: snapshot };
}

function rootWith(previous: HookState | null, next: HookState | null): Fiber {
  return updated('Root', { memoizedState: previous }, { memoizedState: next });
}

describe('which state hooks changed', () => {
  const queue = { pending: null };
  const memo = { memoizedState: [1], queue: null };

  test('a state render names each changed hook by its place in the hook list', () => {
    const read = storeReading(() => 1);
    const walked = newWalker()(
      root([
        rootWith(
          hooks(memo, { memoizedState: { open: false }, queue }, { memoizedState: 1, queue: read }),
          hooks(memo, { memoizedState: { open: true }, queue }, { memoizedState: 2, queue: read }),
        ),
      ]),
    );
    expect(walked.renders).toEqual([[1, 0, 'state', [], [1, 2]]]);
  });

  test('a hook holding a message snapshot carries what changed it and is described as the message snapshot', () => {
    const before = [{ id: 'a' }];
    const after = [{ id: 'a' }];
    const read = storeReading(() => after);
    const explain: Explain = (previous, next) =>
      previous === before && next === after ? ['metadata_updated', 1] : undefined;
    const walked = newWalker(explain)(
      root([
        rootWith(
          hooks({ memoizedState: 1, queue }, { memoizedState: before, queue: read }),
          hooks({ memoizedState: 2, queue }, { memoizedState: after, queue: read }),
        ),
      ]),
    );
    expect(walked.renders).toEqual([[1, 0, 'state', [], [0, 1], ['metadata_updated', 1]]]);
    expect(walked.hookTypes.map(([, index, kind]) => [index, kind])).toEqual([
      [0, STATE_HOOK],
      [1, MESSAGES_HOOK],
    ]);
  });
});
