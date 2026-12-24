import { describe, expect, test } from 'bun:test';

import { subagentLaunchPatches } from '../subagent-launch-patches.ts';
import { patchNamed, payloadFunction } from './payload.test-support.ts';
import type { Level, World } from './subagent-launch-tools-harness.test-support.ts';
import {
  DENIED,
  droidNamed,
  GPT,
  HIDDEN,
  launch,
  lowerOf,
  READ_ONLY,
} from './subagent-launch-tools-harness.test-support.ts';
import { SONNET } from './subagent-model-harness.test-support.ts';

const PLAIN = droidNamed('plain', { model: 'inherit' });
const LISTED = droidNamed('listed', { tools: ['Read', 'Edit', 'Create', 'Task'] });
const OWN_READ_ONLY = droidNamed('own-read-only', { tools: 'read-only' });
const DROIDS = [PLAIN, LISTED, OWN_READ_ONLY];

async function launchOf(name: string, readonly?: boolean, world: World = {}) {
  return await launch({ subagent_type: name, readonly }, { droids: DROIDS, ...world });
}

describe('readonly on a launch applies the explorer read-only policy', () => {
  test.each(['plain', 'worker'])(
    '%s, with no tool list, keeps the read-only tools',
    async (name) => {
      const result = await launchOf(name, true);
      expect(result.tools).toEqual(READ_ONLY);
      expect(result.denied).toEqual(DENIED);
      expect(result.readOnly).toBe(true);
    },
  );

  test('a droid with its own tool list keeps the read-only tools it already had', async () => {
    const result = await launchOf('listed', true);
    expect(result.tools).toEqual(['Read', HIDDEN]);
    expect(result.denied).toEqual(DENIED);
  });

  test.each([undefined, false])('readonly %p changes nothing', async (readonly) => {
    const plain = await launchOf('plain', readonly);
    expect(plain).toMatchObject({ readOnly: false, denied: [], autonomy: 'high' });
    expect(plain.tools).toBeUndefined();
    const listed = await launchOf('listed', readonly);
    expect(listed.tools).toEqual(['Read', 'Edit', 'Create', 'Task', HIDDEN]);
  });
});

describe('readonly on a launch lets the shell run commands up to medium risk', () => {
  test.each([
    ['high', 'medium'],
    ['medium', 'medium'],
    ['low', 'low'],
    ['off', 'off'],
  ] as const)('in a session at %s the subagent runs at %s', async (session, expected) => {
    const { autonomy } = await launchOf('plain', true, { session });
    expect(autonomy).toBe(expected);
  });

  test.each(['own-read-only', 'explorer'])(
    '%s, read-only by its own tools, stays at low with and without the flag',
    async (name) => {
      for (const readonly of [true, undefined]) {
        const result = await launchOf(name, readonly);
        expect(result).toMatchObject({ autonomy: 'low', readOnly: true, tools: READ_ONLY });
      }
    },
  );
});

interface ResumeConfig {
  parentAutonomyLevel: Level;
}

function patched(name: string): string {
  return patchNamed(subagentLaunchPatches, name).replace;
}

const resumedAutonomy = payloadFunction<[boolean, ResumeConfig, typeof lowerOf], Level>(
  ['ye', 'S', 'Rs'],
  `let ${patched('task-readonly-child-keeps-medium-autonomy')};return me`,
);

describe('a subagent launched with readonly keeps medium when it is resumed or reattached', () => {
  test('a read-only child of a session at high comes back at medium', () => {
    expect(resumedAutonomy(true, { parentAutonomyLevel: 'high' }, lowerOf)).toBe('medium');
  });

  test('a child that is not read-only keeps the session level', () => {
    expect(resumedAutonomy(false, { parentAutonomyLevel: 'high' }, lowerOf)).toBe('high');
  });
});

interface Ceiling {
  bypassesConfirmations: boolean;
  maxAutonomyLevel: Level;
  tags: string[];
}

interface CeilingFunctions {
  levelInForce: (level: Level, ceiling: Ceiling) => Level;
  tagRefuses: (level: Level, needed: Level | undefined, ceiling: Ceiling) => boolean;
}

function ceilingFunctions(tags: string[]): CeilingFunctions {
  return payloadFunction<
    [
      typeof lowerOf,
      (needed: Level, held: Level) => boolean,
      (tags: string[]) => boolean,
      () => string[],
    ],
    CeilingFunctions
  >(
    ['Zu', 'My', 'bb', 'be'],
    'function ke(e,n){return Zu(n.bypassesConfirmations?"high":e,n.maxAutonomyLevel)}' +
      `${patched('read-only-session-ceiling-is-medium')};return{levelInForce:fy,tagRefuses:Pme}`,
  )(
    lowerOf,
    (needed, held) => lowerOf(needed, held) === needed,
    (held) => held.includes('read-only'),
    () => tags,
  );
}

describe('a session tagged read-only runs shell commands up to medium risk', () => {
  test.each([
    ['high', 'medium', 'high'],
    ['medium', 'medium', 'medium'],
    ['low', 'low', 'low'],
    ['off', 'off', 'off'],
  ] as const)(
    'a level of %s is in force as %s with the tag and %s without',
    (level, tagged, untagged) => {
      const ceiling: Ceiling = { bypassesConfirmations: false, maxAutonomyLevel: 'high', tags: [] };
      expect(ceilingFunctions(['read-only']).levelInForce(level, ceiling)).toBe(tagged);
      expect(ceilingFunctions([]).levelInForce(level, ceiling)).toBe(untagged);
    },
  );

  test('a refusal blames the tag only for a command above medium', () => {
    const tags = ['read-only'];
    const ceiling: Ceiling = { bypassesConfirmations: false, maxAutonomyLevel: 'high', tags };
    const { tagRefuses } = ceilingFunctions(tags);
    expect(tagRefuses('high', 'high', ceiling)).toBe(true);
    expect(tagRefuses('high', 'medium', ceiling)).toBe(false);
  });
});

describe('the tools are expanded for the model the launch ends up on', () => {
  test('a droid without a launch model expands for the model in its file', async () => {
    const events: string[] = [];
    const fixed = droidNamed('fixed', { model: SONNET, tools: ['Read', 'Edit'] });
    await launch({ subagent_type: 'fixed' }, { droids: [fixed], events });
    expect(events).toEqual([`expand:${SONNET}`]);
  });

  test('an inherit droid launched on a GPT model gets ApplyPatch, not Edit and Create', async () => {
    const { tools, modelId } = await launch(
      { subagent_type: 'listed', model: GPT },
      { droids: DROIDS },
    );
    expect(modelId).toBe(GPT);
    expect(tools).toEqual(['Read', 'Task', HIDDEN, 'ApplyPatch']);
  });

  test('a read-only launch expands both lists for the final model', async () => {
    const events: string[] = [];
    await launch(
      { subagent_type: 'listed', model: GPT, readonly: true },
      { droids: DROIDS, events },
    );
    expect(events).toEqual([`expand:${GPT}`, `expand:${GPT}`]);
  });
});
