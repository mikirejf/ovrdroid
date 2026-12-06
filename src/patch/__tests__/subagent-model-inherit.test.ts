import { describe, expect, test } from 'bun:test';

import { HAIKU, SONNET, splitOf } from './subagent-model-harness.test-support.ts';
import type { Selection, Subagent } from './subagent-model-pick-harness.test-support.ts';
import {
  CODER_MEDIUM,
  HIGH_ONLY,
  inputsOf,
  PARENT,
  pick,
  POTETO,
  resolve,
  STOCK_MARK,
  WORKER,
} from './subagent-model-pick-harness.test-support.ts';

const XHIGH_PARENT: Selection = { modelId: HAIKU, reasoningEffort: 'xhigh' };

function resolveUnder(parent: Selection, launch: Parameters<typeof pick>[0], subagent: Subagent) {
  return pick(launch, { ...inputsOf(subagent), parent: () => parent });
}

describe('effort inherit means the parent effort, from every place an effort is set', () => {
  test("a droid's own reasoningEffort: inherit", () => {
    const droid: Subagent = { ...POTETO, effort: 'inherit' };
    expect(resolveUnder(XHIGH_PARENT, splitOf({}), droid)).toMatchObject({
      modelId: HAIKU,
      reasoningEffort: 'xhigh',
    });
  });

  test('a launch inherit beats the droid effort', () => {
    expect(resolveUnder(PARENT, splitOf({ effort: 'inherit' }), POTETO)).toMatchObject({
      reasoningEffort: 'medium',
    });
  });
});

describe('the inherited effort is fitted to the final model', () => {
  test("a droid's own reasoningEffort: inherit on a fixed model", () => {
    const droid: Subagent = { ...CODER_MEDIUM, fixedModel: HIGH_ONLY, effort: 'inherit' };
    expect(resolveUnder(XHIGH_PARENT, splitOf({}), droid)).toMatchObject({
      modelId: HIGH_ONLY,
      reasoningEffort: 'high',
    });
  });
});

describe('a fixed-model droid', () => {
  test('refuses a launch effort of inherit, as it refuses any launch effort', () => {
    const refused = `coder-medium is fixed to ${SONNET} at high effort and takes no launch model or effort. To run on ${SONNET} at this session's effort instead, launch worker with model ${SONNET} and effort inherit.`;
    expect(() => resolve(splitOf({ effort: 'inherit' }), CODER_MEDIUM)).toThrow(refused);
    expect(() => resolve(splitOf({ model: `${SONNET}[effort=inherit]` }), CODER_MEDIUM)).toThrow(
      refused,
    );
  });

  test('with any other reasoningEffort, launched bare, goes through stock unchanged', () => {
    for (const effort of ['high', 'low', undefined]) {
      const droid: Subagent = { name: 'fixed', custom: true, fixedModel: SONNET };
      if (effort !== undefined) {
        droid.effort = effort;
      }
      const inputs = { ...inputsOf(droid), stock: () => STOCK_MARK };
      expect(pick(splitOf({}), inputs)).toBe(STOCK_MARK);
    }
  });
});

describe('a built-in given effort inherit', () => {
  test('runs at the parent effort, without the fixed tier lowering', () => {
    expect(resolve(splitOf({ effort: 'inherit', complexity: 'light' }), WORKER)).toEqual({
      modelId: HAIKU,
      reasoningEffort: 'medium',
      complexity: 'light',
      $ODtoolModel: undefined,
    });
  });
});
