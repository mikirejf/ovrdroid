import { copyFileSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import type { Command } from 'commander';

import { count, guard, MS_PER_SECOND, say } from '../cli.ts';
import type { JsonObject } from './bodies.ts';
import { isRecord, toJson } from './bodies.ts';
import { withLiveDir } from './live-session.ts';
import { runStubExec } from './stub-exec.ts';
import { streamEvents, stubSettings } from './stub-model.ts';
import {
  describePrompt,
  outputStyleId,
  promptRequest,
  readPrompt,
} from './system-prompt-report.ts';

const DEFAULT_MODEL = 'claude-opus-5-5';
const DEFAULT_TIMEOUT_S = 60;
const PROMPT = 'Say hello.';
const STYLE_FILE_EXTENSION = '.md';

function isStyleFile(style: string): boolean {
  return style.endsWith(STYLE_FILE_EXTENSION);
}

export interface SystemPromptOptions {
  model: string;
  lookFor: readonly string[];
  outputStyle?: string;
  dump?: string;
  timeout: number;
}

function selectedStyle(cwd: string, style: string): string {
  if (!isStyleFile(style)) {
    return style;
  }
  const factoryDir = path.join(cwd, '.factory');
  const styles = path.join(factoryDir, 'output-styles');
  mkdirSync(styles, { recursive: true });
  const staged = path.join(styles, path.basename(style));
  copyFileSync(style, staged);
  return outputStyleId(realpathSync(factoryDir), staged);
}

function serveRequests() {
  const requests: JsonObject[] = [];
  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    async fetch(request) {
      if (request.method !== 'POST' || !new URL(request.url).pathname.endsWith('/messages')) {
        return new Response('not found', { status: 404 });
      }
      const body = toJson(await request.json());
      if (!isRecord(body)) {
        return new Response('not a JSON object', { status: 400 });
      }
      requests.push(body);
      return new Response(streamEvents(['hello']).join(''), {
        headers: { 'content-type': 'text/event-stream' },
      });
    },
  });
  return {
    url: `http://127.0.0.1:${server.port}`,
    requests,
    stop: async () => {
      await server.stop(true);
    },
  };
}

async function sentRequest(binary: string, dir: string, options: SystemPromptOptions) {
  const cwd = path.join(dir, 'work');
  mkdirSync(cwd);
  const stub = serveRequests();
  const settings = stubSettings(stub.url, options.model);
  const settingsFile = path.join(dir, 'settings.json');
  const style =
    options.outputStyle === undefined
      ? {}
      : { outputStyle: selectedStyle(cwd, options.outputStyle) };
  writeFileSync(settingsFile, JSON.stringify({ ...settings, ...style }));
  try {
    await runStubExec(binary, {
      cwd,
      settingsFile,
      model: settings.sessionDefaultSettings.model,
      prompt: PROMPT,
      timeoutMs: options.timeout * MS_PER_SECOND,
    });
    const found = promptRequest(stub.requests);
    if (found === undefined) {
      throw new Error(
        `the stub saw ${stub.requests.length} requests and none carried a system prompt`,
      );
    }
    return found;
  } finally {
    await stub.stop();
  }
}

export async function systemPrompt(binary: string, options: SystemPromptOptions): Promise<void> {
  say(
    `a stub custom model whose registry model is ${options.model} runs one droid exec turn; the first request's system prompt is read, no real model call is made`,
  );
  const request = await withLiveDir(
    'system-prompt',
    async (dir) => await sentRequest(binary, dir, options),
  );
  if (options.dump !== undefined) {
    writeFileSync(options.dump, JSON.stringify(request, null, 2));
  }
  const reading = readPrompt(request, options.lookFor);
  say(describePrompt(reading));
  if (
    options.outputStyle !== undefined &&
    isStyleFile(options.outputStyle) &&
    reading.outputStyle === undefined
  ) {
    throw new Error(
      `the style file ${options.outputStyle} never reached the system prompt: the OutputStyleSetting flag is off, the probe folder is untrusted, or Droid no longer names style files the way outputStyleId does`,
    );
  }
}

export function registerSystemPromptCommand(program: Command): void {
  program
    .command('system-prompt')
    .description(
      'what system prompt does droid exec send a model, and does it carry a given phrase? A local stub stands in for the model, so this makes no real model call; the prompt is built before the request leaves, so the stub sees what the real model would. Prints the Communication section, the output style block if one is appended and, per --look-for phrase, whether the system prompt contains it',
    )
    .argument('<binary>')
    .option('--model <id>', 'registry model the stub custom model stands in for', DEFAULT_MODEL)
    .option('--look-for <phrases...>', 'phrases to look for in the system prompt', [])
    .option(
      '--output-style <style>',
      'output style to select: a built-in id such as default or concise, or a path to a .md style file, which is staged as a project style in the throwaway work folder',
    )
    .option('--dump <file>', 'write the whole first request body to <file>')
    .option('--timeout <s>', 'seconds to wait for the exec turn', count, DEFAULT_TIMEOUT_S)
    .action(guard(systemPrompt));
}
