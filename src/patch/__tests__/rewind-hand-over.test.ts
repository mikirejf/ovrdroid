import { describe, expect, test } from 'bun:test';

import { rewindPatches, STOCK_RECOVER_CHILD, SUBAGENT_TAG } from '../rewind-patches.ts';
import { patchNamed, payloadFunction } from './payload.test-support.ts';
import type { Globals, Invocation, MoveArgs, Tag } from './rewind-fixtures.test-support.ts';
import { NEW, OLD, running } from './rewind-fixtures.test-support.ts';

interface Untracked {
  childSessionId: string;
  taskInvocationId: string;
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
  () => { untrackBackgroundChild: (entry: Untracked) => void },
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
  untracked: Untracked[];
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
    untracked: [],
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
      untrackBackgroundChild: (entry) => {
        log.untracked.push(entry);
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

  test('moves the store, drops the child from the old chat, and updates its tags through the session API', async () => {
    const log = await handOver({
      moved: [running('kept', { parentSessionId: NEW })],
      files: {
        [pathOf(NEW)]: callLine,
        '/sessions/child-kept.settings.json': JSON.stringify({ tags: [childTag(OLD)] }),
      },
    });

    expect(log.moveArgs).toEqual([OLD, NEW, new Set(['call-kept']), pathOf(NEW), callLine]);
    expect(log.untracked).toEqual([{ childSessionId: 'child-kept', taskInvocationId: 'kept' }]);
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

interface LoadRequest {
  sessionId: string;
  sessionOriginHint: undefined;
  background: boolean;
  joinOnly: boolean;
}

interface Recovery {
  parentSessionId: string;
  invocation: Invocation;
}

interface Injector {
  deps: { getClient: () => { loadSession: (request: LoadRequest) => Promise<void> } };
  recoverMissedTerminalOutcome: (recovery: Recovery) => void;
}

type RecoverArgs = [
  Injector,
  readonly Invocation[],
  Invocation[],
  string,
  (message: string, fields: { sessionId: string; cause: Error }) => void,
];

const recoverPatch = patchNamed(rewindPatches, 'chat-load-attaches-running-tasks');
const runRecover = payloadFunction<RecoverArgs, undefined>(
  ['self', 's', 'd', 't', 'n'],
  `(function(){for(let p of s){if(${STOCK_RECOVER_CHILD.replace(recoverPatch.find, () => recoverPatch.replace)}}).call(self)`,
);

class SessionNotRunningError extends Error {
  override name = 'SessionNotRunningError';
  readonly isSessionNotRunning = true;
}

interface Recovered {
  steps: string[];
  requests: LoadRequest[];
  errors: string[];
}

async function recover(tasks: readonly Invocation[], refusal?: Error): Promise<Recovered> {
  const log: Recovered = { steps: [], requests: [], errors: [] };
  const read = Promise.withResolvers<string>();
  const injector: Injector = {
    deps: {
      getClient: () => ({
        loadSession: async (request) => {
          log.requests.push(request);
          await Promise.resolve();
          if (refusal !== undefined) {
            throw refusal;
          }
          log.steps.push(`attached ${request.sessionId}`);
        },
      }),
    },
    recoverMissedTerminalOutcome: ({ parentSessionId, invocation }) => {
      log.steps.push(`read ${invocation.childSessionId} for ${parentSessionId}`);
      read.resolve(invocation.childSessionId);
    },
  };
  runRecover(injector, tasks, [], NEW, (message, { sessionId, cause }) => {
    log.errors.push(`${message} ${sessionId}: ${cause.message}`);
  });
  await read.promise;
  return log;
}

describe('a chat that loads while its agents run', () => {
  test('joins a running agent before it reads whether that agent already ended', async () => {
    const log = await recover([
      running('kept'),
      running('done', { status: 'completed', completionReason: 'completed' }),
    ]);
    expect(log).toEqual({
      steps: ['attached child-kept', `read child-kept for ${NEW}`],
      requests: [
        {
          sessionId: 'child-kept',
          sessionOriginHint: undefined,
          background: true,
          joinOnly: true,
        },
      ],
      errors: [],
    });
  });

  test('still reads the ending of an agent that no longer runs, without an error', async () => {
    const log = await recover([running('kept')], new SessionNotRunningError('No active session'));
    expect(log.steps).toEqual([`read child-kept for ${NEW}`]);
    expect(log.errors).toEqual([]);
  });

  test('logs any other failure to join', async () => {
    const log = await recover([running('kept')], new Error('socket closed'));
    expect(log.steps).toEqual([`read child-kept for ${NEW}`]);
    expect(log.errors).toEqual([
      '[ovrdroid] Failed to attach a running background task child-kept: socket closed',
    ]);
  });
});
