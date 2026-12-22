import { describe, expect, test } from 'bun:test';

import { patchSource } from '../../binary/apply.ts';
import type { App } from '../../binary/graph.ts';
import { codeCopyPatches } from '../code-copy-patches.ts';
import { voiceRulesPatches } from '../voice-rules-patches.ts';
import { communications } from './communication-prompt.test-support.ts';
import { sourceApp, STOCK } from './ink-frame-harness.test-support.ts';
import { closureOf } from './module-closure.test-support.ts';
import { describeStrayNames, patchNamed, payloadFunction } from './payload.test-support.ts';

describeStrayNames(voiceRulesPatches);

const COPY_PATCH = patchNamed(codeCopyPatches, 'code-copy-prompt-long');

const PROGRESS_NOTE =
  '- Before a long-running step, post one brief progress update. Do not interrupt short work or recap after every tool call.';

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

type StyleDefinition = { promptSection: string } | undefined;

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

const BUILDER_PARAMETERS = [
  's',
  'Pe',
  'n',
  'Yke',
  'y',
  'CWe',
  'Hg',
  'T',
  'i',
  't',
  'DAe',
  'Fun',
  'Oo',
  'l',
  '$un',
  'MAe',
  'Uun',
  'Le',
  'DBe',
  'MBe',
  'globalThis',
] as const;

interface BuilderInput {
  style: string | undefined;
  swapsProgressNote: boolean;
  excludesProgressNote?: boolean;
  override?: string;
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
const REPORT_LINE = '- Report what changed.';
const FIXED_REPORT_LINE =
  '- Open with a sentence, close with a line that starts with `Validation:`.';
const CHANGE_REPORT_REMINDER = 'change-report-shape';

interface Built {
  blocks: SystemBlock[];
  fixedReport: boolean;
}

function built(body: string, input: BuilderInput): Built {
  const { declared, finalDeclared } = input.variants;
  const communication = input.prompt === 'interactive' ? declared : finalDeclared;
  return payloadFunction<unknown[], Built>(
    [...BUILDER_PARAMETERS],
    `let ${body};return{blocks:x,fixedReport:E}`,
  )(
    input.style,
    (prompt: string) => prompt,
    input.override,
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
    new Set(['plain-prose', CHANGE_REPORT_REMINDER]),
    PLAIN_PROSE,
    declared,
    finalDeclared,
    (reminders: Set<string>, override: string | undefined) =>
      override?.includes(REPORT_LINE) === true && reminders.has(CHANGE_REPORT_REMINDER),
    REPORT_LINE,
    FIXED_REPORT_LINE,
    input.scope,
  );
}

function blocksFrom(body: string, input: BuilderInput): SystemBlock[] {
  return built(body, input).blocks;
}

describe('the selected output style', () => {
  const mark = patchNamed(voiceRulesPatches, 'voice-rules-mark-custom-style');
  const resolve = (body: string, scope: Scope, found?: StyleDefinition): string =>
    payloadFunction<[StyleDefinition, Scope], string>(
      ['n', 'globalThis'],
      `${body}return"unavailable"`,
    )(found, scope);
  const definition: StyleDefinition = { promptSection: '# Output style: Mine' };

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
    expect(resolve(mark.replace, scope)).toBe('unavailable');
    expect(scope.$ODcustomOutputStyles).toBeUndefined();
  });
});

describe.skipIf(STOCK === undefined)('the system prompt blocks', () => {
  const patch = patchNamed(voiceRulesPatches, 'voice-rules-custom-style-prompt');
  const variants = variantsIn(patchSource(sourceApp(), [COPY_PATCH, ...voiceRulesPatches]));
  const { declared, published, finalResponse } = variants;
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

  test('the prompt Droid declares is byte-identical to stock with the copy line', () => {
    expect([declared]).toEqual(communications(patchSource(sourceApp(), [COPY_PATCH])));
  });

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

  test('the answer shape is applied without a custom style and left out with one', () => {
    const override = `# Tools\n${REPORT_LINE}\n\n${declared}`;
    const plain = built(patch.replace, { ...input(undefined, false, 'interactive'), override });
    const styled = built(patch.replace, { ...input(custom, false, 'interactive'), override });
    expect(plain).toEqual(
      built(patch.find, { ...input(undefined, false, 'interactive'), override }),
    );
    expect(plain.fixedReport).toBe(true);
    expect(plain.blocks[1]?.text).toContain(FIXED_REPORT_LINE);
    expect(styled.fixedReport).toBe(false);
    expect(styled.blocks[1]?.text).toContain(REPORT_LINE);
    expect(styled.blocks[1]?.text).not.toContain(FIXED_REPORT_LINE);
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
});
