import { describe, expect, test } from 'bun:test';

import { TerminalScreen } from '../terminal-screen.ts';

const ESC = '\u001B';

function shown(cols: number, rows: number, text: string): string[] {
  const screen = new TerminalScreen(cols, rows);
  screen.feed(text);
  return screen.lines();
}

describe('a line longer than the terminal', () => {
  test('wraps onto the next row, and a copy joins the rows into one line', () => {
    expect(shown(10, 5, 'abcdefghijklmnopqrstuvwxyz\r\nnext')).toEqual([
      'abcdefghijklmnopqrstuvwxyz',
      'next',
    ]);
  });
});

describe('moving the cursor', () => {
  test('erasing below the frame and restoring the cursor leaves no stale tally on redraw', () => {
    const frame = 'Read 1 file › Execute 1 command\r\n    ↳ echo stacked-approval\r\n';
    const eraseBelow = `${ESC}7${ESC}[1B${ESC}[K${ESC}8`;
    const redraw = `${ESC}[2A${ESC}[G${ESC}[J`;
    const final = 'Read 1 file › Execute 1 command › Read 1 file';
    expect(shown(60, 5, `${frame}${eraseBelow}${redraw}${final}`)).toEqual([final]);
  });
});
