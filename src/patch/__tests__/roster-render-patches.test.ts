import { describe, expect, test } from 'bun:test';

import { rosterRenderPatches } from '../roster-render-patches.ts';
import { describeStrayNames } from './payload.test-support.ts';
import type { Helpers, Model, Roster, View } from './roster-render-harness.test-support.ts';
import {
  helpers,
  mount,
  rosterClass,
  rosterModel,
  rootSelection,
  statusLine,
} from './roster-render-harness.test-support.ts';

describeStrayNames(rosterRenderPatches);

interface Root {
  view: View<string | null, Model | null>;
  store: () => Roster;
}

function root(lib: Helpers, sessionId: string | null): Root {
  let store: Roster | undefined;
  const view = mount((id: string | null) => {
    store = lib.$ODrosterStore(id);
    return store.getSnapshot();
  }, sessionId);
  return {
    view,
    store: () => {
      if (store === undefined) {
        throw new Error('the root never rendered');
      }
      return store;
    },
  };
}

function factsOf(store: Roster): object | null | undefined {
  return store.$ODfactsOf?.();
}

function start(): Map<string, Model> {
  return new Map([['s1', rosterModel()]]);
}

describe('the root follows only the roster facts it draws', () => {
  test('a new preview text or activity time keeps the root snapshot and does not render the root', () => {
    const { view, store } = root(helpers(rosterClass(start())), 's1');
    const facts = factsOf(store());
    store().publish(rosterModel({ preview: 'hello, world' }));
    store().publish(rosterModel({ preview: 'hello, world', at: 2 }));
    expect(factsOf(store())).toBe(facts);
    expect(view.renders).toBe(1);
  });

  test.each([
    ['working count', rosterModel({ working: 2 })],
    ['needs-you count', rosterModel({ needsYou: 1 })],
    ['lead session', rosterModel({ lead: 'other' })],
    ['identity', { ...rosterModel(), identity: { missionId: 'm' } }],
    ['loaded flag', { ...rosterModel(), loaded: false }],
  ] as const)('a changed %s gives a new snapshot and renders the root once', (_name, next) => {
    const { view, store } = root(helpers(rosterClass(start())), 's1');
    const facts = factsOf(store());
    store().publish(next);
    expect(factsOf(store())).not.toBe(facts);
    expect(view.renders).toBe(2);
    expect(view.output).toBe(next);
  });

  test('switching session follows the new roster and lets go of the old one', () => {
    const sessions = new Map([
      ['s1', rosterModel()],
      ['s2', rosterModel({ lead: 'lead2' })],
    ]);
    const { view, store } = root(helpers(rosterClass(sessions)), 's1');
    const first = store();
    view.rerender('s2');
    expect(store()).not.toBe(first);
    expect(first.listeners.size).toBe(0);
    expect(view.output?.roster.lead.droid.sessionId).toBe('lead2');
    view.rerender('s1');
    expect(view.output?.roster.lead.droid.sessionId).toBe('lead');
  });
});

describe('the root passes session subagents into the mission roster', () => {
  test.each([false, true])(
    'mission tags %s preserve the session model and live selection',
    (isMission) => {
      const initial = rosterModel();
      const lib = helpers(rosterClass(new Map([['s1', initial]])));
      const tags = isMission ? ['mission'] : [];
      const mission = isMission ? rosterModel({ lead: 'mission' }) : null;
      const calls: unknown[][] = [];
      const view = mount(
        () =>
          rootSelection(
            lib,
            (...args) => {
              calls.push(args);
              return mission;
            },
            { sessionId: 's1', tags, isMission },
          ),
        null,
      );
      expect(calls).toEqual([['s1', tags, initial]]);
      expect(view.output.model).toBe(mission ?? initial);
      expect(view.output.live).toBe(isMission ? undefined : view.output.store);
      const newer = rosterModel({ preview: 'new subagent preview', at: 2 });
      view.output.store.publish(newer);
      expect(view.renders).toBe(isMission ? 2 : 1);
      expect(calls.at(-1)).toEqual(['s1', tags, isMission ? newer : initial]);
    },
  );
});

describe('the readers that draw roster details see every published model', () => {
  test('the live read renders on every publish, previews included', () => {
    const Store = rosterClass(new Map([['s1', rosterModel()]]));
    const lib = helpers(Store);
    const store = new Store('s1');
    const reader = mount(() => lib.$ODrosterLive(store, null), null);
    const published = [
      rosterModel({ preview: 'a' }),
      rosterModel({ preview: 'b', at: 9 }),
      rosterModel({ working: 3 }),
      null,
    ];
    for (const next of published) {
      store.publish(next);
      expect(reader.output).toBe(next);
    }
    expect(reader.renders).toBe(published.length + 1);
  });

  test('the status line draws the stock line with the live model and the other props', () => {
    const Store = rosterClass(new Map([['s1', rosterModel()]]));
    const lib = helpers(Store);
    const store = new Store('s1');
    const line = mount(
      () =>
        lib.$ODRosterLine({ $ODstore: store, model: rosterModel({ lead: 'stale' }), width: 80 }),
      null,
    );
    const newer = rosterModel({ working: 2, needsYou: 1, preview: 'fresh' });
    store.publish(newer);
    expect(line.output?.type).toBe(statusLine);
    expect(line.output?.props).toEqual({ width: 80, model: newer });
    store.publish(null);
    expect(line.output).toBeNull();
  });
});
