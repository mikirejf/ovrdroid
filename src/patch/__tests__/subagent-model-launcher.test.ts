import { describe, expect, test } from 'bun:test';

import { failureOf } from './payload.test-support.ts';
import type { TaskCall } from './subagent-launch-tools-harness.test-support.ts';
import {
  droidNamed,
  FUSION_MODEL,
  launch,
  MISSION_TAG,
  PARENT,
  READ_ONLY_CHILD,
  UNTAGGED_CHILD,
  WRITABLE_CHILD,
} from './subagent-launch-tools-harness.test-support.ts';
import { OPUS, SONNET } from './subagent-model-harness.test-support.ts';

const POTETO = droidNamed('poteto-agent', { model: 'inherit', reasoningEffort: 'high' });
const FIXED = droidNamed('fixed', { model: SONNET, reasoningEffort: 'low' });
const DROIDS = [POTETO, FIXED];

const WRITABLE_REFUSAL =
  'This subagent was launched writable, so readonly cannot apply on resume: a resumed subagent keeps the tools it started with. Resume without readonly, or launch a new subagent with readonly: true';

const RESUME_EXTRAS = [
  ['model', { model: OPUS }],
  ['effort', { effort: 'high' }],
  ['complexity', { complexity: 'heavy' }],
] as const;

describe('a resume refuses the fields that only a new launch uses', () => {
  test.each([WRITABLE_CHILD, UNTAGGED_CHILD])('readonly on %s is refused', async (resume) => {
    const call = { subagent_type: 'poteto-agent', resume, readonly: true };
    expect(await failureOf(launch(call, { droids: DROIDS }))).toBe(WRITABLE_REFUSAL);
  });

  test('readonly on a child launched read-only resumes it', async () => {
    const call = { subagent_type: 'poteto-agent', resume: READ_ONLY_CHILD, readonly: true };
    expect(await launch(call, { droids: DROIDS })).toMatchObject({ resumed: true });
  });

  test.each(RESUME_EXTRAS)('a resume with %s is refused', async (field, extra) => {
    const call = { subagent_type: 'poteto-agent', resume: 'abc', ...extra };
    expect(await failureOf(launch(call, { droids: DROIDS }))).toContain(
      `${field} applies only to a new launch`,
    );
  });
});

describe('a launch runs on the model and effort it asked for', () => {
  const cases: [string, Omit<TaskCall, 'subagent_type'>, object][] = [
    ['nothing', {}, { modelId: PARENT.modelId, reasoningEffort: 'high' }],
    ['a model', { model: OPUS }, { modelId: OPUS, reasoningEffort: 'high' }],
    [
      'an effort in brackets',
      { model: `${OPUS}[effort=max]` },
      { modelId: OPUS, reasoningEffort: 'max' },
    ],
    [
      'inherit at the session effort',
      { model: 'inherit[effort=inherit]' },
      { modelId: PARENT.modelId, reasoningEffort: PARENT.reasoningEffort },
    ],
  ];

  test.each(cases)('an inherit droid given %s', async (_label, fields, expected) => {
    const call = { subagent_type: 'poteto-agent', ...fields };
    expect(await launch(call, { droids: DROIDS })).toMatchObject(expected);
  });

  test('a droid whose file names a model runs on it, and refuses another', async () => {
    const call = { subagent_type: 'fixed' };
    expect(await launch(call, { droids: DROIDS })).toMatchObject({
      modelId: SONNET,
      reasoningEffort: 'low',
    });
    expect(await failureOf(launch({ ...call, model: OPUS }, { droids: DROIDS }))).toContain(
      `fixed is fixed to ${SONNET} at low effort`,
    );
  });

  test('a droid whose model went missing still counts as naming one', async () => {
    const droids = [droidNamed('gone', { model: 'custom:gone' })];
    expect(await failureOf(launch({ subagent_type: 'gone', model: OPUS }, { droids }))).toContain(
      'gone is fixed to custom:gone',
    );
  });

  test('a built-in keeps the stock tier and takes a launch model', async () => {
    expect(await launch({ subagent_type: 'explorer' })).toMatchObject({
      modelId: PARENT.modelId,
      reasoningEffort: 'off',
      complexity: 'light',
    });
    expect(await launch({ subagent_type: 'worker', model: OPUS })).toMatchObject({
      modelId: OPUS,
      complexity: 'medium',
    });
  });

  test('a built-in under an active fusion runs on the fusion model', async () => {
    const call = { subagent_type: 'worker' };
    expect(await launch(call, { fusion: true })).toMatchObject({ modelId: FUSION_MODEL });
    expect(await launch(call)).toMatchObject({ modelId: PARENT.modelId });
  });
});

describe('an invalid droid is refused with its errors', () => {
  test.each(['broken', 'worker'])('%s, also when a built-in has its name', async (name) => {
    const droids = [droidNamed(name, {}, ['bad model', 'bad tool'])];
    expect(await failureOf(launch({ subagent_type: name }, { droids }))).toBe(
      `${name} is invalid, so it cannot launch: bad model; bad tool`,
    );
  });

  test('a valid droid of the same name still launches', async () => {
    const droids = [droidNamed('twice', {}, ['bad model']), droidNamed('twice')];
    expect(await launch({ subagent_type: 'twice' }, { droids })).toMatchObject({ type: 'twice' });
  });
});

describe('the loose name match', () => {
  test('finds a droid by a loose spelling of its name', async () => {
    const result = await launch({ subagent_type: 'Poteto Agent' }, { droids: DROIDS });
    expect(result.type).toBe('poteto-agent');
  });

  test('sees only the built-ins the call context can launch', async () => {
    const call = { subagent_type: 'Mission Worker' };
    expect(await launch(call, { callTags: [MISSION_TAG] })).toMatchObject({
      type: 'mission-worker',
    });
    expect(await failureOf(launch(call))).toBe('no subagent is called Mission Worker');
  });
});
