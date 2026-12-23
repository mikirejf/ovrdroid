import { describe, expect, test } from 'bun:test';

import { rewindPatches, STOCK_TASK_LOOKUP, SUBAGENT_TAG } from '../rewind-patches.ts';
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

interface TaskClient {
  getSessionStateManager: () => StateManager;
  adapter: { ensureConnectedAndGetController: () => Promise<Controller> };
}

type Action = 'wait' | 'status' | 'kill';

type LookupArgs = [
  TaskClient,
  string,
  { id: string; action: Action },
  (manager: StateManager, id: string) => string,
  (parent: string) => Promise<Set<string>>,
  (manager: StateManager, id: string) => LiveTask | undefined,
  (record: Invocation | undefined) => LiveTask | undefined,
  (id: string) => Invocation | undefined,
];

const lookupPatch = patchNamed(rewindPatches, 'wait-for-attaches-moved-running-task');
const runLookup = payloadFunction<LookupArgs, Promise<LiveTask | undefined>>(
  ['client', 'parent', 'request', 'NJt', 'zWe', 'GWe', 'nRt', 'Si'],
  `return (async function(t,o,{id:a,action:d}){${STOCK_TASK_LOOKUP.replace(lookupPatch.find, () => lookupPatch.replace)})(client,parent,request)`,
);

interface Attach {
  record: Invocation | undefined;
  action?: Action;
  id?: string;
  machineId?: string;
  loadFails?: boolean;
  alreadyLive?: boolean;
}

interface Attached {
  found: LiveTask | undefined;
  loaded: string[];
}

async function attach({
  record,
  action = 'status',
  id = 'child-kept',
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
  const client: TaskClient = {
    getSessionStateManager: () => ({ sessions: [] }),
    adapter: { ensureConnectedAndGetController: async () => await Promise.resolve(controller) },
  };
  const found = await runLookup(
    client,
    NEW,
    { id, action },
    (_manager, prefix) => (prefix === 'child' ? 'child-kept' : prefix),
    async () => await Promise.resolve(new Set(['child-kept'])),
    (_manager, task) => (alreadyLive || loaded.includes(task) ? { taskId: task } : undefined),
    (stored) =>
      stored?.runInBackground === true && !isActive(stored.status)
        ? { taskId: stored.childSessionId }
        : undefined,
    (task) =>
      record === undefined || task !== record.childSessionId ? undefined : { ...record, machineId },
  );
  return { found, loaded };
}

describe('WaitFor finds a moved running task', () => {
  const owned = { parentSessionId: NEW };

  test.each(['wait', 'status', 'kill'] as const)(
    'attaches the child of a running background task this chat now owns for %s',
    async (action) => {
      const result = await attach({ record: running('kept', owned), action });
      expect(result).toEqual({ found: { taskId: 'child-kept' }, loaded: ['child-kept'] });
    },
  );

  test('attaches the child named by the start of its id', async () => {
    const result = await attach({ record: running('kept', owned), id: 'child' });
    expect(result.loaded).toEqual(['child-kept']);
  });

  test('leaves a task it cannot own to the stock answer', async () => {
    const missed = [
      await attach({ record: running('kept') }),
      await attach({ record: running('kept'), action: 'kill' }),
      await attach({ record: running('kept', owned), machineId: 'mac' }),
      await attach({ record: running('kept', { ...owned, runInBackground: false }) }),
      await attach({ record: undefined }),
    ];
    expect(missed).toEqual(missed.map(() => ({ found: undefined, loaded: [] })));
  });

  test('keeps the stock answer for a finished task and for a loaded one', async () => {
    const finished = await attach({
      record: running('kept', { ...owned, status: 'completed' }),
    });
    const live = await attach({ record: running('kept', owned), alreadyLive: true });
    expect([finished, live]).toEqual([
      { found: { taskId: 'child-kept' }, loaded: [] },
      { found: { taskId: 'child-kept' }, loaded: [] },
    ]);
  });

  test('misses quietly when the child cannot be loaded', async () => {
    const result = await attach({ record: running('kept', owned), loadFails: true });
    expect(result).toEqual({ found: undefined, loaded: [] });
  });
});
