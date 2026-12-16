import { describe, expect, test } from 'bun:test';

import { patchSource } from '../../binary/apply.ts';
import { modelSelectPatches } from '../model-select-patches.ts';
import type { Rebase } from '../rebase.ts';
import { blockEnd } from '../tokens.ts';
import { evaluate, groups, renamed } from './first-message-harness.test-support.ts';
import { joinApp, occurrences, patchNamed, payloadFunction } from './payload.test-support.ts';
import type { Stand } from './session-mention-scope.test-support.ts';
import { requireStock, shipped, stockDroid } from './stock-scanner.test-support.ts';

const MOUNT = patchNamed(modelSelectPatches, 'status-line-stays-mounted-under-menu');
const LINE_PATCHES = [
  MOUNT.name,
  'status-line-takes-hidden-flag',
  'status-line-gate-uses-peek-unless-hidden',
  'status-line-signature-starts-from-config',
  'status-line-service-peeks-cached-text',
];

function lineSites() {
  const app = requireStock();
  const { rebasedNamed } = shipped(modelSelectPatches);
  return {
    stock: joinApp(app),
    patched: joinApp(patchSource(app, modelSelectPatches)),
    rebase: (name: string): Rebase => rebasedNamed(name),
  };
}

function functionNamed(text: string, name: string): string {
  const head = `function ${name}({`;
  const start = text.indexOf(head);
  if (start === -1 || text.includes(head, start + 1)) {
    throw new Error(`the source holds ${start === -1 ? 'no' : 'more than one'} ${head}`);
  }
  const open = text.indexOf('){', start) + 1;
  return text.slice(start, blockEnd(text, open) + 1);
}

type Texts = [string | null | undefined, string | null | undefined];

interface Scene {
  $ODhidden?: boolean;
  peeked?: string | null;
  configured?: boolean;
}

interface LineConfig {
  padding: number;
  maxRows: number;
}

function isLazy(value: Stand): value is () => Stand {
  return typeof value === 'function';
}

interface Component {
  name: string;
}

const STATUS_LINE: Component = { name: 'status-line' };

interface Element {
  type: Component;
  props: Record<string, Stand>;
}

type StatusLine = (props: typeof PROPS & { $ODhidden: boolean | undefined }) => Element | null;

function statusLine(source: string, state: Texts, scene: Scene): StatusLine {
  const found = (pattern: RegExp, name: string) =>
    groups(source, pattern, 'status line component')(name);
  const first = found(/let\[[\w$]+,[\w$]+\]=(?<state>[\w$]+)\(null\)/u, 'state');
  const ref = found(/,[\w$]+=(?<ref>[\w$]+)\(null\),[\w$]+=[\w$]+!==null&&/u, 'ref');
  const memo = found(/[=](?<memo>[\w$]+)\(\(\)=>\(\{remote:/u, 'memo');
  const callback = found(/[=](?<callback>[\w$]+)\(async\(\)=>\{/u, 'callback');
  const effect = found(/if\((?<effect>[\w$]+)\(\(\)=>\{[\w$]+\(\)\},/u, 'effect');
  const config = found(/let [\w$]+=(?<config>[\w$]+)\(\)\.getStatusLine\(\),/u, 'config');
  const lines = found(/[=](?<lines>[\w$]+)\([\w$]+,[\w$]+,[\w$]+\);return/u, 'lines');
  const wrap = found(
    /children:(?<wrap>[\w$]+)\((?<norm>[\w$]+)\([\w$]+\),[\w$]+,"middle"\)/u,
    'wrap',
  );
  const norm = found(
    /children:(?<wrap>[\w$]+)\((?<norm>[\w$]+)\([\w$]+\),[\w$]+,"middle"\)/u,
    'norm',
  );
  const service = found(/await (?<service>[\w$]+)\(\)\.execute\(/u, 'service');
  const signature = found(
    /if\((?<signature>[\w$]+)\([\w$]+\(\)\.getStatusLine\(\)\)!==/u,
    'signature',
  );
  const jsx = found(/return (?<jsx>[\w$]+)\([\w$]+,\{flexDirection:"column"/u, 'jsx');
  const rendered = [...state];
  const stubs = new Map<string, Stand>([
    [
      first,
      (initial: Stand) => {
        const given = rendered.shift();
        const resolved = isLazy(initial) ? initial() : initial;
        const value = given === undefined ? resolved : given;
        return [value, () => null];
      },
    ],
    [service, () => ({ $ODpeek: () => scene.peeked ?? null })],
    [signature, (status: LineConfig | null) => (status === null ? null : JSON.stringify(status))],
    [ref, (value: Stand) => ({ current: value })],
    [memo, (make: () => Stand) => make()],
    [callback, (run: Stand) => run],
    [effect, () => null],
    [
      config,
      () => ({
        getStatusLine: () => (scene.configured === false ? null : { padding: 0, maxRows: 1 }),
      }),
    ],
    [lines, (text: string) => [text]],
    [wrap, (text: string) => text],
    [norm, (text: string) => text],
    [jsx, (type: Component, props: Element['props']): Element => ({ type, props })],
  ]);
  return evaluate<StatusLine>(source, stubs);
}

const PROPS = {
  sessionId: 'session',
  modelId: 'model',
  reasoningEffort: 'effort',
  width: 80,
  lastTokenUsage: null,
  prState: {},
  remote: undefined,
};

function draw(source: string, state: Texts, scene: Scene = {}): string {
  return JSON.stringify(statusLine(source, state, scene)({ ...PROPS, $ODhidden: scene.$ODhidden }));
}

describe.skipIf(stockDroid === undefined)('the status line under the slash-command menu', () => {
  test.each(LINE_PATCHES)('%s applies to the stock source exactly once', (name) => {
    const { stock, patched, rebase } = lineSites();
    const { find, replace, status } = rebase(name);
    expect(['rebased', 'unchanged']).toContain(status);
    expect(occurrences(stock, find)).toBe(1);
    expect(occurrences(patched, replace)).toBe(1);
  });

  test('the call site passes the menu state and has no menu guard', () => {
    const { stock, patched, rebase } = lineSites();
    const mount = rebase(MOUNT.name);
    const names = renamed(mount);
    const start = patched.indexOf(mount.replace);
    const element = patched.slice(
      start,
      blockEnd(patched, patched.indexOf('{', start)) + 1 + ')'.length,
    );
    expect(stock).toContain(`!${names('z1')}&&${names('t')}(${names('kwe')},{`);
    expect(patched).not.toContain(`!${names('z1')}&&${names('t')}(${names('kwe')},{`);
    const site = groups(
      element,
      /sessionId:(?<session>[\w$]+),modelId:(?<model>[\w$]+)\?\?"",reasoningEffort:(?<effort>[\w$]+)\?\?"",width:(?<width>[\w$]+),/u,
      'status line call site',
    );

    const props = (menuOpen: boolean): Element | null =>
      evaluate<Element | null>(
        element,
        new Map<string, Stand>([
          [names('t'), (type: Component, own: Element['props']): Element => ({ type, props: own })],
          [names('kwe'), STATUS_LINE],
          [names('z1'), menuOpen],
          [site('session'), 1],
          [site('model'), 2],
          [site('effort'), null],
          [site('width'), 80],
        ]),
      );
    for (const menuOpen of [true, false]) {
      expect(props(menuOpen)?.type).toBe(STATUS_LINE);
      expect(props(menuOpen)?.props).toMatchObject({
        $ODhidden: menuOpen,
        sessionId: 1,
        modelId: 2,
        reasoningEffort: '',
        width: 80,
      });
    }
  });

  test('the component draws nothing while hidden and what stock draws otherwise', () => {
    const { stock, patched, rebase } = lineSites();
    const name = renamed(rebase('status-line-takes-hidden-flag'))('Qd1');
    const stockSource = functionNamed(stock, name);
    const patchedSource = functionNamed(patched, name);
    const text: Texts = ['git main', 'signature'];
    const drawn = draw(stockSource, text);
    expect(drawn).toContain('git main');
    expect(draw(patchedSource, text)).toEqual(drawn);
    expect(draw(patchedSource, text, { $ODhidden: false })).toEqual(drawn);
    expect(draw(patchedSource, text, { $ODhidden: true })).toBe('null');
    expect(draw(stockSource, text, { $ODhidden: true })).toEqual(drawn);
  });

  test('the component with no text yet draws the last result of the service, unless hidden', () => {
    const { stock, patched, rebase } = lineSites();
    const name = renamed(rebase('status-line-takes-hidden-flag'))('Qd1');
    const fresh: Texts = [null, undefined];
    const peeked = { peeked: 'cached text' };
    const patchedSource = functionNamed(patched, name);
    expect(draw(patchedSource, fresh, peeked)).toContain('cached text');
    expect(draw(patchedSource, fresh, { ...peeked, $ODhidden: true })).toBe('null');
    expect(draw(patchedSource, fresh, { peeked: null })).toBe('null');
    expect(draw(functionNamed(stock, name), fresh, peeked)).toBe('null');
  });

  test('text the component already has wins over the peeked one', () => {
    const { patched, rebase } = lineSites();
    const name = renamed(rebase('status-line-takes-hidden-flag'))('Qd1');
    const drawn = draw(functionNamed(patched, name), ['git main', undefined], { peeked: 'old' });
    expect(drawn).toContain('git main');
    expect(drawn).not.toContain('old');
  });

  test('the first render already knows the status line config, none means nothing to draw', () => {
    const { stock, patched, rebase } = lineSites();
    const name = renamed(rebase('status-line-takes-hidden-flag'))('Qd1');
    const state: Texts = ['git main', undefined];
    expect(draw(functionNamed(stock, name), state)).toBe('null');
    expect(draw(functionNamed(patched, name), state)).toContain('git main');
    expect(draw(functionNamed(patched, name), state, { configured: false })).toBe('null');
  });

  test('the component with no text yet draws nothing, hidden or not', () => {
    const { patched, rebase } = lineSites();
    const source = functionNamed(patched, renamed(rebase('status-line-takes-hidden-flag'))('Qd1'));
    for (const hidden of [true, false]) {
      expect(draw(source, [null, 'signature'], { $ODhidden: hidden })).toBe('null');
    }
  });
});

const PEEK = patchNamed(modelSelectPatches, 'status-line-service-peeks-cached-text');

interface Result {
  kind: string;
  text?: string;
}

interface Cache {
  config: object | null;
  trusted?: boolean;
  result: Result | null;
  key: string | null;
  pending?: boolean;
}

interface Service {
  $ODpeek: (snapshot: { tokens: number }) => string | null;
}

interface Peek {
  text: string | null;
  written: boolean;
}

function peekFrom(cache: Cache, snapshot: { tokens: number }): Peek {
  const Service = payloadFunction<
    [() => { isTrustGateActive: () => boolean }, () => object],
    new () => Service
  >(
    ['Un', 'C'],
    `return class{cachedResult=null;cachedSnapshotKey=null;pendingExecution=null;buildSnapshotKey(t,e){return JSON.stringify([t.tokens,e])}${PEEK.replace}0}}`,
  );
  const service = new (Service(
    () => ({ isTrustGateActive: () => cache.trusted === false }),
    () => ({ getStatusLine: () => cache.config }),
  ))();
  Object.assign(service, {
    cachedResult: cache.result,
    cachedSnapshotKey: cache.key,
    pendingExecution: cache.pending === true ? Promise.resolve() : null,
  });
  const before = { ...service };
  const text = service.$ODpeek(snapshot);
  return { text, written: JSON.stringify(before) !== JSON.stringify({ ...service }) };
}

const CONFIG = { command: 'echo' };
const KEY = JSON.stringify([5, CONFIG]);
const TEXT = { kind: 'text', text: 'git main' };

describe('the status line service peek', () => {
  test('returns the cached text for the state it was computed for', () => {
    const peek = peekFrom({ config: CONFIG, result: TEXT, key: KEY }, { tokens: 5 });
    expect(peek).toEqual({ text: 'git main', written: false });
  });

  test.each<[string, Cache, { tokens: number }]>([
    ['another state', { config: CONFIG, result: TEXT, key: KEY }, { tokens: 6 }],
    ['a failure result', { config: CONFIG, result: { kind: 'failure' }, key: KEY }, { tokens: 5 }],
    ['no result yet', { config: CONFIG, result: null, key: null }, { tokens: 5 }],
    ['no status line configured', { config: null, result: TEXT, key: KEY }, { tokens: 5 }],
    [
      'the trust gate active',
      { config: CONFIG, trusted: false, result: TEXT, key: KEY },
      { tokens: 5 },
    ],
    [
      'a run still pending, when the cached text belongs to the state before it',
      { config: CONFIG, pending: true, result: TEXT, key: KEY },
      { tokens: 5 },
    ],
  ])('returns nothing for %s', (_name, cache, snapshot) => {
    expect(peekFrom(cache, snapshot)).toEqual({ text: null, written: false });
  });
});
