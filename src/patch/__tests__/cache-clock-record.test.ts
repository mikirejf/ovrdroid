import { afterEach, beforeEach, describe, expect, setSystemTime, test } from 'bun:test';

import type { Reply } from './warmer-harness.test-support.ts';
import {
  cacheClockAt,
  listenToClock,
  MINUTE_MS,
  USAGE,
  World,
} from './warmer-harness.test-support.ts';

const SENT_AT = 1_000_000;
const WARM_TIME = SENT_AT + 45 * MINUTE_MS;

let world: World;

beforeEach(() => {
  world = new World();
  world.children = 1;
  setSystemTime(new Date(WARM_TIME));
});

afterEach(() => {
  setSystemTime();
  World.close();
});

describe('a request', () => {
  test('removes the entry when the model is not Anthropic', () => {
    world.request(SENT_AT);
    world.provider = 'openai';

    world.request(SENT_AT + MINUTE_MS);

    expect(cacheClockAt()).toBeUndefined();
  });
});

describe('a warm', () => {
  test('restarts the clock at the moment it was sent when it succeeds', async () => {
    world.request(SENT_AT);

    await world.fireCurrent();

    expect(world.sent).toHaveLength(1);
    expect(cacheClockAt()).toBe(WARM_TIME);
  });

  test('uses the time it was sent, not the time its reply arrived', async () => {
    const pending = Promise.withResolvers<Reply>();
    world.reply = pending.promise;
    world.request(SENT_AT);

    const firing = world.fireCurrent();
    await world.sentRequests(1);
    setSystemTime(new Date(WARM_TIME + 3 * MINUTE_MS));
    pending.resolve({ wasAborted: false, usage: USAGE });
    await firing;

    expect(cacheClockAt()).toBe(WARM_TIME);
  });

  test('leaves the clock alone when it fails', async () => {
    world.reply = Promise.reject(new Error('proxy down'));
    world.request(SENT_AT);

    await world.fireCurrent();

    expect(cacheClockAt()).toBe(SENT_AT);
  });

  test('tells the cache clock listeners when it succeeds, after the clock has moved', async () => {
    world.request(SENT_AT);
    const seen: (number | undefined)[] = [];
    listenToClock(() => {
      seen.push(cacheClockAt());
    });

    await world.fireCurrent();

    expect(seen).toEqual([WARM_TIME]);
  });
});
