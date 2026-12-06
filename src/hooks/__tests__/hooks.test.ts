import { describe, expect, test } from 'bun:test';
import path from 'node:path';

import { withTempDir } from '../../temp.ts';
import { installHooks } from '../hooks.ts';

describe('installHooks', () => {
  test('returns both hooks with non-zero sizes', async () => {
    await withTempDir('hooks', async (dir) => {
      const installed = await installHooks(dir);

      expect(installed.map((hook) => hook.name)).toEqual([
        'ovrdroid-execute.js',
        'ovrdroid-notify.js',
      ]);
      for (const hook of installed) {
        expect(hook.bytes).toBeGreaterThan(0);
      }
    });
  });

  test('writes every hook to disk at the reported size', async () => {
    await withTempDir('hooks', async (dir) => {
      const installed = await installHooks(dir);
      const found = await Promise.all(
        installed.map(async (hook) => {
          const file = Bun.file(hook.path);
          return { exists: await file.exists(), size: file.size };
        }),
      );

      expect(found).toEqual(installed.map((hook) => ({ exists: true, size: hook.bytes })));
    });
  });

  test('creates the destination directory when it does not exist', async () => {
    await withTempDir('hooks', async (dir) => {
      const into = path.join(dir, 'nested', 'hooks');
      const installed = await installHooks(into);

      expect(installed).toHaveLength(2);
      expect(await Bun.file(path.join(into, 'ovrdroid-execute.js')).exists()).toBe(true);
    });
  });
});
