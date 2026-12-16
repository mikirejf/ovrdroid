import { describe, expect, test } from 'bun:test';

import { patches, ZOD_CONSTRUCTOR } from '../patches.ts';
import { STOCK_ZOD_BINDING, ZOD_BOUND_METHODS } from './zod-stock.test-support.ts';

const patch = patches.find((entry) => entry.name === 'zod-v3-lazy-bound-methods');

if (patch === undefined) {
  throw new TypeError('zod-v3-lazy-bound-methods is missing from the patch list');
}

type Method = () => string;

interface Schema {
  _def: string;
  [name: string]: string | Method | undefined;
}

type SchemaClass = new (definition: string) => Schema;

interface Schemas {
  Base: SchemaClass;
  Plain: SchemaClass;
  Override: SchemaClass;
  scans: () => number;
}

const METHODS = ZOD_BOUND_METHODS.filter((name) => name !== 'spa');

function build(constructor: string): Schemas {
  const methods = METHODS.map((name) => `${name}(){return this._def+":${name}"}`).join('');
  const source =
    `let v=class{${methods}${constructor}};${STOCK_ZOD_BINDING};` +
    'let $ODscans=0,$ODscan=we;we=function(r){$ODscans+=1;return $ODscan(r)};' +
    'return{Base:v,Plain:class extends v{},Override:class extends v{parse(){return this._def+":override"}},scans:()=>$ODscans}';
  // SAFETY: the evaluated source builds schema classes on stock's binding helpers, so the value is the Schemas shape.
  // oxlint-disable-next-line no-new-func, typescript/no-implied-eval, typescript/no-unsafe-call, typescript/no-unsafe-type-assertion
  return new Function(source)() as Schemas;
}

function stock(): Schemas {
  return build(ZOD_CONSTRUCTOR);
}

function patched(): Schemas {
  return build(patch?.replace ?? '');
}

function methodOf(schema: Schema, name: string): Method {
  const method = schema[name];
  if (typeof method !== 'function') {
    throw new TypeError(`${name} is not callable on the schema`);
  }
  return method;
}

const builds = [
  ['stock', stock],
  ['patched', patched],
] as const;

describe.each(builds)('%s schema construction', (_name, make) => {
  test('every detached method still carries its instance', () => {
    const schema = new (make().Base)('S');
    for (const name of METHODS) {
      expect(methodOf(schema, name)()).toBe(`S:${name}`);
    }
  });

  test('spa aliases safeParseAsync', () => {
    const schema = new (make().Base)('S');
    expect(methodOf(schema, 'spa')()).toBe('S:safeParseAsync');
  });

  test('an instance of a plain subclass owns only its definition', () => {
    const { Plain } = make();
    expect(new Plain('first')._def).toBe('first');
    expect(Reflect.ownKeys(new Plain('second'))).toEqual(['_def']);
  });

  test('a subclass override stays bound on every instance, not only the first', () => {
    const { Override } = make();
    expect(new Override('first')._def).toBe('first');
    expect(methodOf(new Override('second'), 'parse')()).toBe('second:override');
  });

  test('a clean subclass built first does not hide an override in a sibling', () => {
    const { Plain, Override } = make();
    expect(new Plain('clean')._def).toBe('clean');
    expect(methodOf(new Override('S'), 'parse')()).toBe('S:override');
    expect(methodOf(new Plain('C'), 'parse')()).toBe('C:parse');
  });
});

describe('the override scan', () => {
  test('stock runs it for every schema', () => {
    const { Plain, scans } = stock();
    const built = [new Plain('a'), new Plain('b'), new Plain('c')];
    expect(built).toHaveLength(3);
    expect(scans()).toBe(3);
  });

  test('the patch runs it once per clean prototype', () => {
    const { Base, Plain, scans } = patched();
    const built = [new Plain('a'), new Plain('b'), new Base('c'), new Base('d')];
    expect(built).toHaveLength(4);
    expect(scans()).toBe(2);
  });

  test('the patch keeps running it for a prototype that overrides', () => {
    const { Override, scans } = patched();
    const built = [new Override('a'), new Override('b')];
    expect(built).toHaveLength(2);
    expect(scans()).toBe(2);
  });
});
