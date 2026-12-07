import { afterEach, describe, expect, test } from 'bun:test';
import * as fs from 'node:fs';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { parse } from '@babel/parser';
import traverse from '@babel/traverse';

import { adoptScanPatches } from '../adopt-scan-patches.ts';
import { declarationText } from './module-closure.test-support.ts';
import { describeStrayNames, patchNamed, payloadFunction } from './payload.test-support.ts';
import { shipped, stockDroid } from './stock-scanner.test-support.ts';

describeStrayNames(adoptScanPatches);

const MARK = patchNamed(adoptScanPatches, 'minted-session-skips-adopt-scan-mark');
const CHECK = patchNamed(adoptScanPatches, 'minted-session-skips-adopt-scan');

const MINTED_ID = 'fresh-id';

interface Options {
  sessionId: string;
  orgPolicyAsk?: string;
}

interface Service {
  scanned: string[];
  findTranscriptToAdopt: (query: { sessionId: string }) => Promise<string | null>;
  createSessionWithId: (options: Options) => Promise<string | null>;
  createNewSession: (options?: Partial<Options>) => Promise<string | null>;
}

function service(): Service {
  const scanned: string[] = [];
  const adoptedFrom = payloadFunction<
    [Options, string, string, undefined, () => string],
    Promise<string | null>
  >(['t', 'u', 'W', 'St', 'U'], `return (async()=>{let $ODfirst=0,${CHECK.replace}return Ir})()`);
  const methods = payloadFunction<[() => string], Pick<Service, 'createNewSession'>>(
    ['be'],
    `return{${MARK.replace}orgPolicyAsk:t?.orgPolicyAsk})}}`,
  )(() => MINTED_ID);
  return {
    scanned,
    async findTranscriptToAdopt({ sessionId }) {
      scanned.push(sessionId);
      return await Promise.resolve(null);
    },
    async createSessionWithId(options) {
      return await adoptedFrom.call(
        this,
        options,
        options.sessionId,
        '/work',
        undefined,
        () => '/work',
      );
    },
    createNewSession: methods.createNewSession,
  };
}

test('a session id this process mints skips the scan of every project folder', async () => {
  const droid = service();
  expect(await droid.createNewSession()).toBeNull();
  expect(droid.scanned).toEqual([]);
});

test('an id that arrives from outside is still scanned for', async () => {
  const droid = service();
  expect(await droid.createSessionWithId({ sessionId: 'outside-id' })).toBeNull();
  expect(droid.scanned).toEqual(['outside-id']);
});

const SEED = '$ODseedSessionPath';
const SESSION_ID = '0b7c2f7e-5d1e-4c55-9a51-2b0c1f3e9d10';
const LOOKUP = /function (?<lookup>[\w$]+)\(\{factoryHome:[\w$]+,factoryDirName:/u;

interface Calls {
  readdirSync: number;
  existsSync: number;
}

interface PatchedModule {
  lookup: (query: {
    factoryHome: string;
    factoryDirName: string;
    sessionId: string;
  }) => string | null;
  seed: (sessionId: string, transcriptPath: string) => void;
}

function importName(text: string, from: string): string {
  const name = new RegExp(`import ([\\w$]+) from"${from}"`, 'u').exec(text)?.[1];
  if (name === undefined) {
    throw new Error(`the session path lookup no longer imports ${from} by default`);
  }
  return name;
}

function freeNamesOf(code: string): string[] {
  const names: string[] = [];
  traverse(parse(code, { sourceType: 'module' }), {
    Program(scope) {
      names.push(...Object.keys(scope.scope.globals));
      scope.stop();
    },
  });
  return names;
}

function declarationsReached(text: string, root: string): string {
  const reached = new Map<string, string>();
  const pending = [root];
  for (let name = pending.pop(); name !== undefined; name = pending.pop()) {
    if (reached.has(name)) {
      continue;
    }
    let declaration: string;
    try {
      declaration = declarationText(text, name);
    } catch {
      continue;
    }
    reached.set(name, declaration);
    pending.push(...freeNamesOf(declaration));
  }
  return [...reached.values()].join(';\n');
}

function countingFs(calls: Calls) {
  return {
    ...fs,
    readdirSync: (...args: Parameters<typeof fs.readdirSync>) => {
      calls.readdirSync += 1;
      return fs.readdirSync(...args);
    },
    existsSync: (file: fs.PathLike) => {
      calls.existsSync += 1;
      return fs.existsSync(file);
    },
  };
}

function patchedModule(calls: Calls): PatchedModule {
  const { rebasedNamed } = shipped(adoptScanPatches);
  const { find, replace } = rebasedNamed('session-path-lookup-seedable');
  const module = (stockDroid ?? []).find((candidate) => candidate.text.includes(find));
  if (module === undefined) {
    throw new Error('no stock module holds the session path cache');
  }
  const { text } = module;
  if (!replace.startsWith(find)) {
    throw new Error('the seed patch no longer appends to the session path cache');
  }
  const lookup = LOOKUP.exec(text)?.groups?.['lookup'];
  if (lookup === undefined) {
    throw new Error('the session path lookup is not where the test expects it');
  }
  const body = `${declarationsReached(text, lookup)};${replace.slice(find.length)};return{lookup:${lookup},seed:globalThis.${SEED}}`;
  // SAFETY: the body is the shipped session path lookup with the top-level declarations it reaches, followed by the seed patch.
  // oxlint-disable-next-line no-new-func, typescript/no-implied-eval, typescript/no-unsafe-type-assertion, typescript/no-unsafe-call
  return new Function(importName(text, 'fs'), importName(text, 'path'), body)(
    countingFs(calls),
    path,
  ) as PatchedModule;
}

function store() {
  const home = mkdtempSync(path.join(tmpdir(), 'ovr-session-path-'));
  const sessions = path.join(home, '.factory', 'sessions');
  for (const folder of ['-a', '-b', '-c']) {
    mkdirSync(path.join(sessions, folder), { recursive: true });
  }
  const project = path.join(sessions, '-work-project');
  mkdirSync(project, { recursive: true });
  const transcript = path.join(project, `${SESSION_ID}.jsonl`);
  writeFileSync(
    transcript,
    `${JSON.stringify({ type: 'session_start', id: SESSION_ID, organizationId: 'org-1' })}\n`,
  );
  return {
    home,
    transcript,
    query: { factoryHome: home, factoryDirName: '.factory', sessionId: SESSION_ID },
  };
}

describe.skipIf(stockDroid === undefined)('the session path lookup cloud sync uses', () => {
  let home = '';

  afterEach(() => {
    Reflect.deleteProperty(globalThis, SEED);
    rmSync(home, { recursive: true, force: true });
  });

  test('a seeded new transcript is found without listing the project folders', () => {
    const made = store();
    ({ home } = made);
    const walked: Calls = { readdirSync: 0, existsSync: 0 };
    const found = patchedModule(walked).lookup(made.query);
    const seeded: Calls = { readdirSync: 0, existsSync: 0 };
    const { lookup, seed } = patchedModule(seeded);
    seed(SESSION_ID, made.transcript);
    expect(found).toBe(made.transcript);
    expect(walked.readdirSync).toBe(1);
    expect(lookup(made.query)).toBe(found);
    expect(seeded).toEqual({ readdirSync: 0, existsSync: 3 });
  });

  test('a session nobody seeded is still found by listing the project folders', () => {
    const made = store();
    ({ home } = made);
    const calls: Calls = { readdirSync: 0, existsSync: 0 };
    const { lookup, seed } = patchedModule(calls);
    seed('another-session', made.transcript);
    expect(lookup(made.query)).toBe(made.transcript);
    expect(calls.readdirSync).toBe(1);
  });
});
