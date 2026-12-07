import { describe, expect, test } from 'bun:test';

import { modelSelectPatches } from '../model-select-patches.ts';
import { describeStrayNames, patchNamed, payloadFunction } from './payload.test-support.ts';

describeStrayNames(modelSelectPatches);

const EFFORT = patchNamed(modelSelectPatches, 'display-effort-follows-default');
const PICKER = patchNamed(modelSelectPatches, 'model-picker-search-selects-top-match');

interface Settings {
  model?: string;
  reasoningEffort?: string;
}

interface Configured {
  model: string;
  effort: string | undefined;
}

interface Calls {
  clamped: (string | undefined)[];
  configuredAsked: number;
}

interface Display {
  calls: Calls;
  effort: string | undefined;
}

type Clamp = (model: string, effort: string | undefined) => string | undefined;
type Config = () => {
  getModel: () => string;
  getConfiguredReasoningEffort: () => string | undefined;
};
interface DisplayMethods {
  getDisplayReasoningEffort: () => string | undefined;
}

const EFFORT_METHODS = payloadFunction<[Clamp, Config], DisplayMethods>(
  ['oh', 'C'],
  `return{getDisplayModel(){return this.sessionSettings.model??C().getModel()},${EFFORT.replace}}`,
);

function displayEffort(settings: Settings, configured: Configured): Display {
  const calls: Calls = { clamped: [], configuredAsked: 0 };
  const methods = EFFORT_METHODS(
    (_model, effort) => {
      calls.clamped.push(effort);
      return effort === undefined ? 'model-default' : `clamped-${effort}`;
    },
    () => ({
      getModel: () => configured.model,
      getConfiguredReasoningEffort: () => {
        calls.configuredAsked += 1;
        return configured.effort;
      },
    }),
  );
  const target = { sessionSettings: settings, ...methods };
  return { calls, effort: target.getDisplayReasoningEffort() };
}

describe('the effort shown before a session exists', () => {
  test('follows the configured default effort, clamped for the configured model', () => {
    const shown = displayEffort({}, { model: 'configured-model', effort: 'medium' });
    expect(shown.effort).toBe('clamped-medium');
    expect(shown.calls.clamped).toEqual(['medium']);
  });

  test('is the model default when no default effort is configured', () => {
    const shown = displayEffort({}, { model: 'configured-model', effort: undefined });
    expect(shown.effort).toBe('model-default');
    expect(shown.calls.clamped).toEqual([undefined]);
  });

  test('stays the model default when the session has a model but no effort', () => {
    const shown = displayEffort({ model: 'session-model' }, { model: 'm', effort: 'medium' });
    expect(shown.effort).toBe('model-default');
    expect(shown.calls.clamped).toEqual([undefined]);
    expect(shown.calls.configuredAsked).toBe(0);
  });

  test('is the effort the session has, without asking the clamp', () => {
    const shown = displayEffort(
      { model: 'session-model', reasoningEffort: 'high' },
      { model: 'm', effort: 'medium' },
    );
    expect(shown.effort).toBe('high');
    expect(shown.calls.clamped).toEqual([]);
    expect(shown.calls.configuredAsked).toBe(0);
  });
});

const ANCHOR_TAIL = `s1.some((J1)=>J1.id===J2)?\`option:\${J2}\`:\`model:\${J2}\``;

interface Picker {
  filter: string;
  epoch: string;
  specClearRow: boolean;
  clearSpecModel: boolean;
  fusion: boolean;
  current: string | null;
  options: { id: string }[];
}

const BINDINGS =
  'let{filter:u2,epoch:V1,specClearRow:X,clearSpecModel:q,fusion:T2,current:J2,options:s1}=$picker;';

function anchorOf(source: string, picker: Picker): string | null {
  const anchor = payloadFunction<[Picker], string | null>(
    ['$picker'],
    `${BINDINGS}return{${source}${ANCHOR_TAIL}}.anchorKey`,
  );
  return anchor(picker);
}

const BRANCHES: readonly [string, Picker, string | null][] = [
  [
    'spec mode with a clear row',
    {
      filter: '',
      epoch: 'spec',
      specClearRow: true,
      clearSpecModel: true,
      fusion: false,
      current: 'current',
      options: [],
    },
    'clear-spec-model',
  ],
  [
    'fusion',
    {
      filter: '',
      epoch: 'main',
      specClearRow: false,
      clearSpecModel: false,
      fusion: true,
      current: 'current',
      options: [],
    },
    'fusion',
  ],
  [
    'the current model is a model row',
    {
      filter: '',
      epoch: 'main',
      specClearRow: false,
      clearSpecModel: false,
      fusion: false,
      current: 'current',
      options: [],
    },
    'model:current',
  ],
  [
    'the current model is an option row',
    {
      filter: '',
      epoch: 'main',
      specClearRow: false,
      clearSpecModel: false,
      fusion: false,
      current: 'current',
      options: [{ id: 'current' }],
    },
    'option:current',
  ],
  [
    'no current model',
    {
      filter: '',
      epoch: 'main',
      specClearRow: false,
      clearSpecModel: false,
      fusion: false,
      current: null,
      options: [],
    },
    null,
  ],
];

describe('the model picker anchor with a filter typed', () => {
  test.each(BRANCHES)('%s: anchors nothing, so Enter takes the top match', (_name, picker) => {
    expect(anchorOf(PICKER.replace, { ...picker, filter: 'Chat 1' })).toBeNull();
  });
});

describe('the model picker anchor with only spaces typed', () => {
  test.each(BRANCHES)(
    '%s: is what stock computes, as the list stays unfiltered',
    (_name, picker, expected) => {
      expect(anchorOf(PICKER.replace, { ...picker, filter: '  ' })).toBe(expected);
    },
  );
});

describe('the model picker anchor with an empty filter', () => {
  test.each(BRANCHES)('%s: is what stock computes', (_name, picker, expected) => {
    expect(anchorOf(PICKER.find, picker)).toBe(expected);
    expect(anchorOf(PICKER.replace, picker)).toBe(expected);
  });
});
