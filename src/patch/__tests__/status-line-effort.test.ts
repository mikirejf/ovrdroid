import { describe, expect, test } from 'bun:test';

import { modelSelectPatches } from '../model-select-patches.ts';
import { patchNamed, payloadFunction } from './payload.test-support.ts';

const SHOWN = patchNamed(modelSelectPatches, 'status-line-effort-follows-label');
const KEY = patchNamed(modelSelectPatches, 'status-line-key-uses-shown-effort');
const CONTEXT = patchNamed(modelSelectPatches, 'status-line-context-uses-shown-effort');

interface Controller {
  getDisplayModel: () => string;
  getReasoningEffort: () => string;
}

const CONTROLLER: Controller = {
  getDisplayModel: () => 'model',
  getReasoningEffort: () => 'controller',
};

interface ShownBindings {
  storeEffort: string | null;
  model?: string;
  remote?: boolean;
}

const ROUTER = 'router-model';

const SHOWN_PAYLOAD = payloadFunction<[ShownBindings, Controller], string | null>(
  ['$bindings', '$controller'],
  'let{storeEffort:Mr,model:H6="model",remote:jo=!1}=$bindings,f9={},' +
    'UXe=($m,$e)=>$e===null?null:"clamped-"+$e,' +
    `rt=($m)=>$m==="${ROUTER}",_=()=>$controller;` +
    `let ${SHOWN.replace.slice(0, -1)};return QC`,
);
describe('the effort a local session hands the status line', () => {
  test('is the store effort the label shows, clamped the same way', () => {
    expect(SHOWN_PAYLOAD({ storeEffort: 'high' }, CONTROLLER)).toBe('clamped-high');
  });

  test('is the controller effort while the store has none', () => {
    expect(SHOWN_PAYLOAD({ storeEffort: null }, CONTROLLER)).toBe('controller');
  });

  test('is the controller effort for a Router model, which the label shows as the routed one', () => {
    expect(SHOWN_PAYLOAD({ storeEffort: 'high', model: ROUTER }, CONTROLLER)).toBe('controller');
  });

  test('is the store effort as it is while the session has no model yet', () => {
    expect(SHOWN_PAYLOAD({ storeEffort: 'high', model: '' }, CONTROLLER)).toBe('high');
  });

  test('is what stock hands a remote session, whatever the model', () => {
    expect(SHOWN_PAYLOAD({ storeEffort: 'high', model: ROUTER, remote: true }, CONTROLLER)).toBe(
      'clamped-high',
    );
    expect(SHOWN_PAYLOAD({ storeEffort: null, remote: true }, CONTROLLER)).toBeNull();
  });
});

interface Snapshot {
  reasoningEffort?: string;
  lastTokenUsage: null;
}

const KEY_PAYLOAD = payloadFunction<[Snapshot, Controller], string>(
  ['t', 'n'],
  `let Ql=()=>!1,i="/";return{${KEY.replace}}.reasoningEffort`,
);

const CONTEXT_PAYLOAD = payloadFunction<[Snapshot, Controller], string>(
  ['t', '$controller'],
  'let _=()=>$controller,y=()=>({});' +
    `${CONTEXT.replace.replace('buildContext(t){', '').slice(0, -1)};return u`,
);

describe('the status line command input and cache key', () => {
  test.each([
    ['the effort the footer shows', { reasoningEffort: 'high', lastTokenUsage: null }, 'high'],
    ['the controller effort when the footer gives none', { lastTokenUsage: null }, 'controller'],
    [
      'the controller effort when the footer gives an empty one',
      { reasoningEffort: '', lastTokenUsage: null },
      'controller',
    ],
  ] as const)('carry %s', (_name, snapshot, expected) => {
    expect(KEY_PAYLOAD(snapshot, CONTROLLER)).toBe(expected);
    expect(CONTEXT_PAYLOAD(snapshot, CONTROLLER)).toBe(expected);
  });
});
