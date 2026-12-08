import { describe, expect, test } from 'bun:test';

import { patchSource } from '../../binary/apply.ts';
import type { App } from '../../binary/graph.ts';
import { KEEP_WARM_COMMAND, keepWarmPatches } from '../keep-warm-patches.ts';
import type { Patch } from '../patches.ts';
import { wideTerminalPatches } from '../wide-terminal-patches.ts';
import { describeStrayNames, payloadFunction } from './payload.test-support.ts';

const COMMAND_CHUNK =
  'var ob={tree:{name:"tree",description:"Navigate the session fork tree",category:"session",keywords:["forks","branches"]},' +
  'vim:{name:"vim",description:"Toggle vim keybindings for the chat input",category:"config",keywords:["keybindings","modal","editor"]},' +
  'workstreams:{name:"workstreams",description:"Alias for /missions",category:"tools",aliasOf:"missions"}};' +
  'var Cs=Gc({name:"vim",description:"Toggle vim keybindings for the chat input",execute:()=>({handled:!0})});' +
  'var tt={"terminal-setup":Ms,themes:Ts,tree:Bs,vim:Cs,commands:Me()},_s={};' +
  'var ot={fast:"idle-only",tree:"idle-only",settings:"immediate",quit:"interrupt",' +
  '"terminal-setup":"immediate",themes:"immediate",vim:"immediate"},ro={handoff:"main-chat","rewind-conversation":"main-chat",tui:"main-chat"};';

const WIDE_COMMAND_PATCHES = new Set([
  'wide-terminal-command-catalog',
  'wide-terminal-command',
  'wide-terminal-command-busy',
  'wide-terminal-command-scope',
]);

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
];

const WIDE: readonly Patch[] = wideTerminalPatches.filter((patch) =>
  WIDE_COMMAND_PATCHES.has(patch.name),
);

function patchedChunk(list: readonly Patch[]): string {
  const [, chunk] = patchSource(APP, list);
  if (chunk === undefined) {
    throw new TypeError('the patched app lost a module');
  }
  return chunk.text;
}

function commandsWith(reply: string, list: readonly Patch[] = [...WIDE, ...keepWarmPatches]): Run {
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
      __odSetWidth: (): string => 'width',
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
    expect(ot['width']).toBe('immediate');
    expect(ot['tree']).toBe('idle-only');
    expect(ot['settings']).toBe('immediate');
  });

  test('/keep-warm and /width stay out of a workstream composer, like /handoff', () => {
    const { ro } = commandsWith('x').registry;

    expect(ro).toMatchObject({ [KEEP_WARM_COMMAND]: 'main-chat', width: 'main-chat' });
  });
});

describe('beside the width command', () => {
  const orders: [string, readonly Patch[]][] = [
    ['after them', [...WIDE, ...keepWarmPatches]],
    ['before them', [...keepWarmPatches, ...WIDE]],
  ];

  test.each(orders)('both commands apply with the keep-warm patches %s', (_order, list) => {
    const { tt, ob, ot } = commandsWith('x', list).registry;

    for (const name of ['width', KEEP_WARM_COMMAND]) {
      expect(Object.keys(tt)).toContain(name);
      expect(Object.keys(ob)).toContain(name);
    }
    expect(ot).toMatchObject({ width: 'immediate', [KEEP_WARM_COMMAND]: 'immediate' });
  });
});

describeStrayNames(keepWarmPatches);
