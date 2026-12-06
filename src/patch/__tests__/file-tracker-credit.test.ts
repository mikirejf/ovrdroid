import { describe, expect, test } from 'bun:test';
import { rmSync } from 'node:fs';

import {
  creditNoteOf,
  NO_HOOKS,
  outcomeOf,
  pathOf,
  stamp,
  trackedBy,
  trackedFile,
  useScratchFolder,
  writing,
  WRITE_RESULT,
  writeResultWith,
} from './file-tracker-harness.test-support.ts';

useScratchFolder();

describe('crediting a tool call with the files it changed', () => {
  test('a file the call changed counts as the call own change and is named in the note', async () => {
    const { path, tracker } = trackedFile('shell-edited.ts', 'edit');

    const { result } = await outcomeOf({
      tracker,
      id: 'call-1',
      hooks: NO_HOOKS,
      tool: writing({ [path]: 'sed -i was here\n' }),
    });

    expect(tracker.hasFileChangedExternally(path)).toBe(false);
    expect(result).toBe(writeResultWith(creditNoteOf('Execute', [path])));
  });

  test('a file changed before the call stays flagged and is not listed', async () => {
    const { path, tracker } = trackedFile('outside-before.ts', 'edit');
    stamp(path, 'someone else\n', 15);

    const { result } = await outcomeOf({ tracker, id: 'call-4', hooks: NO_HOOKS });

    expect(tracker.hasFileChangedExternally(path)).toBe(true);
    expect(result).toBe(WRITE_RESULT);
  });

  test('a stale file and a file changed by the call: only the second is credited', async () => {
    const stale = stamp(pathOf('mixed-stale.ts'), 'a\n', 10);
    const fresh = stamp(pathOf('mixed-fresh.ts'), 'b\n', 10);
    const tracker = trackedBy([
      [stale, 'call-earlier', 'edit'],
      [fresh, 'call-earlier', 'edit'],
    ]);
    stamp(stale, 'someone else\n', 15);

    const { result } = await outcomeOf({
      tracker,
      id: 'call-6',
      hooks: NO_HOOKS,
      tool: writing({ [fresh]: 'call\n' }),
    });

    expect(tracker.hasFileChangedExternally(stale)).toBe(true);
    expect(tracker.hasFileChangedExternally(fresh)).toBe(false);
    expect(result).toBe(writeResultWith(creditNoteOf('Execute', [fresh])));
  });

  test('a file the tool already re-tracked itself is not listed', async () => {
    const { path, tracker } = trackedFile('own-edit.ts', 'edit');

    const { result } = await outcomeOf({
      tracker,
      id: 'call-7',
      hooks: NO_HOOKS,
      tool: () => {
        stamp(path, 'edited\n', 20);
        tracker.track(path, 'call-7', 'edit');
      },
    });

    expect(result).toBe(WRITE_RESULT);
    expect(tracker.hasFileChangedExternally(path)).toBe(false);
  });

  test('a tracked file the call deleted gives no note and does not fail the call', async () => {
    const { path, tracker } = trackedFile('deleted-by-call.ts', 'edit');

    const { result } = await outcomeOf({
      tracker,
      id: 'call-9',
      hooks: NO_HOOKS,
      tool: () => {
        rmSync(path);
      },
    });

    expect(result).toBe(WRITE_RESULT);
  });

  test('a file recreated by the call counts as changed by the call', async () => {
    const { path, tracker } = trackedFile('recreated.ts', 'edit');
    rmSync(path);

    const { result } = await outcomeOf({
      tracker,
      id: 'call-12',
      hooks: NO_HOOKS,
      tool: writing({ [path]: 'back\n' }),
    });

    expect(tracker.hasFileChangedExternally(path)).toBe(false);
    expect(result).toBe(writeResultWith(creditNoteOf('Execute', [path])));
  });
});
