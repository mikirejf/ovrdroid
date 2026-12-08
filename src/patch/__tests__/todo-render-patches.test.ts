import { describe, expect, test } from 'bun:test';

import { todoRenderPatches } from '../todo-render-patches.ts';
import { patchNamed, payloadFunction, strayNames } from './payload.test-support.ts';

describe('every name of three characters or fewer in a payload is captured or owned', () => {
  test.each(todoRenderPatches.map((patch) => [patch.name, patch] as const))(
    '%s',
    (_name, patch) => {
      expect(strayNames(patch)).toEqual([]);
    },
  );
});

type Panel = () => null;

describe('todo-panel-memo', () => {
  const patch = patchNamed(todoRenderPatches, 'todo-panel-memo');

  test('the panel that renders is the memo, and it wraps the original', () => {
    const wrapped: Panel[] = [];
    const memo = (component: Panel) => {
      wrapped.push(component);
      return { memo: component };
    };
    const panel = payloadFunction<[typeof memo], unknown>(
      ['Qc'],
      `${patch.replace}showHiddenCount:E=!0}){}return zI`,
    )(memo);
    expect(wrapped).toHaveLength(1);
    expect(panel).toEqual({ memo: wrapped[0] });
    expect(wrapped[0]).toBeInstanceOf(Function);
  });
});
