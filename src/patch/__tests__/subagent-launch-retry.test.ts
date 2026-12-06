import { describe, expect, test } from 'bun:test';

import {
  GPT,
  launchTools,
  LaunchCancelledError,
} from './subagent-launch-tools-harness.test-support.ts';

const UNRESOLVED = { resolved: [], errors: ['Tool Task cannot be enabled.'] };

describe('the launch keeps stock saved-tool validation and startup retry', () => {
  test('waits for startup, retries for the picked model, then applies readonly', async () => {
    const startup = Promise.withResolvers<null>();
    const waiting = Promise.withResolvers<null>();
    const controller = new AbortController();
    const events: string[] = [];
    const launch = launchTools(true, ['Read', 'Edit'], {
      picked: { modelId: GPT, $ODtoolModel: GPT },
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
    });
    await waiting.promise;
    expect(events).toEqual(['pick', `expand:${GPT}`, 'wait']);
    startup.resolve(null);
    const result = await launch;
    expect(result.tools).toEqual(['Read', 'TodoWrite']);
    expect(result.restricted).toBe(true);
    expect(events).toEqual(['pick', `expand:${GPT}`, 'wait', `expand:${GPT}`, `expand:${GPT}`]);
  });

  test('a failed startup wait throws the stock cancellation error without retrying', async () => {
    const events: string[] = [];
    const launch = launchTools(undefined, undefined, {
      selections: [UNRESOLVED],
      events,
      startup: async () => {
        await Promise.resolve();
      },
      wait: async () => {
        await Promise.reject(new Error('aborted'));
      },
    });
    const [settled] = await Promise.allSettled([launch]);
    expect(settled.status === 'rejected' ? settled.reason : settled).toBeInstanceOf(
      LaunchCancelledError,
    );
    expect(events).toEqual(['pick', 'expand:inherit']);
  });
});
