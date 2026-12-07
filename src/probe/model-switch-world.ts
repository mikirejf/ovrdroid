import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

import { TERMINAL_SIZE } from './launch.ts';
import { ledgerHooks } from './ledger.ts';
import type { Screen } from './model-switch-read.ts';
import { cutChunk } from './model-switch-read.ts';
import { stdoutOf } from './run.ts';
import type { Session } from './session.ts';
import { openSession } from './session.ts';
import { pieces, replyText, STUB_END, streamEvents } from './stub-model.ts';
import { TerminalScreen } from './terminal-screen.ts';
import { parseParents } from './tree.ts';

const ROOT = '/tmp/ovrdroid-model-switch';
const POLL_MS = 50;
const ORPHAN_EXIT_MS = 10_000;
const INIT_PID = 1;
export const STATUS_LINE_PREFIX = 'SL';
const ANTHROPIC_MODELS = 10;
const OPENAI_MODELS = 7;
const CHAT_MODELS = 7;
export const START_MODEL = 'Anthropic 1';
export const DEFAULT_EFFORT = 'medium';

const STATUS_LINE_SCRIPT = [
  '#!/usr/bin/env python3',
  'import json, os, subprocess, sys',
  'payload = json.load(sys.stdin)',
  'model = payload.get("model", {}) or {}',
  'name = model.get("display_name") or model.get("id") or "Unknown model"',
  'cwd = payload.get("cwd") or os.getcwd()',
  'try:',
  '    subprocess.run(["git", "--no-optional-locks", "branch", "--show-current"], cwd=cwd, capture_output=True, text=True, check=False)',
  'except OSError:',
  '    pass',
  `print("${STATUS_LINE_PREFIX} " + name + " [" + str(model.get("reasoning_effort")) + "]")`,
  '',
].join('\n');

export interface ReplyPace {
  chars: number;
  chunk: number;
  gapMs: number;
}

interface CustomModel {
  id: string;
  model: string;
  index: number;
  displayName: string;
  provider: string;
  baseUrl: string;
  apiKey: string;
  maxOutputTokens: number;
  noImageSupport: boolean;
  enableThinking?: boolean;
  reasoningEffort?: string;
  maxContextLimit?: number;
}

export function modelId(displayName: string): string {
  return `custom:${displayName.toLowerCase().replaceAll(' ', '-')}`;
}

type ModelSpec = Pick<CustomModel, 'displayName' | 'provider' | 'baseUrl'> & Partial<CustomModel>;

function customModels(url: string): CustomModel[] {
  const specs: ModelSpec[] = [];
  for (let at = 1; at <= ANTHROPIC_MODELS; at += 1) {
    specs.push({
      displayName: `Anthropic ${at}`,
      provider: 'anthropic',
      baseUrl: url,
      enableThinking: true,
      reasoningEffort: at % 2 === 1 ? 'xhigh' : 'high',
    });
  }
  for (let at = 1; at <= OPENAI_MODELS; at += 1) {
    specs.push({
      displayName: `OpenAI ${at}`,
      provider: 'openai',
      baseUrl: `${url}/v1`,
      enableThinking: true,
      maxContextLimit: 272_000,
      reasoningEffort: at % 2 === 1 ? 'xhigh' : 'medium',
    });
  }
  for (let at = 1; at <= CHAT_MODELS; at += 1) {
    specs.push({
      displayName: `Chat ${at}`,
      provider: 'generic-chat-completion-api',
      baseUrl: `${url}/v1`,
      noImageSupport: true,
    });
  }
  const models: CustomModel[] = [];
  for (const [index, spec] of specs.entries()) {
    models.push({
      id: modelId(spec.displayName),
      model: spec.displayName.toLowerCase().replaceAll(' ', '-'),
      index,
      apiKey: 'stub',
      maxOutputTokens: 128_000,
      noImageSupport: false,
      ...spec,
    });
  }
  return models;
}

interface ChatDelta {
  role?: string;
  content?: string;
}

function chatLine(delta: ChatDelta, finish: string | null): string {
  return `data: ${JSON.stringify({ id: 'chatcmpl_stub', object: 'chat.completion.chunk', model: 'stub', choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`;
}

function chatEvents(text: string): string {
  const usage = `data: ${JSON.stringify({ id: 'chatcmpl_stub', object: 'chat.completion.chunk', model: 'stub', choices: [], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } })}\n\n`;
  return `${chatLine({ role: 'assistant', content: text }, null)}${chatLine({}, 'stop')}${usage}data: [DONE]\n\n`;
}

export interface StubServer {
  url: string;
  requests: () => readonly string[];
  stop: () => Promise<void>;
}

export function startStub(reply: ReplyPace): StubServer {
  const encoder = new TextEncoder();
  const events = streamEvents(pieces(replyText(reply.chars), reply.chunk));
  const requests: string[] = [];
  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    idleTimeout: 0,
    async fetch(request) {
      const { pathname } = new URL(request.url);
      if (pathname === '/api/cli/whoami') {
        return Response.json({ userId: 'model-switch-user', orgId: 'model-switch-org' });
      }
      if (pathname === '/api/feature-flags') {
        return Response.json({ flags: {}, configs: {} });
      }
      if (request.method !== 'POST') {
        return new Response('not found', { status: 404 });
      }
      await request.text();
      if (pathname.endsWith('/messages')) {
        requests.push('anthropic');
        const body = new ReadableStream<Uint8Array>({
          async start(controller) {
            for (const [index, text] of events.entries()) {
              if (index > 0) {
                await delay(reply.gapMs);
              }
              controller.enqueue(encoder.encode(text));
            }
            controller.close();
          },
        });
        return new Response(body, { headers: { 'content-type': 'text/event-stream' } });
      }
      if (pathname.endsWith('/chat/completions')) {
        requests.push('chat');
        return new Response(chatEvents(`Stub chat reply. ${STUB_END}`), {
          headers: { 'content-type': 'text/event-stream' },
        });
      }
      return new Response('not found', { status: 404 });
    },
  });
  return {
    url: `http://127.0.0.1:${server.port}`,
    requests: () => requests,
    stop: async () => {
      await server.stop(true);
    },
  };
}

interface DefaultSettings {
  model: string;
  reasoningEffort: string;
  autonomyLevel: string;
  autonomyMode: string;
  interactionMode: string;
  specModeModel: string;
  specModeReasoningEffort: string;
}

interface Settings {
  customModels: CustomModel[];
  sessionDefaultSettings: DefaultSettings;
  sessionTitleModel: string;
  statusLine: { type: string; command: string };
  trustedFolders: Record<string, { trustedAt: string }>;
}

export interface World {
  root: string;
  cwd: string;
  settingsFile: string;
  settings: Settings;
  env: Record<string, string>;
}

function settingsText(settings: Settings): string {
  return JSON.stringify(settings, null, 2);
}

export function makeWorld(url: string): World {
  mkdirSync(ROOT, { recursive: true });
  const root = mkdtempSync(path.join(ROOT, 'run-'));
  const home = path.join(root, 'home');
  const factory = path.join(home, '.factory');
  mkdirSync(factory, { recursive: true });
  mkdirSync(path.join(root, 'cwd'));
  const cwd = realpathSync(path.join(root, 'cwd'));
  const statusLine = path.join(root, 'statusline.py');
  writeFileSync(statusLine, STATUS_LINE_SCRIPT);
  chmodSync(statusLine, 0o755);
  const settingsFile = path.join(factory, 'settings.json');
  const settings: Settings = {
    customModels: customModels(url),
    sessionDefaultSettings: {
      model: modelId(START_MODEL),
      reasoningEffort: DEFAULT_EFFORT,
      autonomyLevel: 'high',
      autonomyMode: 'auto-high',
      interactionMode: 'auto',
      specModeModel: modelId('Anthropic 2'),
      specModeReasoningEffort: 'high',
    },
    sessionTitleModel: modelId(START_MODEL),
    statusLine: { type: 'command', command: statusLine },
    trustedFolders: { [cwd]: { trustedAt: new Date().toISOString() } },
  };
  writeFileSync(settingsFile, settingsText(settings));
  const runtime = path.join(root, 'runtime-settings.json');
  writeFileSync(
    runtime,
    JSON.stringify({ completionSound: 'off', awaitingInputSound: 'off', hooks: ledgerHooks() }),
  );
  return {
    root,
    cwd,
    settingsFile,
    settings,
    env: {
      FACTORY_HOME_OVERRIDE: home,
      FACTORY_API_KEY: 'fk-model-switch-stub',
      FACTORY_API_BASE_URL: url,
      FACTORY_API_BASE_URL_EU: url,
      FACTORY_RUNTIME_SETTINGS_PATH: runtime,
    },
  };
}

async function orphansOf(binary: string): Promise<number[]> {
  const prefix = `${binary} `;
  const rows = parseParents(await stdoutOf(['ps', '-Ao', 'pid,ppid,command']));
  return rows
    .filter((row) => row.ppid === INIT_PID && row.command.startsWith(prefix))
    .map((row) => row.pid);
}

export async function removeWorld(world: World, binary: string): Promise<void> {
  const deadline = performance.now() + ORPHAN_EXIT_MS;
  for (
    let orphans = await orphansOf(binary);
    orphans.length > 0;
    orphans = await orphansOf(binary)
  ) {
    if (performance.now() > deadline) {
      throw new Error(
        `${binary} left processes ${orphans.join(', ')} running after ${ORPHAN_EXIT_MS}ms, still free to write into ${world.root}`,
      );
    }
    await delay(POLL_MS);
  }
  rmSync(world.root, { recursive: true, force: true });
}

export type SettingsChurn = 'other-default' | 'same-bytes' | 'chmod';
export const SETTINGS_CHURN: readonly SettingsChurn[] = ['other-default', 'same-bytes', 'chmod'];

export const OTHER_SESSION_MODEL = 'Chat 2';

export function churnSettings(world: World, churn: SettingsChurn): void {
  if (churn === 'chmod') {
    chmodSync(world.settingsFile, 0o600);
    return;
  }
  if (churn === 'other-default') {
    world.settings.sessionDefaultSettings.model = modelId(OTHER_SESSION_MODEL);
    world.settings.sessionDefaultSettings.reasoningEffort = 'low';
  }
  writeFileSync(world.settingsFile, settingsText(world.settings));
}

export interface Rig {
  session: Session;
  screens: () => readonly Screen[];
  view: () => readonly string[];
  mark: () => number;
  sinceMs: () => number;
}

export async function openRig(binary: string, world: World): Promise<Rig> {
  const screen = new TerminalScreen(TERMINAL_SIZE.cols, TERMINAL_SIZE.rows);
  let markedAt = performance.now();
  let screens: Screen[] = [];
  let held = '';
  const session = await openSession(binary, {
    env: world.env,
    cwd: world.cwd,
    collect: false,
    onData: (text) => {
      const cut = cutChunk(held, text);
      held = cut.held;
      const { parts } = cut;
      for (const [index, part] of parts.entries()) {
        screen.feed(part);
        if (index < parts.length - 1) {
          screens.push({
            atMs: performance.now() - markedAt,
            rows: screen.physicalRows('viewport'),
          });
        }
      }
    },
  });
  return {
    session,
    screens: () => screens,
    view: () => screen.physicalRows('viewport'),
    mark: () => {
      screens = [];
      markedAt = performance.now();
      return markedAt;
    },
    sinceMs: () => performance.now() - markedAt,
  };
}

export interface Wait<T> {
  read: (rows: readonly string[]) => T | undefined;
  timeoutMs: number;
  what: string;
}

export async function waitFor<T>(rig: Rig, { read, timeoutMs, what }: Wait<T>): Promise<T> {
  const deadline = performance.now() + timeoutMs;
  for (;;) {
    const value = read(rig.view());
    if (value !== undefined) {
      return value;
    }
    if (performance.now() > deadline) {
      throw new Error(`${what} did not show within ${timeoutMs}ms`);
    }
    await delay(POLL_MS);
  }
}
