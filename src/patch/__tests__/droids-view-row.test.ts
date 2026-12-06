import { afterEach, describe, expect, test } from 'bun:test';

import { droidsViewPatches } from '../droids-view-patches.ts';
import {
  patchedSnippet,
  roster,
  STOCK_CHIPS,
  STOCK_LISTENER,
  storeOf,
} from './droids-view-row-harness.test-support.ts';
import type { Roster } from './droids-view-row-harness.test-support.ts';
import { describeStrayNames, payloadFunction } from './payload.test-support.ts';

describeStrayNames(droidsViewPatches);

const OPUS = 'custom:droidproxy:opus-5-5';
const HAIKU = 'custom:droidproxy:haiku-5-5';

let open: Roster | undefined;

function fresh(): Roster {
  open = roster();
  return open;
}

afterEach(() => {
  open?.dispose();
  open = undefined;
});

describe('a row carries the model and effort of its session', () => {
  test('a loaded session reports both', () => {
    const droids = fresh();
    droids.accept('child');
    droids.stores.set('child', storeOf(OPUS, 'high'));
    expect(droids.rows()).toMatchObject([
      { sessionId: 'child', workingState: 'idle', model: OPUS, reasoningEffort: 'high' },
    ]);
  });

  test('a model without an effort reports the model alone', () => {
    const droids = fresh();
    droids.accept('child');
    droids.stores.set('child', storeOf(OPUS));
    expect(droids.rows()[0]?.model).toBe(OPUS);
    expect(droids.rows()[0]?.reasoningEffort).toBeUndefined();
  });
});

describe('a session that is not loaded reads its saved settings', () => {
  test('the model and effort come from the settings file', () => {
    const droids = fresh();
    droids.accept('child');
    droids.writeSettings('child', JSON.stringify({ model: HAIKU, reasoningEffort: 'medium' }));
    expect(droids.rows()[0]).toMatchObject({ model: HAIKU, reasoningEffort: 'medium' });
  });

  test('a loaded store wins over the saved file', () => {
    const droids = fresh();
    droids.accept('child');
    droids.stores.set('child', storeOf(OPUS, 'xhigh'));
    droids.writeSettings('child', JSON.stringify({ model: HAIKU, reasoningEffort: 'low' }));
    expect(droids.rows()[0]).toMatchObject({ model: OPUS, reasoningEffort: 'xhigh' });
  });

  test('a broken file reports no model and does not throw', () => {
    const droids = fresh();
    droids.accept('child');
    droids.writeSettings('child', '{"model": ');
    expect(droids.rows()[0]?.model).toBeUndefined();
  });

  test('a file that appears later is picked up, since a miss is not cached', () => {
    const droids = fresh();
    droids.accept('child');
    expect(droids.rows()[0]?.model).toBeUndefined();
    droids.writeSettings('child', JSON.stringify({ model: HAIKU }));
    expect(droids.rows()[0]?.model).toBe(HAIKU);
  });

  test('a hit is read once per session', () => {
    const droids = fresh();
    droids.accept('child');
    droids.writeSettings('child', JSON.stringify({ model: HAIKU }));
    expect(droids.rows()[0]?.model).toBe(HAIKU);
    droids.removeSettings('child');
    expect(droids.rows()[0]?.model).toBe(HAIKU);
  });
});

describe('the snapshot picks up a model or effort change', () => {
  test('a mid-run effort change gives a new row', () => {
    const droids = fresh();
    droids.accept('child');
    droids.stores.set('child', storeOf(OPUS, 'high'));
    const [before] = droids.rows();
    droids.stores.set('child', storeOf(OPUS, 'low'));
    const [after] = droids.rows();
    expect(after).not.toBe(before);
    expect(after?.reasoningEffort).toBe('low');
  });
});

interface Publisher {
  adoptChild: (id: string) => boolean;
  refresh: (id: string) => boolean;
  records: Map<string, null>;
  schedulePublish: (now: boolean) => null;
}

type Listener = (event: string, payload: { sessionId: string }) => null;

const listenerOf = payloadFunction<[], Listener>(
  [],
  `return function(...a){return (${patchedSnippet(STOCK_LISTENER, 'droids-view-publishes-model-change')}).apply(this,a)}`,
)();

function publishes(
  event: string,
  { adopts = false, refreshes = false, known = true } = {},
): boolean[] {
  const calls: boolean[] = [];
  const self: Publisher = {
    adoptChild: () => adopts,
    refresh: () => refreshes,
    records: new Map(known ? [['child', null]] : []),
    schedulePublish: (now) => {
      calls.push(now);
      return null;
    },
  };
  listenerOf.call(self, event, { sessionId: 'child' });
  return calls;
}

describe('the droids view publishes when settings change', () => {
  test('a settings update on a listed session publishes at once', () => {
    expect(publishes('settings_updated')).toEqual([true]);
  });

  test('a settings update on a session the view does not list stays quiet', () => {
    expect(publishes('settings_updated', { known: false })).toEqual([]);
  });
});

interface ChipInput {
  droid: { model?: string; reasoningEffort?: string };
  onScreen?: boolean;
}

interface ChipScope {
  te: ChipInput['droid'];
  h: () => { t: (key: string) => string };
  W: boolean;
  kT: string;
  de: (id: string) => { shortDisplayName?: string | undefined };
  mr: (effort: string) => string;
}

const CHIP_SEPARATOR = ' | ';

const SHORT_NAMES = new Map([
  [OPUS, 'Opus 5.5'],
  [HAIKU, 'Haiku 5.5'],
]);

const EFFORTS = new Map([
  ['high', 'High'],
  ['xhigh', 'Extra High'],
]);

const chipsOf = payloadFunction<[ChipScope], string>(
  ['scope'],
  `const{te,h,W,kT,de,mr}=scope;let ${patchedSnippet(STOCK_CHIPS, 'droids-view-row-model-chip')};return Ie`,
);

function chips({ droid, onScreen = false }: ChipInput): string[] {
  const suffix = chipsOf({
    te: droid,
    h: () => ({ t: (key) => key.replace('common:droidsView.', '') }),
    W: onScreen,
    kT: CHIP_SEPARATOR,
    de: (id) => ({ shortDisplayName: SHORT_NAMES.get(id) }),
    mr: (effort) => EFFORTS.get(effort) ?? effort,
  });
  return suffix.split(CHIP_SEPARATOR).slice(1);
}

describe('the row shows a model chip', () => {
  test('a model with an effort reads like the model picker', () => {
    expect(chips({ droid: { model: OPUS, reasoningEffort: 'high' } })).toEqual(['Opus 5.5 (High)']);
  });

  test('a row with no model shows no chip, even with an effort', () => {
    expect(chips({ droid: {} })).toEqual([]);
    expect(chips({ droid: { reasoningEffort: 'high' } })).toEqual([]);
  });
});
