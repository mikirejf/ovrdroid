import { describe, expect, test } from 'bun:test';

import { patches } from '../patches.ts';

interface Command {
  name: string;
  internalMenu: boolean;
  matchesName: boolean;
}

type Rank = (command: Command) => number;

const QUERY = 'del';

const patch = patches.find((entry) => entry.name === 'command-menu-prefix-first');

if (patch === undefined) {
  throw new TypeError('command-menu-prefix-first is missing from the patch list');
}

function buildRank(body: string): Rank {
  // SAFETY: the body is the patch payload, evaluated with the same bindings the
  // shipped bundle gives it: `o` the entry, `c` the lowercased query.
  // oxlint-disable-next-line no-new-func, typescript/no-implied-eval, typescript/no-unsafe-type-assertion, typescript/no-unsafe-call
  return new Function(
    'c',
    `return function(o){if(!o.matchesName)return 5;let l=o.name.toLowerCase();if(l===c)return 0;let m=o.internalMenu,d=l.startsWith(c);${body}`,
  )(QUERY) as Rank;
}

function nameMatches(name: string): boolean {
  let at = 0;
  for (const ch of name) {
    if (ch === QUERY[at]) {
      at += 1;
    }
  }
  return at === QUERY.length;
}

function command(name: string, internalMenu: boolean): Command {
  return { name, internalMenu, matchesName: nameMatches(name) };
}

const EXACT = command('del', false);
const BUILTIN_PREFIX = command('delete-thing', true);
const DELEGATE = command('delegate', false);
const MODEL = command('model', true);
const SKILL_INFIX = command('self-delegate', false);
const DESCRIPTION_ONLY = command('share', true);

const patched = buildRank(patch.replace);

describe('the patched ranking puts prefix matches first', () => {
  test('/delegate beats /model for the query "del"', () => {
    expect(patched(DELEGATE)).toBeLessThan(patched(MODEL));
  });

  test('an exact name still wins outright', () => {
    expect(patched(EXACT)).toBe(0);
  });

  test('every rank the stock code could return is still reachable and ordered', () => {
    const ranks = [EXACT, BUILTIN_PREFIX, DELEGATE, MODEL, SKILL_INFIX, DESCRIPTION_ONLY].map(
      (entry) => patched(entry),
    );
    expect(ranks).toEqual([0, 1, 2, 3, 4, 5]);
  });
});
