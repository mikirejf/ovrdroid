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

type MemoKey = (string | string[])[];

const customModels: string[] = [];

function depsOf(text: string, ids: string[], custom = customModels): MemoKey[] {
  const keys: MemoKey[] = [];
  const useMemo = (_factory: (() => string) | null, deps: MemoKey) => {
    keys.push(deps);
  };
  const settings = () => ({ getCustomModels: () => custom });
  payloadFunction<
    [typeof useMemo, string[], string, string, string, string, typeof settings],
    undefined
  >(['E', 'XL', 'r3e', 'gO', 'gp', 'Dj', 'b'], `let _j;E(null,${text}`)(
    useMemo,
    ids,
    'favorites',
    'models',
    'router',
    'cycle',
    settings,
  );
  return keys;
}

function otherDepsOf(text: string): MemoKey[] {
  return depsOf(text, ['a']).map((deps) => deps.slice(1));
}

describe('model-cycle-memo-key', () => {
  const patch = patchNamed(rerenderPatches, 'model-cycle-memo-key');
  const idKeys = (ids: string[]) => depsOf(patch.replace, ids).map((deps) => deps[0]);

  test('a fresh list of the same ids is the same key in both memos', () => {
    const [cycle, shown] = idKeys(['a', 'b']);
    const [nextCycle, nextShown] = idKeys(['a', 'b']);
    expect(nextCycle).toBe(cycle);
    expect(nextShown).toBe(shown);
  });

  test.each([
    ['other ids', ['a', 'c']],
    ['another order', ['b', 'a']],
    ['an empty list', []],
    ['joined ids', ['ab']],
  ])('%s are another key in both memos', (_name, ids) => {
    const [cycle, shown] = idKeys(['a', 'b']);
    const [nextCycle, nextShown] = idKeys(ids);
    expect(nextCycle).not.toBe(cycle);
    expect(nextShown).not.toBe(shown);
  });

  test('every other stock dependency stays in its key', () => {
    expect(otherDepsOf(patch.find)).toEqual([
      ['favorites', 'models'],
      ['router', 'cycle', 'favorites', 'models'],
    ]);
    expect(otherDepsOf(patch.replace)).toEqual([
      ['favorites', 'models', customModels],
      ['router', 'cycle', 'favorites', 'models', customModels],
    ]);
  });

  test('a reloaded custom model list is another key in both memos', () => {
    const reloaded = [...customModels];
    for (const deps of depsOf(patch.replace, ['a'], reloaded)) {
      expect(deps.at(-1)).toBe(reloaded);
    }
  });
});

type Params = Record<string, number>;

interface Update {
  text?: string | undefined;
  error?: string | null | undefined;
  parameters?: Params | undefined;
}

interface Counts {
  objects: number;
}

type Sanitize = (updates?: Update[]) => Update[] | undefined;

function sanitizerOf(fields: string, counts: Counts): Sanitize {
  const sanitizeUpdate = (update: Update): Update => {
    counts.objects += 1;
    return {
      ...update,
      text: update.text?.toUpperCase(),
      error: update.error?.toUpperCase(),
      parameters: update.parameters && { ...update.parameters, seen: 1 },
    };
  };
  return payloadFunction<[typeof sanitizeUpdate], Sanitize>(
    ['jbt'],
    `return (progressUpdates)=>{let l={progressUpdates};return({${fields}}).progressUpdates}`,
  )(sanitizeUpdate);
}

describe('tool-progress-sanitize-cache', () => {
  const patch = patchNamed(rerenderPatches, 'tool-progress-sanitize-cache');

  afterEach(() => {
    Reflect.deleteProperty(globalThis, '$ODprogressSane');
  });

  test('an update seen before is not sanitized again and comes back as the same object', () => {
    const counts = { objects: 0 };
    const run = sanitizerOf(patch.replace, counts);
    const updates = [{ text: 'a' }, { text: 'b' }];
    const first = run(updates);
    const second = run([...updates, { text: 'c' }]);
    expect(counts.objects).toBe(3);
    expect(second?.[0]).toBe(first?.[0]);
    expect(second?.[1]).toBe(first?.[1]);
  });

  test('the sanitized update has the fields stock gives it', () => {
    const stock = sanitizerOf(patch.find, { objects: 0 });
    const patched = sanitizerOf(patch.replace, { objects: 0 });
    const updates: Update[] = [
      { text: 'a', error: 'bad', parameters: { n: 1 } },
      { text: 'b', error: null },
      {},
    ];
    expect(patched(updates)).toEqual(stock(updates));
    expect(patched(updates)).toEqual(stock(updates));
  });

  test('the original update is left as it was', () => {
    const run = sanitizerOf(patch.replace, { objects: 0 });
    const update = { text: 'a' };
    run([update]);
    expect(update).toEqual({ text: 'a' });
  });
});
