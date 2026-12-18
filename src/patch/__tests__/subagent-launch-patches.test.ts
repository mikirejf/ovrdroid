import { describe, expect, test } from 'bun:test';

import { subagentLaunchPatches } from '../subagent-launch-patches.ts';
import {
  describeStrayNames,
  failureOf,
  patchNamed,
  payloadFunction,
} from './payload.test-support.ts';

describeStrayNames(subagentLaunchPatches);

interface Skill {
  metadata: { name: string; enabled?: boolean; disableModelInvocation?: boolean };
  systemPrompt: string;
  filePath: string;
  validationResult: { valid: boolean; errors: string[] };
}

interface Droid {
  metadata: { name: string; skills?: string[] };
  systemPrompt: string;
}

type Registry = () => Promise<readonly Skill[]>;
type Rewrite = (value: string) => string;
type Subagent = { type: 'custom'; droid: Droid } | { type: 'built_in'; config: { name: string } };
type DroidBuilder = () => Promise<Droid | null>;
type PromptBindings = [v: Subagent, vT: Registry, Lt: Rewrite];
type PromptFactory = (...bindings: PromptBindings) => DroidBuilder;

function skill(name: string, body: string, overrides: Partial<Skill> = {}): Skill {
  return {
    metadata: { name },
    systemPrompt: body,
    filePath: `/home/me/.agents/skills/${name}/SKILL.md`,
    validationResult: { valid: true, errors: [] },
    ...overrides,
  };
}

const POTETO = skill('poteto-mode', '# Poteto\nRead every principle first.');

function registryOf(skills: readonly Skill[], lookups?: { count: number }): Registry {
  return async () => {
    await Promise.resolve();
    if (lookups !== undefined) {
      lookups.count += 1;
    }
    return skills;
  };
}

function normalizeName(value: string): string {
  return value
    .toLowerCase()
    .replaceAll(/[^a-z0-9-]/gu, '-')
    .replaceAll(/-+/gu, '-')
    .replaceAll(/^-|-$/gu, '');
}

function escapeAttribute(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll("'", '&#39;')
    .replaceAll(/[\n\r\t]/gu, ' ');
}

function droidWith(skills: string[] | undefined, name = 'poteto-agent'): Droid {
  const droid: Droid = { metadata: { name }, systemPrompt: 'You are the agent.' };
  if (skills !== undefined) {
    droid.metadata.skills = skills;
  }
  return droid;
}

function droidFactory(): PromptFactory {
  const { replace } = patchNamed(subagentLaunchPatches, 'droid-skills-load-into-system-prompt');
  return payloadFunction<PromptBindings, DroidBuilder>(
    ['v', 'vT', 'Lt'],
    `return async()=>{let ${replace}null;return R}`,
  );
}

function launchedDroid(droid: Droid, registry: readonly Skill[], lookups?: { count: number }) {
  return droidFactory()({ type: 'custom', droid }, registryOf(registry, lookups), normalizeName);
}

function promptFor(
  droid: Droid,
  registry: readonly Skill[],
): () => Promise<{ systemPrompt: string }> {
  return async () => {
    const launched = await launchedDroid(droid, registry)();
    if (launched === null) {
      throw new TypeError('a custom droid launched as nothing');
    }
    return launched;
  };
}

describe('a droid with skills gets each skill body in its system prompt', () => {
  test('the block names the skill and its file, after the droid body', async () => {
    const { systemPrompt } = await promptFor(droidWith(['poteto-mode']), [POTETO])();
    expect(systemPrompt).toBe(
      [
        'You are the agent.',
        '',
        '<skill name="poteto-mode" filePath="/home/me/.agents/skills/poteto-mode/SKILL.md">',
        '# Poteto\nRead every principle first.',
        '</skill>',
      ].join('\n'),
    );
  });

  test('the launched droid keeps every other field, and the loaded droid is left as it was', async () => {
    const droid = droidWith(['poteto-mode']);
    const launched = await launchedDroid(droid, [POTETO])();
    expect(launched?.metadata).toBe(droid.metadata);
    expect(droid.systemPrompt).toBe('You are the agent.');
  });

  test('a skill that the model may not invoke still loads', async () => {
    const hidden = skill('hidden', 'Hidden body.');
    hidden.metadata.disableModelInvocation = true;
    const { systemPrompt } = await promptFor(droidWith(['hidden']), [POTETO, hidden])();
    expect(systemPrompt).toContain('Hidden body.');
    expect(systemPrompt).not.toContain('Read every principle first.');
  });

  test('the file path is escaped like a stock skill block attribute', async () => {
    const path = '/home/me/a&b "c" <d>\te/SKILL.md';
    const odd = skill('poteto-mode', 'Body.', { filePath: path });
    const { systemPrompt } = await promptFor(droidWith(['poteto-mode']), [odd])();
    expect(systemPrompt).toContain(`filePath="${escapeAttribute(path)}"`);
    expect(escapeAttribute(path)).not.toBe(path);
  });

  test('a skill listed twice loads once', async () => {
    const { systemPrompt } = await promptFor(droidWith(['poteto-mode', 'poteto-mode']), [POTETO])();
    expect(systemPrompt.split('<skill name=')).toHaveLength(2);
  });

  test('two spellings of one skill load one block', async () => {
    const { systemPrompt } = await promptFor(droidWith(['Poteto Mode', 'poteto-mode']), [POTETO])();
    expect(systemPrompt.split('<skill name=')).toHaveLength(2);
    expect(systemPrompt).toContain('<skill name="poteto-mode"');
  });
});

describe('a droid without skills keeps the stock system prompt', () => {
  test.each([
    ['no skills field', undefined],
    ['an empty skills list', []],
  ])('%s', async (_label, skills) => {
    const lookups = { count: 0 };
    const droid = droidWith(skills);
    const launched = await launchedDroid(droid, [], lookups)();
    expect(launched?.systemPrompt).toBe(droid.systemPrompt);
    expect(lookups.count).toBe(0);
  });
});

describe('a skill that cannot load fails the launch and names the droid and the skill', () => {
  test('one missing skill fails the launch even when the others exist', async () => {
    expect(await failureOf(promptFor(droidWith(['poteto-mode', 'ghost']), [POTETO])())).toContain(
      '"ghost"',
    );
  });
});
