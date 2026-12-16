import type { Configs, FakeClient, Listing } from './mcp-hub-types.test-support.ts';

function bareRecord(): Configs {
  const record: Configs = {};
  Object.setPrototypeOf(record, null);
  return record;
}

class McpServerChangedSinceApprovalError extends Error {
  readonly serverName: string;

  constructor(serverName: string) {
    super('The MCP server changed after the call was approved');
    this.name = 'McpServerChangedSinceApprovalError';
    this.serverName = serverName;
  }
}

export const REFUSED_ENV_NAME = 'HOST_CONTROLLED';

function refuseHostControlled(entries: [string, string][]) {
  return {
    env: new Map(entries.filter(([name]) => name !== REFUSED_ENV_NAME)),
    refused: entries.filter(([name]) => name === REFUSED_ENV_NAME).map(([name]) => name),
  };
}

export const HUB_STAND = {
  pUe: () => false,
  ro: () => false,
  Bt: Error,
  kt: { ConnectionClosed: 'CONNECTION_CLOSED' },
  _t: bareRecord,
  qU: McpServerChangedSinceApprovalError,
  e6e: refuseHostControlled,
};

interface Bound {
  signal?: AbortSignal;
  mapError?: (error: Error) => Error;
}

export async function withBound<T>(
  { signal, mapError }: Bound,
  run: (options: { signal: AbortSignal }) => Promise<T>,
): Promise<T> {
  try {
    return await run({ signal: signal ?? new AbortController().signal });
  } catch (error) {
    if (mapError === undefined || !(error instanceof Error)) {
      throw error;
    }
    throw mapError(error);
  }
}

export async function listing(client: FakeClient): Promise<Listing> {
  const { tools } = await client.listTools();
  return {
    client,
    tools,
    callDefinitions: new Map(tools.map((tool) => [tool.name, tool])),
    uncompilableOutputSchemas: [],
  };
}

export function never(): never {
  throw new Error('unreachable in this harness');
}

export function ignore(): void {}
