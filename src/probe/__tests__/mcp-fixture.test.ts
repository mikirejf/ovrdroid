import { afterAll, afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { existsSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { readMcpConfig } from '../../doctor/read.ts';
import { makeTempDir } from '../../temp.ts';
import { stdioServers } from '../mcp-children.ts';
import {
  FIXTURE_NAME,
  FIXTURE_SCRIPT,
  FIXTURE_TIMELINE,
  fixtureCatalogs,
  fixtureConfig,
  forgetFixtureCatalogs,
  readFixtureTimeline,
  toolsCacheName,
  writeFixture,
} from '../mcp-fixture.ts';

describe('fixtureConfig is one stdio server the probe can find in ps', () => {
  const config = fixtureConfig('/scratch/dir', '/opt/bun');

  test('its signature is the script path, unique to the scratch dir', () => {
    expect(stdioServers(config)).toEqual([
      { name: FIXTURE_NAME, signature: `/scratch/dir/${FIXTURE_SCRIPT}` },
    ]);
  });
});

describe('toolsCacheName follows the mcp-idle cache key', () => {
  test('another scratch dir is another cache entry, so every run starts cold', () => {
    const one = fixtureConfig('/a', '/opt/bun').mcpServers[FIXTURE_NAME] ?? {};
    const two = fixtureConfig('/b', '/opt/bun').mcpServers[FIXTURE_NAME] ?? {};
    expect(toolsCacheName(FIXTURE_NAME, one)).not.toBe(toolsCacheName(FIXTURE_NAME, two));
  });
});

describe('writeFixture leaves a project Droid loads and a server that answers', () => {
  const dir = makeTempDir('mcp-fixture-test');
  const config = writeFixture(dir, process.execPath);
  afterAll(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  test('the project mcp.json holds the fixture config', () => {
    expect(readMcpConfig(path.join(dir, '.factory', 'mcp.json'))).toEqual(config);
  });
});

describe('the fixture timeline reader', () => {
  test('a fixture that never answered a call left no timeline', () => {
    expect(readFixtureTimeline(path.join('/nonexistent', FIXTURE_TIMELINE))).toEqual([]);
  });
});

describe('fixture catalogs are the persisted tool lists Droid seeds a new session from', () => {
  let dir = '';
  beforeEach(() => {
    dir = makeTempDir('mcp-catalogs-test');
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  const persist = (name: string, serverName: string): void => {
    writeFileSync(path.join(dir, name), JSON.stringify({ serverName, digest: 'd', tools: [] }));
  };

  test('only catalogs of the fixture server are listed, backups included', () => {
    persist('a.json', FIXTURE_NAME);
    persist('a.json.bak', FIXTURE_NAME);
    persist('b.json', 'chrome-devtools');
    writeFileSync(path.join(dir, 'c.json'), 'not json');
    expect([...fixtureCatalogs(dir)].toSorted()).toEqual(['a.json', 'a.json.bak']);
  });

  test('forgetting removes the fixture catalogs written since the mark and nothing else', () => {
    persist('a.json', FIXTURE_NAME);
    persist('b.json', 'chrome-devtools');
    const before = fixtureCatalogs(dir);
    persist('d.json', FIXTURE_NAME);
    persist('e.json', 'chrome-devtools');
    forgetFixtureCatalogs(before, dir);
    expect(existsSync(path.join(dir, 'd.json'))).toBe(false);
    expect(existsSync(path.join(dir, 'a.json'))).toBe(true);
    expect(existsSync(path.join(dir, 'b.json'))).toBe(true);
    expect(existsSync(path.join(dir, 'e.json'))).toBe(true);
  });
});
