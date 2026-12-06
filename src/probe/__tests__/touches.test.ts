import { describe, expect, test } from 'bun:test';
import { chmodSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { makeTempDir } from '../../temp.ts';
import type { Facts } from '../touches.ts';
import { factsOf, readingOf, UNREADABLE } from '../touches.ts';

const BASE: Facts = {
  mode: '600',
  owner: '501:20',
  size: '10',
  links: '1',
  inode: '7',
  modifiedAt: '100',
  metadataChangedAt: '100',
  content: 'abc',
};

describe('readingOf tells a rewrite apart from a bare touch', () => {
  test('a changed ctime alone is a no-op write, the kind that still wakes watchers', () => {
    const reading = readingOf(BASE, { ...BASE, metadataChangedAt: '200' });
    expect(reading.changes).toEqual(['metadataChangedAt']);
    expect(reading.verdict).toContain('byte-identical');
    expect(reading.verdict).toContain('watcher');
  });

  test('changed content is reported as a real rewrite', () => {
    const reading = readingOf(BASE, { ...BASE, content: 'zzz', size: '11', modifiedAt: '200' });
    expect(reading.verdict).toContain('bytes changed');
    expect(reading.changes).toContain('content');
  });
});

describe('factsOf reads the real filesystem', () => {
  test('a file that stats but cannot be read is named, not thrown over', async () => {
    const file = path.join(makeTempDir('touches'), 'locked.json');
    writeFileSync(file, '{}', { mode: 0o600 });
    chmodSync(file, 0o000);

    const facts = await factsOf(file);
    expect(facts?.content).toBe(UNREADABLE);
    expect(readingOf(facts, facts).verdict).toContain('unreadable');
  });
});
