import { describe, expect, test } from 'bun:test';

import { HAIKU, OPUS, SONNET, splitOf } from './subagent-model-harness.test-support.ts';
import {
  CODER_MEDIUM,
  HIGH_ONLY,
  inputsOf,
  pick,
  PLAIN_INHERIT,
  POTETO,
  resolve,
  STOCK_MARK,
  stockOf,
  WORKER,
} from './subagent-model-pick-harness.test-support.ts';
import type { Subagent } from './subagent-model-pick-harness.test-support.ts';

describe('an inherit droid picks its model in the spec order', () => {
  test('a launch model beats the parent model and is the tool model', () => {
    expect(resolve(splitOf({ model: OPUS }), POTETO)).toMatchObject({
      modelId: OPUS,
      $ODtoolModel: OPUS,
    });
  });
});

describe('an inherit droid picks its effort in the spec order', () => {
  test('a launch effort beats the droid reasoningEffort', () => {
    expect(resolve(splitOf({ model: `${OPUS}[effort=max]` }), POTETO)).toMatchObject({
      modelId: OPUS,
      reasoningEffort: 'max',
    });
    expect(resolve(splitOf({ effort: 'max' }), POTETO)).toMatchObject({
      modelId: HAIKU,
      reasoningEffort: 'max',
    });
  });

  test('without a launch effort the droid reasoningEffort applies, also on a launch model', () => {
    expect(resolve(splitOf({ model: OPUS }), POTETO)).toMatchObject({
      modelId: OPUS,
      reasoningEffort: 'high',
    });
    expect(resolve(splitOf({ model: 'inherit' }), POTETO)).toMatchObject({
      modelId: HAIKU,
      reasoningEffort: 'high',
    });
  });

  test('with no effort anywhere, the parent effort applies only to the parent model', () => {
    const droid: Subagent = { ...PLAIN_INHERIT };
    expect(resolve(splitOf({ model: 'inherit' }), droid)).toMatchObject({
      modelId: HAIKU,
      reasoningEffort: 'medium',
    });
    expect(resolve(splitOf({ model: OPUS }), droid)).toMatchObject({
      modelId: OPUS,
      reasoningEffort: undefined,
    });
  });

  test('the effort is fitted to what the final model supports', () => {
    expect(resolve({ model: HIGH_ONLY, effort: 'max' }, POTETO)).toMatchObject({
      modelId: HIGH_ONLY,
      reasoningEffort: 'high',
    });
    const inputs = { ...inputsOf({ ...POTETO, effort: 'max' }), clamp: () => 'high' };
    expect(pick(splitOf({ model: 'inherit' }), inputs)).toMatchObject({
      modelId: HAIKU,
      reasoningEffort: 'high',
    });
  });
});

describe('a custom droid refuses a tier', () => {
  test.each([
    ['a fixed-model droid', CODER_MEDIUM],
    ['an inherit droid', PLAIN_INHERIT],
    ['an inherit droid with an effort', POTETO],
  ] as const)('%s, and the error names it', (_label, droid) => {
    expect(() => resolve(splitOf({ complexity: 'heavy' }), droid)).toThrow(
      `${droid.name} is a custom agent, so it cannot take a tier. Launch it without complexity`,
    );
  });
});

describe('a fixed-model droid takes nothing from the launch', () => {
  const OWN = `coder-medium is fixed to ${SONNET} at high effort`;
  const REFUSED = `${OWN} and takes no launch model or effort.`;
  const BARE = 'To run coder-medium as it is, launch it without model and effort';

  test.each([
    [
      'another launch model',
      { model: OPUS },
      `To run on ${OPUS} instead, launch worker with model ${OPUS}.`,
    ],
    [
      'inherit',
      { model: 'inherit' },
      "To run on this session's model instead, launch worker with model inherit.",
    ],
    [
      'another launch effort',
      { effort: 'xhigh' },
      `To run on ${SONNET} at xhigh effort instead, launch worker with model ${SONNET} and effort xhigh.`,
    ],
    [
      'another model and effort in the brackets',
      { model: `${OPUS}[effort=low]` },
      `To run on ${OPUS} at low effort instead, launch worker with model ${OPUS} and effort low.`,
    ],
    [
      'its own model at another effort',
      { model: SONNET, effort: 'low' },
      `To run on ${SONNET} at low effort instead, launch worker with model ${SONNET} and effort low.`,
    ],
  ])('%s is refused, and the error gives the worker launch that runs it', (_label, fields, way) => {
    expect(() => resolve(splitOf(fields), CODER_MEDIUM)).toThrow(
      new Error(`${REFUSED} ${way} ${BARE}`),
    );
  });
});

function lowParent() {
  return { modelId: HAIKU, reasoningEffort: 'low' };
}

describe('a bare launch resolves exactly as stock does, unless an inherit droid sets an effort', () => {
  test.each([
    ['a fixed-model droid', CODER_MEDIUM],
    [
      'a fixed-model droid without a reasoningEffort',
      { name: 'fixed', custom: true, fixedModel: SONNET },
    ],
    ['an inherit droid without a reasoningEffort', PLAIN_INHERIT],
    ['a built-in', WORKER],
  ] as const)('%s takes the stock path', (_label, subagent) => {
    const inputs = { ...inputsOf(subagent), stock: () => STOCK_MARK };
    expect(pick(splitOf({}), inputs)).toBe(STOCK_MARK);
    expect(resolve(splitOf({}), subagent)).toEqual(stockOf(subagent)());
  });

  test('a bare launch of an inherit droid runs the parent model at its reasoningEffort', () => {
    expect(pick(splitOf({}), { ...inputsOf(POTETO), parent: lowParent })).toEqual({
      modelId: HAIKU,
      reasoningEffort: 'high',
      complexity: undefined,
    });
  });
});

describe('the model that picks the tools is the launch model', () => {
  test('a launch model is the tool model, for every kind of agent', () => {
    expect(resolve(splitOf({ model: OPUS }), POTETO).$ODtoolModel).toBe(OPUS);
    expect(resolve(splitOf({ model: OPUS }), WORKER).$ODtoolModel).toBe(OPUS);
    expect(resolve(splitOf({ model: OPUS }), PLAIN_INHERIT).$ODtoolModel).toBe(OPUS);
  });

  test.each([
    ['a fixed-model droid launched bare', CODER_MEDIUM, {}],
    ['an inherit droid launched bare', POTETO, {}],
    ['an inherit droid given inherit', POTETO, { model: 'inherit' }],
    ['an inherit droid given only an effort', POTETO, { effort: 'low' }],
    ['a built-in launched bare', WORKER, {}],
  ] as const)('%s leaves the tool model to the droid file', (_label, subagent, fields) => {
    expect(resolve(splitOf(fields), subagent).$ODtoolModel).toBeUndefined();
  });
});

describe('a built-in keeps the stock tier and takes a launch model and a launch effort', () => {
  test('a launch model wins and the tier still sets the effort the stock way', () => {
    expect(resolve(splitOf({ model: OPUS, complexity: 'light' }), WORKER)).toEqual({
      modelId: OPUS,
      reasoningEffort: 'off',
      complexity: 'light',
      $ODtoolModel: OPUS,
    });
  });
});
