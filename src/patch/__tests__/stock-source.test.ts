import { describe, expect, test } from 'bun:test';

import { describeDrift } from '../../binary/apply.ts';
import { STOCK_HUB_HEADER, STOCK_HUB_METHODS } from '../mcp-hub-stock.ts';
import { patches } from '../patches.ts';
import { applies, rebaseAll } from '../rebase.ts';
import { holePattern, literalParts } from '../tokens.ts';
import { STOCK_RELOAD_KEEPS, STOCK_RELOAD_METHOD } from './mcp-reload-stock.test-support.ts';
import { stockDroid as modules } from './stock-scanner.test-support.ts';
import { STOCK_ZOD_BINDING_BODY, ZOD_BOUND_METHODS } from './zod-stock.test-support.ts';

function copiesInBundle(text: string): number {
  const parts = literalParts(text);
  const pattern = new RegExp(holePattern(text).source, 'gu');
  return (modules ?? [])
    .filter((module) => parts.every((part) => module.text.includes(part)))
    .reduce((total, module) => total + [...module.text.matchAll(pattern)].length, 0);
}

const rebases = rebaseAll(
  patches,
  (modules ?? []).map((module) => module.text),
);

const ZOD_ANCHOR = rebases.find((rebase) => rebase.name === 'zod-v3-lazy-bound-methods')?.find;

const schemaChunk =
  ZOD_ANCHOR === undefined
    ? undefined
    : modules?.find((module) => module.text.includes(ZOD_ANCHOR))?.text;

const cases = rebases.map((rebase) => [rebase.name, rebase] as const);

describe.skipIf(modules === undefined)(
  'every patch still finds its place in the shipped bundle',
  () => {
    test.each(cases)('%s applies', (_name, rebase) => {
      expect(applies(rebase) ? [] : [describeDrift(rebase)]).toEqual([]);
    });
  },
);

const hubFixture = [
  ['class header', STOCK_HUB_HEADER],
  ...Object.entries(STOCK_HUB_METHODS),
  ['reloadServers', STOCK_RELOAD_METHOD],
  ['reload keep test', STOCK_RELOAD_KEEPS],
] as const;

describe.skipIf(modules === undefined)(
  'the MCP hub fixture is copied from the bundle, up to minified names',
  () => {
    test.each(hubFixture)('%s occurs exactly once', (_name, text) => {
      expect(copiesInBundle(text)).toBe(1);
    });
  },
);

function enclosingClass(text: string, anchor: string): string {
  const before = text.slice(0, text.indexOf(anchor));
  const name = [...before.matchAll(/class (?<name>[\w$]+)\{/gu)].at(-1)?.groups?.['name'];
  if (name === undefined) {
    throw new Error('the zod constructor sits in no class');
  }
  return name;
}

const SCHEMA_CLASS =
  schemaChunk === undefined || ZOD_ANCHOR === undefined
    ? ''
    : enclosingClass(schemaChunk, ZOD_ANCHOR);
const SCHEMA_REGION_BYTES = 200_000;

describe.skipIf(schemaChunk === undefined)(
  'the once-per-prototype override scan still holds',
  () => {
    const text = schemaChunk ?? '';
    const bound = new Set(ZOD_BOUND_METHODS);

    test('the binding helpers the zod test fixture copies are stock code, names aside', () => {
      expect(copiesInBundle(STOCK_ZOD_BINDING_BODY)).toBe(1);
    });

    test('no code assigns one of those names onto a prototype inside the schema region', () => {
      const from = text.indexOf(`class ${SCHEMA_CLASS}{`);
      const region = text.slice(from, from + SCHEMA_REGION_BYTES);
      const assigned = [...region.matchAll(/\.prototype\.(?<name>[A-Za-z_$][\w$]*)=/gu)]
        .map((match) => match.groups?.['name'] ?? '')
        .filter((name) => bound.has(name));

      expect(assigned).toEqual([]);
    });
  },
);
