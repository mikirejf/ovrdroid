import { describe, expect, test } from 'bun:test';

import type { App, AppModule } from '../../binary/graph.ts';
import { findPlaces, moduleHolding, resolveName } from '../search.ts';

const SPAN = 10;

const HEADER = 'import{g,x,E as Ee}from"/$bunfs/root/chunk-hooks.js";';

function chunk(name: string, text: string): AppModule {
  return { name: `/$bunfs/root/${name}`, text };
}

const FOOTER = chunk(
  'chunk-footer.js',
  `${HEADER}function pc(b){return b}var T6=nr(/^x/u);let q=1`,
);

const LOGO = chunk('chunk-logo.js', 'var O$=`art`.trim(),L$=["box"];var Z0=[]');

const app: App = [chunk('entry.js', 'var a=1;let repeated=0'), FOOTER, LOGO];

describe('findPlaces counts every place a literal sits, not every line', () => {
  test('a literal in one module is found once, with its offset', () => {
    const search = findPlaces(app, 'L$=[', SPAN);
    expect(search.places).toHaveLength(1);
    expect(search.places[0]?.module).toBe('chunk-logo.js');
    expect(search.places[0]?.at).toBe(LOGO.text.indexOf('L$=['));
  });

  test('the same literal in two modules is counted in both', () => {
    expect(findPlaces(app, 'var', SPAN).places.map((place) => place.module)).toEqual([
      'entry.js',
      'chunk-footer.js',
      'chunk-logo.js',
      'chunk-logo.js',
    ]);
  });
});

describe('moduleHolding finds the module an anchor sits in', () => {
  test('the module carrying the anchor is the one returned', () => {
    expect(moduleHolding(app, 'function pc(')?.name).toBe(FOOTER.name);
  });

  test('an anchor no module carries resolves to nothing', () => {
    expect(moduleHolding(app, 'function absent(')).toBeUndefined();
  });
});

describe('resolveName tells an imported name from a locally defined one', () => {
  test('an imported name names the chunk it comes from', () => {
    expect(resolveName(FOOTER, 'g', SPAN)).toEqual({
      kind: 'import',
      name: 'g',
      from: 'chunk-hooks.js',
      exported: 'g',
    });
  });

  test('a definition is not matched inside a longer identifier', () => {
    const longer = chunk('c.js', 'var xT6=1,other=2');
    expect(resolveName(longer, 'T6', SPAN).kind).toBe('absent');
  });
});
