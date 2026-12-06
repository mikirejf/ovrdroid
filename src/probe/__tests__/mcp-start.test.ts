import { describe, expect, test } from 'bun:test';

import { judgeMcpChildren } from '../mcp-children.ts';
import { readMcpStart } from '../mcp-start.ts';
import { POLL_MS } from '../poll.ts';

const RUNNING = { name: 'fixture', pid: 200, processes: 1 };
const WAIT_MS = POLL_MS * 2;

describe('cold MCP startup readiness', () => {
  test('all servers already running returns on the first read', async () => {
    let reads = 0;
    const first = await readMcpStart(async () => {
      reads += 1;
      return await Promise.resolve([RUNNING, { ...RUNNING, name: 'other', pid: 300 }]);
    }, WAIT_MS);
    expect(reads).toBe(1);
    expect(first.map((reading) => reading.pid)).toEqual([200, 300]);
  });

  test('an empty config returns on the first read and still fails', async () => {
    let reads = 0;
    const first = await readMcpStart(async () => {
      reads += 1;
      return await Promise.resolve([]);
    }, WAIT_MS);
    expect(reads).toBe(1);
    expect(judgeMcpChildren({ first, second: [] }, true).pass).toBe(false);
  });
});
