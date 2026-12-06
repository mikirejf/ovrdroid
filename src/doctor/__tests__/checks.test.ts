import { describe, expect, test } from 'bun:test';

import type { McpConfig, McpServerEntry } from '../checks.ts';
import { checkMcpConfig } from '../checks.ts';
import { scanMcpConfig } from '../scan.ts';

function configOf(entry: McpServerEntry): McpConfig {
  return { mcpServers: { 'chrome-devtools': entry } };
}

describe('checkMcpConfig flags the package wrapper', () => {
  test('npx with the server package is a footgun', () => {
    const found = checkMcpConfig(
      configOf({ command: 'npx', args: ['-y', 'chrome-devtools-mcp@latest'] }),
      'user',
    );
    expect(found).toHaveLength(1);
    expect(found[0]?.id).toBe('npm-exec-wrapper');
    expect(found[0]?.server).toBe('chrome-devtools');
  });

  test('a pinned entry point is clean', () => {
    expect(
      checkMcpConfig(
        configOf({
          command: 'node',
          args: ['/Users/x/.npm/_npx/hash/node_modules/chrome-devtools-mcp/bin.js'],
        }),
        'user',
      ),
    ).toHaveLength(0);
  });

  test('missing shapes yield nothing rather than throwing', () => {
    expect(checkMcpConfig('nope', 'user')).toHaveLength(0);
    expect(checkMcpConfig(null, 'user')).toHaveLength(0);
    expect(checkMcpConfig({}, 'user')).toHaveLength(0);
    expect(checkMcpConfig({ mcpServers: null }, 'user')).toHaveLength(0);
    expect(checkMcpConfig({ mcpServers: { broken: null } }, 'user')).toHaveLength(0);
    expect(checkMcpConfig(configOf({ command: 'node', args: [] }), 'user')).toHaveLength(0);
  });

  test('one bad server among good ones reports only the bad one', () => {
    const found = checkMcpConfig(
      {
        mcpServers: {
          pinned: { command: 'node', args: ['/x/bin.js'] },
          wrapped: { command: 'npx', args: ['-y', 'chrome-devtools-mcp@latest'] },
        },
      },
      'user',
    );
    expect(found.map((item) => item.server)).toEqual(['wrapped']);
  });
});

describe('scan tolerates a missing or broken file', () => {
  test('a wrapper config on disk is found', () => {
    const path = `${import.meta.dir}/mcp-wrapper.fixture.json`;
    expect(scanMcpConfig(path, 'user').map((item) => item.server)).toEqual(['chrome-devtools']);
  });
});
