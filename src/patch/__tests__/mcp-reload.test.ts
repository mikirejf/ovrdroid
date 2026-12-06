import { describe, expect, test } from 'bun:test';

import { holePattern, literalParts } from '../tokens.ts';
import { dormantWorld, liveWorld, SERVER } from './mcp-idle-harness.test-support.ts';
import { STOCK_RELOAD_KEEPS, STOCK_RELOAD_METHOD } from './mcp-reload-stock.test-support.ts';
import { stockDroid } from './stock-scanner.test-support.ts';

const IDENTITIES = { [SERVER]: 'user-a' };

function copiesInBundle(text: string): number {
  const parts = literalParts(text);
  const pattern = new RegExp(holePattern(text).source, 'gu');
  return (stockDroid ?? [])
    .filter((module) => parts.every((part) => module.text.includes(part)))
    .reduce((total, module) => total + [...module.text.matchAll(pattern)].length, 0);
}

describe.skipIf(stockDroid === undefined)('the reload fixture is copied from the bundle', () => {
  test.each([
    ['keep predicate', STOCK_RELOAD_KEEPS],
    ['reloadServers', STOCK_RELOAD_METHOD],
  ])('%s occurs exactly once', (_name, text) => {
    expect(copiesInBundle(text)).toBe(1);
  });
});

describe('reloading servers that are dormant', () => {
  test('a server dormant from the tools cache keeps its connection identity and survives a reload', async () => {
    const world = await dormantWorld(IDENTITIES);
    const record = world.hub.servers[SERVER];

    expect(world.dormant).toBe(true);
    expect(record?.identity).toBe('user-a');

    const report = await world.hub.reloadServers();

    expect(report).toMatchObject({
      stoppedServers: [],
      startedServers: [],
      unchangedServers: [SERVER],
    });
    expect(world.hub.servers[SERVER]).toBe(record);
    expect(world.dormant).toBe(true);
    expect(world.spawned).toEqual([]);
    expect(world.closed).toEqual([]);
  });

  test('a server the idle stop made dormant keeps its connection identity and survives a reload', async () => {
    const world = await liveWorld(IDENTITIES);
    expect(world.hub.servers[SERVER]?.identity).toBe('user-a');

    world.fireIdle();
    await world.stopped();
    const record = world.hub.servers[SERVER];

    expect(world.dormant).toBe(true);
    expect(record?.identity).toBe('user-a');
    expect(world.closed).toHaveLength(1);

    const report = await world.hub.reloadServers();

    expect(report).toMatchObject({
      stoppedServers: [],
      startedServers: [],
      unchangedServers: [SERVER],
    });
    expect(world.hub.servers[SERVER]).toBe(record);
    expect(world.dormant).toBe(true);
    expect(world.spawned).toHaveLength(1);
    expect(world.closed).toHaveLength(1);
  });

  test('a changed connection identity still replaces the dormant server on reload', async () => {
    const world = await dormantWorld(IDENTITIES);
    const record = world.hub.servers[SERVER];
    world.hub.userConnectionIdentities[SERVER] = 'user-b';

    const report = await world.hub.reloadServers();

    expect(report).toMatchObject({
      stoppedServers: [SERVER],
      startedServers: [SERVER],
      unchangedServers: [],
    });
    expect(world.hub.servers[SERVER]).not.toBe(record);
    expect(world.hub.servers[SERVER]?.identity).toBe('user-b');
    expect(world.dormant).toBe(true);
    expect(world.spawned).toEqual([]);
    await world.stopped();
  });
});
