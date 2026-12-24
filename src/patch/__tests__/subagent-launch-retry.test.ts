import { describe, expect, test } from 'bun:test';

import {
  droidNamed,
  GPT,
  launch,
  LaunchCancelledError,
} from './subagent-launch-tools-harness.test-support.ts';

const UNRESOLVED = { resolved: [], errors: ['Tool Task cannot be enabled.'] };
const DROIDS = [droidNamed('editor', { tools: ['Read', 'Edit'] })];

describe('the launch keeps stock saved-tool validation and startup retry', () => {
  test('waits for startup, retries for the launch model, then applies readonly', async () => {
    const startup = Promise.withResolvers<null>();
    const waiting = Promise.withResolvers<null>();
    const controller = new AbortController();
    const events: string[] = [];
    const launched = launch(
      { subagent_type: 'editor', readonly: true, model: GPT },
      {
        droids: DROIDS,
        selections: [UNRESOLVED, { resolved: ['Read', 'Edit', 'TodoWrite'], errors: [] }],
        events,
        startup: async () => {
          await startup.promise;
        },
        abortSignal: controller.signal,
        wait: async (promise, signal) => {
          expect(signal).toBe(controller.signal);
          events.push('wait');
          waiting.resolve(null);
          await promise;
        },
      },
    );
    await waiting.promise;
    expect(events).toEqual([`expand:${GPT}`, 'wait']);
    startup.resolve(null);
    const result = await launched;
    expect(result.tools).toEqual(['Read', 'TodoWrite']);
    expect(events).toEqual([`expand:${GPT}`, 'wait', `expand:${GPT}`, `expand:${GPT}`]);
  });

  test('a failed startup wait throws the stock cancellation error without retrying', async () => {
    const events: string[] = [];
    const launched = launch(
      { subagent_type: 'editor' },
      {
        droids: DROIDS,
        selections: [UNRESOLVED],
        events,
        startup: async () => {
          await Promise.resolve();
        },
        wait: async () => {
          await Promise.reject(new Error('aborted'));
        },
      },
    );
    const [settled] = await Promise.allSettled([launched]);
    expect(settled.status === 'rejected' ? settled.reason : settled).toBeInstanceOf(
      LaunchCancelledError,
    );
    expect(events).toEqual(['expand:inherit']);
  });
});
