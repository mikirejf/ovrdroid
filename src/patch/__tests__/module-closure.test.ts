import { describe, expect, test } from 'bun:test';

import { closureOf, declarationAround } from './module-closure.test-support.ts';

const MODULE = [
  'import{x}from"/$bunfs/root/chunk-a.js";',
  'var unused=1,base=2;',
  'var table=new Map;',
  'for(let k of [1,2])table.set(k,base);',
  'function helper(n){return table.get(n)+x}',
  'class Box{get(){return helper(1)}}',
  'function lonely(){return unused}',
  'export{Box};',
].join('');

describe('the closure of a top-level name', () => {
  test('carries every declaration it reaches and the statements that fill them, in order', () => {
    expect(closureOf(MODULE, ['Box'])).toBe(
      [
        'var base=2;',
        'var table=new Map;',
        'for(let k of [1,2])table.set(k,base);',
        'function helper(n){return table.get(n)+x}',
        'class Box{get(){return helper(1)}}',
      ].join(';\n'),
    );
  });

  test('names the declaration around a position', () => {
    expect(declarationAround(MODULE, MODULE.indexOf('table.get'))).toBe('helper');
  });
});
