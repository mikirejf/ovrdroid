import { describe, expect, test } from 'bun:test';
import fs from 'node:fs';

import { disk, DIR, HOME, repoPicker } from './session-mention-disk.test-support.ts';
import type { Entries } from './session-mention-disk.test-support.ts';
import type { Tree } from './session-mention-harness.test-support.ts';
import { pickerReading } from './session-mention-harness.test-support.ts';

function repoOf(entries: Entries, cwd: string | undefined): string {
  return repoPicker(entries).$ODsessionPlace(cwd).label;
}

function rootOf(entries: Entries, cwd: string): boolean {
  return repoPicker(entries).$ODsessionPlace(cwd).root;
}

const CHECKOUT = {
  '/home/me/dev/proj/.git': DIR,
  '/home/me/dev/proj/src/deep': DIR,
} satisfies Entries;

describe('the repo label is the name of the git folder around the session cwd', () => {
  test('a folder with a .git directory is named after itself', () => {
    expect(repoOf(CHECKOUT, '/home/me/dev/proj')).toBe('proj');
  });

  test('the nearest .git wins over one further up', () => {
    const nested = { ...CHECKOUT, '/home/me/dev/proj/vendor/lib/.git': DIR };
    expect(repoOf(nested, '/home/me/dev/proj/vendor/lib')).toBe('lib');
  });

  test('a worktree .git file names the main repo, not the worktree folder', () => {
    const worktree = {
      '/home/me/dev/proj-fix/.git': 'gitdir: /home/me/dev/proj/.git/worktrees/proj-fix\n',
    };
    expect(repoOf(worktree, '/home/me/dev/proj-fix')).toBe('proj');
  });

  test('a relative gitdir is read from the worktree folder', () => {
    const worktree = {
      '/home/me/dev/wt/.git': 'gitdir: ../main/.git/worktrees/wt\r\n',
      '/home/me/dev/main/.git/worktrees/wt': DIR,
    };
    expect(repoOf(worktree, '/home/me/dev/wt')).toBe('main');
  });

  test.each([
    ['a submodule gitdir', 'gitdir: /home/me/dev/super/.git/modules/sub\n'],
    ['a worktrees folder outside a .git folder', 'gitdir: /home/me/dev/main/worktrees/sub\n'],
    ['a gitdir too short to hold a repo', 'gitdir: /worktrees/sub\n'],
    ['no gitdir line', 'something else\n'],
    ['an empty file', ''],
  ])('%s uses the folder name', (_case, content) => {
    expect(repoOf({ '/home/me/dev/sub/.git': content }, '/home/me/dev/sub')).toBe('sub');
  });
});

describe('without a repo the label is a shortened path', () => {
  const PLAIN = {
    '/home/me/dev-work/arx1/harvester/scripts': DIR,
    '/home/me/dev/tools': DIR,
    '/srv/data/archive/2026/october/reports': DIR,
  } satisfies Entries;

  test('a path under the home folder starts with ~', () => {
    expect(repoOf(PLAIN, '/home/me/dev/tools')).toBe('~/dev/tools');
  });

  test('a long path keeps the first folder after ~ and the last two', () => {
    expect(repoOf(PLAIN, '/home/me/dev-work/arx1/harvester/scripts')).toBe(
      '~/dev-work/\u2026/harvester/scripts',
    );
  });
});

describe('the place says whether the label alone tells where the session ran', () => {
  test('the root of a checkout is the repo itself', () => {
    expect(rootOf(CHECKOUT, '/home/me/dev/proj')).toBe(true);
  });
});

describe('a folder that is gone or not given', () => {
  test('a .git file that cannot be read falls back to the path', () => {
    const { tree } = disk({ '/home/me/dev/bad/.git': 'gitdir: x' });
    const broken: Tree = {
      statSync: tree.statSync,
      readFileSync: () => {
        throw new Error('EACCES');
      },
    };
    expect(pickerReading(fs, broken, HOME).$ODsessionPlace('/home/me/dev/bad').label).toBe(
      '~/dev/bad',
    );
  });
});

describe('the label is read once per folder', () => {
  test('a second ask for the same cwd does not touch the disk', () => {
    const input = repoPicker(CHECKOUT);
    expect(input.$ODsessionPlace('/home/me/dev/proj/src/deep').label).toBe('proj');
    const used = input.calls();
    expect(used).toBeGreaterThan(0);
    expect(input.$ODsessionPlace('/home/me/dev/proj/src/deep').label).toBe('proj');
    expect(input.calls()).toBe(used);
  });
});
