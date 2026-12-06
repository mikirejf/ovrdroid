import { describe, expect, test } from 'bun:test';
import { writeFileSync } from 'node:fs';
import path from 'node:path';

import { makeTempDir } from '../../temp.ts';
import { churnOne } from '../churn.ts';

describe('churnOne tells a missing file from a failing one', () => {
  test('a real chmod is reported as churned', () => {
    const file = path.join(makeTempDir('churn'), 'settings.json');
    writeFileSync(file, '{}', { mode: 0o600 });
    expect(churnOne(file)).toBe(true);
  });

  test('a chmod that cannot work fails loudly instead of faking a churn', () => {
    const notADirectory = path.join(makeTempDir('churn'), 'settings.json');
    writeFileSync(notADirectory, '{}', { mode: 0o600 });
    expect(() => churnOne(path.join(notADirectory, 'nested.json'))).toThrow('churned nothing');
  });
});
