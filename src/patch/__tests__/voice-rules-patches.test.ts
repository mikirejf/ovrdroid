import { describe, expect, test } from 'bun:test';

import { patchSource } from '../../binary/apply.ts';
import type { App, AppModule } from '../../binary/graph.ts';
import { codeCopyPatches, COPY_PROMPT_LINE } from '../code-copy-patches.ts';
import { applies, rebaseAll } from '../rebase.ts';
import {
  CUSTOM_STYLES_GLOBAL,
  OBSERVED_RESULT_RULE,
  PLAIN_COMMUNICATION_GLOBAL,
  voiceRulesPatches,
} from '../voice-rules-patches.ts';
import { communications } from './communication-prompt.ts';
import { shippedPatched, sourceApp, STOCK } from './ink-frame-harness.ts';
import { closureOf } from './module-closure.ts';
import { describeStrayNames, patchNamed, payloadFunction } from './payload.ts';

describeStrayNames(voiceRulesPatches);

const PROGRESS_NOTE =
  '- Before a long-running step, post one brief progress note. Do not interrupt short work or recap after every tool call.';

const PLAIN_BLOCK = [
  '# Communication',
  'These rules cover prose shown to the user: progress notes, questions, and final responses.',
  '',
  PROGRESS_NOTE,
  COPY_PROMPT_LINE,
  OBSERVED_RESULT_RULE,
].join('\n');

const REMOVED_RULES = [
  '- In final responses, lead with the outcome, then include only what the user needs to understand or verify it.',
  '- Write naturally and directly, like one person speaking to another.',
  '- Use familiar words and avoid unnecessary jargon. Preserve necessary technical detail and accuracy.',
  '- Prefer active voice.',
  '- Use one consistent term for each concept.',
  '- Use short sentences. Keep each paragraph focused on one topic.',
  '- Name what a tool accomplished, not the tool. Include identifiers only when the user is working with them.',
  '- Format only when structure carries meaning. No emojis unless requested.',
  '- Use a comma, parenthesis, or separate sentence in place of an em dash.',
  '- Report validation faithfully: the checks you ran',
];

const COPY_PATCH = patchNamed(codeCopyPatches, 'code-copy-prompt-long');

interface Variants {
  declared: string;
  published: string;
}

interface Scope {
  $ODcustomOutputStyles?: Set<string>;
  $ODplainCommunication?: string;
}

interface SystemBlock {
  type: string;
  text: string;
}

type StyleEntry = { kind: 'definition'; definition: { promptSection: string } } | { kind: 'issue' };

function withoutText(app: App, text: string): App {
  const [head, ...rest] = app;
  const strip = (module: AppModule): AppModule => ({
    name: module.name,
    text: module.text.replaceAll(text, 'x'),
  });
  return [strip(head), ...rest.map((module) => strip(module))];
}

function variantsIn(app: App): Variants {
  const holder = app.find(({ text }) => text.includes('$ODcommunication=($ODplain)=>'));
  const declared = holder?.text.match(/,(?<name>[\w$]+)=\(globalThis\.\$ODplainCommunication=/u)
    ?.groups?.['name'];
  if (holder === undefined || declared === undefined) {
    throw new Error('no module declares the two Communication variants');
  }
  const scope: Scope = {};
  const value = payloadFunction<[Scope], string>(
    ['globalThis'],
    `${closureOf(holder.text, [declared])};return ${declared}`,
  )(scope);
  const published = scope.$ODplainCommunication;
  if (published === undefined) {
    throw new TypeError('the plain variant was not published');
  }
  return { declared: value, published };
}

const BUILDER_PARAMETERS = [
  's',
  'he',
  'a',
  'tie',
  'y',
  'oge',
  'c',
  't',
  'txe',
  'ITt',
  'Pi',
  'f',
  'wTt',
  'nxe',
  'globalThis',
] as const;

interface BuilderInput {
  style: string | undefined;
  swapsProgressNote: boolean;
  scope: Scope;
}

const HEADER = 'You are Droid.';
const ORIENT_NOTE = '- Keep the user oriented.';
const PLAIN_PROSE = 'In user-facing prose, avoid mannered phrasing.';

function blocksFrom(body: string, stock: string, input: BuilderInput): SystemBlock[] {
  return payloadFunction<unknown[], SystemBlock[]>([...BUILDER_PARAMETERS], `let ${body};return R`)(
    input.style,
    (prompt: string) => prompt,
    undefined,
    () => `# Tools\nuse them\n\n${stock}`,
    undefined,
    () => input.swapsProgressNote,
    { provider: 'p' },
    'tag',
    PROGRESS_NOTE,
    ORIENT_NOTE,
    HEADER,
    new Set(['plain-prose']),
    PLAIN_PROSE,
    stock,
    input.scope,
  );
}

describe.skipIf(STOCK === undefined)('the Communication variants', () => {
  const stockBlocks = communications(sourceApp());
  const withCopyLine = communications(patchSource(sourceApp(), [COPY_PATCH]));
  const shipped = variantsIn(shippedPatched());

  test('control: stock Droid has one Communication prompt holding every rule the plain variant drops', () => {
    expect(stockBlocks).toHaveLength(1);
    for (const rule of REMOVED_RULES) {
      expect(stockBlocks[0]).toContain(rule);
    }
  });

  test('the prompt Droid declares is byte-identical to stock with the copy line', () => {
    expect([shipped.declared]).toEqual(withCopyLine);
  });

  test('the plain variant keeps only the heading, the progress note, the copy line and the observed-result rule', () => {
    expect(shipped.published).toBe(PLAIN_BLOCK);
  });

  test.each(REMOVED_RULES.map((rule) => [rule] as const))('the plain variant drops %s', (rule) => {
    expect(shipped.published).not.toContain(rule);
  });

  test.each(voiceRulesPatches.map((patch) => [patch.name] as const))(
    '%s applies to the shipped bundle once',
    (name) => {
      const [rebase] = rebaseAll(
        [patchNamed(voiceRulesPatches, name)],
        sourceApp().map((module) => module.text),
      );
      expect(rebase !== undefined && applies(rebase)).toBe(true);
      expect(rebase?.matches).toBe(1);
    },
  );

  test('the build fails when upstream rewords a rule it strips', () => {
    expect(() =>
      patchSource(withoutText(sourceApp(), 'Use short sentences.'), [
        COPY_PATCH,
        ...voiceRulesPatches,
      ]),
    ).toThrow('voice-rules-strip-around-progress-note');
  });
});

describe('the selected output style', () => {
  const mark = patchNamed(voiceRulesPatches, 'voice-rules-mark-custom-style');
  const resolve = (body: string, scope: Scope, found: StyleEntry): string =>
    payloadFunction<[StyleEntry, Scope], string>(['n', 'globalThis'], `${body}return"unavailable"`)(
      found,
      scope,
    );
  const definition: StyleEntry = {
    kind: 'definition',
    definition: { promptSection: '# Output style: Mine' },
  };

  test('a custom style resolves to the same section as stock', () => {
    expect(resolve(mark.replace, {}, definition)).toBe(resolve(mark.find, {}, definition));
  });

  test('a custom style is remembered as custom', () => {
    const scope: Scope = {};
    resolve(mark.replace, scope, definition);
    expect(scope.$ODcustomOutputStyles).toEqual(new Set(['# Output style: Mine']));
  });

  test('an unavailable style is not remembered', () => {
    const scope: Scope = {};
    expect(resolve(mark.replace, scope, { kind: 'issue' })).toBe('unavailable');
    expect(scope.$ODcustomOutputStyles).toBeUndefined();
  });
});

describe.skipIf(STOCK === undefined)('the system prompt blocks', () => {
  const patch = patchNamed(voiceRulesPatches, 'voice-rules-custom-style-prompt');
  const { declared, published } = variantsIn(shippedPatched());
  const custom = '# Output style: Mine\n\nmy rules';
  const concise = '# Output style: Concise\n\nfewer words';
  const scope = () => ({
    $ODcustomOutputStyles: new Set([custom]),
    $ODplainCommunication: published,
  });

  test('the globals the payloads share are the ones the test scope stands in for', () => {
    expect(Object.keys(scope())).toEqual([CUSTOM_STYLES_GLOBAL, PLAIN_COMMUNICATION_GLOBAL]);
  });

  test.each([
    ['no style', undefined, false],
    ['a built-in style', concise, false],
    ['no style, on a provider that swaps the progress note', undefined, true],
    ['a built-in style, on a provider that swaps the progress note', concise, true],
  ] as const)('with %s the blocks are byte-identical to stock', (_name, style, swaps) => {
    const input = { style, swapsProgressNote: swaps, scope: scope() };
    expect(blocksFrom(patch.replace, declared, input)).toEqual(
      blocksFrom(patch.find, declared, input),
    );
  });

  test('with a custom style the plain Communication variant replaces the stock one and the plain-prose sentence goes', () => {
    const input = { style: custom, swapsProgressNote: false, scope: scope() };
    expect(blocksFrom(patch.replace, declared, input)).toEqual([
      { type: 'text', text: HEADER },
      { type: 'text', text: `# Tools\nuse them\n\n${published}` },
    ]);
  });

  test('with a custom style the progress note swap still applies to the plain variant', () => {
    const input = { style: custom, swapsProgressNote: true, scope: scope() };
    expect(blocksFrom(patch.replace, declared, input)).toEqual([
      { type: 'text', text: HEADER },
      {
        type: 'text',
        text: `# Tools\nuse them\n\n${published.replace(PROGRESS_NOTE, ORIENT_NOTE)}`,
      },
    ]);
  });

  test('control: stock appends the plain-prose sentence for a model that lists it', () => {
    const input = { style: custom, swapsProgressNote: false, scope: scope() };
    expect(blocksFrom(patch.find, declared, input)).toEqual([
      { type: 'text', text: HEADER },
      { type: 'text', text: `# Tools\nuse them\n\n${declared}\n\n${PLAIN_PROSE}` },
    ]);
  });
});
