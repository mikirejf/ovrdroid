import { describe, expect, test } from 'bun:test';

import { KEEP_WARM_OFF, KEEP_WARM_ON, KEEP_WARM_USAGE } from '../keep-warm-patches.ts';
import { KeepWarmWorld, START } from './keep-warm-world.test-support.ts';
import {
  ANTHROPIC_DELAY_MS,
  keepWarm,
  listenToClock,
  OTHER_SESSION,
  SESSION,
  snapshot,
} from './warmer-harness.test-support.ts';

const kw = new KeepWarmWorld();

describe('the command', () => {
  test.each(['bogus', '1', ''])('%j changes nothing and says how to use it', (argument) => {
    keepWarm('on');

    expect(keepWarm(argument)).toBe(KEEP_WARM_USAGE);
    expect(keepWarm()).toBe(KEEP_WARM_OFF);
  });

  test('with a replayable request both ways of turning it on use the normal message', () => {
    kw.world.request(START);

    expect(keepWarm('on')).toBe(KEEP_WARM_ON);
    expect(keepWarm()).toBe(KEEP_WARM_OFF);
    expect(keepWarm()).toBe(KEEP_WARM_ON);
  });
});

describe('the footer signal', () => {
  test('arming and dropping the snapshot notify after the armed state changes', () => {
    const seen: boolean[] = [];
    listenToClock(() => {
      seen.push(kw.world.harness.warm.has(SESSION));
    });

    kw.world.request(START);
    kw.world.harness.mY(SESSION);

    expect(seen).toEqual([true, false]);
  });

  test('a new request replacing an armed timer tells no one', () => {
    kw.world.request(START);
    let calls = 0;
    listenToClock(() => {
      calls += 1;
    });

    kw.world.request(START + 1);

    expect(calls).toBe(0);
    expect(kw.world.harness.warm.get(SESSION)?.snap.capturedAt).toBe(START + 1);
    expect(kw.world.cleared).toHaveLength(1);
  });
});

describe('a fire with no subagents', () => {
  test('with keep warm never set it sends nothing and the chain ends', async () => {
    kw.world.request(START);

    await kw.world.fireCurrent();

    expect(kw.world.sent).toHaveLength(0);
    expect(kw.world.timers).toHaveLength(1);
    expect(kw.world.harness.warm.has(SESSION)).toBe(false);
  });

  test('with keep warm on it sends one read of the prefix and re-arms', async () => {
    keepWarm('on');
    kw.world.request(START);
    const armed = kw.world.harness.warm.get(SESSION);

    await kw.world.fireCurrent();

    expect(kw.world.sent).toHaveLength(1);
    expect(kw.world.sent[0]?.maxTokensOverride).toBe(1);
    expect(kw.world.sent[0]?.conversationHistory).toBe(armed?.snap.preparedHistory);
    expect(kw.world.logged).toMatchObject([{ s: SESSION, warm: true, ok: true }]);
    expect(kw.world.timers).toHaveLength(2);
    expect(kw.world.harness.warm.get(SESSION)).not.toBe(armed);
    expect(kw.pendingDelay()).toBe(ANTHROPIC_DELAY_MS);
  });

  test('with keep warm on and subagents running it still sends only one warm', async () => {
    keepWarm('on');
    kw.world.children = 2;
    kw.world.request(START);

    await kw.world.fireCurrent();

    expect(kw.world.sent).toHaveLength(1);
  });

  test('with keep warm on, a snapshot that is no longer the latest sends nothing', async () => {
    keepWarm('on');
    kw.world.request(START);
    kw.world.harness.snapshots.set(SESSION, {
      snapshot: snapshot(START + 1),
      capturedBy: new WeakRef(kw.world.host),
    });

    await kw.world.fireCurrent();

    expect(kw.world.sent).toHaveLength(0);
    expect(kw.world.harness.warm.has(SESSION)).toBe(false);
  });

  test('with keep warm on, a session the user has switched away from sends nothing and ends the chain', async () => {
    keepWarm('on');
    kw.world.request(START);
    kw.world.current = OTHER_SESSION;

    await kw.world.fireCurrent();

    expect(kw.world.sent).toHaveLength(0);
    expect(kw.world.built).toHaveLength(0);
    expect(kw.world.harness.warm.has(SESSION)).toBe(false);
  });

  test('turning it off makes the next fire send nothing', async () => {
    keepWarm('on');
    kw.world.request(START);
    await kw.world.fireCurrent();
    keepWarm('off');

    await kw.world.fireCurrent();

    expect(kw.world.sent).toHaveLength(1);
    expect(kw.world.harness.warm.has(SESSION)).toBe(false);
  });
});
