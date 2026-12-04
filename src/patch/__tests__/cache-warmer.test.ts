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
  keepWarm,
  keepWarmSessions,
  OTHER_SESSION,
  SERVICE_NAME,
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

  test('a request keeps its snapshot for the full delay before any subagent has started', () => {
    world.request(1);

    expect(world.timers).toHaveLength(1);
    expect(world.harness.warm.get(SESSION)?.snap.capturedAt).toBe(1);
    expect(world.harness.warm.get(SESSION)?.timer.delay).toBe(ANTHROPIC_DELAY_MS);
  });

  test.each([
    ['one minute', MIN_WARM_DELAY_MS],
    ['one hour', MAX_WARM_DELAY_MS],
  ])('a delay of %s (%d ms) is used as set', (_label, delay) => {
    world.env[WARM_DELAY_ENV] = String(delay);

    world.request(1);

    expect(world.harness.warm.get(SESSION)?.timer.delay).toBe(delay);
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

  test('a subagent that starts long after the request is still warmed', async () => {
    world.request(1);
    world.children = 1;

    await world.fireCurrent();

    expect(world.sent).toHaveLength(1);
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

  test('a snapshot pruned from the store after four minutes still warms', async () => {
    world.children = 1;
    world.request(1);
    world.harness.snapshots.delete(SESSION);

    await world.fireCurrent();

    expect(world.sent).toHaveLength(1);
  });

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

  test('a session the user has switched away from sends nothing and does not re-arm', async () => {
    world.children = 1;
    world.request(1);
    world.current = OTHER_SESSION;

    await world.fireCurrent();

    expect(world.sent).toHaveLength(0);
    expect(world.built).toHaveLength(0);
    expect(world.timers).toHaveLength(1);
    expect(world.harness.warm.has(SESSION)).toBe(false);
  });

  test('subagents that finished in the meantime send nothing and do not re-arm', async () => {
    world.children = 1;
    world.request(1);
    world.children = 0;

    await world.fireCurrent();

    expect(world.sent).toHaveLength(0);
    expect(world.timers).toHaveLength(1);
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
  test('resolves tools like the agent loop, over HTTP, without retries or retry notices', async () => {
    world.children = 1;
    world.request(1);

    await world.fireCurrent();

    expect(world.built).toHaveLength(1);
    expect(world.built[0]?.deps.getTools).toBeUndefined();
    expect(world.built[0]?.deps.getRetryStrategy()).toBe('no_retry');
    expect(await world.built[0]?.deps.getPersonalInstructions()).toBeUndefined();
    expect(world.built[0]?.options.emitLlmRetryStatus).toBe(false);
    expect(world.built[0]?.options.platformOverrides.useOpenAIResponsesWebSocket()).toBe(false);
  });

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

  test('passes streaming usage and time to first token through while its session is current', async () => {
    world.children = 1;
    world.request(1);

    await world.fireCurrent();
    world.built[0]?.deps.session.addTokenUsage({ inputTokens: 3 }, true);
    world.built[0]?.deps.session.recordTimeToFirstToken(120);

    expect(world.writes).toEqual([
      { method: 'addTokenUsage', sessionId: SESSION, args: [{ inputTokens: 3 }, true] },
      { method: 'recordTimeToFirstToken', sessionId: SESSION, args: [120] },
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

  test('runs every other session method against the session service itself', async () => {
    world.children = 1;
    world.request(1);

    await world.fireCurrent();

    expect(world.built[0]?.deps.session.whoAmI()).toBe(SERVICE_NAME);
  });

  test('is disposed even when the send fails', async () => {
    world.children = 1;
    world.reply = Promise.reject(new Error('proxy down'));
    world.request(1);

    await world.fireCurrent();

    expect(world.disposed).toBe(1);
    expect(world.logged[0]).toMatchObject({ ok: false });
  });
});

describe('cancelling', () => {
  test('closing the session clears the timer, keep-warm flag and snapshot', () => {
    keepWarm('on');
    world.request(1);

    world.harness.LV(SESSION);

    expect(world.cleared).toEqual(world.timers.slice(0, 1));
    expect(world.harness.warm.has(SESSION)).toBe(false);
    expect(keepWarmSessions().has(SESSION)).toBe(false);
    expect(world.harness.snapshots.has(SESSION)).toBe(false);
    keepWarm('on');
    expect(world.harness.warm.has(SESSION)).toBe(false);
  });

  test('closing the session aborts a warm in flight and it does not re-arm', async () => {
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
      'the daemon closing the session (mY)',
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

  test('another process host disposing (nY) leaves the pending timer and the snapshot', () => {
    world.request(1);
    const armed = world.harness.warm.get(SESSION);

    world.harness.nY(SESSION, { name: 'other host' });

    expect(world.cleared).toHaveLength(0);
    expect(world.harness.warm.get(SESSION)).toBe(armed);
    expect(world.harness.snapshots.has(SESSION)).toBe(true);
  });

  test('a queued user message (vu) leaves the pending timer in place', () => {
    keepWarm('on');
    world.request(1);
    const armed = world.harness.warm.get(SESSION);

    world.harness.vu(SESSION);

    expect(world.cleared).toHaveLength(0);
    expect(world.harness.warm.get(SESSION)).toBe(armed);
    expect(keepWarmSessions().has(SESSION)).toBe(true);
  });

  test('a new request aborts a warm in flight and starts over on the new snapshot', async () => {
    world.children = 1;
    const pending = Promise.withResolvers<Reply>();
    world.reply = pending.promise;
    world.request(1);
    const firing = world.fireCurrent();
    await world.sentRequests(1);

    world.request(2);
    pending.resolve({ wasAborted: true, usage: USAGE });
    await firing;

    expect(world.aborted).toBe(1);
    expect(world.timers).toHaveLength(2);
    expect(world.harness.warm.get(SESSION)?.snap.capturedAt).toBe(2);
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
