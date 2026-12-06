import { describe, expect, test } from 'bun:test';

import type { DenylistCase } from '../denylist-cases.ts';
import { caseVerdict, denylistCases, readOutcome } from '../denylist-cases.ts';

const CALL = 'toolu_case';
const BRACED_HOME = ['$', '{HOME}'].join('');

function stream(...events: object[]): string {
  return events.map((event) => JSON.stringify(event)).join('\n');
}

function call(id: string) {
  return { type: 'tool_call', id, toolName: 'Execute', parameters: { command: 'x' } };
}

const FAILED = {
  type: 'tool_result',
  id: CALL,
  isError: true,
  error: { type: 'tool_error', message: 'Error: Command failed (exit code: 1)' },
};

const BLOCKED = {
  type: 'tool_result',
  id: CALL,
  isError: true,
  error: {
    type: 'tool_error',
    message:
      'Error: Dangerous command detected: "rm -rf ~/.cache/absent". This command could cause irreversible damage to the system.',
  },
};

describe('readOutcome reads what Droid did with the call', () => {
  test('a command the Execute tool refused as dangerous was blocked', () => {
    expect(readOutcome(stream(call(CALL), BLOCKED), CALL)).toBe('blocked');
  });

  test('a command that ran and failed still ran', () => {
    expect(readOutcome(stream(call(CALL), FAILED), CALL)).toBe('runs');
  });
});

const ASK_CASE: DenylistCase = {
  what: 'rm -rf / still asks',
  command: 'false && rm -rf /',
  engine: 'legacy',
  expect: 'asks',
};

describe('caseVerdict', () => {
  test('the expected outcome passes', () => {
    expect(caseVerdict({ denylistCase: ASK_CASE, observed: 'asks' }).pass).toBe(true);
  });

  test('a guard that let the command run fails', () => {
    const verdict = caseVerdict({ denylistCase: ASK_CASE, observed: 'runs' });
    expect(verdict.pass).toBe(false);
    expect(verdict.text).toContain('ran without asking');
  });
});

describe('denylistCases', () => {
  const cases = denylistCases({ sandbox: '/var/sandbox', absentHomeChild: '.cache/absent' });

  test('every case meant to ask cannot do anything if it runs', () => {
    for (const denylistCase of cases.filter((entry) => entry.expect === 'asks')) {
      expect(denylistCase.command).toMatch(/false && /u);
    }
  });

  test('every rm meant to run stays inside the sandbox or an absent path', () => {
    for (const denylistCase of cases.filter(
      (entry) => entry.expect === 'runs' && entry.command.startsWith('rm '),
    )) {
      expect(denylistCase.command).toMatch(
        /^rm -rf (?:\/var\/sandbox\/|(?:~|\$HOME|"\$HOME"|\$\{HOME\})\/\.cache\/absent$)/u,
      );
    }
  });

  test('the rules engine is asked about each spelling of home', () => {
    const asked = cases
      .filter((entry) => entry.engine === 'rules' && entry.expect === 'asks')
      .map((entry) => entry.command);
    for (const spelling of ['"$HOME"', BRACED_HOME, '"$HOME"/*']) {
      expect(asked).toContain(`false && rm -rf ${spelling}`);
    }
  });
});
