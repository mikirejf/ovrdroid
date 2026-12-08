import { setTimeout as delay } from 'node:timers/promises';

import type { Measured, Recorder } from './counter-file.ts';
import { endSpan, withRecorder } from './counter-file.ts';
import type { Span } from './counters.ts';
import type { Session } from './session.ts';
import { openSettledSession } from './session.ts';

export const DEFAULT_KEYS = 40;
const IDLE_MS = 2000;
const TRAILING_MS = 400;
const CLEAR_INPUT_LINE = '\u0015';
const MENU_TEXT = '/sessio';
const LETTERS = 'abcdefghijklmnopqrstuvwxyz';

function keysOf(length: number): string {
  return LETTERS.repeat(Math.ceil(length / LETTERS.length)).slice(0, length);
}

async function typed(session: Session, text: string): Promise<Span> {
  const from = performance.now();
  await session.type(text);
  await delay(TRAILING_MS);
  return await endSpan(from);
}

async function measureWindows(session: Session, keys: number): Promise<Measured<object>> {
  const idleFrom = performance.now();
  await delay(IDLE_MS);
  const idle = await endSpan(idleFrom);
  const typing = await typed(session, keysOf(keys));
  await session.type(CLEAR_INPUT_LINE);
  await delay(TRAILING_MS);
  const menu = await typed(session, MENU_TEXT);
  return { reading: {}, spans: { idle, typing, menu } };
}

export async function measureTyping<R extends object>(
  binary: string,
  keys: number,
  recorder: Recorder<R>,
): Promise<R> {
  return await withRecorder(recorder, async (env) => {
    const { session } = await openSettledSession(binary, { env });
    try {
      return await measureWindows(session, keys);
    } finally {
      await session.close();
    }
  });
}
