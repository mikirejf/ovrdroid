import { describe, expect, test } from 'bun:test';

import { REFUSED_ENV_NAME } from './mcp-hub-stand.test-support.ts';
import {
  HTTP_CONFIG,
  HubWorld,
  SERVER,
  STDIO_CONFIG,
  TOOLS,
} from './mcp-idle-harness.test-support.ts';

const CONFIG = {
  ...STDIO_CONFIG,
  env: { SHARED: 'configured', EXTRA: 'server', [REFUSED_ENV_NAME]: 'from config' },
};

describe.each(['cold start', 'dormant wake'] as const)('%s', (start) => {
  test.each(['success', 'failure'] as const)(
    'merges stdio env without refused names and releases preparation after %s',
    async (outcome) => {
      const world = new HubWorld({ [SERVER]: CONFIG });
      if (start === 'dormant wake') {
        world.seedCache(TOOLS, SERVER, CONFIG);
        await world.hub.addServer(SERVER, CONFIG);
      }
      expect(world.spawned).toEqual([]);
      Object.assign(world.env, { SHARED: 'inherited', BASE: 'process' });
      world.hub.cwd = '/project';
      world.spawnCwd = '/sandbox/project';
      world.failSpawns = Number(outcome === 'failure');
      const finishSpawn = world.hold('spawn');
      const connection = Promise.allSettled([
        start === 'dormant wake'
          ? world.hub.callTool(SERVER, 'click')
          : world.hub.addServer(SERVER, CONFIG),
      ]);
      await world.reached('spawn');

      expect(world.prepared).toHaveLength(1);
      expect(world.prepared[0]).toMatchObject({
        cwd: '/project',
        command: STDIO_CONFIG.command,
        configuredEnvKeys: ['SHARED', 'EXTRA'],
      });
      expect(world.spawned).toHaveLength(1);
      expect(world.spawned[0]).toMatchObject({ cwd: '/sandbox/project' });
      expect(world.spawned[0]?.env).toEqual({
        SHARED: 'configured',
        EXTRA: 'server',
        BASE: 'process',
      });
      expect(world.spawned[0]).not.toHaveProperty('release');
      expect(world.released).toEqual([]);

      finishSpawn();
      const [result] = await connection;

      const settled = result.status === 'rejected' ? String(result.reason) : result.status;
      expect(settled).toBe(outcome === 'failure' ? 'Error: spawn failed' : 'fulfilled');
      expect(world.released).toEqual(world.prepared);
      expect(world.released[0]).toBe(world.prepared[0]);
    },
  );
});

test('a dormant server and its wake keep the era negotiation stock chose for the connection', async () => {
  const world = new HubWorld();
  world.era = 'modern';
  world.seedCache();
  await world.hub.addServer(SERVER, STDIO_CONFIG);
  expect(world.dormant).toBe(true);
  expect(world.hub.servers[SERVER]?.eraNegotiation).toBe(true);

  await world.hub.callTool(SERVER, 'click');
  expect(world.dormant).toBe(false);
  expect(world.hub.servers[SERVER]?.eraNegotiation).toBe(true);
});
describe('reporting successful remote tool calls', () => {
  test.each([
    ['http success', { config: HTTP_CONFIG, isError: false, expected: [SERVER] }],
    ['http error result', { config: HTTP_CONFIG, isError: true, expected: [] }],
    ['stdio success', { config: STDIO_CONFIG, isError: false, expected: [] }],
  ] as const)(
    'reports only remote successes: %s',
    async (_label, { config, isError, expected }) => {
      const succeeded: string[] = [];
      const world = new HubWorld({ [SERVER]: config }, (name) => {
        succeeded.push(name);
      });
      world.toolResult = { ...world.toolResult, isError };
      world.hub.userConnectionIdentities[SERVER] = 'user-a';
      await world.hub.addServer(SERVER, config);

      expect(await world.hub.callTool(SERVER, 'click')).toEqual(world.toolResult);
      expect<readonly string[]>(succeeded).toEqual(expected);
    },
  );
});
