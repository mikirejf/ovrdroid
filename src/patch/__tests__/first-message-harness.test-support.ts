import { patchSource } from '../../binary/apply.ts';
import type { App } from '../../binary/graph.ts';
import { patches } from '../patches.ts';
import type { Rebase } from '../rebase.ts';
import { rebaseAll } from '../rebase.ts';
import { blockEnd } from '../tokens.ts';
import { joinApp, patchNamed, payloadFunction, rebasedNamed } from './payload.test-support.ts';
import type { Stand } from './session-mention-scope.test-support.ts';
import { scoped, scopeOver } from './session-mention-scope.test-support.ts';

const NAMES = [
  'first-message-shows-at-once',
  'first-message-shows-at-once-keeps-handle',
  'escape-twice-stops-turn',
  'escape-twice-reaches-stop',
] as const;

type Name = (typeof NAMES)[number];

export interface Sites {
  text: string;
  rebase: (name: Name) => Rebase;
}

export function patchedSites(app: App): Sites {
  const list = NAMES.map((name) => patchNamed(patches, name));
  const rebased = rebaseAll(
    list,
    app.map((module) => module.text),
  );
  return {
    text: joinApp(patchSource(app, list)),
    rebase: (name) => rebasedNamed(rebased, name),
  };
}

export function renamed(rebase: Rebase): (name: string) => string {
  return (name) => rebase.renames[name] ?? name;
}

export function arrowAt(text: string, start: number): string {
  const open = text.indexOf('=>{', start) + 2;
  return text.slice(start, blockEnd(text, open) + 1);
}

export function arrowBefore(text: string, rebase: Rebase): string {
  const at = text.indexOf(rebase.replace);
  if (at === -1) {
    throw new Error(`the ${rebase.name} payload is missing from the patched source`);
  }
  return arrowAt(text, text.lastIndexOf('async(', at));
}

export type Groups = (name: string) => string;

export function groups(source: string, pattern: RegExp, what: string): Groups {
  const found = pattern.exec(source)?.groups;
  if (found === undefined) {
    throw new Error(`the stock ${what} no longer matches ${pattern.source}`);
  }
  return (name) => {
    const value = found[name];
    if (value === undefined) {
      throw new Error(`the stock ${what} has no ${name} group`);
    }
    return value;
  };
}

// oxlint-disable-next-line typescript/no-unnecessary-type-parameters
export function evaluate<Fn>(source: string, stubs: Map<string, Stand>): Fn {
  return payloadFunction<[ReturnType<typeof scopeOver>], Fn>(
    ['$ODscope'],
    scoped(source),
  )(scopeOver(stubs));
}

interface Message {
  id: string;
  content: Content;
}

interface Content {
  text: string;
  images?: readonly ImageAttachment[] | undefined;
  files?: readonly Attachment[] | undefined;
}

interface ImageAttachment {
  base64Data: string;
  mimeType: string;
  textOffset: number;
}

interface Attachment {
  type: string;
  mediaType: string;
  data: string;
}

interface SendOptions extends Omit<Content, 'text'> {
  queuePlacement?: string;
}

interface Optimistic extends Content {
  requestId: string;
  messageId: string;
  queuePlacement: string;
  role?: string;
}

interface Handle {
  remove: () => void;
  isConfirmed: () => boolean;
}

function addOptimistic(
  manager: FakeManager | null | undefined,
  message: Optimistic,
): Handle | undefined {
  if (manager?.getDroidWorkingState() !== 'idle' || message.queuePlacement !== 'end_of_turn') {
    return undefined;
  }
  const { requestId, text, images, files } = message;
  manager.addOptimisticMessage(requestId, {
    id: message.messageId,
    content: { text, images, files },
  });
  return {
    remove: () => {
      manager.removeOptimisticMessage(requestId);
    },
    isConfirmed: () => manager.getOptimisticMessage(requestId) === undefined,
  };
}

interface SendInput extends SendOptions {
  message: string;
}

type KeyEvent = Record<string, boolean>;

export class FakeManager {
  state = 'idle';
  readonly optimistic = new Map<string, Message>();
  added = 0;
  readonly firstAdded = Promise.withResolvers<null>();

  getDroidWorkingState(): string {
    return this.state;
  }

  setThinking(): void {
    this.state = 'thinking';
  }

  stopStreaming(): void {
    this.state = 'idle';
  }

  addOptimisticMessage(key: string, message: Message): void {
    this.added += 1;
    this.firstAdded.resolve(null);
    this.optimistic.set(key, message);
  }

  removeOptimisticMessage(key: string): void {
    this.optimistic.delete(key);
  }

  getOptimisticMessage(key: string): object | undefined {
    return this.optimistic.get(key);
  }

  readonly store = { getInteractionMode: () => 'auto' };
  readonly messages = new Map<string, Message>();

  getStore() {
    return this.store;
  }

  getMessage(id: string) {
    return this.messages.get(id);
  }

  shown(): string[] {
    return [...this.optimistic.values()].map((message) => message.content.text);
  }
}

export interface Sent {
  sessionId: string;
  requestId: string;
  text: string;
}

export interface SendWorld {
  readonly managers: Map<string, FakeManager>;
  readonly sent: Sent[];
  readonly notices: string[];
  currentId: string | null;
  failSend: boolean;
  unarchive?: (id: string) => Promise<null>;
  send: (message: string, options?: SendOptions) => Promise<string>;
  createSession: (id: string | null) => void;
  sessionRequested: () => Promise<null>;
  pressStop: () => void;
}

export function sendWorld(sites: Sites, managers: Map<string, FakeManager>): SendWorld {
  const rebase = sites.rebase('first-message-shows-at-once');
  const named = renamed(rebase);
  const source = arrowAt(
    sites.text,
    sites.text.lastIndexOf(`async(${named('ne')})=>{`, sites.text.indexOf(rebase.replace)),
  );
  const head = groups(
    source,
    /^async\([\w$]+\)=>\{let [\w$]+=(?<client>[\w$]+)\(\),/u,
    'send callback head',
  );
  const ids = groups(
    source,
    /\.requestId\?\?[\w$]+\?\.requestId\?\?(?<generate>[\w$]+)\(\),[\w$]+=[\w$]+\.messageId\?\?[\w$]+\?\.messageId\?\?\k<generate>\(\)/u,
    'send ID generator',
  );
  const pending = groups(
    source,
    /\((?<set>[\w$]+)\.current\.add\([\w$]+\),(?<flag>[\w$]+)\(!0\)/u,
    'pending submission set',
  );
  const refs = groups(
    source,
    /let [\w$]+=[\w$]+\.current\|\|(?<creating>[\w$]+)\.current\?null:(?<live>[\w$]+)\.current/u,
    'session refs',
  );
  const failure = groups(
    source,
    /(?<log>[\w$]+)\([\w$]+,"\[Daemon\] Failed to send message"\);let [\w$]+=[\w$]+\(\);return (?<notice>[\w$]+)\([\w$]+(?:\?\?[\w$]+)?\?(?<describe>[\w$]+)\([\w$]+,[\w$]+\):(?<plain>[\w$]+)\(/u,
    'send failure notice',
  );
  const sent: Sent[] = [];
  const notices: string[] = [];
  const submissions = { current: new Set<() => boolean>() };
  let session = Promise.withResolvers<string | null>();
  let requested = Promise.withResolvers<null>();
  let nextId = 0;
  const world: SendWorld = {
    managers,
    sent,
    notices,
    currentId: null,
    failSend: false,
    send: async () => await Promise.resolve('unbound'),
    createSession: (id) => {
      session.resolve(id);
    },
    sessionRequested: async () => await requested.promise,
    pressStop: () => {
      for (const withdraw of submissions.current) {
        withdraw();
      }
      submissions.current = new Set();
    },
  };
  const client = {
    getSessionStateManager: () => ({ getSessionManager: (id: string) => managers.get(id) ?? null }),
    ensureRemoteSessionReady: () => null,
    unarchiveSession: async (id: string) => await world.unarchive?.(id),
    subscribeToSessionNotifications: () => () => null,
    sendTuiMessage: async (args: Sent & { beforeDispatch: () => boolean }) => {
      await Promise.resolve();
      if (world.failSend) {
        throw new Error('send failed');
      }
      if (args.beforeDispatch()) {
        sent.push({ sessionId: args.sessionId, requestId: args.requestId, text: args.text });
      }
    },
  };
  const stubs = new Map<string, Stand>([
    [head('client'), () => client],
    [
      named('m'),
      () => ({
        getCurrentSessionId: () => world.currentId,
        getCurrentSessionArchivedAt: () => (world.unarchive === undefined ? undefined : 1),
        ensureCurrentSession: async () => await Promise.resolve(world.currentId),
      }),
    ],
    [pending('set'), submissions],
    [pending('flag'), () => null],
    [named('A1'), { current: null }],
    [refs('creating'), { current: null }],
    [refs('live'), { current: null }],
    [
      named('p2'),
      async () => {
        requested.resolve(null);
        return await session.promise;
      },
    ],
    [
      ids('generate'),
      () => {
        nextId += 1;
        return `id-${nextId}`;
      },
    ],
    [named('cT'), (placement: string | undefined) => placement ?? 'end_of_turn'],
    [named('SLe'), addOptimistic],
    [failure('log'), () => null],
    [failure('describe'), (error: Error) => error.message],
    [failure('plain'), (error: Error) => error.message],
    [failure('notice'), (text: string) => notices.push(text)],
  ]);
  const send = evaluate<(input: SendInput) => Promise<string>>(source, stubs);
  world.send = async (message, options) => {
    session = Promise.withResolvers<string | null>();
    requested = Promise.withResolvers<null>();
    return await send({ message, ...options });
  };
  return world;
}

const ESCAPE_STAMP = '__odEscAt';
const ESCAPE_NOW_MS = Date.UTC(2026, 0, 1);
const escapeClock = { now: () => ESCAPE_NOW_MS };

export function inputEscape(sites: Sites): (counted: boolean) => boolean {
  const rebase = sites.rebase('escape-twice-reaches-stop');
  const named = renamed(rebase);
  const opener = `=${named('g')}(`;
  const source = rebase.replace.slice(
    rebase.replace.indexOf(opener) + opener.length,
    rebase.replace.lastIndexOf(',['),
  );
  const handler = evaluate<(count: () => boolean) => () => boolean>(
    `(${named('Hr')})=>${source}`,
    new Map<string, Stand>([
      [named('X'), false],
      ['Date', escapeClock],
    ]),
  );
  return (counted) => handler(() => counted)();
}

export interface EscapeWorld {
  readonly stops: number[];
  readonly dismissals: number[];
  press: (state: { working: string; pending: boolean; recap?: boolean }) => boolean;
  lastSwallowedAgo: (ms: number) => void;
  forget: () => void;
}

export function escapeWorld(sites: Sites): EscapeWorld {
  const rebase = sites.rebase('escape-twice-stops-turn');
  const named = renamed(rebase);
  const at = sites.text.indexOf(rebase.replace);
  const window = sites.text.slice(Math.max(0, at - 400), at + rebase.replace.length);
  const guard =
    /\((?<key>[\w$]+)\)=>\{if\(!(?<is>[\w$]+)\(\k<key>,"escape"\)\)return!1;if\((?<a>[\w$]+)\|\|(?<b>[\w$]+)\|\|(?<c>[\w$]+)\|\|(?<d>[\w$]+)\.current\|\|(?<e>[\w$]+)!==void 0\)return!1;if\((?<shell>[\w$]+)\.isExecuting\)/u;
  const found = groups(window, guard, 'Esc handler guard');
  const start = window.search(guard);
  const source = arrowAt(window, start);
  const stops: number[] = [];
  const dismissals: number[] = [];
  const recap = { current: false };
  const stubs = new Map<string, Stand>([
    [found('is'), (_key: KeyEvent, name: string) => name === 'escape'],
    [found('a'), false],
    [found('b'), false],
    [found('c'), false],
    [found('d'), { current: false }],
    [found('e'), undefined],
    [found('shell'), { isExecuting: false }],
    [named('V3'), () => stops.push(1)],
    [named('Wv'), recap],
    [named('Wd'), { dismiss: () => dismissals.push(1) }],
    ['Date', escapeClock],
  ]);
  const handler = evaluate<(working: string, pending: boolean) => (key: KeyEvent) => boolean>(
    `(${named('Ss')},${named('JC')})=>${source}`,
    stubs,
  );
  return {
    stops,
    dismissals,
    press: ({ working, pending, recap: showing = false }) => {
      recap.current = showing;
      return handler(working, pending)({});
    },
    lastSwallowedAgo: (ms) => {
      Reflect.set(globalThis, ESCAPE_STAMP, ESCAPE_NOW_MS - ms);
    },
    forget: () => {
      Reflect.deleteProperty(globalThis, ESCAPE_STAMP);
    },
  };
}
