import { describe, expect, test } from 'bun:test';

import type { Frame } from '../session.ts';
import { waitMs } from '../sessions-report.ts';
import { readSessionsList } from '../sessions.ts';

const MENU = '│ > /sessions │\n  /sessions   List and select previous sessions to resume';
const LIST = [
  '│ Sessions │',
  '│   Modified  Created   Size   Title │',
  '│   Just now  1m ago    51     Diagnose slow /sessions load │',
  '  ↑↓ navigate   Enter select   Esc close   1-20 of 284',
].join('\n');

function frame(atMs: number, text: string): Frame {
  return { atMs, text };
}

describe('readSessionsList', () => {
  test('times the first frame that draws the list, not the command menu before it', () => {
    const reading = readSessionsList([frame(40, MENU), frame(193, LIST), frame(700, LIST)]);

    expect(reading).toEqual({ shownMs: 193, total: 284 });
  });

  test('a list that never draws reads as never', () => {
    expect(readSessionsList([frame(40, MENU)])).toEqual({ shownMs: undefined, total: undefined });
  });
});

describe('waitMs', () => {
  test('accepts 0, which types /sessions as soon as the input box shows', () => {
    expect(waitMs('0')).toBe(0);
    expect(waitMs('1500')).toBe(1500);
  });

  test('rejects a negative or fractional wait', () => {
    expect(() => waitMs('-1')).toThrow('0 or more');
    expect(() => waitMs('1.5')).toThrow('0 or more');
  });
});
