import { describe, expect, test } from 'bun:test';

import { DEFAULT_MCP_IDLE_MS } from '../mcp-idle-patches.ts';
import type { ServerConfig } from './mcp-hub-types.test-support.ts';
import {
  FIRST_PID,
  dormantWorld,
  HubWorld,
  liveWorld,
  SERVER,
  STDIO_CONFIG,
  TOOLS,
} from './mcp-idle-harness.test-support.ts';
import { failureOf } from './payload.test-support.ts';
import { isPending } from './pending.test-support.ts';

async function reloadWith(world: HubWorld, config: ServerConfig): Promise<void> {
  await world.hub.removeServer(SERVER);
  world.hub.userMcpConfigs[SERVER] = config;
  await world.hub.addServer(SERVER, config);
}

const HOSTED_CONFIG: ServerConfig = { ...STDIO_CONFIG, type: 'client_hosted' };
const NEW_TOOLS = [...TOOLS, { name: 'navigate_page' }];
const CHANGED_CONFIG = { ...STDIO_CONFIG, args: ['-y', 'chrome-devtools-mcp', '--headless'] };
const MOVED_CONFIG = { ...STDIO_CONFIG, command: 'uvx' };

describe('starting a session', () => {
  test('a cached tool list leaves the server dormant and lists its tools without spawning', async () => {
    const world = await dormantWorld();

    expect(world.dormant).toBe(true);
    expect(world.owned).toEqual(new Set());
    expect(world.spawned).toEqual([]);
    expect(await world.listed()).toEqual(TOOLS);
    expect(world.calls).toEqual([]);
    expect(world.pending).toEqual([]);
  });

  test('without a cache it spawns as before, writes the list to disk and arms the idle timer', async () => {
    const world = new HubWorld();
    await world.hub.addServer(SERVER, STDIO_CONFIG);

    expect(world.spawned).toHaveLength(1);
    expect(world.dormant).toBe(false);

    expect(await world.listed()).toEqual(TOOLS);
    await world.cacheWritten();

    expect(world.cached()).toBe(JSON.stringify(TOOLS));
    expect(world.pending.map((timer) => timer.delay)).toEqual([DEFAULT_MCP_IDLE_MS]);
  });
});

describe('a client-hosted server', () => {
  test('is never made dormant from a cached list, never put to sleep, and never has its list cached', async () => {
    const world = new HubWorld({ [SERVER]: HOSTED_CONFIG });
    world.seedCache(TOOLS, SERVER, HOSTED_CONFIG);
    await world.hub.addServer(SERVER, HOSTED_CONFIG);

    expect(world.dormant).toBe(false);
    expect(world.spawned).toHaveLength(1);
    expect(world.pending).toEqual([]);

    world.files.clear();
    expect(await world.listed()).toEqual(TOOLS);
    await world.hub.callTool(SERVER, 'click');
    await world.refreshed();

    expect(world.cached(SERVER, HOSTED_CONFIG)).toBeUndefined();
    expect(world.pending).toEqual([]);
    expect(world.dormant).toBe(false);
    expect(world.spawned).toHaveLength(1);
  });
});

describe('starting a session for a server that is no longer configured', () => {
  test('a cached server whose config was removed is refused: no record, no tools, the connection rejected', async () => {
    const world = new HubWorld();
    world.seedCache();
    world.hub.openPendingConnection(SERVER, STDIO_CONFIG);
    const call = failureOf(world.hub.callTool(SERVER, 'click'));
    world.unconfigure();

    expect(await world.added(SERVER, STDIO_CONFIG)).toBe(false);

    expect(world.hub.servers[SERVER]).toBeUndefined();
    expect(await call).toContain('Server configuration not found');
    expect(await failureOf(world.listed())).not.toBe('the call did not fail');
    expect(world.spawned).toEqual([]);
  });

  test('a cached server whose config changed to another one is refused', async () => {
    const world = new HubWorld();
    world.seedCache();
    world.hub.userMcpConfigs[SERVER] = CHANGED_CONFIG;

    expect(await world.added(SERVER, STDIO_CONFIG)).toBe(false);

    expect(world.hub.servers[SERVER]).toBeUndefined();
    expect(await failureOf(world.listed())).not.toBe('the call did not fail');
  });

  test('the dormant record keeps the configured config, not the one passed in', async () => {
    const world = new HubWorld();
    world.seedCache();
    const configured = { ...STDIO_CONFIG };
    world.hub.userMcpConfigs[SERVER] = configured;

    expect(await world.added(SERVER, STDIO_CONFIG)).toBe(true);

    expect(world.hub.servers[SERVER]?.config).toBe(configured);
    expect(world.dormant).toBe(true);
    expect(await world.listed()).toEqual(TOOLS);
  });

  test('a restart in flight when a reload removes the server does not bring its cached tools back', async () => {
    const world = await liveWorld();
    const release = world.hold('close');
    const restart = failureOf(world.hub.retryServer(SERVER));
    await world.reached('close');

    world.unconfigure();
    await world.hub.reloadServers();
    release();

    expect(await restart).toContain('Server configuration not found');
    expect(world.hub.servers[SERVER]).toBeUndefined();
    expect(await failureOf(world.listed())).not.toBe('the call did not fail');
    expect(world.alive).toEqual(new Set());
    expect(world.spawned).toHaveLength(1);
  });
});

describe('waking', () => {
  test('the first tool call wakes once and forwards its dispatch listener before sending', async () => {
    const world = await dormantWorld();
    const onDispatched = () => {
      expect(world.calls).not.toContain('callTool:click');
      world.calls.push('dispatched');
      throw new Error('listener failed');
    };

    await world.hub.callTool(SERVER, 'click', {}, 's', 'AGENT', undefined, undefined, onDispatched);

    expect(world.spawned).toHaveLength(1);
    expect(world.dormant).toBe(false);
    expect(world.calls).toContain('callTool:click');
    expect(world.calls.filter((call) => call === 'dispatched')).toHaveLength(1);
  });

  test.each([true, false])(
    'a call that arrives before the server connects waits, then runs on one new process (seeded: %p)',
    async (seeded) => {
      const world = new HubWorld();
      if (seeded) {
        world.seedCache();
      }
      world.hub.openPendingConnection(SERVER, STDIO_CONFIG);

      const call = world.hub.callTool(SERVER, 'click');

      await world.hub.addServer(SERVER, STDIO_CONFIG);
      await call;

      expect(world.spawned).toHaveLength(1);
      expect(world.calls).toContain('callTool:click');
    },
  );

  test('a call that waited while the server was pointed elsewhere fails instead of running there', async () => {
    const world = new HubWorld();
    world.seedCache(TOOLS, SERVER, MOVED_CONFIG);
    world.hub.openPendingConnection(SERVER, STDIO_CONFIG);

    const call = world.hub.callTool(SERVER, 'click');
    world.hub.userMcpConfigs[SERVER] = MOVED_CONFIG;
    await world.hub.addServer(SERVER, MOVED_CONFIG);

    expect(await failureOf(call)).toContain('pointed at another destination');
    expect(world.spawned).toEqual([]);
  });

  test('a catalog change before send prevents dispatch notification and execution', async () => {
    const world = await liveWorld();
    world.era = 'modern';
    const prepared = await world.hub.prepareToolInvocation(SERVER, 'click');
    let checks = 0;
    prepared.isCurrent = () => {
      checks += 1;
      return checks === 1;
    };
    const notify = () => {
      world.calls.push('dispatched');
    };
    world.calls.length = 0;
    const call = world.hub.callTool(SERVER, 'click', {}, 's', 'AGENT', undefined, prepared, notify);
    expect(await failureOf(call)).toContain('catalog changed before execution');
    expect(checks).toBe(2);
    expect(world.calls).toEqual([]);
  });

  test('three concurrent calls share one spawn', async () => {
    const world = await dormantWorld();

    await Promise.all([
      world.hub.callTool(SERVER, 'click'),
      world.hub.callTool(SERVER, 'click'),
      world.hub.callTool(SERVER, 'click'),
    ]);

    expect(world.spawned).toHaveLength(1);
    expect(world.calls.filter((call) => call === 'callTool:click')).toHaveLength(3);
  });

  test('a failed wake fails the call, keeps the server dormant, and the next call retries', async () => {
    const world = await dormantWorld();
    world.failSpawns = 1;

    expect(await failureOf(world.hub.callTool(SERVER, 'click'))).toBe('spawn failed');
    expect(world.dormant).toBe(true);
    expect(world.pending).toEqual([]);

    await world.hub.callTool(SERVER, 'click');

    expect(world.spawned).toHaveLength(2);
    expect(world.dormant).toBe(false);
  });

  test('a config reload during a pending wake leaves no process behind', async () => {
    const world = await dormantWorld();
    const release = world.hold('spawn');
    const call = Promise.allSettled([world.hub.callTool(SERVER, 'click')]);
    await world.reached('spawn');

    const reload = reloadWith(world, CHANGED_CONFIG);
    release();
    await reload;
    await call;
    await world.hub.removeServer(SERVER);

    expect(world.spawned).toHaveLength(2);
    expect(world.alive).toEqual(new Set());
  });
});

describe('refreshing the tool list after a wake', () => {
  test('a changed list rewrites the cache and reports the change', async () => {
    const world = await dormantWorld();
    world.tools = NEW_TOOLS;

    await world.hub.callTool(SERVER, 'click');
    await world.cacheWritten();
    await world.reported();

    expect(world.cached()).toBe(JSON.stringify(NEW_TOOLS));
    expect(world.changed).toEqual([SERVER]);
    expect(await world.listed()).toEqual(NEW_TOOLS);
  });
});

describe('sleeping when idle', () => {
  test('the idle timer puts the server back to sleep and delegates teardown to its transport', async () => {
    const world = await liveWorld();

    world.fireIdle();
    await world.stopped();

    expect(world.dormant).toBe(true);
    expect(world.closed).toEqual([FIRST_PID]);
    expect(world.alive).toEqual(new Set());
    expect(world.owned).toEqual(new Set());
    expect(await world.listed()).toEqual(TOOLS);
  });

  test('an exit during an idle stop waits until the old process is stopped', async () => {
    const world = await liveWorld();
    const release = world.hold('close');
    world.fireIdle();

    const exit = world.hub.removeServer(SERVER);
    expect(await isPending(exit)).toBe(true);
    release();
    await exit;
    world.events.push('exited');

    expect(world.events).toEqual(['closed', 'exited']);
    expect(world.closed).toEqual([FIRST_PID]);
    expect(world.alive).toEqual(new Set());
  });

  test('an exit after a wake that raced an idle stop still waits for the old process', async () => {
    const world = await liveWorld();
    const release = world.hold('close');
    world.fireIdle();
    await world.hub.callTool(SERVER, 'click');
    expect(world.hub.servers[SERVER]).toHaveProperty('$ODMstop');

    const exit = world.hub.removeServer(SERVER);
    expect(await isPending(exit)).toBe(true);
    release();
    await exit;
    world.events.push('exited');

    expect(world.events).toEqual(['closed', 'closed', 'exited']);
    expect(world.spawned).toHaveLength(2);
    expect(world.alive).toEqual(new Set());
  });
});
