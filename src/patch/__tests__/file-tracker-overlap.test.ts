import { describe, expect, test } from 'bun:test';

import {
  busWithListeners,
  creditNoteOf,
  NO_HOOKS,
  pathOf,
  runOn,
  stamp,
  trackedBy,
  trackedFile,
  useScratchFolder,
  WRITE_RESULT,
  writeResultWith,
} from './file-tracker-harness.test-support.ts';
import type { Tool } from './file-tracker-harness.test-support.ts';
import type { Build, NestedResult } from './file-tracker-nested-harness.test-support.ts';
import { nestedOn } from './file-tracker-nested-harness.test-support.ts';
import { stockDroid } from './stock-scanner.test-support.ts';

useScratchFolder();

function remindersOf(...results: (NestedResult | undefined)[]): string[] {
  return results.flatMap((result) => result?.llmReminders ?? []);
}

async function readerAndWriter(build: Build) {
  const { path, tracker } = trackedFile(`${build}-overlap.ts`, 'read');
  const { nested, script } = nestedOn(build, tracker);
  const wrote = Promise.withResolvers<null>();
  const readerDone = Promise.withResolvers<null>();
  let reader: NestedResult | undefined;
  let writer: NestedResult | undefined;
  const outer = await script(async () => {
    [writer, reader] = await Promise.all([
      nested('write-1', 'Execute', {
        files: { [path]: 'rewritten\n' },
        at: 20,
        onWrote: () => {
          wrote.resolve(null);
        },
        waitAfter: readerDone.promise,
      }),
      nested('read-1', 'Execute', { waitBefore: wrote.promise }).finally(() => {
        readerDone.resolve(null);
      }),
    ]);
  });
  return { path, tracker, reader, writer, outer };
}

describe.skipIf(stockDroid === undefined)('nested calls that overlap', () => {
  test('a read-only call that finished while a writer still ran does not claim the write alone', async () => {
    const { path, tracker, reader, writer, outer } = await readerAndWriter('patched');

    expect(remindersOf(reader, writer)).toEqual([creditNoteOf('Execute', [path], true)]);
    expect(remindersOf(reader, writer).join('')).toContain(
      'This Execute call, or a tool call that ran at the same time, changed files you read or wrote earlier: ',
    );
    expect(tracker.hasFileChangedExternally(path)).toBe(false);
    expect(outer.result).toBe(WRITE_RESULT);
  });

  test('two writers to different files: every note is shared and both files are credited', async () => {
    const first = stamp(pathOf('writer-a.ts'), 'a\n', 10);
    const second = stamp(pathOf('writer-b.ts'), 'b\n', 10);
    const tracker = trackedBy([
      [first, 'call-earlier', 'read'],
      [second, 'call-earlier', 'read'],
    ]);
    const { nested, script } = nestedOn('patched', tracker);
    const firstWrote = Promise.withResolvers<null>();
    const secondWrote = Promise.withResolvers<null>();
    let results: NestedResult[] = [];

    await script(async () => {
      results = await Promise.all([
        nested('write-a', 'Execute', {
          files: { [first]: 'a2\n' },
          at: 20,
          onWrote: () => {
            firstWrote.resolve(null);
          },
          waitAfter: secondWrote.promise,
        }),
        nested('write-b', 'Execute', {
          files: { [second]: 'b2\n' },
          at: 20,
          onWrote: () => {
            secondWrote.resolve(null);
          },
          waitAfter: firstWrote.promise,
        }),
      ]);
    });

    const notes = remindersOf(...results);
    expect(notes.length).toBeGreaterThan(0);
    for (const note of notes) {
      expect(note).toContain(', or a tool call that ran at the same time, ');
    }
    expect(notes.join('')).toContain(first);
    expect(notes.join('')).toContain(second);
    expect(tracker.hasFileChangedExternally(first)).toBe(false);
    expect(tracker.hasFileChangedExternally(second)).toBe(false);
  });
});

function concurrentWrite(
  path: string,
  wrote: PromiseWithResolvers<null>,
  until: Promise<unknown>,
): Tool {
  return async () => {
    stamp(path, 'written by the overlapping call\n', 20);
    wrote.resolve(null);
    await until;
  };
}

describe('top-level calls that overlap', () => {
  test('a read-only call that finished while a Task still ran does not claim the Task write alone', async () => {
    const { path, tracker } = trackedFile('top-overlap.ts', 'read');
    const bus = busWithListeners(tracker);
    const wrote = Promise.withResolvers<null>();
    const readerDone = Promise.withResolvers<null>();

    const [task, reader] = await Promise.all([
      runOn(bus, {
        tracker,
        id: 'task-1',
        name: 'Task',
        hooks: NO_HOOKS,
        tool: concurrentWrite(path, wrote, readerDone.promise),
      }),
      runOn(bus, {
        tracker,
        id: 'grep-1',
        name: 'Execute',
        hooks: NO_HOOKS,
        tool: async () => {
          await wrote.promise;
        },
      }).finally(() => {
        readerDone.resolve(null);
      }),
    ]);

    expect(reader.result).toBe(writeResultWith(creditNoteOf('Execute', [path], true)));
    expect(task.result).toBe(WRITE_RESULT);
    expect(tracker.hasFileChangedExternally(path)).toBe(false);
  });
});
