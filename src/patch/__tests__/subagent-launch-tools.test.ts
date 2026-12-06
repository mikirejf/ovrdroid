import { describe, expect, test } from 'bun:test';

import { payloadFunction } from './payload.test-support.ts';
import type { Level } from './subagent-launch-tools-harness.test-support.ts';
import {
  EVERYTHING,
  GPT,
  HIDDEN,
  launchTools,
  lowerOf,
  patched,
  READ_ONLY,
} from './subagent-launch-tools-harness.test-support.ts';
import { SONNET } from './subagent-model-harness.test-support.ts';

describe('readonly on a launch applies the explorer read-only policy', () => {
  test('a droid with no tool list keeps only the read-only tools', async () => {
    const result = await launchTools(true);
    expect(result.tools).toEqual(READ_ONLY);
    expect(result.restricted).toBe(true);
    expect(result.readOnlyPolicy).toBe(true);
  });

  test('a droid with its own tool list keeps the read-only tools it already had', async () => {
    const result = await launchTools(true, ['Read', 'Edit', 'Create', 'Task']);
    expect(result.tools).toEqual(['Read', HIDDEN]);
    expect(result.restricted).toBe(true);
  });

  test.each([
    ['absent', undefined],
    ['false', false],
  ])('readonly %s changes nothing for a droid with no tool list', async (_label, readonly) => {
    const result = await launchTools(readonly);
    expect(result.tools).toEqual(EVERYTHING);
    expect(result.restricted).toBe(false);
    expect(result.readOnlyPolicy).toBe(false);
  });
});

describe('readonly on a launch lets the shell run commands up to medium risk', () => {
  test.each([
    ['high', 'medium'],
    ['medium', 'medium'],
    ['low', 'low'],
    ['off', 'off'],
  ] as const)('in a session at %s the subagent runs at %s', async (session, expected) => {
    const { autonomy } = await launchTools(true, undefined, { session });
    expect(autonomy).toBe(expected);
  });
});

interface ResumeConfig {
  parentAutonomyLevel: Level;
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

describe('the tools are expanded for the model the launch ends up on', () => {
  test('the model is picked before the tools are expanded', async () => {
    const events: string[] = [];
    await launchTools(undefined, undefined, {
      droidModel: SONNET,
      events,
      picked: { modelId: SONNET },
    });
    expect(events).toEqual(['pick', `expand:${SONNET}`]);
  });

  test('an inherit droid launched on a GPT model gets ApplyPatch, not Edit and Create', async () => {
    const { tools, modelId } = await launchTools(undefined, undefined, {
      picked: { modelId: GPT, $ODtoolModel: GPT },
    });
    expect(modelId).toBe(GPT);
    expect(tools).toContain('ApplyPatch');
    expect(tools).not.toContain('Edit');
    expect(tools).not.toContain('Create');
  });

  test('a read-only launch expands both lists for the final model', async () => {
    const events: string[] = [];
    await launchTools(true, ['Read', 'Edit'], {
      droidModel: SONNET,
      events,
      picked: { modelId: GPT, $ODtoolModel: GPT },
    });
    expect(events.filter((event) => event.startsWith('expand:'))).toEqual([
      `expand:${GPT}`,
      `expand:${GPT}`,
    ]);
  });
});

describe('the pick is told which model the droid file declares', () => {
  test('a declared id counts even when the session fell back to inherit', async () => {
    const { pickInputs } = await launchTools(undefined, undefined, {
      declaredModel: SONNET,
      droidModel: 'inherit',
    });
    expect(pickInputs).toMatchObject({ declaredModel: SONNET, fixedModel: undefined });
  });
});
