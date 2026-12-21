import { patchSource } from '../../binary/apply.ts';
import type { App } from '../../binary/graph.ts';
import { patches } from '../patches.ts';
import { rebaseAll } from '../rebase.ts';
import { thaiWidthPatches } from '../thai-width-patches.ts';
import { moduleHolding, sourceApp, STOCK, textOf } from './ink-frame-harness.test-support.ts';
import { closureOf } from './module-closure.test-support.ts';
import { evaluateProgram } from './stream-render-harness.test-support.ts';

export interface WidthOptions {
  ambiguousIsNarrow?: boolean;
  countAnsiEscapeCodes?: boolean;
}

export type Width = (text: string, options?: WidthOptions) => number;

export type Truncate = (text: string, columns: number) => string;

export type Copy = 'thai-am-width-ink' | 'thai-am-width-mcp-list' | 'thai-am-width-truncate';

export const COPIES: { patch: Copy; says: string }[] = [
  { patch: 'thai-am-width-ink', says: 'Ink width, memoised by the render patches' },
  { patch: 'thai-am-width-truncate', says: 'the width cli-truncate cuts lines by' },
  { patch: 'thai-am-width-mcp-list', says: 'the width the MCP list pads by' },
];

const MEMOISED_LOOPS = new Set([
  'ink-string-width-grapheme-memo',
  'app-display-width-grapheme-memo',
]);

const rebases = rebaseAll(
  thaiWidthPatches,
  (STOCK ?? []).map((module) => module.text),
);

let patched: App | undefined;

function patchedApp(): App {
  patched ??= patchSource(sourceApp(), [
    ...patches.filter((patch) => MEMOISED_LOOPS.has(patch.name)),
    ...thaiWidthPatches,
  ]);
  return patched;
}

const widths = new Map<string, Width>();

function memoised(kind: string, copy: Copy, make: () => Width): Width {
  const key = `${kind} ${copy}`;
  const found = widths.get(key) ?? make();
  widths.set(key, found);
  return found;
}

function widthIn(app: App, copy: Copy): Width {
  const rebase = rebases.find((entry) => entry.name === copy);
  if (rebase === undefined) {
    throw new Error(`${copy} is missing from the Thai width patches`);
  }
  const name = rebase.renames['De'] ?? 'De';
  const text = textOf(app, moduleHolding(sourceApp(), rebase.find));
  const found = evaluateProgram<Record<string, Width>>({
    moduleText: text,
    source: closureOf(text, [name]),
    returns: [name],
    overrides: new Map(),
  })[name];
  if (found === undefined) {
    throw new Error(`${name} is missing from the module of ${copy}`);
  }
  return found;
}

export function stockWidth(copy: Copy): Width {
  return memoised('stock', copy, () => widthIn(sourceApp(), copy));
}

export function patchedWidth(copy: Copy): Width {
  return memoised('patched', copy, () => widthIn(patchedApp(), copy));
}

const TRUNCATE_ANCHOR = 'preferTruncationOnSpace';

function truncateIn(app: App): Truncate {
  const name = moduleHolding(sourceApp(), TRUNCATE_ANCHOR);
  const text = textOf(app, name);
  const rebase = rebases.find((entry) => entry.name === 'thai-am-width-truncate');
  const widthName = rebase?.renames['De'] ?? 'De';
  const cutName = /function (?<name>[\w$]+)\([\w$]+,[\w$]+,[\w$]+=\{\}\)\{let\{position:/u.exec(
    text,
  )?.groups?.['name'];
  if (cutName === undefined) {
    throw new Error('cli-truncate is missing from the module');
  }
  const found = evaluateProgram<Record<string, Truncate>>({
    moduleText: text,
    source: closureOf(text, [cutName, widthName]),
    returns: [cutName],
    overrides: new Map(),
  })[cutName];
  if (found === undefined) {
    throw new Error('cli-truncate was not evaluated');
  }
  return found;
}

export function stockTruncate(): Truncate {
  return truncateIn(sourceApp());
}

export function patchedTruncate(): Truncate {
  return truncateIn(patchedApp());
}

const TEXT_MODULE_ANCHOR = String.raw`\p{Regional_Indicator}{2}|(?!\p{Regional_Indicator})\p{Emoji_Presentation}`;

const TEXT_MODULE_PAIR =
  /function (?<truncate>[\w$]+)\(e,t\)\{if\(t<=0\)return"";if\((?<width>[\w$]+)\(e\)<=t\)return e/u;

export interface TextMeasure {
  width: Width;
  truncate: Truncate;
}

function textModuleIn(app: App): TextMeasure {
  const text = textOf(app, moduleHolding(sourceApp(), TEXT_MODULE_ANCHOR));
  const names = TEXT_MODULE_PAIR.exec(text)?.groups;
  const truncateName = names?.['truncate'];
  const widthName = names?.['width'];
  if (truncateName === undefined || widthName === undefined) {
    throw new Error('the text module has no width and truncate pair');
  }
  const program = {
    moduleText: text,
    source: closureOf(text, [truncateName, widthName]),
    overrides: new Map(),
  };
  const width = evaluateProgram<Record<string, Width>>({ ...program, returns: [widthName] })[
    widthName
  ];
  const truncate = evaluateProgram<Record<string, Truncate>>({
    ...program,
    returns: [truncateName],
  })[truncateName];
  if (width === undefined || truncate === undefined) {
    throw new Error('the text module was not evaluated');
  }
  return { width, truncate };
}

export function stockTextModule(): TextMeasure {
  return textModuleIn(sourceApp());
}

export function patchedTextModule(): TextMeasure {
  return textModuleIn(patchedApp());
}
