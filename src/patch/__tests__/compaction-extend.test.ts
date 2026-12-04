import { afterEach, describe, expect, test } from 'bun:test';

import {
  ASK_ID_PREFIX,
  compactionPatches,
  REUSE_GLOBAL,
  SUMMARIZE_LINE,
} from '../compaction-patches.ts';
import { patchNamed, payloadFunction } from './payload.test-support.ts';

interface Block {
  type: string;
  text: string;
  cache_control?: { type: string };
}

interface Message {
  id: string;
  role: string;
  content: Block[];
}

interface Snapshot {
  preparedHistory: Message[];
  odExtend: (ask: Message) => Message[];
}

type Extension = Message[] | string;

interface Published {
  snapshot: (sessionId: string) => Snapshot | undefined;
  send: (core: null, request: Partial<Snapshot>) => Promise<string>;
  extend: (snapshot: Snapshot, unseen: readonly Message[], text: string) => Promise<Extension>;
}

const EXPORTS = patchNamed(compactionPatches, 'compaction-reuse-exports').replace;
const SEND = patchNamed(compactionPatches, 'compaction-reuse-send').replace;
const EXTENDER = patchNamed(compactionPatches, 'compaction-reuse-extender').replace;
const INSTRUCTION = `You are the summarizer.\n\n${SUMMARIZE_LINE}`;
const BREAKPOINT = { type: 'ephemeral' };

function textMessage(id: string, role = 'user', text = id): Message {
  return { id, role, content: [{ type: 'text', text }] };
}

function cachedMessage(id: string): Message {
  return { id, role: 'user', content: [{ type: 'text', text: id, cache_control: BREAKPOINT }] };
}

function withoutBreakpoints(message: Message): Message {
  return { ...message, content: message.content.map(({ type, text }) => ({ type, text })) };
}

const LAST_REPLY = textMessage('last-reply', 'assistant');

interface StoredSnapshot {
  snapshot: Snapshot & { capturedAt: number };
}

function publish(stored = new Map<string, StoredSnapshot>()): Published {
  return payloadFunction<[Map<string, StoredSnapshot>], Published>(
    ['yi'],
    `var LJ=240000;${SEND}return"sender"}${EXPORTS}return globalThis.${REUSE_GLOBAL}`,
  )(stored);
}

interface Rebuild {
  asks: Message[];
  snapshot: Snapshot;
}

function rebuildingSnapshot(build: (ask: Message) => Message[]): Rebuild {
  const asks: Message[] = [];
  return {
    asks,
    snapshot: {
      preparedHistory: [cachedMessage('turn-1'), cachedMessage('turn-2')],
      odExtend: (ask) => {
        asks.push(ask);
        return build(ask);
      },
    },
  };
}

function nextRequest(ask: Message): Message[] {
  return [
    cachedMessage('turn-1'),
    textMessage('turn-2'),
    LAST_REPLY,
    { ...ask, content: ask.content.map((block) => ({ ...block, cache_control: BREAKPOINT })) },
  ];
}

afterEach(() => {
  Reflect.deleteProperty(globalThis, REUSE_GLOBAL);
});

describe('compaction-reuse-exports', () => {
  test('publishes the snapshot reader and the one-shot sender', async () => {
    const published = publish();
    expect(published.snapshot('none')).toBeUndefined();
    expect(await published.send(null, {})).toBe('sender');
  });

  test('reads the snapshot out of its stored entry and drops one older than four minutes', () => {
    const { snapshot } = rebuildingSnapshot(nextRequest);
    const fresh = { ...snapshot, capturedAt: Date.now() };
    const published = publish(
      new Map([
        ['fresh', { snapshot: fresh }],
        ['stale', { snapshot: { ...snapshot, capturedAt: Date.now() - 300_000 } }],
      ]),
    );
    expect(published.snapshot('fresh')).toBe(fresh);
    expect(published.snapshot('stale')).toBeUndefined();
  });

  test('extends the snapshot history with every message the snapshot missed', async () => {
    const { asks, snapshot } = rebuildingSnapshot(nextRequest);
    const history = await publish().extend(snapshot, [LAST_REPLY], INSTRUCTION);
    expect(history).toEqual([...snapshot.preparedHistory, LAST_REPLY]);
    expect(Array.isArray(history) && history[1]).toBe(snapshot.preparedHistory[1]);
    expect(asks).toHaveLength(1);
    expect(asks[0]?.role).toBe('user');
    expect(asks[0]?.id.startsWith(ASK_ID_PREFIX)).toBe(true);
    expect(asks[0]?.content).toEqual([{ type: 'text', text: INSTRUCTION }]);
  });

  test('accepts a rebuilt prefix that differs from the snapshot only in cache breakpoints', async () => {
    const { snapshot } = rebuildingSnapshot((ask) => [
      ...nextRequest(ask)
        .slice(0, 2)
        .map((message) => withoutBreakpoints(message)),
      ...nextRequest(ask).slice(2),
    ]);
    expect(await publish().extend(snapshot, [LAST_REPLY], INSTRUCTION)).toEqual([
      ...snapshot.preparedHistory,
      LAST_REPLY,
    ]);
  });

  test('refuses a rebuilt prefix whose content differs from the snapshot', async () => {
    const { snapshot } = rebuildingSnapshot((ask) => [
      cachedMessage('turn-1'),
      textMessage('turn-2', 'user', 'turn-2 with an image dropped'),
      ...nextRequest(ask).slice(2),
    ]);
    expect(await publish().extend(snapshot, [LAST_REPLY], INSTRUCTION)).toBe('prefix-mismatch');
  });

  test('refuses a rebuild that is not longer than the snapshot', async () => {
    const { snapshot } = rebuildingSnapshot((ask) => [cachedMessage('turn-1'), ask]);
    expect(await publish().extend(snapshot, [LAST_REPLY], INSTRUCTION)).toBe('prefix-mismatch');
  });

  test('refuses a rebuild that does not end with the summary request', async () => {
    const { snapshot } = rebuildingSnapshot((ask) => nextRequest(ask).slice(0, 3));
    expect(await publish().extend(snapshot, [LAST_REPLY], INSTRUCTION)).toBe('prefix-mismatch');
  });

  test('refuses a rebuild that leaves out a message the snapshot missed', async () => {
    const { snapshot } = rebuildingSnapshot(nextRequest);
    const dropped = textMessage('interrupted-tool-result');
    expect(await publish().extend(snapshot, [LAST_REPLY, dropped], INSTRUCTION)).toBe(
      'unseen-messages',
    );
  });
});

interface Conversion {
  rawHistory: Message[];
  lastSummary: string;
  reminders: string[];
  keepHistoryReminders: boolean;
  includeUserMessageIds: boolean;
  chatThreadOf: ThreadOf;
  mentionsMembers: boolean;
}

interface ThreadOf {
  threadsOf: Message[];
}

interface Converted {
  converted: Conversion;
}

interface CacheOptions {
  sessionId: string;
  modelId: string;
  oneHourConversationCache?: boolean;
}

interface Prepared {
  prepared: Converted;
  options: CacheOptions;
}

interface LoopState {
  llmCore: {
    prepareMessagesWithCaching: (messages: Converted, options: CacheOptions) => Prepared;
  };
  params: { getConversationHistory: () => Message[] };
  lastSummaryRef: string;
}

interface Stored {
  sessionId: string;
  odExtend: (ask: Message) => Promise<Prepared>;
}

describe('compaction-reuse-extender', () => {
  test.each([true, false])(
    'rebuilds the live history and its chat threads with the snapshot options (mentions members: %p)',
    async (mentionsMembers) => {
      const includeUserMessageIds = !mentionsMembers;
      const history = [textMessage('turn-1')];
      const loop: LoopState = {
        llmCore: {
          prepareMessagesWithCaching: (messages, options) => ({ prepared: messages, options }),
        },
        params: { getConversationHistory: () => history },
        lastSummaryRef: 'summary at snapshot',
      };
      const stored: Stored[] = [];
      const reminders = ['tool catalog', 'skills reminder', 'subagent reminder'];
      const cacheOptions: CacheOptions = {
        sessionId: 'session',
        modelId: 'model',
        oneHourConversationCache: true,
      };
      const capture = payloadFunction<unknown[], Stored>(
        ['Yn', 'Ot', 'jt', '_t', 'DJ', 'Yt', 'ss', 'Di'],
        `let jn={sessionId:"s",${EXTENDER}return jn`,
      );
      const snapshot = capture.call(
        loop,
        (input: Conversion): Converted => ({ converted: input }),
        reminders,
        true,
        cacheOptions,
        (entry: Stored) => {
          stored.push(entry);
        },
        includeUserMessageIds,
        mentionsMembers,
        async (raw: Message[]): Promise<ThreadOf> => {
          await Promise.resolve();
          return { threadsOf: raw };
        },
      );

      expect(stored).toEqual([snapshot]);
      loop.lastSummaryRef = 'summary written later';
      history.push(LAST_REPLY);
      const ask = textMessage('ask');
      const rebuilt = await snapshot.odExtend(ask);
      expect(rebuilt).toEqual({
        prepared: {
          converted: {
            rawHistory: [textMessage('turn-1'), LAST_REPLY, ask],
            lastSummary: 'summary at snapshot',
            reminders: ['tool catalog', 'skills reminder', 'subagent reminder'],
            keepHistoryReminders: true,
            includeUserMessageIds,
            chatThreadOf: { threadsOf: [textMessage('turn-1'), LAST_REPLY, ask] },
            mentionsMembers,
          },
        },
        options: cacheOptions,
      });
      expect(rebuilt.options).toBe(cacheOptions);
      const next = await snapshot.odExtend(textMessage('next-ask'));
      expect(next.options).toBe(cacheOptions);
    },
  );
});
