import { describe, expect, test } from 'bun:test';
import { statSync } from 'node:fs';

import { fileTrackerPatches } from '../file-tracker-patches.ts';
import {
  busWithListeners,
  creditNoteOf,
  created,
  hooksRewriting,
  runOn,
  stampLater,
  toolCall,
  trackedBy,
  useScratchFolder,
  writeResultWith,
} from './file-tracker-harness.test-support.ts';
import { describeStrayNames, failureOf } from './payload.test-support.ts';
import { isPending } from './pending.test-support.ts';

useScratchFolder();
describeStrayNames(fileTrackerPatches);

describe('tracker refresh after PostToolUse hooks', () => {
  test('a hook that rewrote the file this call wrote counts as the call own change', async () => {
    const path = created('written.ts');
    const tracker = trackedBy([[path, 'call-1', 'edit']]);

    await toolCall(tracker, 'call-1', hooksRewriting([path], [{ exitCode: 0 }]));

    expect(tracker.fileTimestamps.get(path)?.mtime.getTime()).toBe(statSync(path).mtime.getTime());
    expect(tracker.hasFileChangedExternally(path)).toBe(false);
  });

  test('files of another call and files only read are credited, not refreshed as hook output', async () => {
    const mine = created('mine.ts');
    const theirs = created('theirs.ts');
    const seen = created('seen.ts');
    const tracker = trackedBy([
      [mine, 'call-4', 'edit'],
      [theirs, 'call-other', 'edit'],
      [seen, 'call-4', 'read'],
    ]);

    const { reached, release } = tracker.hold(theirs);

    const call = toolCall(
      tracker,
      'call-4',
      hooksRewriting([mine, theirs, seen], [{ exitCode: 0 }]),
    );
    await reached;
    expect(await isPending(call)).toBe(true);
    release();
    await call;

    expect(tracker.hasFileChangedExternally(mine)).toBe(false);
    expect(tracker.hasFileChangedExternally(theirs)).toBe(false);
    expect(tracker.hasFileChangedExternally(seen)).toBe(false);
    expect(tracker.fileTimestamps.get(seen)?.operation).toBe('read');
  });

  test.each([
    ['another event', 'hook_execution_started', 'PostToolUse', 'quiet-call', [{ exitCode: 0 }]],
    ['another hook', 'hook_execution_completed', 'PreToolUse', 'quiet-call', [{ exitCode: 0 }]],
    ['another call', 'hook_execution_completed', 'PostToolUse', 'other-call', [{ exitCode: 0 }]],
    ['no results', 'hook_execution_completed', 'PostToolUse', 'quiet-call', []],
  ] as const)(
    '%s does not count as this call running hooks',
    async (...[_label, type, hookEventName, hookToolCallId, hookResults]) => {
      const path = created('notification.ts');
      const tracker = trackedBy([[path, 'quiet-call', 'edit']]);
      const bus = busWithListeners(tracker);

      const { result } = await runOn(bus, {
        tracker,
        id: 'quiet-call',
        hooks: async () => {
          await stampLater(path, 'changed\n', 20);
          bus.emit('project-notification', {
            notification: { type, hookEventName, hookToolCallId, hookResults },
          });
          return [];
        },
      });

      expect(result).toBe(writeResultWith(creditNoteOf('Execute', [path])));
      expect(bus.listenerCount('project-notification')).toBe(0);
    },
  );

  test('a hook failure removes the temporary completion listener', async () => {
    const tracker = trackedBy([]);
    const bus = busWithListeners(tracker);

    const failure = await failureOf(
      runOn(bus, {
        tracker,
        id: 'failed-hook',
        hooks: async () => await Promise.reject(new Error('hook stopped')),
      }),
    );

    expect(failure).toBe('hook stopped');
    expect(bus.listenerCount('project-notification')).toBe(0);
  });
});
