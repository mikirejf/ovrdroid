import { describe, expect, test } from 'bun:test';
import { rm } from 'node:fs/promises';

import { SNAPSHOT_BYTE_CAP, TOOL_HOOKS_DONE_EVENT } from '../file-tracker-patches.ts';
import {
  busWithListeners,
  creditNoteOf,
  hooksWriting,
  noteOf,
  outcomeOf,
  pathOf,
  runOn,
  stamp,
  trackedBy,
  useScratchFolder,
  WRITE_RESULT,
  writeResultWith,
  writtenWith,
} from './file-tracker-harness.test-support.ts';

useScratchFolder();

const BEFORE = "const x = {a:1,b:'two'}\n";
const AFTER = "const x = { a: 1, b: 'two' };\n";
const OK = [{ exitCode: 0 }];

describe('the tool result after a PostToolUse hook changed the file', () => {
  test('a hook that rewrote the written file adds a diff and keeps the other fields', async () => {
    const tracker = writtenWith('diffed.ts', BEFORE, 'call-5');
    const path = pathOf('diffed.ts');

    const { result } = await outcomeOf({
      tracker,
      id: 'call-5',
      hooks: hooksWriting({ [path]: AFTER }, OK),
    });

    expect(result).toBe(writeResultWith(noteOf(path, BEFORE, AFTER)));
    expect(result).toContain('@@ line 1 now (were line 1) @@\\n-const x = {a:1,b:');
    expect(tracker.hasFileChangedExternally(path)).toBe(false);
  });

  test('a hook that changed nothing leaves the result byte for byte', async () => {
    const tracker = writtenWith('same.ts', BEFORE, 'call-6');
    const path = pathOf('same.ts');

    const { result } = await outcomeOf({
      tracker,
      id: 'call-6',
      hooks: hooksWriting({ [path]: BEFORE }, OK),
    });

    expect(result).toBe(WRITE_RESULT);
  });

  test('no hook ran, so no hook refresh runs and no hook done event fires', async () => {
    const tracker = writtenWith('nohook.ts', BEFORE, 'call-7');
    const path = pathOf('nohook.ts');
    const bus = busWithListeners(tracker);
    const done: string[] = [];
    bus.on(TOOL_HOOKS_DONE_EVENT, (id: string) => {
      done.push(id);
    });

    const { result } = await runOn(bus, {
      tracker,
      id: 'call-7',
      hooks: hooksWriting({ [path]: AFTER }, []),
    });

    expect(result).toBe(writeResultWith(creditNoteOf('Execute', [path])));
    expect(done).toEqual([]);
  });

  test('a plain text result gets the note after a blank line', async () => {
    const tracker = writtenWith('plain.ts', 'a\nb\n', 'call-8');
    const path = pathOf('plain.ts');

    const { result } = await outcomeOf({
      tracker,
      id: 'call-8',
      hooks: hooksWriting({ [path]: 'a\nB\n' }, OK),
      result: 'Edit applied',
    });

    expect(result).toBe(`Edit applied\n\n${noteOf(path, 'a\nb\n', 'a\nB\n')}`);
  });

  test('an ApplyPatch result carries the note on its first file', async () => {
    const tracker = writtenWith('patched.ts', 'a\n', 'call-17');
    const path = pathOf('patched.ts');
    const files = [
      { file_path: path, display_operation: 'update' },
      { file_path: 'other.ts', display_operation: 'create' },
    ];

    const { result } = await outcomeOf({
      tracker,
      id: 'call-17',
      hooks: hooksWriting({ [path]: 'b\n' }, OK),
      result: JSON.stringify({ success: true, files }),
    });

    const [first, second] = files;
    expect(result).toBe(
      JSON.stringify({
        success: true,
        files: [{ ...first, systemReminder: noteOf(path, 'a\n', 'b\n') }, second],
      }),
    );
  });

  test('a file over the size cap is not snapshotted, but its mtime is still refreshed', async () => {
    const big = 'x'.repeat(SNAPSHOT_BYTE_CAP + 1);
    const tracker = writtenWith('huge.ts', big, 'call-11');
    const path = pathOf('huge.ts');

    const { result } = await outcomeOf({
      tracker,
      id: 'call-11',
      hooks: hooksWriting({ [path]: `${big}y` }, OK),
    });

    expect(result).toBe(WRITE_RESULT);
    expect(tracker.hasFileChangedExternally(path)).toBe(false);
  });

  test('a change from outside before the hooks stays external when a no-op hook runs', async () => {
    const tracker = writtenWith('outside-noop.ts', BEFORE, 'call-18');
    const path = pathOf('outside-noop.ts');
    stamp(path, 'someone else wrote this\n', 15);

    const { result } = await outcomeOf({
      tracker,
      id: 'call-18',
      hooks: hooksWriting({}, OK),
    });

    expect(result).toBe(WRITE_RESULT);
    expect(tracker.hasFileChangedExternally(path)).toBe(true);
  });

  test('a change from outside before the hooks stays external when the hook reformats', async () => {
    const tracker = writtenWith('outside-fmt.ts', BEFORE, 'call-19');
    const path = pathOf('outside-fmt.ts');
    stamp(path, 'someone else wrote this\n', 15);

    const { result } = await outcomeOf({
      tracker,
      id: 'call-19',
      hooks: hooksWriting({ [path]: 'someone else wrote this;\n' }, OK),
    });

    expect(result).toBe(WRITE_RESULT);
    expect(tracker.hasFileChangedExternally(path)).toBe(true);
  });

  test('files of another call and files only read get no diff note, only the credit note', async () => {
    const mine = pathOf('quiet-mine.ts');
    const theirs = pathOf('quiet-theirs.ts');
    const seen = pathOf('quiet-seen.ts');
    const tracker = trackedBy([
      [stamp(mine, 'm\n', 10), 'call-13', 'edit'],
      [stamp(theirs, 't\n', 10), 'call-other', 'edit'],
      [stamp(seen, 's\n', 10), 'call-13', 'read'],
    ]);

    const { result } = await outcomeOf({
      tracker,
      id: 'call-13',
      hooks: hooksWriting({ [mine]: 'm\n', [theirs]: 'T\n', [seen]: 'S\n' }, OK),
    });

    expect(result).toBe(writeResultWith(creditNoteOf('Execute', [theirs, seen])));
  });

  test('a file the hook deleted gets no note and does not fail the call', async () => {
    const tracker = writtenWith('gone.ts', BEFORE, 'call-14');
    const path = pathOf('gone.ts');

    const { result } = await outcomeOf({
      tracker,
      id: 'call-14',
      hooks: async () => {
        await rm(path);
        return OK;
      },
    });

    expect(result).toBe(WRITE_RESULT);
  });
});
