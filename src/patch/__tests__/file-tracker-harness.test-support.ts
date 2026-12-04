import { afterAll, beforeAll } from 'bun:test';
import { EventEmitter } from 'node:events';
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import type fsPromises from 'node:fs/promises';
import { utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import nodePath from 'node:path';

import {
  beforeCall,
  callEnd,
  CREDIT_NOTE,
  HOOK_DIFF_NOTE,
  fileTrackerPatches,
} from '../file-tracker-patches.ts';
import { patchNamed, payloadFunction } from './payload.test-support.ts';

interface Entry {
  mtime: Date;
  toolCallId: string;
  operation: string;
}

export class FakeTracker {
  fileTimestamps = new Map<string, Entry>();
  readonly refreshed: string[] = [];
  private readonly holds = new Map<string, PromiseWithResolvers<null>>();
  private readonly reaches = new Map<string, PromiseWithResolvers<null>>();

  hold(path: string) {
    const held = Promise.withResolvers<null>();
    const reach = Promise.withResolvers<null>();
    this.holds.set(path, held);
    this.reaches.set(path, reach);
    return {
      reached: reach.promise,
      release: () => {
        held.resolve(null);
      },
    };
  }

  track(path: string, toolCallId: string, operation: string): void {
    this.fileTimestamps.set(path, { mtime: statSync(path).mtime, toolCallId, operation });
  }

  async trackFileOperation(path: string, toolCallId: string, operation: string): Promise<void> {
    this.reaches.get(path)?.resolve(null);
    await this.holds.get(path)?.promise;
    this.refreshed.push(path);
    if (existsSync(path)) {
      this.track(path, toolCallId, operation);
    }
  }

  hasFileChangedExternally(path: string): boolean {
    const entry = this.fileTimestamps.get(path);
    return entry !== undefined && statSync(path).mtime.getTime() !== entry.mtime.getTime();
  }
}

export interface HookRequest {
  toolName: string;
  toolInput: unknown;
  toolResponse: Content;
  tool: { mcpIdentity: object | undefined };
  context: object;
}

export type Hooks = (request: HookRequest) => Promise<object[]>;

export interface HookVerdict {
  llmReminders: string[];
}

export type Content = string | object;

export interface ToolOutcome {
  results: HookVerdict;
  result: Content;
  modelContent: string | undefined;
}

export type Tool = () => Promise<void> | void;

interface ToolCall {
  tracker: FakeTracker;
  id: string;
  hooks: Hooks;
  result?: Content;
  modelContent?: string;
  mcpIdentity?: object;
  name?: string;
  tool?: Tool;
  reads?: string[];
}

export const listenerPatch = patchNamed(fileTrackerPatches, 'file-tracker-listeners');
export const noticePatch = patchNamed(fileTrackerPatches, 'tool-call-done-notice');

const install = payloadFunction<[() => FakeTracker, EventEmitter, typeof fsPromises], undefined>(
  ['gc', 'process', 'de'],
  listenerPatch.replace.slice(listenerPatch.find.length),
);

const afterTool = payloadFunction<
  [
    (request: HookRequest) => Promise<HookVerdict>,
    EventEmitter,
    { id: string; name: string; input: unknown; tool: { mcpIdentity: object | undefined } },
    Content,
    string | undefined,
    Tool,
  ],
  Promise<ToolOutcome>
>(
  ['Vae', 'process', 'd', 'result', 'transformed', 'tool'],
  'const AZ=process,o={abortController:{signal:{}}};' +
    'return(async function(){let{content:z,modelContent:re}={content:result,modelContent:transformed};' +
    `try{${beforeCall('d.id', 'd.name')}await tool();` +
    `${noticePatch.replace}return{results:ie,result:z,modelContent:re}}finally{${callEnd('d.id')}}}).call({context:{},updateAction:undefined})`,
);

export const noteOf = payloadFunction<[], (path: string, before: string, after: string) => string>(
  [],
  `${HOOK_DIFF_NOTE}return $ODnote`,
)();

export const creditNoteOf = payloadFunction<
  [],
  (name: string, paths: string[], shared?: boolean) => string
>([], `${CREDIT_NOTE}return $ODcredited`)();

export const WRITE_RESULT = JSON.stringify({ success: true, message: 'Created', wasNewFile: true });

export function writeResultWith(systemReminder: string): string {
  return JSON.stringify({ success: true, message: 'Created', wasNewFile: true, systemReminder });
}

const BASE_MS = Date.parse('2026-01-01T00:00:00Z');
const SECOND_MS = 1000;

let folder = '';

export function useScratchFolder(): void {
  beforeAll(() => {
    folder = mkdtempSync(nodePath.join(tmpdir(), 'file-tracker-'));
  });

  afterAll(() => {
    rmSync(folder, { recursive: true, force: true });
  });
}

export function pathOf(name: string): string {
  return nodePath.join(folder, name);
}

export function stamp(path: string, text: string, secondsAfterBase: number): string {
  writeFileSync(path, text);
  const at = new Date(BASE_MS + secondsAfterBase * SECOND_MS);
  utimesSync(path, at, at);
  return path;
}

export async function stampLater(
  path: string,
  text: string,
  secondsAfterBase: number,
): Promise<string> {
  await writeFile(path, text);
  const at = new Date(BASE_MS + secondsAfterBase * SECOND_MS);
  await utimes(path, at, at);
  return path;
}

export function created(name: string): string {
  return stamp(pathOf(name), name, 10);
}

export function trackedBy(entries: readonly [string, string, string][]): FakeTracker {
  const tracker = new FakeTracker();
  for (const [path, toolCallId, operation] of entries) {
    tracker.track(path, toolCallId, operation);
  }
  return tracker;
}

export function writtenWith(name: string, text: string, id: string): FakeTracker {
  return trackedBy([[stamp(pathOf(name), text, 10), id, 'create']]);
}

export function writing(files: Readonly<Record<string, string>>, secondsAfterBase = 20): Tool {
  return () => {
    for (const [file, text] of Object.entries(files)) {
      stamp(file, text, secondsAfterBase);
    }
  };
}

export function hooksWriting(files: Readonly<Record<string, string>>, results: object[]): Hooks {
  return async () => {
    await Promise.all(
      Object.entries(files).map(async ([file, text]) => await stampLater(file, text, 20)),
    );
    return results;
  };
}

export function hooksRewriting(files: readonly string[], results: object[]): Hooks {
  return hooksWriting(
    Object.fromEntries(files.map((file) => [file, `${file} rewritten`])),
    results,
  );
}

export function busWithListeners(tracker: FakeTracker, reads: string[] = []): EventEmitter {
  // oxlint-disable-next-line unicorn/prefer-event-target
  const bus = new EventEmitter();
  const logged = {
    stat: async (path: string) => await Promise.try(() => statSync(path)),
    readFile: async (path: string, encoding: BufferEncoding): Promise<string> => {
      reads.push(path);
      return await Promise.try(() => readFileSync(path, encoding));
    },
  };
  // SAFETY: the listeners call only stat and readFile on this stand-in for fs/promises.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  install(() => tracker, bus, logged as typeof fsPromises);
  return bus;
}

export async function runOn(bus: EventEmitter, call: ToolCall): Promise<ToolOutcome> {
  return await afterTool(
    async (request) => {
      const results = await call.hooks(request);
      if (results.length > 0) {
        bus.emit('project-notification', {
          notification: {
            type: 'hook_execution_completed',
            hookEventName: 'PostToolUse',
            hookToolCallId: call.id,
            hookResults: results,
          },
        });
      }
      return { llmReminders: [] };
    },
    bus,
    {
      id: call.id,
      name: call.name ?? 'Execute',
      input: { file_path: 'written.ts' },
      tool: { mcpIdentity: call.mcpIdentity },
    },
    call.result ?? WRITE_RESULT,
    call.modelContent,
    call.tool ?? (() => {}),
  );
}

export async function outcomeOf(call: ToolCall): Promise<ToolOutcome> {
  return await runOn(busWithListeners(call.tracker, call.reads), call);
}

export async function toolCall(
  tracker: FakeTracker,
  id: string,
  hooks: Hooks,
): Promise<HookVerdict> {
  const outcome = await outcomeOf({ tracker, id, hooks });
  return outcome.results;
}

export const NO_HOOKS = hooksWriting({}, []);
export const HOOKS_OK = [{ exitCode: 0 }];

export interface TrackedFile {
  path: string;
  tracker: FakeTracker;
}

export function trackedFile(name: string, operation = 'read'): TrackedFile {
  const path = stamp(pathOf(name), `${name}\n`, 10);
  return { path, tracker: trackedBy([[path, 'call-earlier', operation]]) };
}
