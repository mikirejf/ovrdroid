import { describe, expect, test } from 'bun:test';

import type { ExecRun } from '../exec.ts';
import {
  checkRun,
  defaultModel,
  formatExec,
  helpWorkload,
  MODEL_VARIABLE,
  turnWorkload,
  workloadFor,
} from '../exec.ts';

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

describe('workloads say what they actually measure', () => {
  test('help never calls a model, and says so', () => {
    expect(helpWorkload().argv).toEqual(['exec', '--help']);
    expect(helpWorkload().what).toContain('no model');
  });

  test('a turn passes the model and prompt through', () => {
    expect(turnWorkload('luna', 'say ok', 'ok').argv).toEqual(['exec', '-m', 'luna', 'say ok']);
  });

  test('the stage picks the workload', () => {
    const turn = { model: 'luna', prompt: 'say ok', expect: 'ok' };
    expect(workloadFor('help', turn).argv).toEqual(['exec', '--help']);
    expect(workloadFor('turn', turn).argv).toContain('luna');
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

describe('the report separates startup from shutdown', () => {
  test('the tail is reported per run, not as a difference of two medians', () => {
    const text = formatExec([run({ tailMs: 10 }), run({ tailMs: 990 })]);
    expect(text).toContain('min 10');
    expect(text).toContain('p75 745');
  });
});

describe('measureExec asks for a session only when the workload starts one', () => {
  test('the help workload starts no session, and help never does', () => {
    expect(helpWorkload().createsSession).toBe(false);
    expect(turnWorkload('m', 'p', 'e').createsSession).toBe(true);
  });
});
