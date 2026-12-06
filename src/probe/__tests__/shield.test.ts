import { describe, expect, test } from 'bun:test';

import {
  commitResult,
  countMistakes,
  hasVerdict,
  judgeCases,
  readShield,
  SHIELD_COMMIT,
} from '../shield.ts';

const STOP_TEXT =
  'STOP: Do NOT retry this command against the same changes or attempt to work around this check.';

function blockedText(options: {
  count: number;
  files: string[];
  patterns: string[];
  extra?: string;
}): string {
  return (
    `Error: Error executing command: Droid-Shield detected potential secrets in ${options.count} location(s):\n\n` +
    `Files affected:\n${options.files.map((file) => `  - ${file}`).join('\n')}\n\n` +
    `Detected patterns:\n${options.patterns.map((entry) => `  - ${entry}`).join('\n')}\n` +
    `${options.extra ?? ''}\n\n${STOP_TEXT}`
  );
}

function stream(...events: object[]): string {
  return events.map((event) => JSON.stringify(event)).join('\n');
}

function commitCall(id: string, command: string = SHIELD_COMMIT) {
  return { type: 'tool_call', id, toolName: 'Execute', parameters: { command } };
}

function failedResult(id: string, message: string) {
  return { type: 'tool_result', id, isError: true, error: { type: 'tool_error', message } };
}

function blockedStream(text: string): string {
  return stream({ type: 'system', subtype: 'init' }, commitCall('c1'), failedResult('c1', text), {
    type: 'completion',
    finalText: 'blocked',
  });
}

describe('commitResult finds what the commit printed', () => {
  test('it skips the result of any other command', () => {
    const lines = stream(
      commitCall('a', 'git status'),
      { type: 'tool_result', id: 'a', isError: false, value: 'clean' },
      commitCall('b'),
      { type: 'tool_result', id: 'b', isError: false, value: '[main abc] probe' },
    );
    expect(commitResult(lines)).toEqual({ isError: false, text: '[main abc] probe' });
  });

  test('a failed tool call gives its error message', () => {
    expect(commitResult(stream(commitCall('x'), failedResult('x', 'boom')))).toEqual({
      isError: true,
      text: 'boom',
    });
  });
});

describe('readShield', () => {
  test('a block lists the files and the patterns it printed', () => {
    const reading = readShield(
      blockedStream(
        blockedText({
          count: 2,
          files: ['.env', 'src/config.ts'],
          patterns: [
            '.env:1: OPENAI_API_KEY=*********************',
            "src/config.ts:1: export const k = '*****'",
          ],
        }),
      ),
    );
    expect(reading.outcome).toBe('blocked');
    expect(reading.locations).toBe(2);
    expect(reading.flagged).toEqual(['.env', 'src/config.ts']);
    expect(reading.patterns).toHaveLength(2);
  });

  test('a commit that git refused is a failure, not a pass', () => {
    const reading = readShield(
      stream(commitCall('c'), {
        type: 'tool_result',
        id: 'c',
        isError: false,
        value: 'nothing to commit\n\n\n[Process exited with code 1]',
      }),
    );
    expect(reading.outcome).toBe('failed');
    expect(hasVerdict(reading)).toBe(false);
  });
});

describe('judgeCases', () => {
  const cases = [
    { path: 'ok.ts', line: 'x', expect: 'pass' as const },
    { path: 'noisy.ts', line: 'x', expect: 'pass' as const },
    { path: '.env', line: 'x', expect: 'block' as const },
    { path: 'quiet.ts', line: 'x', expect: 'block' as const },
  ];
  const reading = readShield(
    blockedStream(
      blockedText({
        count: 2,
        files: ['noisy.ts', '.env'],
        patterns: ['noisy.ts:1: a', '.env:1: b'],
      }),
    ),
  );

  test('a blocked pass case is a false block and a passed must-block case is a missed secret', () => {
    const verdicts = judgeCases(cases, reading);
    expect(verdicts.map((verdict) => verdict.mistake)).toEqual([
      undefined,
      'false block',
      undefined,
      'missed secret',
    ]);
    expect(countMistakes(verdicts)).toEqual({ falseBlocks: 1, missedSecrets: 1 });
  });
});
