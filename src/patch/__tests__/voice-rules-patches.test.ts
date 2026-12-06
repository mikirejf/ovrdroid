import { describe, expect, test } from 'bun:test';

import { patchSource } from '../../binary/apply.ts';
import type { App, AppModule } from '../../binary/graph.ts';
import { codeCopyPatches, COPY_PROMPT_LINE } from '../code-copy-patches.ts';
import { applies, rebaseAll } from '../rebase.ts';
import {
  CUSTOM_STYLES_GLOBAL,
  FINAL_RESPONSE_GLOBAL,
  OBSERVED_RESULT_RULE,
  PLAIN_COMMUNICATION_GLOBAL,
  voiceRulesPatches,
} from '../voice-rules-patches.ts';
import { communications } from './communication-prompt.test-support.ts';
import { shippedPatched, sourceApp, STOCK } from './ink-frame-harness.test-support.ts';
import { closureOf } from './module-closure.test-support.ts';
import { describeStrayNames, patchNamed, payloadFunction } from './payload.test-support.ts';

describeStrayNames(voiceRulesPatches);

const PROGRESS_NOTE =
  '- Before a long-running step, post one brief progress update. Do not interrupt short work or recap after every tool call.';

const PLAIN_BLOCK = [
  '# Communication',
  'These rules cover prose shown to the user: progress updates, questions, and final responses.',
  '',
  PROGRESS_NOTE,
  COPY_PROMPT_LINE,
  OBSERVED_RESULT_RULE,
].join('\n');

const REMOVED_RULES = [
  '- In final responses, lead with the outcome. When parts failed, were skipped, or are blocked, state those before what succeeded.',
  '- Make the final response stand alone: restate caveats, unverified behavior, and judgment calls you mentioned earlier',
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
  finalDeclared: string;
  finalResponse: (communication: string) => string;
}

interface Scope {
  $ODcustomOutputStyles?: Set<string>;
  $ODplainCommunication?: string;
  $ODfinalResponseCommunication?: (communication: string) => string;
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
  const holder = app.find(({ text }) => text.includes('(($ODplain)=>`# Communication'));
  const declared = holder?.text.match(
    /,(?<name>[\w$]+)=\(\(\$ODcommunication\)=>\(globalThis\.\$ODplainCommunication=/u,
  )?.groups?.['name'];
  const final = holder?.text.match(/,(?<name>[\w$]+)=\$ODfinal\(/u)?.groups?.['name'];
  if (holder === undefined || declared === undefined || final === undefined) {
    throw new Error('no module declares the Communication variants');
  }
  const scope: Scope = {};
  const [value, finalDeclared] = payloadFunction<[Scope], [string, string]>(
    ['globalThis'],
    `${closureOf(holder.text, [declared, final])};return [${declared},${final}]`,
  )(scope);
  const published = scope.$ODplainCommunication;
  const finalResponse = scope.$ODfinalResponseCommunication;
  if (published === undefined || finalResponse === undefined) {
    throw new TypeError('the plain variant was not published');
  }
  return { declared: value, published, finalDeclared, finalResponse };
}

function stockFinalResponse(app: App): string {
  const pattern = /,(?<name>[\w$]+)=[\w$]+\.replace\("These rules cover prose shown to the user/u;
  const holder = app.find(({ text }) => pattern.test(text));
  const name = holder?.text.match(pattern)?.groups?.['name'];
  if (holder === undefined || name === undefined) {
    throw new Error('no module declares the final-response Communication');
  }
  return payloadFunction<[], string>([], `${closureOf(holder.text, [name])};return ${name}`)();
}

const BUILDER_PARAMETERS = [
  'i',
  'Ie',
  's',
  'pse',
  'S',
  '_ye',
  'Xa',
  'L',
  'n',
  't',
  'Iue',
  'NUe',
  'Ui',
  'y',
  'skt',
  'DUe',
  'que',
  'globalThis',
] as const;

interface BuilderInput {
  style: string | undefined;
  swapsProgressNote: boolean;
  excludesProgressNote?: boolean;
  prompt: Prompt;
  variants: Variants;
  scope: Scope;
}

type Prompt = 'interactive' | 'final-response';

interface StockCase {
  name: string;
  style: string | undefined;
  swaps: boolean;
}

function intro(text: string | undefined): string[] | undefined {
  return text?.split('\n').slice(0, 5);
}

const HEADER = 'You are Droid.';
const ORIENT_NOTE = '- Keep the user oriented.';
const PLAIN_PROSE = 'In user-facing prose, avoid mannered phrasing.';

function blocksFrom(body: string, input: BuilderInput): SystemBlock[] {
  const { declared, finalDeclared } = input.variants;
  const communication = input.prompt === 'interactive' ? declared : finalDeclared;
  return payloadFunction<unknown[], SystemBlock[]>([...BUILDER_PARAMETERS], `let ${body};return E`)(
    input.style,
    (prompt: string) => prompt,
    undefined,
    () => `# Tools\nuse them\n\n${communication}`,
    undefined,
    () => input.swapsProgressNote,
    () => input.excludesProgressNote === true,
    ['tag'],
    { provider: 'p' },
    'tag',
    PROGRESS_NOTE,
    ORIENT_NOTE,
    HEADER,
    new Set(['plain-prose']),
    PLAIN_PROSE,
    declared,
    finalDeclared,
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

  test('the final-response prompt Droid declares is byte-identical to stock with the copy line', () => {
    expect(shipped.finalDeclared).toBe(stockFinalResponse(patchSource(sourceApp(), [COPY_PATCH])));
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
  const variants = variantsIn(shippedPatched());
  const { declared, published, finalDeclared, finalResponse } = variants;
  const custom = '# Output style: Mine\n\nmy rules';
  const concise = '# Output style: Concise\n\nfewer words';
  const scope = (): Scope => ({
    $ODcustomOutputStyles: new Set([custom]),
    $ODplainCommunication: published,
    $ODfinalResponseCommunication: finalResponse,
  });
  const input = (style: string | undefined, swaps: boolean, prompt: Prompt): BuilderInput => ({
    style,
    swapsProgressNote: swaps,
    prompt,
    variants,
    scope: scope(),
  });
  const PROMPTS = ['interactive', 'final-response'] as const;

  test('the globals the payloads share are the ones the test scope stands in for', () => {
    expect(Object.keys(scope())).toEqual([
      CUSTOM_STYLES_GLOBAL,
      PLAIN_COMMUNICATION_GLOBAL,
      FINAL_RESPONSE_GLOBAL,
    ]);
  });

  const stockCases: readonly StockCase[] = [
    { name: 'no style', style: undefined, swaps: false },
    { name: 'a built-in style', style: concise, swaps: false },
    { name: 'no style, on a provider that swaps the progress note', style: undefined, swaps: true },
    {
      name: 'a built-in style, on a provider that swaps the progress note',
      style: concise,
      swaps: true,
    },
  ];

  test.each(PROMPTS.flatMap((prompt) => stockCases.map((row) => [prompt, row.name, row] as const)))(
    'in the %s prompt with %s the blocks are byte-identical to stock',
    (prompt, _name, row) => {
      const at = input(row.style, row.swaps, prompt);
      expect(blocksFrom(patch.replace, at)).toEqual(blocksFrom(patch.find, at));
    },
  );

  test('with a custom style the plain Communication variant replaces the stock one and the plain-prose sentence goes', () => {
    expect(blocksFrom(patch.replace, input(custom, false, 'interactive'))).toEqual([
      { type: 'text', text: HEADER },
      { type: 'text', text: `# Tools\nuse them\n\n${published}` },
    ]);
  });

  test('with a custom style the final-response prompt gets the plain variant cut the way stock cuts its own', () => {
    expect(blocksFrom(patch.replace, input(custom, false, 'final-response'))).toEqual([
      { type: 'text', text: HEADER },
      { type: 'text', text: `# Tools\nuse them\n\n${finalResponse(published)}` },
    ]);
  });

  test('with a custom style the progress note swap still applies to the plain variant', () => {
    expect(blocksFrom(patch.replace, input(custom, true, 'interactive'))).toEqual([
      { type: 'text', text: HEADER },
      {
        type: 'text',
        text: `# Tools\nuse them\n\n${published.replace(PROGRESS_NOTE, ORIENT_NOTE)}`,
      },
    ]);
  });

  test('with a custom style the final-response prompt gets no progress note, as in stock', () => {
    const [, prompt] = blocksFrom(patch.replace, input(custom, true, 'final-response'));
    const [, stock] = blocksFrom(patch.find, input(undefined, true, 'final-response'));
    expect(intro(prompt?.text)).toEqual(intro(stock?.text));
    expect(prompt?.text).not.toContain(ORIENT_NOTE);
    expect(prompt?.text).not.toContain(PROGRESS_NOTE);
    for (const rule of REMOVED_RULES) {
      expect(prompt?.text).not.toContain(rule);
    }
  });

  test('with a custom style the progress note stays when the session excludes the swap, as in stock', () => {
    const at = { ...input(custom, true, 'interactive'), excludesProgressNote: true };
    expect(blocksFrom(patch.replace, at)).toEqual([
      { type: 'text', text: HEADER },
      { type: 'text', text: `# Tools\nuse them\n\n${published}` },
    ]);
  });

  test('without a custom style an excluded session keeps the stock progress note', () => {
    const at = { ...input(undefined, true, 'interactive'), excludesProgressNote: true };
    expect(blocksFrom(patch.replace, at)).toEqual(blocksFrom(patch.find, at));
    expect(blocksFrom(patch.replace, at)[1]?.text).toContain(PROGRESS_NOTE);
  });

  test('control: stock appends the plain-prose sentence for a model that lists it', () => {
    expect(blocksFrom(patch.find, input(custom, false, 'interactive'))).toEqual([
      { type: 'text', text: HEADER },
      { type: 'text', text: `# Tools\nuse them\n\n${declared}\n\n${PLAIN_PROSE}` },
    ]);
  });

  test('control: the final-response prompt holds the stock final-response Communication', () => {
    expect(finalDeclared).toBe(finalResponse(declared));
    expect(finalDeclared).not.toContain(PROGRESS_NOTE);
  });
});
