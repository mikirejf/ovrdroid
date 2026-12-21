import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { MS_PER_SECOND, say } from '../cli.ts';
import { anyFailed, describeVerdicts } from './busy-signal-report.ts';
import { TERMINAL_SIZE } from './launch.ts';
import { send, settle, waitFor } from './rewind.ts';
import type { Session } from './session.ts';
import { openSettledSession } from './session.ts';
import { streamEvents, stubSettings, toolEvents } from './stub-model.ts';
import { TerminalScreen } from './terminal-screen.ts';
import type { Reading, ThaiAnswer, ThaiWidthEvidence } from './thai-width-report.ts';
import {
  answerFor,
  ASCII_TAIL,
  DONE_REPLY,
  MAIN_WORD,
  thaiWidthVerdicts,
  todoList,
  TYPED,
} from './thai-width-report.ts';

const KEY_QUIET_MS = 400;
const KEY_TIMEOUT_MS = 5000;
const EVENT_STREAM = { 'content-type': 'text/event-stream' };

export const DEFAULT_THAI_WIDTH_TIMEOUT_S = 60;

export interface ThaiWidthOptions {
  timeout: number;
}

function eventsFor(answer: ThaiAnswer, callId: string): string[] {
  if (answer === 'todo') {
    return toolEvents({ id: callId, name: 'TodoWrite', input: { todos: todoList() } });
  }
  return streamEvents([answer === 'done' ? DONE_REPLY : 'ok']);
}

function startStub() {
  const callId = `toolu_thaiwidth${crypto.randomUUID().slice(0, 8)}`;
  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    async fetch(request) {
      if (!request.url.endsWith('/messages')) {
        return new Response(null, { status: 404 });
      }
      const answer = answerFor(await request.json());
      return new Response(eventsFor(answer, callId).join(''), { headers: EVENT_STREAM });
    },
  });
  return {
    url: `http://127.0.0.1:${server.port}`,
    stop: async () => {
      await server.stop(true);
    },
  };
}

function shows(rows: () => string[], text: string): true | undefined {
  return rows().some((row) => row.includes(text)) ? true : undefined;
}

async function typedReadings(
  session: Session,
  rows: () => string[],
  first: Reading,
): Promise<Reading[]> {
  const readings = [first];
  for (const [index, key] of Array.from(TYPED).entries()) {
    await session.type(key);
    await session.quiet(KEY_QUIET_MS, KEY_TIMEOUT_MS);
    readings.push({ typed: TYPED.slice(0, index + 1), rows: rows() });
  }
  return readings;
}

async function stages(
  session: Session,
  rows: () => string[],
  timeoutMs: number,
): Promise<ThaiWidthEvidence> {
  await send(session, MAIN_WORD);
  await waitFor(
    'the todo list never showed its last item',
    () => shows(rows, ASCII_TAIL),
    timeoutMs,
  );
  await waitFor('the turn never ended with its reply', () => shows(rows, DONE_REPLY), timeoutMs);
  await settle(session);
  const readings = await typedReadings(session, rows, { typed: '', rows: rows() });
  return { cols: TERMINAL_SIZE.cols, readings };
}

export async function captureThaiWidth(
  binary: string,
  options: ThaiWidthOptions,
): Promise<ThaiWidthEvidence> {
  const stub = startStub();
  const dir = mkdtempSync(path.join(tmpdir(), 'ovrdroid-thai-width-'));
  const settings = path.join(dir, 'settings.json');
  writeFileSync(settings, JSON.stringify(stubSettings(stub.url)));
  const screen = new TerminalScreen(TERMINAL_SIZE.cols, TERMINAL_SIZE.rows);
  try {
    const { session } = await openSettledSession(binary, {
      env: { FACTORY_RUNTIME_SETTINGS_PATH: settings },
      collect: false,
      onData: (text) => {
        screen.feed(text);
      },
    });
    try {
      return await stages(session, () => screen.physicalRows(), options.timeout * MS_PER_SECOND);
    } finally {
      await session.close();
    }
  } finally {
    await stub.stop();
    rmSync(dir, { recursive: true, force: true });
  }
}

export async function thaiWidth(binary: string, options: ThaiWidthOptions): Promise<void> {
  say(
    `a stub model writes a todo list whose long item starts with "น้ำ" and is cut by the pane width, in a ${TERMINAL_SIZE.cols}x${TERMINAL_SIZE.rows} terminal; then ${TYPED.length} keys are typed into the input box one at a time`,
  );
  const verdicts = thaiWidthVerdicts(await captureThaiWidth(binary, options));
  say(describeVerdicts(verdicts));
  if (anyFailed(verdicts)) {
    process.exitCode = 1;
  }
}
