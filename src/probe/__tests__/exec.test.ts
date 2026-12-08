import { describe, expect, test } from 'bun:test';

import type { ExecRun } from '../exec.ts';
import { checkRun, defaultModel, MODEL_VARIABLE } from '../exec.ts';

function run(over: Partial<ExecRun> = {}): ExecRun {
  return {
    firstMs: 500,
    totalMs: 700,
    tailMs: 200,
    exitCode: 0,
    signal: null,
    stdout: 'ok\n',
    stderr: '',
    ...over,
  };
}

const WANT = { exitCode: 0, contains: 'ok' };

describe('checkRun refuses to time a run that did not do the work', () => {
  test('a clean run that printed the answer passes', () => {
    expect(checkRun(run(), WANT)).toBeUndefined();
  });

  test('a blocked model exits non-zero and is rejected, not timed', () => {
    const blocked = run({
      exitCode: 1,
      stdout: '',
      stderr: 'Model blocked by organization policy: \n\nRun droid settings',
    });
    const problem = checkRun(blocked, WANT);
    expect(problem).toContain('exit 1');
    expect(problem).toContain('Model blocked by organization policy');
  });
});

describe('the model comes from the environment', () => {
  test('the variable wins when it is set', () => {
    expect(defaultModel({ [MODEL_VARIABLE]: 'custom:someone:else' })).toBe('custom:someone:else');
  });

  test('an unset variable means no model, never a guessed one', () => {
    expect(defaultModel({})).toBeUndefined();
  });
});
