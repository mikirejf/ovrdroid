import { describe, expect, test } from 'bun:test';

import { patchSource } from '../../binary/apply.ts';
import {
  CODE_COPY_GLOBAL,
  codeCopyPatches,
  COPY_PROMPT_LINE,
  UNWRAP_KEY,
  UNWRAPPED,
} from '../code-copy-patches.ts';
import type { Rebase } from '../rebase.ts';
import { rebaseAll } from '../rebase.ts';
import { inlineCodeParagraph } from './code-copy-paragraph.test-support.ts';
import { communications } from './communication-prompt.test-support.ts';
import { sourceApp, STOCK } from './ink-frame-harness.test-support.ts';
import {
  describeStrayNames,
  patchNamed,
  payloadFunction,
  rebasedNamed,
} from './payload.test-support.ts';

const NO_BREAK_SPACE = '\u00A0';

describeStrayNames(codeCopyPatches);

interface Props {
  children?: Node | Node[] | string;
  value?: string;
  borderLeft?: boolean;
  paddingLeft?: number;
  maxWidth?: number;
  config?: object;
  color?: string;
  wrap?: string;
  style?: { textWrap?: string };
}

interface Tag {
  name: string;
}

interface Node {
  type: string | Tag;
  props: Props;
}

function element(type: string | Tag, props: Props): Node {
  return { type, props };
}

function kids(node: Node | undefined): Node[] {
  const children = node?.props.children;
  if (!Array.isArray(children)) {
    throw new TypeError('expected a list of children');
  }
  return children;
}

function only(node: Node | undefined): Node {
  const child = node?.props.children;
  if (child === undefined || typeof child === 'string' || Array.isArray(child)) {
    throw new TypeError('expected one child element');
  }
  return child;
}

const BOX = 'Box';
const TEXT = 'Text';
const CODE = element('Highlighted', {});
const PROVIDER = { name: 'wrap provider' };
const COPY_CONFIG = { [UNWRAP_KEY]: true };

interface MarkdownConfig {
  [UNWRAP_KEY]?: boolean;
  mentionClaims?: { scope: string; owner: string; keys: string[] };
}

function codeBlock(config: { [UNWRAP_KEY]?: boolean }): Node {
  const patch = patchNamed(codeCopyPatches, 'code-copy-block-unwrapped');
  return payloadFunction<unknown[], Node>(
    ['l', 'c', 't', 'o', 'a', 'A', 'D', 'O', 'E', 'bse', 'uS', 'globalThis'],
    patch.replace.slice(0, -1),
  )(
    element,
    BOX,
    element,
    TEXT,
    { text: { muted: 'grey' } },
    { showCodeLanguage: true, maxWidth: 40, ...config },
    'sh',
    'echo hi',
    'block-key',
    () => CODE,
    2,
    { [CODE_COPY_GLOBAL]: { wrap: { Provider: PROVIDER } } },
  );
}

describe('the code block in the transcript', () => {
  const block = codeBlock(COPY_CONFIG);
  const [, body] = kids(block);

  test('drops the left border and the indent, so a copied line starts with the code', () => {
    expect(block.props.borderLeft).toBeUndefined();
    expect(block.props.paddingLeft).toBeUndefined();
    expect(only(body).props.paddingLeft).toBeUndefined();
  });

  test('tells every Text inside it not to wrap, so a long line reaches the terminal whole', () => {
    expect(body?.type).toBe(PROVIDER);
    expect(body?.props.value).toBe(UNWRAPPED);
    expect(only(only(body))).toBe(CODE);
  });
});

describe('a code block anywhere else', () => {
  const block = codeBlock({});
  const [, body] = kids(block);

  test('keeps the stock border, indent and wrapping', () => {
    expect(block.props.borderLeft).toBe(true);
    expect(block.props.paddingLeft).toBe(1);
    expect(body?.type).toBe(BOX);
    expect(only(body)).toBe(CODE);
  });
});

describe('the transcript message', () => {
  test('an assistant reply hands the markdown renderer the shared config beside the mention claims', () => {
    const patch = patchNamed(codeCopyPatches, 'code-copy-transcript-markdown');
    const config = payloadFunction<unknown[], MarkdownConfig>(
      ['y', 'E', 'k', 'D', 'globalThis'],
      `let ${patch.replace}D.split(",")}}}),[]);return V`,
    )((build: () => MarkdownConfig) => build(), 'scope', 'owner', 'a,b', {
      [CODE_COPY_GLOBAL]: { config: COPY_CONFIG },
    });
    expect(config).toEqual({
      ...COPY_CONFIG,
      mentionClaims: { scope: 'scope', owner: 'owner', keys: ['a', 'b'] },
    });
  });
});

interface Context {
  initial: unknown;
  Provider: object;
}

interface Shared {
  [CODE_COPY_GLOBAL]?: { wrap: Context };
}

interface TextRun {
  textWrap: string | undefined;
  hooks: number;
}

const rebases: Rebase[] = rebaseAll(
  codeCopyPatches,
  (STOCK ?? []).map((module) => module.text),
);

function functionTail(text: string, from: number): string {
  let depth = 1;
  let quote: string | undefined;
  for (let at = from; at < text.length; at++) {
    const char = text[at];
    if (quote !== undefined) {
      if (char === '\\') {
        at += 1;
      } else if (char === quote) {
        quote = undefined;
      }
    } else if (char === '"' || char === "'" || char === '`') {
      quote = char;
    } else if (char === '{') {
      depth += 1;
    } else if (char === '}') {
      depth -= 1;
      if (depth === 0) {
        return text.slice(from, at + 1);
      }
    }
  }
  throw new Error('the Text component never closes');
}

const INK_TEXT = 'ink-text';

function elementBuilder(source: string): string {
  const call = /(?<builder>[\w$]+)\("ink-text",/u.exec(source)?.groups?.['builder'];
  if (call === undefined) {
    throw new Error('the Text component builds no ink-text element');
  }
  return call;
}

function nested(type: string | Tag, props: Props, ...children: Node[]): Node {
  return children.length === 0 ? { type, props } : { type, props: { ...props, children } };
}

function inkText(node: Node): Node {
  if (node.type === INK_TEXT) {
    return node;
  }
  const [child] = kids(node);
  if (child === undefined) {
    throw new Error('the Text component renders no ink-text element');
  }
  return inkText(child);
}

function patchedText(): (props: Props, provided?: string) => TextRun {
  const rebase = rebasedNamed(rebases, 'code-copy-text-wrap-context');
  const module = (STOCK ?? []).find((entry) => entry.text.includes(rebase.find));
  if (module === undefined) {
    throw new Error('no module carries the Text component');
  }
  const at = module.text.indexOf(rebase.find) + rebase.find.length;
  const source = rebase.replace + functionTail(module.text, at);
  const name = (written: string): string => rebase.renames[written] ?? written;
  const screenReader: Context = { initial: { isScreenReaderEnabled: false }, Provider: {} };
  const background: Context = { initial: undefined, Provider: {} };
  const shared: Shared = {};
  let provided: string | undefined;
  let hooks = 0;
  const text = payloadFunction<unknown[], (props: Props) => Node>(
    [name('Ct'), name('Be'), name('Wn'), name('Dg'), elementBuilder(source), 'globalThis'],
    `${source};return ${name('o')}`,
  )(
    (initial: unknown): Context => ({ initial, Provider: {} }),
    (context: Context) => {
      hooks += 1;
      return context === shared[CODE_COPY_GLOBAL]?.wrap && provided !== undefined
        ? provided
        : context.initial;
    },
    screenReader,
    background,
    nested,
    shared,
  );
  return (props, wrap) => {
    provided = wrap;
    hooks = 0;
    const node = inkText(text({ children: 'echo hi', ...props }));
    return { textWrap: node.props.style?.textWrap, hooks };
  };
}

const COMMAND = 'git push --no-verify -u origin devkit-run3';

describe.skipIf(STOCK === undefined)('inline code in a paragraph', () => {
  const patched = inlineCodeParagraph(COMMAND, 45);

  test('moves the whole command to the next line', () => {
    expect(patched.lines.map((line) => line.trimEnd())).toEqual(['You run', `${COMMAND}.`]);
  });

  test('prints plain spaces, so a copy pastes into a shell', () => {
    expect(patched.lines.join('\n')).not.toContain(NO_BREAK_SPACE);
  });
});

const LONG_COMMAND =
  'docker run --rm -it -v "$PWD":/work -w /work -e TOKEN=abc123 node:22 bash -lc "npm ci && npm test" --network host';

describe.skipIf(STOCK === undefined)('inline code wider than the whole line', () => {
  const width = 40;

  test('moves the command off a line that already holds words', () => {
    const [first] = inlineCodeParagraph(LONG_COMMAND, width, { tail: '' }).lines;
    expect(first?.trimEnd()).toBe('You run');
  });

  test('keeps the stock wrapping outside the transcript', () => {
    const outside = inlineCodeParagraph(LONG_COMMAND, width, { unwrapCode: false });
    expect(outside.wrap).toBeUndefined();
    expect(outside.lines.every((line) => Bun.stringWidth(line) <= width)).toBe(true);
  });
});

describe.skipIf(STOCK === undefined)('the system prompt', () => {
  const stockPrompts = communications(sourceApp());
  const patch = patchNamed(codeCopyPatches, 'code-copy-prompt-long');
  const requested = 'No emojis unless requested.\n';

  test('adds the command-copy instruction after the formatting rule without changing the stock text', () => {
    const patched = communications(patchSource(sourceApp(), [patch]));
    expect(patched).toEqual(
      stockPrompts.map((prompt) => prompt.replace(requested, `${requested}${COPY_PROMPT_LINE}\n`)),
    );
  });
});

describe.skipIf(STOCK === undefined)('the patched Text component', () => {
  test('wraps as before outside a code block', () => {
    expect(patchedText()({}).textWrap).toBe('wrap');
  });
});
