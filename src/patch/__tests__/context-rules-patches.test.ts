import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import * as fs from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { ALWAYS_APPLY, contextRulesPatches, RULES_LOADER } from '../context-rules-patches.ts';
import { describeStrayNames, patchNamed, payloadFunction } from './payload.test-support.ts';

const JOIN = patchNamed(contextRulesPatches, 'cursor-rules-join-agents-md');
const PERSONAL = patchNamed(contextRulesPatches, 'cursor-rules-count-as-personal');

const HELPERS = `${ALWAYS_APPLY}${RULES_LOADER}`;

describeStrayNames(contextRulesPatches);

const parseRule = payloadFunction<[], (text: string) => string | undefined>(
  [],
  `${HELPERS}return $ODalways`,
)();

describe('only a rule with alwaysApply: true is selected', () => {
  test('keeps the body of an always-applied rule and drops the frontmatter', () => {
    const text = '---\ndescription: Models\nalwaysApply: true\n---\n\nUse opus.\nSecond line.\n';
    expect(parseRule(text)).toBe('Use opus.\nSecond line.');
  });

  test.each([
    ['alwaysApply: false', '---\nalwaysApply: false\n---\nbody\n'],
    ['no alwaysApply key', '---\ndescription: Models\n---\nbody\n'],
    ['globs only', '---\nglobs: **/*.ts\n---\nbody\n'],
    ['description only', '---\ndescription: Use for models\n---\nbody\n'],
    ['globs with alwaysApply false', '---\nglobs: *.ts\nalwaysApply: false\n---\nbody\n'],
    ['no frontmatter', 'alwaysApply: true\nbody\n'],
    ['a word that only starts with true', '---\nalwaysApply: trueish\n---\nbody\n'],
    ['alwaysApply inside the body', '---\ndescription: x\n---\nalwaysApply: true\n'],
    ['an empty body', '---\nalwaysApply: true\n---\n\n\n'],
  ])('skips %s', (_case, text) => {
    expect(parseRule(text)).toBeUndefined();
  });

  test('accepts Windows line endings and a byte order mark', () => {
    const text = '\uFEFF---\r\nalwaysApply: true\r\n---\r\nbody\r\n';
    expect(parseRule(text)).toBe('body');
  });
});

interface Rule {
  filePath: string;
  fileName: string;
  content: string;
  isPersonal: boolean;
  odCmd?: string;
}

interface ReadPolicy {
  allowsPath: (filePath: string) => boolean;
}

type Loader = (start?: string, policy?: ReadPolicy) => Promise<Rule[]>;

const READ_ALL: ReadPolicy = { allowsPath: () => true };

function denying(...names: string[]): ReadPolicy {
  return { allowsPath: (filePath) => !names.includes(path.basename(filePath)) };
}

function alwaysRule(body: string): string {
  return `---\nalwaysApply: true\n---\n${body}\n`;
}

let scratch = '';
let home = '';
let repo = '';

function write(file: string, text: string): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
}

function loaderWith(gitRoot: (start: string) => string | null, homeDir = home): Loader {
  const rules = payloadFunction<
    [typeof path, { homedir: () => string }, typeof fs, (start: string) => string | null],
    Loader
  >(['K', 'Q', 'tt', 'En'], `${HELPERS}return $ODrules`)(
    path,
    { homedir: () => homeDir },
    fs,
    gitRoot,
  );
  return async (start, policy = READ_ALL) => await rules(start, policy);
}

function insideRepo(start: string): string | null {
  return start.startsWith(repo) ? repo : null;
}

beforeAll(() => {
  scratch = fs.realpathSync(fs.mkdtempSync(path.join(tmpdir(), 'cursor-rules-')));
  home = path.join(scratch, 'home');
  repo = path.join(home, 'work', 'repo');
  const rules = path.join(repo, '.cursor', 'rules');
  write(path.join(rules, 'b.mdc'), alwaysRule('BRAVO'));
  write(path.join(rules, 'a.mdc'), alwaysRule('ALPHA'));
  write(path.join(rules, 'off.mdc'), '---\nalwaysApply: false\n---\nOFF\n');
  write(path.join(rules, 'globs.mdc'), '---\nglobs: *.ts\n---\nGLOBS\n');
  write(path.join(rules, 'plain.mdc'), 'PLAIN\n');
  write(path.join(rules, 'notes.md'), alwaysRule('WRONG EXTENSION'));
  write(path.join(rules, 'folder.mdc', 'inner.txt'), 'x');
  write(path.join(repo, 'pkg', '.cursor', 'rules', 'nested.mdc'), alwaysRule('NESTED'));
  write(path.join(home, '.cursor', 'rules', 'models.mdc'), alwaysRule('MODELS'));
  write(path.join(scratch, 'plain', '.cursor', 'rules', 'own.mdc'), alwaysRule('OWN'));
  write(path.join(scratch, 'plain', 'deep', 'x.txt'), 'x');
  write(path.join(scratch, 'secret', 'hidden.mdc'), alwaysRule('HIDDEN'));
  write(path.join(scratch, 'linked', '.cursor', 'rules', 'plain.mdc'), alwaysRule('PLAIN'));
  fs.symlinkSync(
    path.join(scratch, 'secret', 'hidden.mdc'),
    path.join(scratch, 'linked', '.cursor', 'rules', 'link.mdc'),
  );
});

afterAll(() => {
  fs.rmSync(scratch, { recursive: true, force: true });
});

interface Entry {
  displayPath: string;
  content: string;
}

type Limiter = (...args: [Entry[], string, string]) => {
  blocks: string[];
  includedCount: number;
};

function display(rule: Rule): Entry {
  return { displayPath: rule.odCmd ?? rule.filePath, content: rule.content };
}

interface Listing {
  guidelines: Rule[];
  skipped: { filePath: string }[];
  complete: boolean;
}

interface ListingRequest {
  startPath: string;
  surface: string;
  readPolicy: ReadPolicy;
}

interface ProjectJoin {
  calls: [Entry[], string, string][];
  requests: ListingRequest[];
  join: (start: string, policy: ReadPolicy) => Promise<Omit<Listing, 'guidelines'>>;
}

const SKIPPED = { filePath: '/skipped/AGENTS.md' };

const STOCK_GUIDELINE = {
  filePath: '/AGENTS.md',
  fileName: 'AGENTS.md',
  content: 'STOCK',
  isPersonal: false,
};

async function listStockGuidelines(): Promise<Listing> {
  await Promise.resolve();
  return { guidelines: [STOCK_GUIDELINE], skipped: [SKIPPED], complete: true };
}

function projectJoin(withhold: (listing: Listing) => Listing): ProjectJoin {
  const calls: ProjectJoin['calls'] = [];
  const requests: ListingRequest[] = [];
  const list = async (request: ListingRequest): Promise<Listing> => {
    requests.push(request);
    return await listStockGuidelines();
  };
  const join = payloadFunction<
    [
      typeof path,
      { homedir: () => string },
      typeof fs,
      typeof insideRepo,
      typeof list,
      typeof withhold,
      typeof display,
      Limiter,
    ],
    ProjectJoin['join']
  >(
    ['K', 'Q', 'tt', 'En', 'xhe', 'Ye', 'Z', 'J'],
    `${JOIN.replace}"Guidelines truncated due to size limit");return{skipped:n,complete:o}}return Xe`,
  )(path, { homedir: () => home }, fs, insideRepo, list, withhold, display, (...args) => {
    calls.push(args);
    return { blocks: [], includedCount: args[0].length };
  });
  return { calls, requests, join };
}

describe('the rule loader', () => {
  test('passes stock project guidelines and project cursor rules to the size limiter', async () => {
    const { calls, requests, join } = projectJoin((listing) => listing);
    expect(await join(repo, READ_ALL)).toEqual({ skipped: [SKIPPED], complete: true });
    const [[rules, ...labels] = []] = calls;
    expect(rules?.map((rule) => rule.content)).toEqual(['STOCK', 'ALPHA', 'BRAVO']);
    expect(rules?.map((rule) => rule.displayPath)).toEqual([
      '/AGENTS.md',
      path.join(repo, '.cursor', 'rules', 'a.mdc'),
      path.join(repo, '.cursor', 'rules', 'b.mdc'),
    ]);
    expect(labels).toEqual(['coding_guidelines', 'Guidelines truncated due to size limit']);
    expect(calls).toHaveLength(1);
    expect(requests.map(({ startPath, surface }) => [startPath, surface])).toEqual([
      [repo, 'project'],
    ]);
  });

  test('applies the read policy stock was given to the project cursor rules', async () => {
    const policy = denying('a.mdc');
    const { calls, requests, join } = projectJoin((listing) => listing);
    await join(repo, policy);
    const [[rules] = []] = calls;
    expect(rules?.map((rule) => rule.content)).toEqual(['STOCK', 'BRAVO']);
    expect(requests.map(({ readPolicy }) => readPolicy)).toEqual([policy]);
  });

  test('withholds project cursor rules with the stock guidelines in an untrusted folder', async () => {
    const { calls, join } = projectJoin(({ guidelines, skipped, complete }) => ({
      guidelines: [],
      skipped: [...guidelines.map(({ filePath }) => ({ filePath })), ...skipped],
      complete,
    }));
    const result = await join(repo, READ_ALL);
    expect(result.skipped.map(({ filePath }) => path.basename(filePath))).toEqual([
      'AGENTS.md',
      'a.mdc',
      'b.mdc',
      'AGENTS.md',
    ]);
    const [[rules] = []] = calls;
    expect(rules).toEqual([]);
  });

  test('passes stock personal guidelines and home cursor rules together to the size limiter', async () => {
    const guideline: Entry = { displayPath: '~/.factory/AGENTS.md', content: 'PERSONAL' };
    const calls: [Entry[], string, string][] = [];
    const personal = async (policy: ReadPolicy): Promise<string[]> =>
      await payloadFunction<
        [
          typeof path,
          { homedir: () => string },
          typeof fs,
          typeof insideRepo,
          Limiter,
          () => { readPolicy: () => Promise<ReadPolicy> },
          (request: { surface: string }) => Promise<{ guidelines: Entry[] }>,
          () => Promise<{ guidelines: Entry[] }>,
          typeof display,
        ],
        () => Promise<string[]>
      >(
        ['K', 'Q', 'tt', 'En', 'J', 'Bt', 'Pi', 'pkt', 'Z'],
        `${HELPERS}return async()=>{let e={surface:"personal",${PERSONAL.replace}]}`,
      )(
        path,
        { homedir: () => home },
        fs,
        insideRepo,
        (...args) => {
          calls.push(args);
          return { blocks: ['BLOCK'], includedCount: 0 };
        },
        () => ({ readPolicy: async () => await Promise.resolve(policy) }),
        async ({ surface }) =>
          await Promise.resolve({ guidelines: surface === 'personal' ? [guideline] : [] }),
        async () => await Promise.resolve({ guidelines: [] }),
        display,
      )();
    expect(await personal(READ_ALL)).toEqual(['BLOCK']);
    expect(await personal(denying('models.mdc'))).toEqual(['BLOCK']);
    const [[rules, ...labels] = [], [withheld] = []] = calls;
    expect(rules?.map((rule) => [rule.displayPath, rule.content])).toEqual([
      ['~/.factory/AGENTS.md', 'PERSONAL'],
      ['~/.cursor/rules/models.mdc', 'MODELS'],
    ]);
    expect(withheld?.map((rule) => rule.content)).toEqual(['PERSONAL']);
    expect(labels).toEqual([
      'coding_guidelines',
      'Personal guidelines truncated due to size limit',
    ]);
    expect(calls).toHaveLength(2);
  });

  test('lists only the project rules, sorted by name', async () => {
    const rules = await loaderWith(insideRepo)(repo);
    expect(rules.map((rule) => rule.content)).toEqual(['ALPHA', 'BRAVO']);
    expect(rules.map((rule) => rule.isPersonal)).toEqual([false, false]);
  });

  test('judges a symlinked rule by the file it points at', async () => {
    const linked = path.join(scratch, 'linked');
    const load = loaderWith(() => linked);
    const contents = async (policy: ReadPolicy): Promise<string[]> => {
      const rules = await load(linked, policy);
      return rules.map((rule) => rule.content);
    };
    expect(await contents(READ_ALL)).toEqual(['HIDDEN', 'PLAIN']);
    expect(await contents(denying('link.mdc'))).toEqual(['HIDDEN', 'PLAIN']);
    expect(await contents(denying('hidden.mdc'))).toEqual(['PLAIN']);
  });

  test('reads the git root, not the session directory', async () => {
    const rules = await loaderWith(insideRepo)(path.join(repo, 'pkg'));
    expect(rules.map((rule) => rule.content)).toEqual(['ALPHA', 'BRAVO']);
  });

  test('lists the home rules as personal, with a tilde path, when given no start path', async () => {
    const rules = await loaderWith(insideRepo)();
    expect(rules.map((rule) => [rule.content, rule.isPersonal])).toEqual([['MODELS', true]]);
    const [personal] = rules;
    expect(personal?.odCmd).toBe('~/.cursor/rules/models.mdc');
    expect(personal?.filePath).toBe(path.join(home, '.cursor', 'rules', 'models.mdc'));
  });

  test.each([
    ['in a subfolder of a non-git directory', (): null => null, ['plain', 'deep']],
    ['when the session starts in the home directory', (): null => null, ['home']],
    ['when the git root is the home directory', () => home, ['home', 'elsewhere']],
  ] as const)('finds no project rules %s', async (_case, gitRoot, parts) => {
    expect(await loaderWith(gitRoot)(path.join(scratch, ...parts))).toEqual([]);
  });
});
