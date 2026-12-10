import { describe, expect, test } from 'bun:test';

import { ATTACH_MOVED_TASK, rewindPatches, SUBAGENT_TAG } from '../rewind-patches.ts';
import { patchNamed, payloadFunction } from './payload.test-support.ts';
import type { Globals, Invocation, MoveArgs, Tag } from './rewind-fixtures.test-support.ts';
import { isActive, NEW, OLD, running } from './rewind-fixtures.test-support.ts';

interface Tracked {
  parentSessionId: string;
  childSessionId: string;
  parentToolUseId: string;
  taskInvocationId: string;
  deliveryEligible: boolean;
}

interface SettingsUpdate {
  sessionId: string;
  tags: Tag[];
}

interface SessionStore {
  setCallingSessionId: (to: string) => void;
}

interface Client {
  getSessionStateManager: () => {
    getSessionManager: (child: string) => { getStore: () => SessionStore };
  };
  updateSessionSettings: (update: SettingsUpdate) => Promise<void>;
}

interface Fs {
  readFileSync: (file: string) => string;
  existsSync: (file: string) => boolean;
}

interface HeldSettings {
  restrictToolIds: string[];
}

interface RewindResult {
  newSessionId: string;
  heldSettings: HeldSettings;
  restoredCount: number;
}

type HandOverArgs = [
  {
    getSessionTranscriptPath: (id: string) => string;
    forkSession: (
      ...args: [
        source: string,
        point: unknown,
        title: string,
        parent: string,
        kind: string,
        options: { onHeldSettings: (settings: HeldSettings) => void },
      ]
    ) => Promise<string>;
  },
  () => Client,
  () => { trackBackgroundChild: (entry: Tracked) => void },
  (error: Error, message: string) => void,
  () => { rewindFiles: () => Promise<{ restoredCount: number }> },
  string,
  () => Fs,
  Globals,
];

const forkPatch = patchNamed(rewindPatches, 'rewind-hands-running-tasks-to-new-session');
const stockRewind =
  'let a,u=await o.forkSession(n,{kind:"beforeMessage",messageId:t},s,n,"rewind",' +
  '{preserveCurrentSession:!0,keepPromptCacheKey:!0,onHeldSettings:(m)=>{a=m},extraTags:[{name:fW,metadata:{[W6e]:n}}]}),' +
  'c=await ch().rewindFiles(n,e.params);return{newSessionId:u,...c,heldSettings:a}';
const runHandOver = payloadFunction<HandOverArgs, Promise<RewindResult>>(
  ['o', 'L', 'Kc', 'R', 'ch', 'n', 'require', 'globalThis'],
  'return (async()=>{let t="message",s="title",e={params:{}},fW="rewind",W6e="source";' +
    `${stockRewind.replace(forkPatch.find, () => forkPatch.replace)}})()`,
);

interface HandOverWorld {
  moved: Invocation[];
  files: Record<string, string>;
  failMove?: boolean;
}

interface HandOverLog {
  moveArgs: MoveArgs | undefined;
  tracked: Tracked[];
  storeParents: Record<string, string>;
  settings: SettingsUpdate[];
  errors: string[];
}

function pathOf(id: string): string {
  return `/sessions/${id}.jsonl`;
}

function clientFor(log: HandOverLog): Client {
  return {
    getSessionStateManager: () => ({
      getSessionManager: (child: string) => ({
        getStore: () => ({
          setCallingSessionId: (to: string) => {
            log.storeParents[child] = to;
          },
        }),
      }),
    }),
    updateSessionSettings: async (update: SettingsUpdate) => {
      log.settings.push(update);
      await Promise.resolve();
    },
  };
}

async function handOver(world: HandOverWorld): Promise<HandOverLog> {
  const log: HandOverLog = {
    moveArgs: undefined,
    tracked: [],
    storeParents: {},
    settings: [],
    errors: [],
  };
  const globals: Globals = {
    __odRewindMoveTasks: async (...args: MoveArgs) => {
      log.moveArgs = args;
      if (world.failMove === true) {
        throw new Error('store locked');
      }
      return await Promise.resolve(world.moved);
    },
  };
  const fs: Fs = {
    readFileSync: (file) => world.files[file] ?? '',
    existsSync: (file) => file in world.files,
  };
  const rewound = await runHandOver(
    {
      getSessionTranscriptPath: pathOf,
      forkSession: async (...args) => {
        args[5].onHeldSettings({ restrictToolIds: ['Read'] });
        return await Promise.resolve(NEW);
      },
    },
    () => clientFor(log),
    () => ({
      trackBackgroundChild: (entry) => {
        log.tracked.push(entry);
      },
    }),
    (error, message) => {
      log.errors.push(`${message}: ${error.message}`);
    },
    () => ({
      rewindFiles: async () => {
        expect(log.moveArgs?.[1]).toBe(NEW);
        return await Promise.resolve({ restoredCount: 1 });
      },
    }),
    OLD,
    () => fs,
    globals,
  );
  expect(rewound).toEqual({
    newSessionId: NEW,
    restoredCount: 1,
    heldSettings: { restrictToolIds: ['Read'] },
  });
  return log;
}

function childTag(parent: string): Tag {
  return {
    name: SUBAGENT_TAG,
    metadata: { callingSessionId: parent, callingToolUseId: 'call-kept' },
  };
}

describe('the hand-over at rewind', () => {
  const callLine = JSON.stringify({
    type: 'message',
    message: { role: 'assistant', content: [{ type: 'tool_use', id: 'call-kept' }] },
  });

  test('moves the store, re-tracks the child, and updates its tags through the session API', async () => {
    const log = await handOver({
      moved: [running('kept', { parentSessionId: NEW })],
      files: {
        [pathOf(NEW)]: callLine,
        '/sessions/child-kept.settings.json': JSON.stringify({ tags: [childTag(OLD)] }),
      },
    });

    expect(log.moveArgs).toEqual([OLD, NEW, new Set(['call-kept']), pathOf(NEW)]);
    expect(log.tracked).toEqual([
      {
        parentSessionId: NEW,
        childSessionId: 'child-kept',
        parentToolUseId: 'call-kept',
        taskInvocationId: 'kept',
        deliveryEligible: true,
      },
    ]);
    expect(log.storeParents).toEqual({ 'child-kept': NEW });
    expect(log.settings).toEqual([{ sessionId: 'child-kept', tags: [childTag(NEW)] }]);
    expect(log.errors).toEqual([]);
  });

  test('logs a failure instead of failing the rewind', async () => {
    const log = await handOver({ moved: [], files: { [pathOf(NEW)]: '' }, failMove: true });
    expect(log.errors).toEqual([
      '[ovrdroid] Failed to hand running tasks to the rewound session: store locked',
    ]);
  });
});

interface LiveTask {
  taskId: string;
}

interface StateManager {
  sessions: readonly string[];
}

interface Controller {
  loadSession: (request: { sessionId: string }) => Promise<void>;
}

type AttachArgs = [
  LiveTask | undefined,
  (id: string) => Invocation | undefined,
  { sessionId: string },
  (status: string) => boolean,
  { adapter: { ensureConnectedAndGetController: () => Promise<Controller> } },
  (manager: StateManager, id: string) => LiveTask | undefined,
  StateManager,
  string,
];

interface Lookup {
  w: LiveTask | undefined;
  b: Invocation | undefined;
}

const runAttach = payloadFunction<AttachArgs, Promise<Lookup>>(
  ['S', 'lr', 't', 'Ua', 'u', '$w', 'p', 'g'],
  `return (async()=>{${ATTACH_MOVED_TASK}return{w:S,b:S?void 0:lr(g)}})()`,
);

interface Attach {
  record: Invocation | undefined;
  machineId?: string;
  loadFails?: boolean;
  alreadyLive?: boolean;
}

interface Attached extends Lookup {
  loaded: string[];
}

async function attach({
  record,
  machineId,
  loadFails = false,
  alreadyLive = false,
}: Attach): Promise<Attached> {
  const loaded: string[] = [];
  const controller: Controller = {
    loadSession: async ({ sessionId }) => {
      if (loadFails) {
        throw new Error('gone');
      }
      loaded.push(sessionId);
      await Promise.resolve();
    },
  };
  const client = {
    adapter: { ensureConnectedAndGetController: async () => await Promise.resolve(controller) },
  };
  const live = (_manager: StateManager, id: string) =>
    loaded.includes(id) ? { taskId: id } : undefined;
  const found = await runAttach(
    alreadyLive ? { taskId: 'child-kept' } : undefined,
    () => (record === undefined ? undefined : { ...record, machineId }),
    { sessionId: NEW },
    isActive,
    client,
    live,
    { sessions: [] },
    'child-kept',
  );
  return { ...found, loaded };
}

describe('TaskOutput finds a moved running task', () => {
  test('attaches the child of a running background task this chat now owns', async () => {
    const result = await attach({ record: running('kept', { parentSessionId: NEW }) });
    expect(result).toEqual({ w: { taskId: 'child-kept' }, b: undefined, loaded: ['child-kept'] });
  });

  test('leaves tasks of another chat, remote tasks and finished tasks to the stock lookup', async () => {
    const owned = { parentSessionId: NEW };
    const other = await attach({ record: running('kept') });
    const remote = await attach({ record: running('kept', owned), machineId: 'mac' });
    const finished = await attach({ record: running('kept', { ...owned, status: 'completed' }) });
    expect([other.loaded, remote.loaded, finished.loaded]).toEqual([[], [], []]);
    expect(other.w).toBeUndefined();
  });
});
