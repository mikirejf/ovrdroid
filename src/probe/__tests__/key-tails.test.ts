import { describe, expect, test } from 'bun:test';

import type { Press, PressKey, TailRun } from '../key-tails.ts';
import { tailsOf, worstBurstMs, worstSingleMs } from '../key-tails.ts';

function press(key: PressKey, tailMs: number, sentAt = 1000): Press {
  return { key, sentAt, outputAt: [sentAt + 1, sentAt + tailMs] };
}

function run(tails: { echo: number[]; backspace: number[]; burst: number }): TailRun {
  return {
    presses: tails.echo.flatMap((echo, index) => [
      press('echo', echo),
      press('backspace', tails.backspace[index] ?? 0),
    ]),
    burst: { lastKeyAt: 5000, outputAt: [5000 + tails.burst / 2, 5000 + tails.burst] },
  };
}

describe('tailsOf', () => {
  test('measures from the keypress to the last output byte and skips the first echo and backspace', () => {
    const tails = tailsOf([run({ echo: [500, 3, 8], backspace: [600, 4, 9], burst: 40 })]);

    expect(tails.echoMs).toEqual([3, 8]);
    expect(tails.backspaceMs).toEqual([4, 9]);
    expect(tails.burstMs).toEqual([40]);
  });

  test('fails on a press that produced no output', () => {
    const silent: TailRun = {
      presses: [press('echo', 1), press('backspace', 1), { key: 'echo', sentAt: 1, outputAt: [] }],
      burst: { lastKeyAt: 1, outputAt: [] },
    };

    expect(() => tailsOf([silent])).toThrow(
      'echo press produced no output, so it has no tail to measure',
    );
  });
});

describe('windowVerdict', () => {
  const tails = { echoMs: [3, 9], backspaceMs: [7], burstMs: [10, 55] };

  test('finds the worst tail across binaries', () => {
    const slower = { echoMs: [20], backspaceMs: [1], burstMs: [30] };

    expect(worstSingleMs([tails, slower])).toBe(20);
    expect(worstBurstMs([tails, slower])).toBe(55);
  });
});
