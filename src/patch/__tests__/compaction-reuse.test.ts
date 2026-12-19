import { describe, expect, test } from 'bun:test';

import {
  EXTENDED,
  FALLBACK_SUMMARY,
  INSTRUCTION,
  LAST_REPLY,
  MAX_TOKENS,
  MODEL,
  REUSED_SUMMARY,
  SEEN,
  SESSION,
  SNAPSHOT,
  TURN,
  buildSummarize,
  calls,
  failWith,
  freshSignal,
  installHarness,
  script,
} from './compaction-reuse-harness.test-support.ts';

installHarness();

async function failureOf(run: Promise<unknown>): Promise<Error | undefined> {
  try {
    await run;
  } catch (error) {
    return error instanceof Error ? error : new Error(String(error));
  }
  return undefined;
}

describe('compaction-reuse-prefix', () => {
  test('sends the last request prefix with the summarizer prompt appended', async () => {
    const summarize = buildSummarize(undefined, freshSignal());
    expect(await summarize({ modelId: MODEL })).toEqual({ content: REUSED_SUMMARY });

    expect(calls.fallback).toBe(0);
    expect(calls.snapshot).toEqual([SESSION]);
    expect(calls.extend).toEqual([]);
    expect(calls.core).toEqual([
      { emitLlmRetryStatus: true, messageCallType: 'compaction', tools: SNAPSHOT.tools },
    ]);
    expect(calls.send).toEqual([
      {
        modelId: MODEL,
        isSpecMode: false,
        reasoningEffort: 'low',
        systemMessage: SNAPSHOT.systemMessage,
        preparedHistory: SNAPSHOT.preparedHistory,
        instruction: INSTRUCTION,
        maxTokensOverride: MAX_TOKENS,
        sessionId: SESSION,
        turnId: TURN,
      },
    ]);
    expect(calls.logged.map((line) => line.compact)).toEqual(['reuse']);
  });

  test('tracks the model whose refusal stock would rethrow, on reuse and fallback', async () => {
    const summarize = buildSummarize(undefined, freshSignal());
    expect(summarize.lastModel()).toBe('initial-model');
    await summarize({ modelId: MODEL });
    expect(summarize.lastModel()).toBe(MODEL);
    await summarize({ modelId: 'fallback-model' });
    expect(summarize.lastModel()).toBe('fallback-model');
  });

  test('falls back when there is no snapshot', async () => {
    script.snapshot = undefined;
    const summarize = buildSummarize(undefined, freshSignal());
    expect(await summarize({ modelId: MODEL })).toEqual({ content: FALLBACK_SUMMARY });
    expect(calls.send).toHaveLength(0);
    expect(calls.logged.map((line) => line.compact)).toEqual(['no-snapshot']);
  });

  test('extends the prefix with the messages the snapshot missed', async () => {
    const summarize = buildSummarize(undefined, freshSignal(), [...SEEN, LAST_REPLY]);
    expect(await summarize({ modelId: MODEL })).toEqual({ content: REUSED_SUMMARY });
    expect(calls.extend).toEqual([[['last-reply'], INSTRUCTION]]);
    expect(calls.send[0]?.preparedHistory).toEqual(EXTENDED);
    expect(calls.send[0]?.instruction).toBe(INSTRUCTION);
    expect(calls.fallback).toBe(0);
    expect(calls.logged.map((line) => line.compact)).toEqual(['reuse-extended']);
  });

  test.each(['prefix-mismatch', 'unseen-messages'])(
    'falls back when the extension is refused with %s',
    async (refusal) => {
      script.extend = () => refusal;
      const summarize = buildSummarize(undefined, freshSignal(), [...SEEN, LAST_REPLY]);
      expect(await summarize({ modelId: MODEL })).toEqual({ content: FALLBACK_SUMMARY });
      expect(calls.send).toHaveLength(0);
      expect(calls.fallback).toBe(1);
      expect(calls.logged.map((line) => line.compact)).toEqual([refusal]);
    },
  );

  test('falls back when the snapshot belongs to another model', async () => {
    const summarize = buildSummarize(undefined, freshSignal());
    expect(await summarize({ modelId: 'other-model' })).toEqual({ content: FALLBACK_SUMMARY });
    expect(calls.send).toHaveLength(0);
    expect(calls.logged.map((line) => line.compact)).toEqual(['other-model']);
  });

  test('an abort during the request surfaces instead of falling back', async () => {
    const signal = freshSignal();
    script.reply = failWith('aborted', () => {
      signal.aborted = true;
    });
    const summarize = buildSummarize(undefined, signal);
    const failure = await failureOf(summarize({ modelId: MODEL }));
    expect(failure?.message).toBe('aborted');
    expect(calls.fallback).toBe(0);
  });

  test('an aborted stream that returns partial text is not accepted as a summary', async () => {
    const signal = freshSignal();
    script.reply = async () => {
      signal.aborted = true;
      return await Promise.resolve({ content: '<summary>unfinished partial summary' });
    };
    const summarize = buildSummarize(undefined, signal);
    const failure = await failureOf(summarize({ modelId: MODEL }));
    expect(failure?.name).toBe('AbortError');
    expect(failure?.message).toBe('Compaction aborted');
    expect(calls.fallback).toBe(0);
    expect(calls.logged).toEqual([]);
  });
});
