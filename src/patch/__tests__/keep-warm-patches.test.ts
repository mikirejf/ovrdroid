import { afterEach, describe, expect, test } from 'bun:test';

import { patchSource } from '../../binary/apply.ts';
import type { App } from '../../binary/graph.ts';
import {
  KEEP_WARM_COMMAND,
  KEEP_WARM_SET_GLOBAL,
  KEEP_WARM_SET_KEY,
  keepWarmPatches,
} from '../keep-warm-patches.ts';
import type { Patch } from '../patches.ts';
import { describeStrayNames, payloadFunction } from './payload.test-support.ts';
import { keepWarmSessions } from './warmer-harness.test-support.ts';

const COMMAND_CHUNK =
  'var ob={tree:{name:"tree",description:"Navigate the session fork tree",category:"session",keywords:["forks","branches"]},' +
  'vim:{name:"vim",description:"Toggle vim keybindings for the chat input",category:"config",keywords:["keybindings","modal","editor"]},' +
  'workstreams:{name:"workstreams",description:"Alias for /missions",category:"tools",aliasOf:"missions"}};' +
  'var Cs=Gc({name:"vim",description:"Toggle vim keybindings for the chat input",execute:()=>({handled:!0})});' +
  'var tt={"terminal-setup":Ms,themes:Ts,tree:Bs,vim:Cs,commands:Me()},_s={};' +
  'var ot={fast:"idle-only",tree:"idle-only",recap:"idle-only",settings:"immediate",quit:"interrupt",' +
  '"terminal-setup":"immediate",themes:"immediate",vim:"immediate"},ro={handoff:"main-chat","rewind-conversation":"main-chat",tui:"main-chat"};';

const DAEMON_CHUNK =
  'class Host{constructor(t){this.closed=t,this.activeDaemonSessionIds=new Set,this.askUserReplaysOwed=new Set,this.droidsView=null,this.remoteDerivedSessions=new Set,this.externalPendingPermissions=new Map}' +
  'async closeDaemonSession(e,t,n){return{}}' +
  'async closeSession(e,t,n){if(this.remoteDroidReloads.get(e)?.running)return;let a=await this.closeDaemonSession(e,t,n);' +
  'this.activeDaemonSessionIds.delete(e),this.askUserReplaysOwed.delete(e),this.droidsView?.forget(e),this.remoteDerivedSessions.delete(e),owe(e);' +
  'for(let[d,l]of this.externalPendingPermissions)if(l.sessionId===e)this.externalPendingPermissions.delete(d);}' +
  'remoteDroidReloads=new Map}';

interface Ephemeral {
  text: string;
  options: { messageType: string; visibility: string };
}

interface Context {
  addEphemeralSystemMessage: (text: string, options: Ephemeral['options']) => void;
}

interface Command {
  name: string;
  description: string;
  execute: (args: string[], context: Context) => { handled: boolean };
}

interface Registry {
  ob: Record<string, { name: string; description: string; category: string }>;
  tt: Record<string, Command>;
  ot: Record<string, string>;
  ro: Record<string, string>;
}

interface Run {
  registry: Registry;
  asked: (string | undefined)[];
  notes: Ephemeral[];
  run: (...args: string[]) => { handled: boolean };
}

const APP: App = [
  { name: 'entry.js', text: '' },
  { name: 'chunk-commands.js', text: COMMAND_CHUNK },
  { name: 'chunk-daemon.js', text: DAEMON_CHUNK },
];

function patchedChunk(list: readonly Patch[], index = 1): string {
  const chunk = patchSource(APP, list)[index];
  if (chunk === undefined) {
    throw new TypeError('the patched app lost a module');
  }
  return chunk.text;
}

function commandsWith(reply: string, list: readonly Patch[] = keepWarmPatches): Run {
  const asked: (string | undefined)[] = [];
  const notes: Ephemeral[] = [];
  const registry = payloadFunction<[(command: Command) => Command, () => object, object], Registry>(
    ['Gc', 'Me', 'globalThis'],
    `var Ms,Ts,Bs;${patchedChunk(list)};return{ob,tt,ot,ro}`,
  )(
    (command) => command,
    () => ({}),
    {
      __odKeepWarm: (argument?: string): string => {
        asked.push(argument);
        return reply;
      },
    },
  );
  const command = registry.tt[KEEP_WARM_COMMAND];
  if (command === undefined) {
    throw new TypeError('the command is missing');
  }
  return {
    registry,
    asked,
    notes,
    run: (...args) =>
      command.execute(args, {
        addEphemeralSystemMessage: (text, options) => {
          notes.push({ text, options });
        },
      }),
  };
}

describe('the command', () => {
  test('hands its first argument to the warmer and shows the answer to the user only', () => {
    const { run, asked, notes } = commandsWith('Keep warm on for this session');

    expect(run('on', 'extra')).toEqual({ handled: true });

    expect(asked).toEqual(['on']);
    expect(notes).toEqual([
      {
        text: 'Keep warm on for this session',
        options: { messageType: 'system_notification', visibility: 'user_only' },
      },
    ]);
  });

  test('with no argument the warmer gets none', () => {
    const { run, asked } = commandsWith('x');

    run();

    expect(asked).toEqual([undefined]);
  });
});

describe('the busy modes', () => {
  test('/keep-warm runs at once, even while a turn is running', () => {
    const { ot } = commandsWith('x').registry;

    expect(ot[KEEP_WARM_COMMAND]).toBe('immediate');
    expect(ot['tree']).toBe('idle-only');
    expect(ot['settings']).toBe('immediate');
  });

  test('/keep-warm stays out of a workstream composer, like /handoff', () => {
    const { ro } = commandsWith('x').registry;

    expect(ro).toMatchObject({ [KEEP_WARM_COMMAND]: 'main-chat' });
  });
});

interface Daemon {
  closeSession: (sessionId: string, ...rest: unknown[]) => Promise<void>;
}

function daemonHost(dropped: string[], list: readonly Patch[] = keepWarmPatches): Daemon {
  const Host = payloadFunction<[(sessionId: string) => void], new (tag: string) => Daemon>(
    ['owe'],
    `${patchedChunk(list, 2)};return Host`,
  )((sessionId) => {
    dropped.push(sessionId);
  });
  return new Host('daemon');
}

describe('the real close', () => {
  afterEach(() => {
    Reflect.deleteProperty(globalThis, KEEP_WARM_SET_KEY);
  });

  test('turns keep warm off for the closed session and no other', async () => {
    const dropped: string[] = [];
    Object.assign(globalThis, { [KEEP_WARM_SET_KEY]: new Set(['closing', 'staying']) });

    await daemonHost(dropped).closeSession('closing');

    expect(dropped).toEqual(['closing']);
    expect([...keepWarmSessions()]).toEqual(['staying']);
  });

  test('before any session turned keep warm on, closing still works', async () => {
    const dropped: string[] = [];

    await daemonHost(dropped).closeSession('closing');

    expect(dropped).toEqual(['closing']);
    expect(Reflect.has(globalThis, KEEP_WARM_SET_KEY)).toBe(false);
  });

  test('the payload reads the set through the global the footer reads', () => {
    expect(patchedChunk(keepWarmPatches, 2)).toContain(`${KEEP_WARM_SET_GLOBAL}?.delete(`);
  });
});

describeStrayNames(keepWarmPatches);
