import { describe, expect, test } from 'bun:test';

import type { AgentBrowserCase, Expected, Observation } from '../agent-browser-report.ts';
import { caseVerdict, pathWithout, probeCommand, toolResultIn } from '../agent-browser-report.ts';

const CALL = 'toolu_case';
const HOME = '/tmp/scratch/home';
const EXPECTED: Expected = { scratchHome: HOME, versionLine: 'agent-browser 0.41.2' };
const SYSTEM_RUN = '/Users/me/.local/bin/agent-browser\nagent-browser 0.41.2\nskills=\n';

function stream(...events: object[]): string {
  return events.map((event) => JSON.stringify(event)).join('\n');
}

const FOREGROUND_SYSTEM: AgentBrowserCase = { placement: 'foreground', situation: 'system' };

function ran(overrides: Partial<Observation> = {}): Observation {
  return {
    result: { isError: false, text: '[Process exited with code 0]' },
    output: SYSTEM_RUN,
    marker: true,
    bundledBinary: undefined,
    bundledToolsDir: false,
    ...overrides,
  };
}

describe('probeCommand', () => {
  test('quotes a path holding a single quote', () => {
    expect(probeCommand({ marker: "/w/it's", output: '/w/o' })).toContain("touch '/w/it'\\''s';");
  });
});

describe('pathWithout', () => {
  test('drops the directories that hold the binary and empty entries, keeping the order', () => {
    const holders = new Set(['/home/me/.local/bin']);

    expect(
      pathWithout('/usr/bin::/home/me/.local/bin:/bin', (directory) => holders.has(directory)),
    ).toBe('/usr/bin:/bin');
  });
});

describe('toolResultIn', () => {
  test('reads the output of a tool call that ran', () => {
    const output = stream(
      { type: 'tool_call', id: CALL },
      { type: 'tool_result', id: CALL, isError: false, value: 'hi\n[Process exited with code 0]' },
    );

    expect(toolResultIn(output, CALL)).toEqual({
      isError: false,
      text: 'hi\n[Process exited with code 0]',
    });
  });

  test('reads the message of a tool call that failed', () => {
    const output = stream({
      type: 'tool_result',
      id: CALL,
      isError: true,
      error: { type: 'tool_error', message: 'Error: nope' },
    });

    expect(toolResultIn(output, CALL)).toEqual({ isError: true, text: 'Error: nope' });
  });
});

describe('caseVerdict for an installed agent-browser', () => {
  test('passes when the system binary answered, with no skills directory and nothing extracted', () => {
    const verdict = caseVerdict(FOREGROUND_SYSTEM, ran(), EXPECTED);

    expect(verdict).toEqual({
      pass: true,
      text: 'a foreground Execute finds the installed agent-browser',
    });
  });

  test('fails when the command resolved to a binary inside the scratch home', () => {
    const output = `${HOME}/.factory/bin/agent-browser\nagent-browser 0.41.2\nskills=\n`;
    const verdict = caseVerdict(FOREGROUND_SYSTEM, ran({ output }), EXPECTED);

    expect(verdict.pass).toBe(false);
    expect(verdict.text).toContain(
      `resolved agent-browser to "${HOME}/.factory/bin/agent-browser"`,
    );
  });
});
