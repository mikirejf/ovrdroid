import { describe, expect, test } from 'bun:test';

import {
  mayDelete,
  newestSqliteLibrary,
  readLedger,
  registration,
  sessionFolderName,
} from '../ledger.ts';

const ROOT = '/home/me/.factory/sessions';
const ID = '18adae9e-b1a8-4d8f-a1c3-439dfd6be68d';
const OTHER = '30072f49-cecb-473e-b69e-973f3efd7ce6';

function hookLine(id: string, transcript: string, event = 'SessionEnd'): string {
  return JSON.stringify({
    session_id: id,
    transcript_path: transcript,
    cwd: '/tmp',
    hook_event_name: event,
  });
}

describe('registration', () => {
  const bound = { boundMs: 5000 };
  const start = hookLine(ID, `${ROOT}/-p/${ID}.jsonl`, 'SessionStart');

  test('counts the session as registered once a SessionStart record arrived', () => {
    expect(registration([start], { ...bound, waitedMs: 0 })).toBe('registered');
    expect(registration([start], { ...bound, waitedMs: 9000 })).toBe('registered');
  });

  test('keeps waiting until the bound, then says the record is missing', () => {
    expect(registration([], { ...bound, waitedMs: 4999 })).toBe('waiting');
    expect(registration([], { ...bound, waitedMs: 5000 })).toBe('missing');
  });
});

describe('sessionFolderName', () => {
  test('names the folder the way Droid does', () => {
    expect(sessionFolderName('/private/tmp/od-val')).toBe('-private-tmp-od-val');
    expect(sessionFolderName('/Users/me//dev/repo/')).toBe('-Users-me-dev-repo');
  });
});

describe('readLedger', () => {
  test('lists each session once, even when start and end both reported it', () => {
    const lines = [
      hookLine(ID, `${ROOT}/-p/${ID}.jsonl`, 'SessionStart'),
      hookLine(ID, `${ROOT}/-p/${ID}.jsonl`),
      hookLine(OTHER, `${ROOT}/btw/${OTHER}.jsonl`),
    ];
    expect(readLedger(lines, ROOT).map((session) => session.id)).toEqual([ID, OTHER]);
  });

  test('refuses a transcript outside the sessions folder', () => {
    expect(readLedger([hookLine(ID, `/home/me/notes/${ID}.jsonl`)], ROOT)).toEqual([]);
    expect(readLedger([hookLine(ID, `${ROOT}/../${ID}.jsonl`)], ROOT)).toEqual([]);
  });
});

describe('mayDelete', () => {
  const launchedAt = 1_000_000;

  test('deletes a transcript born after the launch', () => {
    expect(mayDelete(launchedAt + 0.5, launchedAt)).toBe(true);
  });

  test('keeps a transcript that existed before the launch, as a resumed session would', () => {
    expect(mayDelete(launchedAt - 1, launchedAt)).toBe(false);
  });
});

describe('newestSqliteLibrary', () => {
  test('picks the newest SQLite library Droid unpacked, ignoring other files', () => {
    expect(
      newestSqliteLibrary([
        { name: 'libsqlite3-0000000000000000.dylib', mtimeMs: 1 },
        { name: 'libsqlite3-fc0ac0211c8b337a.dylib', mtimeMs: 3 },
        { name: 'libsqlite3-ffffffffffffffff.dylib.123.tmp', mtimeMs: 9 },
        { name: 'rg', mtimeMs: 5 },
      ]),
    ).toBe('libsqlite3-fc0ac0211c8b337a.dylib');
  });

  test('says when Droid has not unpacked one', () => {
    expect(newestSqliteLibrary([{ name: 'rg', mtimeMs: 1 }])).toBeUndefined();
  });
});
