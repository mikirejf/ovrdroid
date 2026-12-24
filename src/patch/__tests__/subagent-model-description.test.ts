import { describe, expect, test } from 'bun:test';

import { rebasePatch } from '../rebase.ts';
import { subagentModelPatches, TASK_HELPERS } from '../subagent-model-patches.ts';
import { patchNamed, payloadFunction } from './payload.test-support.ts';

const STOCK_TOOL = Object.freeze({
  id: 'task-cli',
  description: 'Delegate a task.',
  inputSchema: { local: true },
  isTopLevelTool: true,
});

interface Tool extends Omit<typeof STOCK_TOOL, 'description'> {
  description: string;
}

class Executor {
  toolId = 'task-cli';
}

interface Registration {
  tool: Tool;
  executorFactory: () => Executor;
}

type Catalog = () => readonly string[];

const VALIDATOR = `${patchNamed(subagentModelPatches, 'droid-validator-lists-model-ids').replace}return e}`;

const registration = payloadFunction<[() => Tool, Catalog, typeof Executor], Registration>(
  ['s3e', 'cC', 'ke'],
  `class Ra{${VALIDATOR}}${TASK_HELPERS}return{${patchNamed(subagentModelPatches, 'task-description-lists-model-ids').replace}}`,
);

function register(catalog: Catalog): Registration {
  return registration(() => STOCK_TOOL, catalog, Executor);
}

describe('the registered Task description lists model ids', () => {
  test('preserves the tool and executor', () => {
    const result = register(() => ['builtin', 'shared', 'custom:one', 'shared']);
    expect(result.tool).toEqual({
      ...STOCK_TOOL,
      description:
        'Delegate a task.\n\nModel ids the `model` field takes in this session: inherit, builtin, shared, custom:one.',
    });
    expect(result.tool.inputSchema).toBe(STOCK_TOOL.inputSchema);
    expect(result.executorFactory()).toBeInstanceOf(Executor);
    expect(result.executorFactory().toolId).toBe(STOCK_TOOL.id);
    expect(STOCK_TOOL.description).toBe('Delegate a task.');
  });

  test('a registration refresh reads current ids and does not append twice', () => {
    let custom = 'custom:old';
    const catalog = () => ['builtin', 'shared', custom];
    expect(register(catalog).tool.description).toContain('custom:old.');
    custom = 'custom:new';
    const { description } = register(catalog).tool;
    expect(description).toContain('custom:new.');
    expect(description).not.toContain('custom:old');
    expect(description.split('Model ids')).toHaveLength(2);
  });
});

test('the fusion Task schema advertises tiers only for worker and explorer', () => {
  const stock =
    'var Ng="Optional complexity tier. A built-in subagent runs on this session\'s worker model at light and medium, ' +
    'and on a stronger, costlier model at heavy. Ignored for custom subagents, which run on their configured model ' +
    'and reasoning effort, or on this session\'s when they inherit.";return{complexity:{description:Ng}};';
  const patch = patchNamed(subagentModelPatches, 'task-fusion-complexity-description');
  const { find, replace } = rebasePatch(patch, [stock]);
  const schema = payloadFunction<[], { complexity: { description: string } }>(
    [],
    stock.replace(find, replace),
  )();
  expect(schema.complexity.description).toBe(
    'Optional complexity tier, one of light, medium, heavy. ' +
      'Only the built-ins worker and explorer take a tier; every custom agent refuses one.',
  );
});
