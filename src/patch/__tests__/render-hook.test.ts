import { describe, expect, test } from 'bun:test';

import type { Fiber } from './render-fibers.test-support.ts';
import {
  fiber,
  FUNCTION,
  HOST,
  named,
  PERFORMED_WORK,
  root,
  withChildren,
} from './render-fibers.test-support.ts';
import type { HookState } from './render-walker.test-support.ts';
import { newWalker, updated } from './render-walker.test-support.ts';

type Row = [string, number, string, (readonly string[])?];

function walk(current: Fiber): Row[] {
  const walked = newWalker()(current);
  const names = new Map(walked.types.map(([id, name]) => [id, name]));
  return walked.renders.map(([id, selfMs, reason, keys]): Row => {
    const name = names.get(id) ?? 'undescribed';
    return keys === undefined || keys.length === 0
      ? [name, selfMs, reason]
      : [name, selfMs, reason, keys];
  });
}

function Real(): number {
  return 1;
}

function hook(state: HookState): HookState {
  return { next: null, ...state };
}

describe('the render walk', () => {
  test('a first commit records every component as a mount, with its own time', () => {
    const leaf = fiber(FUNCTION, named('Leaf'), { actualDuration: 2 });
    const box = withChildren(fiber(HOST, 'ink-box', { actualDuration: 3 }), [leaf]);
    const app = withChildren(fiber(FUNCTION, named('App'), { actualDuration: 10 }), [box]);

    expect(walk(root([app]))).toEqual([
      ['App', 7, 'mount'],
      ['Leaf', 2, 'mount'],
    ]);
  });

  test('changed props name the keys that changed', () => {
    const next = updated(
      'Row',
      { memoizedProps: { text: 'a', width: 3, gone: 1 } },
      { memoizedProps: { text: 'b', width: 3, fresh: 2 } },
    );
    expect(walk(root([next]))).toEqual([['Row', 0, 'props', ['text', 'gone', 'fresh']]]);
  });

  test('a changed useState or useSyncExternalStore hook is state, a changed useMemo is not', () => {
    const queue = { pending: null };
    const store = { value: 1, getSnapshot: () => 1 };
    const stateful = updated(
      'Input',
      {
        memoizedState: hook({
          memoizedState: [1],
          queue: null,
          next: hook({ memoizedState: 'a', queue }),
        }),
      },
      {
        memoizedState: hook({
          memoizedState: [2],
          queue: null,
          next: hook({ memoizedState: 'ab', queue }),
        }),
      },
    );
    const external = updated(
      'Footer',
      { memoizedState: hook({ memoizedState: 1, queue: store }) },
      { memoizedState: hook({ memoizedState: 2, queue: store }) },
    );
    const memoOnly = updated(
      'Label',
      { memoizedState: hook({ memoizedState: [1], queue: null }) },
      { memoizedState: hook({ memoizedState: [2], queue: null }) },
    );

    expect(walk(root([stateful, external, memoOnly]))).toEqual([
      ['Input', 0, 'state'],
      ['Footer', 0, 'state'],
      ['Label', 0, 'parent'],
    ]);
  });

  test('a changed context value is context, and props and state come with it when they changed too', () => {
    const theme = {};
    const next = updated(
      'Themed',
      {
        memoizedProps: { a: 1 },
        memoizedState: hook({ memoizedState: 1, queue: { pending: null } }),
        dependencies: { firstContext: { context: theme, memoizedValue: 'dark', next: null } },
      },
      {
        memoizedProps: { a: 2 },
        memoizedState: hook({ memoizedState: 2, queue: { pending: null } }),
        dependencies: { firstContext: { context: theme, memoizedValue: 'light', next: null } },
      },
    );
    expect(walk(root([next]))).toEqual([['Themed', 0, 'props+state+context', ['a']]]);
  });

  test('a subtree React skipped keeps its old children, and their stale flags are not read', () => {
    const stale = fiber(FUNCTION, named('Stale'), {
      flags: PERFORMED_WORK,
      alternate: fiber(FUNCTION, named('Stale')),
    });
    const before = withChildren(fiber(FUNCTION, named('Parent')), [stale]);
    const after = fiber(FUNCTION, named('Parent'), { alternate: before, child: stale });
    expect(walk(root([after]))).toEqual([]);
  });
});

describe('component identity', () => {
  test('a type keeps its id across commits and is described only the first time', () => {
    const walker = newWalker();
    const first = walker(root([fiber(FUNCTION, Real)]));
    const before = fiber(FUNCTION, Real);
    const second = walker(
      root([fiber(FUNCTION, Real, { alternate: before, flags: PERFORMED_WORK })]),
    );

    expect(first.types).toEqual([[1, 'Real', Function.prototype.toString.call(Real)]]);
    expect(first.renders).toEqual([[1, 0, 'mount']]);
    expect(second.types).toEqual([]);
    expect(second.renders).toEqual([[1, 0, 'parent']]);
  });
});
