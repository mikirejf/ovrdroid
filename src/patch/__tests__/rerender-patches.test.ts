import { afterEach, describe, expect, test } from 'bun:test';

import { rerenderPatches } from '../rerender-patches.ts';
import { patchNamed, payloadFunction, strayNames } from './payload.test-support.ts';

describe('every name of three characters or fewer in a payload is captured or owned', () => {
  test.each(rerenderPatches.map((patch) => [patch.name, patch] as const))('%s', (_name, patch) => {
    expect(strayNames(patch)).toEqual([]);
  });
});

interface Flat {
  status: string;
  prUrl?: string | undefined;
  additions?: number | undefined;
}

interface PrService {
  state: Flat;
  stateCwd: string | null;
  emitted: number;
  publish: (state: Flat, cwd?: string) => Flat;
}

type PrServiceClass = new () => PrService;

function prServiceWith(methods: string): PrServiceClass {
  return payloadFunction<[], PrServiceClass>(
    [],
    `return class{state={status:"idle"};stateCwd=null;emitted=0;${methods}emitStateChange(){this.emitted+=1}}`,
  )();
}

describe('pr-state-same-skip', () => {
  const patch = patchNamed(rerenderPatches, 'pr-state-same-skip');
  const Stock = prServiceWith(patch.find);
  const Patched = prServiceWith(patch.replace);

  test('a fresh object with the same fields tells nobody', () => {
    const service = new Patched();
    service.publish({ status: 'idle' });
    expect(service.emitted).toBe(0);
    const found = { status: 'found', prUrl: 'https://x/1', additions: 3 };
    service.publish(found);
    service.publish({ ...found });
    expect(service.emitted).toBe(1);
  });

  test('a changed field, a new field or a dropped field tells subscribers once each', () => {
    const service = new Patched();
    service.publish({ status: 'found', prUrl: 'https://x/1', additions: 3 });
    service.publish({ status: 'found', prUrl: 'https://x/1', additions: 4 });
    service.publish({ status: 'found', prUrl: 'https://x/1' });
    service.publish({ status: 'found', prUrl: 'https://x/1', additions: 4 });
    service.publish({ status: 'error' });
    expect(service.emitted).toBe(5);
    expect(service.state).toEqual({ status: 'error' });
  });

  test('an equal state from another directory still records the directory', () => {
    const service = new Patched();
    service.publish({ status: 'not-found' }, '/a');
    service.publish({ status: 'not-found' }, '/b');
    expect(service.emitted).toBe(1);
    expect(service.stateCwd).toBe('/b');
  });

  test('the same sequence of states ends where stock ends', () => {
    const sequence: Flat[] = [
      { status: 'loading' },
      { status: 'found', prUrl: 'u', additions: 1 },
      { status: 'found', prUrl: 'u', additions: 1 },
      { status: 'error' },
      { status: 'error' },
      { status: 'not-found' },
    ];
    const stock = new Stock();
    const patched = new Patched();
    for (const state of sequence) {
      stock.publish({ ...state });
      patched.publish({ ...state });
    }
    expect(patched.state).toEqual(stock.state);
    expect(stock.emitted).toBe(6);
    expect(patched.emitted).toBe(4);
  });
});

type Deps = [string | string[], string, string];

function depsOf(text: string, ids: string[]): Deps {
  return payloadFunction<[string[], string, string], Deps>(
    ['yC', 'zX', 'ob'],
    `return ${text.slice(text.lastIndexOf(',[') + 1, -1)}`,
  )(ids, 'favorites', 'models');
}

describe('model-cycle-memo-key', () => {
  const patch = patchNamed(rerenderPatches, 'model-cycle-memo-key');

  test('other ids, another order or an empty list are other keys', () => {
    const [base] = depsOf(patch.replace, ['a', 'b']);
    expect(depsOf(patch.replace, ['a', 'c'])[0]).not.toBe(base);
    expect(depsOf(patch.replace, ['b', 'a'])[0]).not.toBe(base);
    expect(depsOf(patch.replace, [])[0]).not.toBe(base);
    expect(depsOf(patch.replace, ['ab'])[0]).not.toBe(base);
  });

  test('the favorites and the model list stay in the key', () => {
    expect(depsOf(patch.replace, ['a']).slice(1)).toEqual(['favorites', 'models']);
  });
});

type Params = Record<string, number>;

interface Update {
  text?: string;
  error?: string | null;
  parameters?: Params;
}

interface Counts {
  strings: number;
  objects: number;
}

type Sanitize = (updates?: Update[]) => Update[] | undefined;

function sanitizerOf(expression: string, counts: Counts): Sanitize {
  const sanitizeText = (text: string | null | undefined): string | null | undefined => {
    counts.strings += 1;
    return typeof text === 'string' ? text.toUpperCase() : text;
  };
  const sanitizeParams = (params: Params | undefined): Params | undefined => {
    counts.objects += 1;
    return params === undefined ? params : { ...params, seen: 1 };
  };
  return payloadFunction<[typeof sanitizeText, typeof sanitizeParams], Sanitize>(
    ['$e', 'Ee'],
    `return (j)=>{let ${expression};return _e}`,
  )(sanitizeText, sanitizeParams);
}

describe('tool-progress-sanitize-cache', () => {
  const patch = patchNamed(rerenderPatches, 'tool-progress-sanitize-cache');

  afterEach(() => {
    Reflect.deleteProperty(globalThis, '$ODprogressSane');
  });

  test('an update seen before is not sanitized again and comes back as the same object', () => {
    const counts = { strings: 0, objects: 0 };
    const run = sanitizerOf(patch.replace, counts);
    const updates = [{ text: 'a' }, { text: 'b' }];
    const first = run(updates);
    const second = run([...updates, { text: 'c' }]);
    expect(counts.objects).toBe(3);
    expect(second?.[0]).toBe(first?.[0]);
    expect(second?.[1]).toBe(first?.[1]);
  });

  test('the sanitized update has the fields stock gives it', () => {
    const stock = sanitizerOf(patch.find, { strings: 0, objects: 0 });
    const patched = sanitizerOf(patch.replace, { strings: 0, objects: 0 });
    const updates: Update[] = [
      { text: 'a', error: 'bad', parameters: { n: 1 } },
      { text: 'b', error: null },
      {},
    ];
    expect(patched(updates)).toEqual(stock(updates));
    expect(patched(updates)).toEqual(stock(updates));
  });

  test('the original update is left as it was', () => {
    const run = sanitizerOf(patch.replace, { strings: 0, objects: 0 });
    const update = { text: 'a' };
    run([update]);
    expect(update).toEqual({ text: 'a' });
  });
});
