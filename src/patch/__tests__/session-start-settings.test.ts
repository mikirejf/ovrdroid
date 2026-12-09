import { describe, expect, test } from 'bun:test';

import { modelSelectPatches } from '../model-select-patches.ts';
import { patchNamed, payloadFunction } from './payload.test-support.ts';

const HELD = patchNamed(modelSelectPatches, 'settings-held-while-session-starts');
const INIT = patchNamed(modelSelectPatches, 'session-init-keeps-pending-settings');

type SettingsPatch = Record<string, string>;

interface Store {
  writes: SettingsPatch[];
}

interface Manager {
  calls: string[];
  getStore: () => Store;
  beginLocalSettingsUpdate: (id: string, patch: SettingsPatch) => void;
  settleLocalSettingsUpdate: (id: string, applied: boolean) => void;
}

interface HeldBindings {
  sessionId: string;
  managers: { getSessionManager: (id: string) => Manager | undefined };
  write: (store: Store, patch: SettingsPatch) => void;
  patch: SettingsPatch;
  pending: string | null;
  creating: { current: Promise<string> | null };
}

const HELD_PAYLOAD = payloadFunction<[HeldBindings], boolean | 'sent'>(
  ['$bindings'],
  'let{sessionId:Q2,managers:ct,write:iBe,patch:S2,pending:at,creating:Ze}=$bindings;' +
    `${HELD.replace}if(!at||Ze.current)return!0;return"sent"`,
);

function changeEffort(creation: Promise<string> | null): Manager {
  const calls: string[] = [];
  const store: Store = { writes: [] };
  const manager: Manager = {
    calls,
    getStore: () => store,
    beginLocalSettingsUpdate: (_id, patch) => {
      calls.push(`begin ${JSON.stringify(patch)}`);
    },
    settleLocalSettingsUpdate: (_id, applied) => {
      calls.push(`settle ${String(applied)}`);
    },
  };
  HELD_PAYLOAD({
    sessionId: 'session-1',
    managers: { getSessionManager: (id) => (id === 'session-1' ? manager : undefined) },
    write: (target, patch) => {
      target.writes.push(patch);
      calls.push(`write ${JSON.stringify(patch)}`);
    },
    patch: { reasoningEffort: 'high' },
    pending: null,
    creating: { current: creation },
  });
  return manager;
}

const BEGIN = 'begin {"reasoningEffort":"high"}';
const WRITE = 'write {"reasoningEffort":"high"}';

describe('an effort change while the session is being created', () => {
  test('is held as a pending local update, so the daemon reply cannot paint the old effort', () => {
    const { promise } = Promise.withResolvers<string>();
    expect(changeEffort(promise).calls).toEqual([WRITE, BEGIN]);
  });

  test('is released once creation ends, leaving the value to the settings creation sent', async () => {
    const creation = Promise.resolve('session-1');
    const manager = changeEffort(creation);
    await creation;
    expect(manager.calls).toEqual([WRITE, BEGIN, 'settle false']);
  });

  test('is released when creation fails too', async () => {
    const { promise, reject } = Promise.withResolvers<string>();
    const manager = changeEffort(promise);
    reject(new Error('refused'));
    await promise.catch(() => null);
    expect(manager.calls).toEqual([WRITE, BEGIN, 'settle false']);
  });

  test('is not held when no creation is under way, as the next creation sends it', () => {
    expect(changeEffort(null).calls).toEqual([WRITE]);
  });
});

interface Reply {
  sessionId: string;
  settings: SettingsPatch;
}

interface InitBindings {
  reply: Reply;
  manager: { getStore: () => Store; reconcileDaemonSettings: (reply: Reply) => SettingsPatch };
}

const INIT_PAYLOAD = payloadFunction<[InitBindings], SettingsPatch | null>(
  ['$bindings'],
  `let{reply:n,manager:r}=$bindings,ut=()=>null;if(${INIT.replace}return l}return null`,
);

test('a session created with an old effort installs the effort a pending update holds', () => {
  const installed = INIT_PAYLOAD({
    reply: { sessionId: 'session-1', settings: { reasoningEffort: 'medium' } },
    manager: {
      getStore: () => ({ writes: [] }),
      reconcileDaemonSettings: (reply) => ({ ...reply.settings, reasoningEffort: 'high' }),
    },
  });
  expect(installed).toEqual({ reasoningEffort: 'high' });
});
