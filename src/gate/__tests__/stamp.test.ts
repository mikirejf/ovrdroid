import { afterAll, describe, expect, test } from 'bun:test';
import { writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import path from 'node:path';

import { makeTempDir } from '../../temp.ts';
import type { GateStamp } from '../stamp.ts';
import { gateProblem, stampProblem } from '../stamp.ts';

const STAMP: GateStamp = {
  droidVersion: '0.244.0',
  patchDigest: 'abc123def456',
  bunVersion: '1.4.3',
  platform: 'darwin-arm64',
  passedAt: '2026-10-20T12:00:00.000Z',
  checks: ['verify', 'highlight'],
};
const EXPECTED = { droidVersion: '0.244.0', bunVersion: '1.4.3' };
const FILE = 'gate-pass.json';
const dir = makeTempDir('gate-stamp');

afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('stampProblem', () => {
  test('is silent when version and Bun match', () => {
    expect(stampProblem(JSON.stringify(STAMP), EXPECTED, FILE)).toBeUndefined();
  });

  test('does not accept a stamp without a Bun version', () => {
    const { bunVersion: _omitted, ...old } = STAMP;
    expect(stampProblem(JSON.stringify(old), EXPECTED, FILE)).toContain('is not a gate stamp');
  });

  test('names the version that was gated when it is another one', () => {
    const problem = stampProblem(
      JSON.stringify(STAMP),
      { ...EXPECTED, droidVersion: '0.245.0' },
      FILE,
    );
    expect(problem).toContain('Droid 0.245.0 was never gated on Bun 1.4.3');
    expect(problem).toContain('records Droid 0.244.0');
  });

  test('covers a build whose patch set differs from the stamped one', () => {
    const stamped = JSON.stringify({ ...STAMP, patchDigest: 'ffffffffffff' });
    expect(stampProblem(stamped, EXPECTED, FILE)).toBeUndefined();
  });

  test.each(['', 'not json', '{}', '[]', JSON.stringify({ ...STAMP, checks: 'verify' })])(
    'rejects a file that is not a stamp: %j',
    (text) => {
      expect(stampProblem(text, EXPECTED, FILE)).toContain('is not a gate stamp');
    },
  );
});

describe('gateProblem', () => {
  test('is the skip decision: undefined when the stamp covers the build, the problem otherwise', () => {
    const file = path.join(dir, 'skip.json');
    writeFileSync(file, JSON.stringify(STAMP));
    expect(gateProblem(EXPECTED, file)).toBeUndefined();
    expect(gateProblem({ ...EXPECTED, bunVersion: '1.5.0' }, file)).toContain('records Bun 1.4.3');
    expect(gateProblem(EXPECTED, path.join(dir, 'absent.json'))).toContain('does not exist');
  });
});
