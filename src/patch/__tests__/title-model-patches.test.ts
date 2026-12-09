import { describe, expect, test } from 'bun:test';

import { titleModelPatches } from '../title-model-patches.ts';
import { patchNamed, payloadFunction, strayNames } from './payload.test-support.ts';

const PATCH = patchNamed(titleModelPatches, 'session-title-model-setting');

test('every name of three characters or fewer in the payload is captured by the anchors or owned', () => {
  expect(strayNames(PATCH)).toEqual([]);
});

interface World {
  setting?: string | undefined;
  customIds: string[];
  blockedIds?: string[];
  builtInAllowed: string[];
  sessionModel?: string | undefined;
}

const SESSION_MODEL = 'custom:proxy:opus';
const STOCK_FALLBACK = 'claude-haiku-4-5-20251001';

function titleModelsIn(world: World): string {
  const settings = {
    settings: { general: { sessionTitleModel: world.setting } },
    getCustomModels: () => world.customIds.map((id) => ({ id })),
    validateModelAccess: (id: string) => ({ allowed: !(world.blockedIds ?? []).includes(id) }),
  };
  const builtInAllowed = (id: string) => world.builtInAllowed.includes(id);
  const stockPick = () =>
    world.sessionModel === undefined
      ? { modelId: 'gpt-6-sol' }
      : { modelId: world.sessionModel, customModel: { id: world.sessionModel } };
  const stockModels = (pick: ReturnType<typeof stockPick>) =>
    pick.customModel === undefined
      ? {
          modelIds: [STOCK_FALLBACK, 'gpt-6-sol'].filter((id) => builtInAllowed(id)),
          usesPolicyDefault: false,
        }
      : { modelIds: [pick.modelId], usesPolicyDefault: false };
  return payloadFunction<
    [typeof builtInAllowed, () => typeof settings, typeof stockPick, typeof stockModels],
    string
  >(['xl', 'y', 'my', 'bze'], `${PATCH.replace}($ODid)=>$ODid);return v.modelIds.join(",")`)(
    builtInAllowed,
    () => settings,
    stockPick,
    stockModels,
  );
}

function titleModelIn(world: World): string {
  const [first] = titleModelsIn(world).split(',');
  if (first === undefined) {
    throw new Error('the title generator tried no model');
  }
  return first;
}

const CUSTOM_LUNA = 'custom:proxy:luna';
const CUSTOM_SOL = 'custom:proxy:sol';
const OPEN: World = {
  customIds: [CUSTOM_LUNA, CUSTOM_SOL],
  builtInAllowed: ['gpt-6-luna', 'gpt-6-sol', STOCK_FALLBACK],
  sessionModel: SESSION_MODEL,
};

describe('the title model setting', () => {
  test('names a custom model that policy allows', () => {
    expect(titleModelIn({ ...OPEN, setting: CUSTOM_SOL })).toBe(CUSTOM_SOL);
  });

  test('defaults to the built-in gpt-6-luna when unset', () => {
    expect(titleModelIn({ ...OPEN, setting: undefined })).toBe('gpt-6-luna');
  });

  test('falls back to stock when the custom model is blocked', () => {
    expect(titleModelIn({ ...OPEN, setting: CUSTOM_SOL, blockedIds: [CUSTOM_SOL] })).toBe(
      SESSION_MODEL,
    );
  });

  test('falls back to stock when the built-in model is blocked', () => {
    expect(titleModelIn({ ...OPEN, setting: 'gpt-6-sol', builtInAllowed: [STOCK_FALLBACK] })).toBe(
      SESSION_MODEL,
    );
  });

  test('falls back to stock when it names no model Droid knows', () => {
    expect(titleModelIn({ ...OPEN, setting: 'custom:proxy:gone' })).toBe(SESSION_MODEL);
  });
});
