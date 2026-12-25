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

  test('refuses a rebuilt prefix whose content differs from the snapshot', async () => {
    const { snapshot } = rebuildingSnapshot((ask) => [
      cachedMessage('turn-1'),
      textMessage('turn-2', 'user', 'turn-2 with an image dropped'),
      ...nextRequest(ask).slice(2),
    ]);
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
  senderTitleOf: SenderTitleOf;
  mentionsMembers: boolean;
  shedMedia: ShedMedia;
  stripThinkingSignedBeforeSummary: boolean;
}

interface ShedMedia {
  blocks: string[];
}

type SenderTitleOf = (message: Message) => string;

const senderTitleOf: SenderTitleOf = (message) => `sender of ${message.id}`;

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
    'rebuilds the live history and its chat threads with the snapshot options, shed media and thinking strip (mentions members: %p)',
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
      const shedMedia: ShedMedia = { blocks: ['image at snapshot'] };
      const modelAtSnapshot = { compactThroughLatestSignedThinking: mentionsMembers };
      const capture = payloadFunction<unknown[], Stored>(
        ['Yn', 'Ot', 'jt', '_t', 'DJ', 'Yt', 'ss', 'Di', 'Sm', 'Tf', 'wt'],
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
        async (): Promise<ThreadOf> => {
          await Promise.resolve();
          return { threadsOf: [...history] };
        },
        shedMedia,
        senderTitleOf,
        modelAtSnapshot,
      );

      expect(stored).toEqual([snapshot]);
      loop.lastSummaryRef = 'summary written later';
      modelAtSnapshot.compactThroughLatestSignedThinking = !mentionsMembers;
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
            chatThreadOf: { threadsOf: [textMessage('turn-1'), LAST_REPLY] },
            senderTitleOf,
            mentionsMembers,
            shedMedia,
            stripThinkingSignedBeforeSummary: mentionsMembers,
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
