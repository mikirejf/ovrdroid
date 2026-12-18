import { describe, expect, test } from 'bun:test';

import { KEEP_WARM_ON_PENDING } from '../keep-warm-patches.ts';
import { KeepWarmWorld, later, START } from './keep-warm-world.test-support.ts';
import {
  ANTHROPIC_DELAY_MS,
  keepWarm,
  keepWarmSessions,
  MINUTE_MS,
  OTHER_SESSION,
  SESSION,
} from './warmer-harness.test-support.ts';

const kw = new KeepWarmWorld();

async function endChain(): Promise<void> {
  kw.world.request(START);
  await kw.world.fireCurrent();
  expect(kw.world.harness.warm.has(SESSION)).toBe(false);
}

describe('turning it on after the chain ended', () => {
  test('re-arms for what is left of the delay since the last request', async () => {
    await endChain();
    later(10);

    keepWarm('on');

    expect(kw.world.timers).toHaveLength(2);
    expect(kw.pendingDelay()).toBe(ANTHROPIC_DELAY_MS - 10 * MINUTE_MS);
    expect(kw.world.harness.warm.get(SESSION)?.snap.capturedAt).toBe(START);
  });

  test('the re-armed timer warms when it fires', async () => {
    await endChain();
    later(10);
    keepWarm('on');

    await kw.world.fireCurrent();

    expect(kw.world.sent).toHaveLength(1);
    expect(kw.pendingDelay()).toBe(ANTHROPIC_DELAY_MS);
  });

  test('counts from the last successful warm, not the request', async () => {
    keepWarm('on');
    kw.world.request(START);
    later(45);
    await kw.world.fireCurrent();
    kw.world.current = OTHER_SESSION;
    later(50);
    await kw.world.fireCurrent();
    kw.world.current = SESSION;
    later(60);

    keepWarm('on');

    expect(kw.world.harness.warm.has(SESSION)).toBe(true);
    expect(kw.pendingDelay()).toBe(30 * MINUTE_MS);
  });

  test('a failed warm does not move the last refresh time', async () => {
    keepWarm('on');
    kw.world.reply = Promise.reject(new Error('proxy down'));
    kw.world.request(START);
    later(45);
    await kw.world.fireCurrent();
    kw.world.current = OTHER_SESSION;
    later(50);
    await kw.world.fireCurrent();
    kw.world.current = SESSION;
    later(52);

    keepWarm('on');

    expect(kw.pendingDelay()).toBe(0);
  });

  test.each(['on', undefined])(
    'with no request yet %j says warming is pending, and the first request arms as usual',
    async (argument) => {
      expect(keepWarm(argument)).toBe(KEEP_WARM_ON_PENDING);

      expect(kw.world.timers).toHaveLength(0);
      expect(kw.world.harness.warm.has(SESSION)).toBe(false);

      kw.world.request(START);
      expect(kw.world.harness.warm.has(SESSION)).toBe(true);
      expect(kw.pendingDelay()).toBe(ANTHROPIC_DELAY_MS);
      await kw.world.fireCurrent();

      expect(kw.world.sent).toHaveLength(1);
    },
  );

  test('while a timer is pending it changes nothing about the timer', () => {
    kw.world.request(START);
    const armed = kw.world.harness.warm.get(SESSION);
    later(10);

    keepWarm('on');

    expect(kw.world.timers).toHaveLength(1);
    expect(kw.world.cleared).toHaveLength(0);
    expect(kw.world.harness.warm.get(SESSION)).toBe(armed);
    expect(kw.pendingDelay()).toBe(ANTHROPIC_DELAY_MS);
  });
});

describe('sessions', () => {
  test('the toggle only reads and writes the current session', async () => {
    keepWarm('on');
    kw.world.current = OTHER_SESSION;
    expect(keepWarm()).toBe(KEEP_WARM_ON_PENDING);
    kw.world.request(START, OTHER_SESSION);
    kw.world.current = SESSION;
    keepWarm('off');
    kw.world.request(START);
    kw.world.current = OTHER_SESSION;

    await kw.world.fireSession(OTHER_SESSION);
    await kw.world.fireSession(SESSION);

    expect(kw.world.sent).toHaveLength(1);
    expect(kw.world.logged).toMatchObject([{ s: OTHER_SESSION }]);
  });
});

describe('dropping the snapshot, as a compaction does', () => {
  test('keeps keep warm on, cancels the armed warm and arms again on the next request', async () => {
    keepWarm('on');
    kw.world.request(START);

    kw.world.harness.mY(SESSION);

    expect(keepWarmSessions().has(SESSION)).toBe(true);
    expect(kw.world.harness.warm.has(SESSION)).toBe(false);
    expect(kw.world.cleared).toHaveLength(1);

    kw.world.request(START + 1);

    expect(kw.world.harness.warm.has(SESSION)).toBe(true);
    await kw.world.fireCurrent();

    expect(kw.world.sent).toHaveLength(1);
  });

  test('forgets the old request, so turning it on again waits for the next one', () => {
    keepWarm('on');
    kw.world.request(START);
    kw.world.harness.mY(SESSION);
    keepWarm('off');

    expect(keepWarm('on')).toBe(KEEP_WARM_ON_PENDING);
    expect(kw.world.harness.warm.has(SESSION)).toBe(false);
  });

  test('another session keeps its keep warm and its armed warm', () => {
    keepWarm('on');
    kw.world.current = OTHER_SESSION;
    keepWarm('on');
    kw.world.request(START, OTHER_SESSION);
    kw.world.request(START);

    kw.world.harness.mY(SESSION);

    expect(keepWarmSessions().has(OTHER_SESSION)).toBe(true);
    expect(kw.world.harness.warm.has(OTHER_SESSION)).toBe(true);
  });
});
