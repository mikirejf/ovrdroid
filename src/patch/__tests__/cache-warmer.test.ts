import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import {
  MAX_WARM_DELAY_MS,
  MIN_WARM_DELAY_MS,
  WARM_DELAY_ENV,
  warmerPatches,
} from '../warmer-patches.ts';
import { patchNamed, payloadFunction } from './payload.test-support.ts';
import type { Reply } from './warmer-harness.test-support.ts';
import {
  ANTHROPIC_DELAY_MS,
  OTHER_SESSION,
  SESSION,
  snapshot,
  USAGE,
  World,
} from './warmer-harness.test-support.ts';

let world: World;

beforeEach(() => {
  world = new World();
});

afterEach(() => {
  World.close();
});

describe('arming', () => {
  test('a new request replaces the pending timer', () => {
    world.request(1);
    world.request(2);

    expect(world.cleared).toEqual(world.timers.slice(0, 1));
    expect(world.harness.warm.size).toBe(1);
  });

  test.each([
    '-1',
    '0',
    String(MIN_WARM_DELAY_MS - 1),
    String(MAX_WARM_DELAY_MS + 1),
    'NaN',
    '1e999',
  ])('%s is ignored and the provider default is used', (value) => {
    world.env[WARM_DELAY_ENV] = value;

    world.request(1);

    expect(world.harness.warm.get(SESSION)?.timer.delay).toBe(ANTHROPIC_DELAY_MS);
  });
});

describe('when the timer fires', () => {
  test.each(['network error', 'aborted reply'])(
    '%s retries in one minute until a success restores the normal delay',
    async (failure) => {
      world.children = 1;
      world.request(1);
      world.reply =
        failure === 'network error'
          ? Promise.reject(new Error('no such host'))
          : Promise.resolve({ wasAborted: true, usage: USAGE });

      await world.fireCurrent();

      expect(world.harness.warm.get(SESSION)?.timer.delay).toBe(MIN_WARM_DELAY_MS);
      expect(world.logged[0]).toMatchObject({ ok: false });

      world.reply = Promise.resolve({ wasAborted: false, usage: USAGE });
      await world.fireCurrent();

      expect(world.harness.warm.get(SESSION)?.timer.delay).toBe(ANTHROPIC_DELAY_MS);
      expect(world.logged[1]).toMatchObject({ ok: true });
    },
  );

  test('a snapshot that is no longer the latest sends nothing', async () => {
    world.children = 2;
    world.request(1);
    world.harness.snapshots.set(SESSION, {
      snapshot: snapshot(2),
      capturedBy: new WeakRef(world.host),
    });

    await world.fireCurrent();

    expect(world.sent).toHaveLength(0);
    expect(world.harness.warm.has(SESSION)).toBe(false);
  });

  test('running subagents send one read of the prefix at the snapshot effort, log it, and re-arm', async () => {
    world.children = 1;
    world.request(1);
    const armed = world.harness.warm.get(SESSION);

    await world.fireCurrent();

    expect(world.sent).toHaveLength(1);
    expect(world.sent[0]?.maxTokensOverride).toBe(1);
    expect(world.sent[0]?.reasoningEffort).toBe('low');
    expect(world.sent[0]?.conversationHistory).toBe(armed?.snap.preparedHistory);
    expect(world.disposed).toBe(1);
    expect(world.logged).toHaveLength(1);
    expect(world.logged[0]).toMatchObject({
      s: SESSION,
      warm: true,
      ok: true,
      cr: 12_562,
      cw: 0,
    });
    expect(world.timers).toHaveLength(2);
    expect(world.harness.warm.get(SESSION)).not.toBe(armed);
    expect(world.harness.warm.get(SESSION)?.snap).toBe(armed?.snap);
    expect(world.harness.warm.get(SESSION)?.timer.delay).toBe(ANTHROPIC_DELAY_MS);
  });
});

describe('the warm client', () => {
  test('commits its usage to the warmed session marked as a warm', async () => {
    world.children = 1;
    world.request(1);

    await world.fireCurrent();
    world.built[0]?.deps.session.commitTurnTokenUsage({ inputTokens: 3 }, 'claude', {
      viaFactoryProxy: true,
    });

    expect(world.writes).toEqual([
      {
        method: 'commitTurnTokenUsage',
        sessionId: SESSION,
        args: [{ inputTokens: 3, odWarm: true }, 'claude', { viaFactoryProxy: true }],
      },
    ]);
  });

  test('drops every usage write once the user has switched to another session mid-warm', async () => {
    world.children = 1;
    world.request(1);

    await world.fireCurrent();
    world.current = OTHER_SESSION;
    const session = world.built[0]?.deps.session;
    session?.commitTurnTokenUsage({ inputTokens: 3 }, 'claude', { viaFactoryProxy: true });
    session?.addTokenUsage({ inputTokens: 3 }, true);
    session?.recordTimeToFirstToken(120);

    expect(world.writes).toHaveLength(0);
  });
});

describe('cancelling', () => {
  test('dropping the snapshot aborts a warm in flight and it does not re-arm', async () => {
    world.children = 1;
    const pending = Promise.withResolvers<Reply>();
    world.reply = pending.promise;
    world.request(1);
    const firing = world.fireCurrent();
    await world.sentRequests(1);

    world.harness.LV(SESSION);
    pending.resolve({ wasAborted: true, usage: USAGE });
    await firing;

    expect(world.aborted).toBe(1);
    expect(world.timers).toHaveLength(1);
    expect(world.harness.warm.has(SESSION)).toBe(false);
  });

  test.each([
    [
      'the session dropping its snapshot, as on close or after a compaction (mY)',
      () => {
        world.harness.mY(SESSION);
      },
    ],
    [
      'the process host that captured the request disposing (nY)',
      () => {
        world.harness.nY(SESSION, world.host);
      },
    ],
  ])('%s clears the pending timer and the snapshot', (_name, dispose) => {
    world.request(1);

    dispose();

    expect(world.cleared).toEqual(world.timers.slice(0, 1));
    expect(world.harness.warm.has(SESSION)).toBe(false);
    expect(world.harness.snapshots.has(SESSION)).toBe(false);
  });
});

describe('counting children', () => {
  const CHILD_COUNT = patchNamed(warmerPatches, 'cache-warm-child-count').replace;
  const countWith = payloadFunction<
    [() => null, symbol, null, new () => object],
    (sessionId: string) => number
  >(['Se', 'vi', 'zt', 'ze'], `void({${CHILD_COUNT}return globalThis.__odKids`);

  test.each([
    [true, 1],
    [false, 0],
  ])('stock reporting running children as %p counts %d', (running, count) => {
    const asked: string[] = [];
    class Tracker {
      readonly running = running;

      hasRunningChildren(sessionId: string): boolean {
        asked.push(sessionId);
        return this.running;
      }
    }

    const kids = countWith(() => null, Symbol('tracker'), null, Tracker);

    expect(kids(SESSION)).toBe(count);
    expect(asked).toEqual([SESSION]);
  });
});
