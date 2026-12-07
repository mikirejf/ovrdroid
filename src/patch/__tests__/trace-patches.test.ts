import { describe, expect, test } from 'bun:test';

import { modulePatches } from '../trace-patches.ts';

interface ModuleExports {
  value: number;
}

interface ModuleRecord {
  exports: ModuleExports;
}

type CjsBody = (exports: ModuleExports, module: ModuleRecord) => void;

interface Clock {
  now: () => number;
}

interface Instrument {
  cjs: (body: CjsBody) => () => ModuleExports;
  esm: (body: () => ModuleExports) => () => ModuleExports;
  selfMs: number[];
  bodies: unknown[];
  stack: number[];
}

type InstrumentFactory = (clock: Clock) => Instrument;

function instrument(clock: Clock): Instrument {
  const cjs = modulePatches[0]?.replace ?? '';
  const esm = modulePatches[1]?.replace ?? '';
  const source = `${cjs}${esm}return{cjs:yT,esm:o,selfMs:$ODot,bodies:$ODon,stack:$ODos};`;
  // SAFETY: the evaluated source is the patch payload itself, and its trailing
  // return statement produces exactly the InstrumentFactory shape.
  // oxlint-disable-next-line no-implied-eval, no-unsafe-type-assertion, no-new-func
  const make = new Function('performance', source) as InstrumentFactory;
  return make(clock);
}

function publishOne(_exports: ModuleExports, module: ModuleRecord): void {
  module.exports = { value: 1 };
}

describe('module timing payload', () => {
  test('charges a nested import to the child, not the parent', () => {
    let ms = 0;
    const wrappers = instrument({ now: () => ms });

    const child = wrappers.esm(() => {
      ms += 10;
      return { value: 1 };
    });
    const parent = wrappers.esm(() => {
      ms += 5;
      child();
      ms += 15;
      return { value: 2 };
    });

    parent();

    expect(wrappers.selfMs[0]).toBeCloseTo(10);
    expect(wrappers.selfMs[1]).toBeCloseTo(20);
    expect(wrappers.stack).toHaveLength(0);
  });

  test('keeps the stack balanced when a child throws and the parent catches', () => {
    let ms = 0;
    const wrappers = instrument({ now: () => ms });

    const child = wrappers.esm(() => {
      ms += 10;
      throw new Error('optional import missing');
    });
    const parent = wrappers.esm(() => {
      try {
        child();
      } catch {
        ms += 0;
      }
      ms += 20;
      return { value: 2 };
    });

    parent();

    expect(wrappers.selfMs[0]).toBeCloseTo(10);
    expect(wrappers.selfMs[1]).toBeCloseTo(20);
    expect(wrappers.stack).toHaveLength(0);
  });

  test('runs an esm body once, then replays its result or its error', () => {
    const wrappers = instrument({ now: () => 0 });
    let runs = 0;

    const fine = wrappers.esm(() => {
      runs += 1;
      return { value: runs };
    });
    const broken = wrappers.esm(() => {
      runs += 1;
      throw new Error('first evaluation failed');
    });

    expect(fine()).toEqual({ value: 1 });
    expect(fine()).toEqual({ value: 1 });
    expect(broken).toThrow('first evaluation failed');
    expect(broken).toThrow('first evaluation failed');
    expect(runs).toBe(2);
    expect(wrappers.selfMs).toHaveLength(2);
    expect(wrappers.stack).toHaveLength(0);
  });

  test('keeps the body of a module whatever it cost', () => {
    const wrappers = instrument({ now: () => 0 });
    wrappers.cjs(publishOne)();

    expect(wrappers.bodies[0]).toBe(publishOne);
  });

  test('times a commonjs module body and returns its exports', () => {
    let ms = 0;
    const wrappers = instrument({ now: () => ms });

    const mod = wrappers.cjs((_exports, module) => {
      ms += 7;
      module.exports = { value: 3 };
    });

    expect(mod()).toEqual({ value: 3 });
    expect(wrappers.selfMs[0]).toBeCloseTo(7);
    expect(wrappers.stack).toHaveLength(0);
  });
});

describe('module timing dump', () => {
  test('writes every module with its cost and the start of its body, however cheap', () => {
    const wrappers = instrument({ now: () => 0 });
    wrappers.esm(() => ({ value: 1 }))();
    wrappers.cjs(publishOne)();

    const marks: string[] = [];
    const written: string[] = [];
    const dump = modulePatches[2]?.replace ?? '';
    // SAFETY: the evaluated source is the patch payload itself, run with the stubs it names.
    // oxlint-disable-next-line no-implied-eval, no-new-func, no-unsafe-type-assertion
    const run = new Function('process', 'require', 'setTimeout', 'ClT', 'T', 'R', dump) as (
      ...stubs: unknown[]
    ) => void;
    run(
      { env: { OD_MODULES: 'modules.tsv' } },
      () => ({ writeFileSync: (_file: string, text: string) => written.push(text) }),
      (later: () => void) => {
        later();
      },
      (mark: string) => marks.push(mark),
      true,
      false,
    );

    expect(marks).toEqual(['input_mounted']);
    expect(written[0]?.split('\n')).toEqual([
      '0.00\t() => ({ value: 1 })',
      expect.stringMatching(/^0\.00\tfunction publishOne\(_exports, module\) \{/u),
      '',
    ]);
  });
});
