import type { Configs, FakeClient, Listing } from './mcp-hub-types.test-support.ts';

export function bareRecord(): Configs {
  const record: Configs = {};
  Object.setPrototypeOf(record, null);
  return record;
}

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
