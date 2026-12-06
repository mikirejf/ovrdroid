import { describe, expect, test } from 'bun:test';

import {
  OPUS,
  SONNET,
  splitAsStockValidates,
  splitOf,
} from './subagent-model-harness.test-support.ts';
import type { Subagent } from './subagent-model-pick-harness.test-support.ts';
import {
  inputsOf,
  pick,
  PARENT,
  resolve,
  STOCK_MARK,
  stockOf,
} from './subagent-model-pick-harness.test-support.ts';

const UNAVAILABLE: Subagent = {
  name: 'retired',
  custom: true,
  declaredModel: 'custom:retired:model',
  effort: 'high',
};

describe('a droid that declares a model fixes it, even when the model is not configured', () => {
  test('a bare launch takes the stock path, which falls back to the parent model', () => {
    const inputs = { ...inputsOf(UNAVAILABLE), stock: () => STOCK_MARK };
    expect(pick(splitOf({}), inputs)).toBe(STOCK_MARK);
    expect(resolve(splitOf({}), UNAVAILABLE)).toEqual(stockOf(UNAVAILABLE)());
    expect(resolve(splitOf({}), UNAVAILABLE)).toEqual(PARENT);
  });

  test('a droid whose declared model resolves is refused the same way', () => {
    const droid: Subagent = { name: 'coder', custom: true, fixedModel: SONNET };
    expect(() => resolve(splitOf({ model: OPUS }), droid)).toThrow(
      `coder is fixed to ${SONNET} and takes no launch model or effort. To run on ${OPUS} instead, launch worker with model ${OPUS}.`,
    );
  });

  test('a droid that declares nothing, or inherit, takes a launch model and effort', () => {
    const droid: Subagent = { name: 'open', custom: true };
    expect(resolve(splitOf({ model: OPUS, effort: 'high' }), droid)).toMatchObject({
      modelId: OPUS,
      reasoningEffort: 'high',
    });
  });
});

describe('an explicit model id is not empty', () => {
  const VALID_IDS = 'Valid model ids: inherit, ';

  test.each([
    ['an empty string', ''],
    ['blanks', '   '],
    ['brackets alone', '[effort=inherit]'],
    ['brackets with blanks around them', '  [effort=high]  '],
    ['an empty id before brackets', ' [effort=low]'],
  ])('%s is refused with the valid ids listed', (_label, model) => {
    expect(() => splitAsStockValidates({ model })).toThrow(VALID_IDS);
  });
});
