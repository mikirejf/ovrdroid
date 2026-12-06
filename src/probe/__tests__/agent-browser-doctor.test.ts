import { describe, expect, test } from 'bun:test';

import type { DoctorLine, Expected } from '../agent-browser-report.ts';
import { doctorLineIn, doctorVerdict } from '../agent-browser-report.ts';

const HOME = '/tmp/scratch/home';
const EXPECTED: Expected = { scratchHome: HOME, versionLine: 'agent-browser 0.41.2' };

function doctorReport(...results: object[]): string {
  return JSON.stringify({ ok: true, results });
}

const RIPGREP_RESULT = {
  id: 'binaries.ripgrep',
  status: 'skip',
  detail: 'not extracted yet',
  data: { path: `${HOME}/.factory/bin/rg`, copy: 'missing' },
};

const SYSTEM_RESULT = {
  id: 'binaries.agent-browser',
  status: 'pass',
  detail: 'agent-browser 0.41.2 (~/.local/bin/agent-browser)',
  data: { path: '~/.local/bin/agent-browser', copy: 'current', version: 'agent-browser 0.41.2' },
};

const SYSTEM_LINE: DoctorLine = {
  status: 'pass',
  detail: 'agent-browser 0.41.2 (~/.local/bin/agent-browser)',
  path: '~/.local/bin/agent-browser',
};

describe('doctorLineIn', () => {
  test('reads the Agent browser line out of the doctor report, past the other binaries', () => {
    expect(doctorLineIn(doctorReport(RIPGREP_RESULT, SYSTEM_RESULT))).toEqual(SYSTEM_LINE);
  });

  test('finds nothing when the report has no Agent browser line', () => {
    expect(doctorLineIn(doctorReport(RIPGREP_RESULT))).toBeUndefined();
  });
});

describe('doctorVerdict for an installed agent-browser', () => {
  test('passes when the line shows the installed version at a path outside the scratch home', () => {
    expect(doctorVerdict('system', SYSTEM_LINE, EXPECTED)).toEqual({
      pass: true,
      text: 'droid doctor reports the installed agent-browser with its version',
    });
  });

  test('fails when the line is the old "not extracted yet" skip', () => {
    const line = {
      status: 'skip',
      detail: 'not extracted yet',
      path: `${HOME}/.factory/bin/agent-browser`,
    };
    const verdict = doctorVerdict('system', line, EXPECTED);

    expect(verdict.pass).toBe(false);
    expect(verdict.text).toContain('the line is "skip", not "pass": not extracted yet');
    expect(verdict.text).toContain(`it names the binary at "${line.path}"`);
  });
});
