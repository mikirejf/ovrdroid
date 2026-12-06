import { describe, expect, test } from 'bun:test';

import { EFFORTS, MATCH_NAME, PICK_CALL, subagentModelPatches } from '../subagent-model-patches.ts';
import { describeStrayNames, patchNamed, payloadFunction } from './payload.test-support.ts';
import type { DroidFields } from './subagent-model-harness.test-support.ts';
import { BRACKETED, droidErrors, OPUS, splitOf } from './subagent-model-harness.test-support.ts';

describeStrayNames(subagentModelPatches);

describe('the launch model string splits into id and effort', () => {
  test('brackets give the effort', () => {
    expect(splitOf({ model: `${OPUS}[effort=high]` })).toMatchObject({
      model: OPUS,
      effort: 'high',
    });
  });

  test('inherit means the parent model, with or without brackets', () => {
    expect(splitOf({ model: 'inherit' })).toMatchObject({ inherit: true });
    expect(splitOf({ model: 'inherit[effort=medium]' })).toEqual({
      inherit: true,
      complexity: undefined,
      effort: 'medium',
    });
  });

  test('an id that itself holds brackets still resolves, with and without a suffix', () => {
    expect(splitOf({ model: BRACKETED })).toMatchObject({ model: BRACKETED });
    expect(splitOf({ model: `${BRACKETED}[effort=xhigh]` })).toMatchObject({
      model: BRACKETED,
      effort: 'xhigh',
    });
  });

  test('an unknown key is refused, naming the allowed keys', () => {
    expect(() => splitOf({ model: `${OPUS}[colour=red]` })).toThrow(
      'unknown key "colour". Allowed keys: effort',
    );
  });

  test('a tier in the brackets is an unknown key, with or without an effort next to it', () => {
    expect(() => splitOf({ model: `${OPUS}[complexity=heavy]` })).toThrow(
      'unknown key "complexity". Allowed keys: effort',
    );
    expect(() => splitOf({ model: `inherit[effort=low,complexity=light]` })).toThrow(
      'unknown key "complexity"',
    );
  });

  test('an effort set in brackets and in its field is refused', () => {
    expect(() => splitOf({ model: `${OPUS}[effort=max]`, effort: 'low' })).toThrow(
      'effort is set twice',
    );
  });
});

const matchName = payloadFunction<[], (want: string, names: readonly string[]) => string>(
  [],
  `${MATCH_NAME}return $ODname`,
)();

describe('subagent_type matches droid names loosely', () => {
  const names = ['comment-sicko', 'coder-medium', 'worker', 'explorer'];

  test('a space equals a hyphen and case does not matter', () => {
    expect(matchName('Comment Sicko', names)).toBe('comment-sicko');
    expect(matchName('WORKER', names)).toBe('worker');
  });

  test('an exact match wins over a loose one', () => {
    expect(matchName('Foo', ['foo', 'Foo'])).toBe('Foo');
  });
});

interface EffortCheck {
  validateReasoningEffort: (model: string, effort: string) => boolean;
}

const effortCheck = payloadFunction<[], EffortCheck>(
  [],
  `return class{${patchNamed(subagentModelPatches, 'droid-validation-accepts-inherit-effort').replace}return["high"].includes(r)}}`,
)();

describe('a droid file may set reasoningEffort: inherit', () => {
  test('the effort check accepts inherit for any model, and still checks the rest', () => {
    expect(effortCheck.validateReasoningEffort('m', 'inherit')).toBe(true);
    expect(effortCheck.validateReasoningEffort('inherit', 'anything')).toBe(true);
    expect(effortCheck.validateReasoningEffort('m', 'high')).toBe(true);
    expect(effortCheck.validateReasoningEffort('m', 'low')).toBe(false);
  });
});

function errorsOf(metadata: DroidFields): string[] {
  return droidErrors(metadata);
}

function firstErrorOf(metadata: DroidFields): string {
  return errorsOf(metadata).at(0) ?? '';
}

describe('a droid file is checked when it loads', () => {
  test('a leftover complexity key is not read, whatever it holds', () => {
    expect(errorsOf({ complexity: { extreme: { effort: 'off' } } })).toEqual([]);
    expect(errorsOf({ complexity: 'heavy' })).toEqual([]);
  });

  test.each(['poteto-mode', [1], { a: 'b' }])('skills %p is an error', (skills) => {
    expect(firstErrorOf({ skills })).toContain('skills must be a list of skill names');
  });
});

interface ClampRequest {
  modelId: string;
  complexity?: string;
  inherited?: string;
  $ODclamp?: boolean;
}

const STEPS: readonly string[] = EFFORTS.filter((step) => step !== 'inherit');

function clampWith(supported: readonly string[]): (request: ClampRequest) => string | undefined {
  const atOrBelow = (_model: string, effort: string): string | undefined =>
    supported.findLast((step) => STEPS.indexOf(step) <= STEPS.indexOf(effort));
  const listSupported = (model: string, options: { skipDisabled: boolean }): readonly string[] => {
    expect(model).toBe('m');
    expect(options).toEqual({ skipDisabled: false });
    return supported;
  };
  const { replace } = patchNamed(subagentModelPatches, 'effort-clamps-to-model');
  return payloadFunction<
    [typeof atOrBelow, typeof listSupported],
    (request: ClampRequest) => string | undefined
  >(['U6', 'jL'], `return ${replace}return "stock"}`)(atOrBelow, listSupported);
}

interface ClampCase {
  supported: readonly string[];
  inherited: string;
  expected: string;
}

const CLAMP_CASES: readonly (readonly [string, ClampCase])[] = [
  [
    'keeps a supported step',
    { supported: ['low', 'high', 'max'], inherited: 'high', expected: 'high' },
  ],
  [
    'lowers a step to the highest supported one at or below it',
    { supported: ['low', 'high'], inherited: 'max', expected: 'high' },
  ],
  [
    'raises a step below every supported one to the lowest',
    { supported: ['medium', 'high'], inherited: 'minimal', expected: 'medium' },
  ],
  [
    'keeps the request when the model names no step',
    { supported: [], inherited: 'xhigh', expected: 'xhigh' },
  ],
];

describe('the effort clamp', () => {
  test.each(CLAMP_CASES)('%s', (_label, { supported, inherited, expected }) => {
    expect(clampWith(supported)({ modelId: 'm', inherited, $ODclamp: true })).toBe(expected);
  });
});

interface SelectionRequest {
  requestedComplexity?: string;
  ownerFusionActive?: boolean;
}

interface PickInputs {
  stock: (complexity: string) => { modelId: string };
}

function stockSelectionThroughPick(ownerFusionActive: boolean): SelectionRequest[] {
  const requests: SelectionRequest[] = [];
  const resolver = {
    resolveSubagentModelSelection: (request: SelectionRequest) => {
      requests.push(request);
      return { modelId: 'stock-model' };
    },
  };
  const run = payloadFunction<
    [(launch: unknown, inputs: PickInputs) => { modelId: string }, typeof resolver, boolean],
    () => string
  >(
    ['$ODpick', 'Ie', 's'],
    `return()=>{let O,W,j,$ODtoolModel,$ODl={},R={metadata:{name:"worker"}},v={type:"built_in"},F,o,lw;(${PICK_CALL});return O}`,
  );
  const modelId = run((_launch, inputs) => inputs.stock('heavy'), resolver, ownerFusionActive)();
  expect(modelId).toBe('stock-model');
  return requests;
}

describe('the stock model selection the pick falls back to', () => {
  test.each([true, false])('passes on whether fusion is active (%p)', (active) => {
    const requests = stockSelectionThroughPick(active);
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({ requestedComplexity: 'heavy', ownerFusionActive: active });
  });
});
