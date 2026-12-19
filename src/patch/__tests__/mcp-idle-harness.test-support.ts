import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';

import { patchSource } from '../../binary/apply.ts';
import { BUILD_FLAGS } from '../../binary/build-flags.ts';
import { MCP_TOOLS_KEY_LENGTH, MCP_TOOLS_UNDER_HOME, mcpIdlePatches } from '../mcp-idle-patches.ts';
import { markerStatement } from '../patches.ts';
import { fakeFs } from './mcp-fake-fs.test-support.ts';
import { HUB_STAND, ignore, listing, never, withBound } from './mcp-hub-stand.test-support.ts';
import type {
  Configs,
  Connection,
  FakeClient,
  HubOptions,
  Logger,
  ServerConfig,
  Tool,
  ToolResult,
  Transport,
} from './mcp-hub-types.test-support.ts';
import type { Identities, WorldHub, WorldHubOptions } from './mcp-reload-stock.test-support.ts';
import { RELOAD_STAND, STOCK_RELOAD_HUB_MODULE } from './mcp-reload-stock.test-support.ts';
import { Milestone } from './milestone.test-support.ts';
import { payloadFunction } from './payload.test-support.ts';

export const SERVER = 'chrome-devtools';
export const HOME = '/home/tester';
export const FIRST_PID = 4100;
const MINUTE = 60_000;
const TEARDOWN_BOUND_MS = 7000;

export const STDIO_CONFIG: ServerConfig = {
  type: 'stdio',
  command: 'npx',
  args: ['-y', 'chrome-devtools-mcp'],
};
export const HTTP_CONFIG: ServerConfig = { type: 'http', url: 'https://mcp.example.test/' };
export const TOOLS: Tool[] = [{ name: 'take_screenshot' }, { name: 'click' }];

type HoldKind = 'spawn' | 'call' | 'close' | 'list';

export interface Timer {
  delay: number;
  active: boolean;
  callback: () => void;
  unref: () => void;
}

type Env = Record<string, string>;
type SpawnArgs = Pick<ServerConfig, 'command' | 'url'> & { cwd?: string; env?: Env };

const PATCHED = patchSource(
  [{ name: 'hub.js', text: STOCK_RELOAD_HUB_MODULE }],
  mcpIdlePatches,
)[0].text.replace(markerStatement(mcpIdlePatches, BUILD_FLAGS), '');

export function cacheFileOf(name: string, config: ServerConfig): string {
  const key = createHash('sha256')
    .update(`${name}\0${JSON.stringify(config)}`)
    .digest('hex')
    .slice(0, MCP_TOOLS_KEY_LENGTH);
  return `${HOME}/${MCP_TOOLS_UNDER_HOME}/${key}.json`;
}

export class HubWorld {
  readonly hub: WorldHub;
  readonly files = new Map<string, string>();
  readonly timers: Timer[] = [];
  readonly prepared: SpawnArgs[] = [];
  readonly released: SpawnArgs[] = [];
  readonly spawned: SpawnArgs[] = [];
  readonly closed: number[] = [];
  readonly alive = new Set<number>();
  readonly owned = new Set<number>();
  readonly changed: string[] = [];
  readonly calls: string[] = [];
  readonly events: string[] = [];
  readonly env: Env = {};
  tools: Tool[] = TOOLS;
  toolResult: ToolResult = { content: [{ type: 'text', text: 'ok' }] };
  failSpawns = 0;
  spawnCwd?: string;
  era: 'legacy' | 'modern' = 'legacy';
  private readonly holds = new Map<HoldKind, Promise<boolean>>();
  private readonly reaches = new Map<HoldKind, PromiseWithResolvers<null>>();
  private readonly cacheWrites = new Milestone();
  private readonly reports = new Milestone();
  private readonly listings: Promise<unknown>[] = [];
  private readonly closes: Promise<void>[] = [];
  private nextPid = FIRST_PID;

  constructor(
    configs?: Configs,
    onRemoteToolCallSucceeded?: HubOptions['onRemoteToolCallSucceeded'],
    identities?: Identities,
  ) {
    const logger: Logger = {
      info: ignore,
      warn: ignore,
      error: ignore,
      debug: ignore,
      child: () => logger,
    };
    const stand = {
      ...RELOAD_STAND,
      ...HUB_STAND,
      wi: (value: Configs) => ({ ...value }),
      Xu: () => this.era === 'modern',
      jt: () => this.era === 'modern',
      Vp: (config: ServerConfig) => config.command ?? config.url,
      i: Error,
      N5: ({ values }: { values?: Env }) => values,
      IH: never,
      po: () => this.env,
      $a: (env: Env, overrides: { name: string; value: string }[]) => ({
        ...env,
        ...Object.fromEntries(overrides.map(({ name, value }) => [name, value])),
      }),
      Uu: async (args: SpawnArgs) => {
        this.prepared.push(args);
        return await Promise.resolve({
          ...args,
          cwd: this.spawnCwd ?? args.cwd,
          release: () => {
            this.released.push(args);
          },
        });
      },
      $u: async ({ serverArgs }: { serverArgs: SpawnArgs }) => await this.connect(serverArgs),
      io: async () => await this.connect({}),
      H_: () => 'identity',
      CB: ignore,
      sV: async ({ serverArgs }: { serverArgs: SpawnArgs }) => await this.connect(serverArgs),
      es: () => ({}),
      Xo: never,
      EPe: String,
      H: { addToCounter: ignore },
      LK: TEARDOWN_BOUND_MS,
      AC: withBound,
      bm: () => MINUTE,
      dNe: MINUTE,
      $d: async (pending: Promise<unknown>) => await pending,
      ne: never,
      cV: listing,
      hNe: MINUTE,
      Ts: () => false,
      a7: new AsyncLocalStorage<unknown>(),
      d4: (freshness?: { cacheable: boolean; expiresAtMonotonicMs: number }) =>
        freshness === undefined ||
        (freshness.cacheable && performance.now() < freshness.expiresAtMonotonicMs),
      eqT: JSON.stringify,
      vr: isDeepStrictEqual,
      mV: ignore,
      L0e: ignore,
      SB: Error,
      Tr: TypeError,
      ute: 'header-mismatch',
      yB: { safeParse: (data: ToolResult) => ({ success: true, data }) },
      wv: MINUTE,
      require: (name: string) => this.module(name),
      process: { env: this.env, pid: 1 },
      setTimeout: (callback: () => void, delay: number) => this.schedule(callback, delay),
      clearTimeout: (timer: Timer | undefined) => {
        if (timer !== undefined) {
          timer.active = false;
        }
      },
    };
    const build = payloadFunction<unknown[], new (options: WorldHubOptions) => WorldHub>(
      Object.keys(stand),
      `${PATCHED}return TV`,
    );
    const Hub = build(...Object.values(stand));
    const options: WorldHubOptions & { getClientHostedMcpRelay: () => object } = {
      userMcpConfigs: configs ?? { [SERVER]: STDIO_CONFIG },
      logger,
      getClientHostedMcpRelay: () => ({}),
      onToolsListChanged: async (name) => {
        this.changed.push(name);
        this.reports.reach();
        await this.hub.listToolsForServer(name);
      },
    };
    if (onRemoteToolCallSucceeded !== undefined) {
      options.onRemoteToolCallSucceeded = onRemoteToolCallSucceeded;
    }
    if (identities !== undefined) {
      options.userConnectionIdentities = identities;
    }
    this.hub = new Hub(options);
    const listTools = this.hub.listToolsForServer.bind(this.hub);
    Object.assign(this.hub, {
      listToolsForServer: async (name: string) => {
        const listed = listTools(name);
        this.listings.push(listed);
        return await listed;
      },
      applyToolConfig: (_name: string, tools: Tool[]) => tools,
      persistCatalog: ignore,
      discardCatalog: ignore,
      protocolEraFor: ignore,
      logInvalidToolsTransition: ignore,
      logUncompilableOutputSchemasTransition: ignore,
    });
  }

  async added(name: string, config: ServerConfig): Promise<boolean> {
    await this.hub.addServer(name, config);
    return this.hub.servers[name] !== undefined;
  }

  unconfigure(name = SERVER): void {
    Reflect.deleteProperty(this.hub.userMcpConfigs, name);
  }

  async listed(name = SERVER): Promise<Tool[]> {
    const { tools } = await this.hub.listToolsForServer(name);
    return tools;
  }

  get pending(): Timer[] {
    return this.timers.filter((timer) => timer.active);
  }

  get dormant(): boolean {
    const server = this.hub.servers[SERVER];
    return server !== undefined && '$ODMz' in server;
  }

  seedCache(tools: Tool[] = TOOLS, name = SERVER, config: ServerConfig = STDIO_CONFIG): void {
    this.files.set(cacheFileOf(name, config), JSON.stringify(tools));
  }

  cached(name = SERVER, config: ServerConfig = STDIO_CONFIG): string | undefined {
    return this.files.get(cacheFileOf(name, config));
  }

  fireIdle(): void {
    const [timer, ...rest] = this.pending;
    if (timer === undefined || rest.length > 0) {
      throw new Error(`expected exactly one pending timer, found ${this.pending.length}`);
    }
    timer.active = false;
    timer.callback();
  }

  hold(kind: HoldKind): () => void {
    const held = Promise.withResolvers<boolean>();
    this.holds.set(kind, held.promise);
    this.reaches.set(kind, Promise.withResolvers<null>());
    return () => {
      held.resolve(true);
    };
  }

  async reached(kind: HoldKind): Promise<void> {
    const reach = this.reaches.get(kind);
    if (reach === undefined) {
      throw new Error(`nothing holds ${kind}`);
    }
    await reach.promise;
  }

  async cacheWritten(count = 1): Promise<void> {
    await this.cacheWrites.until(count);
  }

  async reported(count = 1): Promise<void> {
    await this.reports.until(count);
  }

  async refreshed(): Promise<void> {
    const pending = this.listings.splice(0);
    if (pending.length === 0) {
      return;
    }
    await Promise.allSettled(pending);
    await this.refreshed();
  }

  async stopped(): Promise<void> {
    await Promise.all(this.closes);
  }

  private async held(kind: HoldKind): Promise<void> {
    const hold = this.holds.get(kind);
    this.holds.delete(kind);
    this.reaches.get(kind)?.resolve(null);
    await hold;
  }

  private schedule(callback: () => void, delay: number): Timer {
    const timer = { delay, active: true, callback, unref: ignore };
    this.timers.push(timer);
    return timer;
  }

  private async connect(args: SpawnArgs): Promise<Connection> {
    this.spawned.push(args);
    await this.held('spawn');
    if (this.failSpawns > 0) {
      this.failSpawns -= 1;
      throw new Error('spawn failed');
    }
    const pid = this.nextPid;
    this.nextPid += 1;
    this.alive.add(pid);
    this.owned.add(pid);
    return { client: this.client(), transport: this.transport(pid) };
  }

  private transport(pid: number): Transport {
    return {
      pid,
      close: async () => {
        const closing = this.finishClose(pid);
        this.closes.push(closing);
        await closing;
      },
    };
  }

  private async finishClose(pid: number): Promise<void> {
    await this.held('close');
    this.closed.push(pid);
    this.events.push('closed');
    this.alive.delete(pid);
    this.owned.delete(pid);
    await Promise.resolve();
  }

  private client(): FakeClient {
    return {
      transport: {},
      listTools: async () => {
        this.calls.push('listTools');
        return await Promise.resolve({ tools: this.tools });
      },
      callTool: async (request, options) => {
        options?.beforeSend?.();
        this.calls.push(`callTool:${request.name}`);
        await this.held('call');
        return this.toolResult;
      },
      readResource: async (request) => {
        this.calls.push(`readResource:${request.uri}`);
        return await Promise.resolve({ contents: [{ uri: request.uri, text: 'body' }] });
      },
      subscribeResource: async () => {
        this.calls.push('subscribeResource');
        await Promise.resolve();
      },
      unsubscribeResource: async () => {
        this.calls.push('unsubscribeResource');
        await Promise.resolve();
      },
      request: async ({ method }) => {
        await this.held('list');
        return method === 'resources/list'
          ? { resources: [{ uri: 'live://a' }] }
          : { resourceTemplates: [{ uri: 'live://{id}' }] };
      },
      getServerVersion: () => ({ name: 'fake', version: '1' }),
      getNegotiatedProtocolVersion: () => 'protocol',
      getProtocolEra: () => this.era,
      getServerCapabilities: () => ({}),
      setNotificationHandler: ignore,
    };
  }

  private module(name: string) {
    if (name === 'os') {
      return { homedir: () => HOME };
    }
    if (name === 'crypto') {
      return { createHash };
    }
    if (name === 'fs') {
      return fakeFs(this.files, () => {
        this.cacheWrites.reach();
      });
    }
    throw new Error(`unexpected require("${name}")`);
  }
}

export async function dormantWorld(identities?: Identities): Promise<HubWorld> {
  const world = new HubWorld(undefined, undefined, identities);
  world.seedCache();
  await world.hub.addServer(SERVER, STDIO_CONFIG);
  return world;
}

export async function liveWorld(identities?: Identities): Promise<HubWorld> {
  const world = await dormantWorld(identities);
  await world.hub.callTool(SERVER, 'click');
  await world.refreshed();
  return world;
}
