import { describe, expect, test } from 'bun:test';

import {
  cycleHeld,
  describeCycle,
  effortAfter,
  effortsAgree,
  readCycle,
} from '../model-switch-cycle.ts';
import type { Screen } from '../model-switch-read.ts';
import { shownLabel } from '../model-switch-read.ts';

function footer(label: string, line: string): string[] {
  return [
    ` Auto (High) · allow all commands      ${label}`,
    `╭${'─'.repeat(40)}╮`,
    '│ >                                      │',
    `╰${'─'.repeat(40)}╯`,
    line,
  ];
}

function at(atMs: number, label: string): Screen {
  return { atMs, rows: footer(label, 'SL Anthropic 1 [medium]') };
}

const FROM = { model: 'Anthropic 1', effort: 'Medium' };

const HIGH = { model: 'Anthropic 1', effort: 'High' };

describe('reading the effort after Tab', () => {
  test('old to new in one change holds', () => {
    const reading = readCycle({
      screens: [at(0, 'Anthropic 1 (Medium)'), at(30, 'Anthropic 1 (High)')],
      read: shownLabel,
      from: FROM,
      presses: 1,
      expected: 'High',
    });
    expect(cycleHeld(reading)).toBe(true);
    expect(reading.final).toEqual(HIGH);
  });

  test('going back to the old effort and forward again is a flicker', () => {
    const reading = readCycle({
      screens: [
        at(30, 'Anthropic 1 (High)'),
        at(500, 'Anthropic 1 (Medium)'),
        at(560, 'Anthropic 1 (High)'),
      ],
      read: shownLabel,
      from: FROM,
      presses: 1,
      expected: 'High',
    });
    expect(cycleHeld(reading)).toBe(false);
    expect(reading.revisits).toEqual([FROM, HIGH]);
    expect(describeCycle('label', reading)).toContain('flickered: went back to');
  });

  test('never leaving the old effort fails', () => {
    const reading = readCycle({
      screens: [at(10, 'Anthropic 1 (Medium)')],
      read: shownLabel,
      from: FROM,
      presses: 1,
      expected: 'High',
    });
    expect(cycleHeld(reading)).toBe(false);
    expect(describeCycle('status line', reading)).toContain('never moved off');
  });

  test('two keys may take two steps, one per key', () => {
    const reading = readCycle({
      screens: [at(5, 'Anthropic 1 (High)'), at(150, 'Anthropic 1 (Extra High)')],
      read: shownLabel,
      from: FROM,
      presses: 2,
      expected: 'Extra High',
    });
    expect(cycleHeld(reading)).toBe(true);
    expect(reading.changes).toBe(2);
  });

  test('a second key that was dropped fails, though the first key moved the effort', () => {
    const reading = readCycle({
      screens: [at(5, 'Anthropic 1 (High)')],
      read: shownLabel,
      from: FROM,
      presses: 2,
      expected: 'Extra High',
    });
    expect(cycleHeld(reading)).toBe(false);
    expect(describeCycle('label', reading)).toContain('expected to end on Extra High after 2 keys');
  });

  test('two keys that took coalesced frames still hold on the expected effort', () => {
    const reading = readCycle({
      screens: [at(5, 'Anthropic 1 (Extra High)')],
      read: shownLabel,
      from: FROM,
      presses: 2,
      expected: 'Extra High',
    });
    expect(cycleHeld(reading)).toBe(true);
  });

  test('more changes than keys fail', () => {
    const reading = readCycle({
      screens: [at(5, 'Anthropic 1 (High)'), at(150, 'Anthropic 1 (Extra High)')],
      read: shownLabel,
      from: FROM,
      presses: 1,
      expected: 'High',
    });
    expect(cycleHeld(reading)).toBe(false);
  });
});

describe('the effort the label should end on', () => {
  test.each([
    ['Medium', 1, 'High'],
    ['Medium', 2, 'Extra High'],
    ['High', 2, null],
    ['Extra High', 1, null],
    ['Extra High', 2, 'Low'],
    ['Low', 5, 'Low'],
  ] as const)('from %s after %i keys is %p', (effort, presses, expected) => {
    expect(effortAfter({ model: 'Anthropic 1', effort }, presses)).toBe(expected);
  });

  test('with no effort shown is the first step after the effort is off', () => {
    expect(effortAfter({ model: 'Anthropic 1', effort: null }, 1)).toBe('Low');
  });

  test('is not guessed from a label that shows an effort the stub model lacks', () => {
    expect(() => effortAfter({ model: 'Anthropic 1', effort: 'Minimal' }, 1)).toThrow(
      'not an effort of the stub model',
    );
    expect(() => effortAfter(undefined, 1)).toThrow('not an effort of the stub model');
  });
});

describe('whether the label and the status line show one effort', () => {
  test('they agree when the status line carries the label effort', () => {
    expect(effortsAgree(footer('Anthropic 1 (Medium)', 'SL Anthropic 1 [medium]'))).toBe(true);
  });

  test('they differ when the status line lags behind', () => {
    expect(effortsAgree(footer('Anthropic 1 (High)', 'SL Anthropic 1 [medium]'))).toBe(false);
  });
});
