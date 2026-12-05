import { describe, expect, test } from 'bun:test';

import { patchSource } from '../../binary/apply.ts';
import { patches } from '../patches.ts';
import { rebaseAll } from '../rebase.ts';
import { blockEnd } from '../tokens.ts';
import { describeStrayNames, patchNamed, payloadFunction, rebasedNamed } from './payload.ts';
import { requireStock, stockDroid } from './stock-scanner.ts';

const NAMES = [
  'gate-first-turn-on-ide-connect',
  'session-worker-starts-mcp-in-background',
] as const;
const selected = NAMES.map((name) => patchNamed(patches, name));

function site(name: string) {
  const app = requireStock();
  const list = [patchNamed(selected, name)];
  const rebase = rebasedNamed(
    rebaseAll(
      list,
      app.map((module) => module.text),
    ),
    name,
  );
  const module = patchSource(app, list).find((entry) => entry.text.includes(rebase.replace));
  if (module === undefined) {
    throw new Error(`no patched module carries ${name}`);
  }
  return { rebase, text: module.text };
}

const MCP_STATUS_WARNING = { sessionId: 'session' };
const READINESS_LABELS = { sessionId: 'session', turnId: 'turn', outcome: 'degraded' };

interface Gate {
  awaitMcpReadinessBeforeAgentTurnIfEnabled: (
    turn: string,
    request?: string,
  ) => Promise<typeof MCP_STATUS_WARNING | undefined>;
}

interface TimerHandle {
  unref: () => void;
}

function gateWorld(ide: Promise<null> | null, block: boolean) {
  const { rebase, text } = site(NAMES[0]);
  const at = text.indexOf(rebase.replace);
  const start = text.lastIndexOf('async awaitMcpReadinessBeforeAgentTurnIfEnabled(', at);
  const open = text.indexOf('{', start);
  const method = text.slice(start, blockEnd(text, open) + 1);
  const bindings =
    /await (?<phase>[\w$]+)\(\{step:"mcp_readiness",run:\(\)=>this\.awaitMcpReadinessBeforeAgentTurn\([^)]*\),labelsOf:\(\{outcome:[\w$]+\}\)=>\(\{[^}]*,outcome:(?<outcomeLabel>[\w$]+)\(/u.exec(
      method,
    )?.groups;
  if (bindings?.['phase'] === undefined || bindings['outcomeLabel'] === undefined) {
    throw new Error('the stock readiness phase instrumentation changed');
  }
  const readiness = { outcome: 'executefailed', mcpStatusWarning: MCP_STATUS_WARNING };
  const events: (string | typeof READINESS_LABELS)[] = [];
  const timers: { run: () => void; ms: number; unrefed: boolean }[] = [];
  const cleared: TimerHandle[] = [];
  const setTimer = (run: () => void, ms: number): TimerHandle => {
    const timer = { run, ms, unrefed: false };
    timers.push(timer);
    return {
      unref: () => {
        timer.unrefed = true;
      },
    };
  };
  const phase = async (options: {
    step: string;
    run: () => Promise<typeof readiness>;
    labelsOf: (result: typeof readiness) => typeof READINESS_LABELS;
  }) => {
    events.push(options.step);
    const result = await options.run();
    events.push(options.labelsOf(result));
    return result;
  };
  const gate = payloadFunction<
    [typeof phase, (value: string) => string, typeof setTimer, (timer: TimerHandle) => void],
    Gate
  >(
    [bindings['phase'], bindings['outcomeLabel'], 'setTimeout', 'clearTimeout'],
    `return {${method}}`,
  )(
    phase,
    (value) => (value === 'executefailed' ? 'degraded' : value),
    setTimer,
    (timer) => {
      cleared.push(timer);
    },
  );
  Object.assign(gate, {
    ideInitPromise: ide,
    refreshMcpListeners: () => events.push('refresh'),
    isBlockOnStartupLoadEnabled: () => block,
    sessionController: { getSessionId: () => 'session' },
    awaitMcpReadinessBeforeAgentTurn: async (turn: string, request: string) => {
      events.push(`${turn}:${request}`);
      return await Promise.resolve(readiness);
    },
  });
  return { gate, events, timers, cleared };
}

interface WorkerOptions {
  inputFormat?: string;
  outputFormat?: string;
  listTools?: boolean;
  enabledTools?: string[];
  additionalTools?: string[];
  disabledTools?: string[];
  restrictTools?: string[];
  onlyTools?: string[];
  addTools?: string[];
  removeTools?: string[];
}

interface WorkerDeps {
  blockOnStartupLoad: boolean;
  startMcp: () => Promise<void>;
  waitForSettle: () => Promise<void>;
  waitForUserCloudMcpServers: () => Promise<void>;
  startBackgroundTask: (phase: string, run: () => Promise<void>) => void;
  runBlockingPhase: (phase: string, run: () => Promise<void>) => Promise<void>;
}

function declaredFunction(text: string, name: string) {
  const header = new RegExp(`(?<![\\w$.])function ${name.replaceAll('$', '\\$')}\\(`, 'u').exec(
    text,
  );
  if (header === null) {
    throw new Error(`the worker's module no longer declares ${name}`);
  }
  const open = text.indexOf('{', header.index);
  return text.slice(header.index, blockEnd(text, open) + 1);
}

function workerWorld() {
  const { rebase, text } = site(NAMES[1]);
  const named = (name: string) => rebase.renames[name] ?? name;
  const at = text.indexOf(rebase.replace);
  const start = text.lastIndexOf('async function ', at);
  const open = text.indexOf('){', start) + 1;
  const body = text.slice(open, blockEnd(text, open) + 1);
  const guard =
    /^\{if\((?<jsonRpcOutput>[\w$]+)\([\w$]+\)&&(?<requiresOrgPolicy>[\w$]+)\(\)\)return;/u.exec(
      body,
    )?.groups;
  const jsonRpcOutput = guard?.['jsonRpcOutput'];
  const requiresOrgPolicy = guard?.['requiresOrgPolicy'];
  const predicate = declaredFunction(text, named('Zi'));
  const modeCheck = jsonRpcOutput === undefined ? '' : declaredFunction(text, jsonRpcOutput);
  const run = payloadFunction<
    [() => boolean],
    (options: WorkerOptions, deps: WorkerDeps) => Promise<void>
  >(
    requiresOrgPolicy === undefined ? [] : [requiresOrgPolicy],
    `${predicate};${modeCheck};return async(${named('e')},${named('t')})=>${body}`,
  );
  const execute = async (options: WorkerOptions, block: boolean, orgPolicy = false) => {
    const events: string[] = [];
    const startMcp = async () => {
      events.push('start');
      await Promise.resolve();
    };
    await run(() => orgPolicy)(options, {
      blockOnStartupLoad: block,
      startMcp,
      waitForSettle: async () => {
        events.push('settled');
        await Promise.resolve();
      },
      waitForUserCloudMcpServers: async () => {
        await Promise.resolve();
      },
      startBackgroundTask: (phase, task) => {
        expect(task).toBe(startMcp);
        events.push(`background:${phase}`);
      },
      runBlockingPhase: async (phase, task) => {
        events.push(`blocking:${phase}`);
        await task();
      },
    });
    return events;
  };
  return { run: execute, guarded: guard !== undefined };
}

let builtWorker: ReturnType<typeof workerWorld> | undefined;
function worker() {
  builtWorker ??= workerWorld();
  return builtWorker;
}

describeStrayNames(selected);

describe.skipIf(stockDroid === undefined)('gate-first-turn-on-ide-connect', () => {
  test('waits for IDE connection before the MCP gate, retaining stock phase instrumentation', async () => {
    const ide = Promise.withResolvers<null>();
    const world = gateWorld(ide.promise, true);
    const result = world.gate.awaitMcpReadinessBeforeAgentTurnIfEnabled('turn', 'request');
    expect(world.events).toEqual(['refresh']);
    expect(world.timers.map(({ ms, unrefed }) => [ms, unrefed])).toEqual([[5000, true]]);
    ide.resolve(null);
    expect(await result).toBe(MCP_STATUS_WARNING);
    expect(world.events).toEqual(['refresh', 'mcp_readiness', 'turn:request', READINESS_LABELS]);
    expect(world.cleared).toHaveLength(1);
  });

  test('still waits for IDE when MCP blocking is disabled', async () => {
    const ide = Promise.withResolvers<null>();
    const world = gateWorld(ide.promise, false);
    let done = false;
    const result = (async () => {
      const warning = await world.gate.awaitMcpReadinessBeforeAgentTurnIfEnabled('turn');
      done = true;
      return warning;
    })();
    await Bun.sleep(0);
    expect(done).toBe(false);
    ide.resolve(null);
    expect(await result).toBeUndefined();
    expect(done).toBe(true);
    expect(world.events).toEqual(['refresh']);
  });

  test('an IDE failure does not reject the turn', async () => {
    const world = gateWorld(Promise.reject(new Error('IDE disconnected')), true);
    await world.gate.awaitMcpReadinessBeforeAgentTurnIfEnabled('turn');
    expect(world.events).toEqual(['refresh', 'mcp_readiness', 'turn:turn', READINESS_LABELS]);
    expect(world.cleared).toHaveLength(1);
  });

  test('the five-second bound releases an unresponsive IDE connection', async () => {
    const ide = Promise.withResolvers<null>();
    const world = gateWorld(ide.promise, true);
    const result = world.gate.awaitMcpReadinessBeforeAgentTurnIfEnabled('turn');
    expect(world.events).toEqual(['refresh']);
    expect(world.timers).toHaveLength(1);
    world.timers[0]?.run();
    await result;
    expect(world.events).toEqual(['refresh', 'mcp_readiness', 'turn:turn', READINESS_LABELS]);
    expect(world.cleared).toHaveLength(1);
    ide.resolve(null);
  });

  test('without IDE initialization it proceeds without creating a timer', async () => {
    const world = gateWorld(null, true);
    await world.gate.awaitMcpReadinessBeforeAgentTurnIfEnabled('turn');
    expect(world.events).toEqual(['refresh', 'mcp_readiness', 'turn:turn', READINESS_LABELS]);
    expect(world.timers).toEqual([]);
    expect(world.cleared).toEqual([]);
  });
});

describe.skipIf(stockDroid === undefined)('session-worker-starts-mcp-in-background', () => {
  test('JSON-RPC startup backgrounds MCP even when startup blocking is enabled', async () => {
    const { run } = worker();
    expect(await run({ inputFormat: 'stream-jsonrpc' }, true)).toEqual(['background:mcp_init']);
    expect(await run({ inputFormat: 'stream-jsonrpc' }, false)).toEqual(['background:mcp_init']);
  });

  test('other modes retain the startup-blocking setting', async () => {
    const { run } = worker();
    expect(await run({}, true)).toEqual(['blocking:mcp_init', 'start', 'settled']);
    expect(await run({}, false)).toEqual(['background:mcp_init']);
    expect(await run({ inputFormat: 'stream-json' }, false)).toEqual([
      'blocking:mcp_init',
      'start',
      'settled',
    ]);
  });

  test('tool enumeration still blocks for JSON-RPC workers', async () => {
    const { run } = worker();
    expect(await run({ inputFormat: 'stream-jsonrpc', listTools: true }, true)).toEqual([
      'blocking:mcp_init',
      'start',
      'settled',
    ]);
  });

  test.each([
    'enabledTools',
    'additionalTools',
    'disabledTools',
    'restrictTools',
    'onlyTools',
    'addTools',
    'removeTools',
  ])('%s validation still waits for MCP tools', async (key) => {
    const { run } = worker();
    expect(await run({ inputFormat: 'stream-jsonrpc', [key]: ['MCP:fixture'] }, true)).toEqual([
      'blocking:mcp_init',
      'start',
      'settled',
    ]);
  });
});

describe.skipIf(stockDroid === undefined)('worker startup under a required org policy', () => {
  const jsonRpc = { inputFormat: 'stream-jsonrpc', outputFormat: 'stream-jsonrpc' };

  test.skipIf(stockDroid === undefined || !worker().guarded)(
    'JSON-RPC output defers MCP to org-policy admission, whatever startup blocking says',
    async () => {
      expect(await worker().run(jsonRpc, true, true)).toEqual([]);
      expect(await worker().run(jsonRpc, false, true)).toEqual([]);
      expect(await worker().run({ outputFormat: 'stream-jsonrpc' }, true, true)).toEqual([]);
    },
  );

  test.skipIf(stockDroid === undefined || !worker().guarded)(
    'tool enumeration still starts MCP under the policy',
    async () => {
      expect(await worker().run({ ...jsonRpc, listTools: true }, true, true)).toEqual([
        'blocking:mcp_init',
        'start',
        'settled',
      ]);
    },
  );

  test('other output formats are unaffected by the policy', async () => {
    expect(await worker().run({}, true, true)).toEqual(['blocking:mcp_init', 'start', 'settled']);
    expect(await worker().run({}, false, true)).toEqual(['background:mcp_init']);
    expect(await worker().run({ inputFormat: 'stream-jsonrpc' }, true, true)).toEqual([
      'background:mcp_init',
    ]);
  });

  test('JSON-RPC output without the policy still backgrounds MCP', async () => {
    expect(await worker().run(jsonRpc, true)).toEqual(['background:mcp_init']);
    expect(await worker().run(jsonRpc, false)).toEqual(['background:mcp_init']);
  });
});
