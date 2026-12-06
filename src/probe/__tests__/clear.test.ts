import { describe, expect, test } from 'bun:test';

import { describeClear, readClear } from '../clear.ts';
import { flatBox, frame, stockBox } from './screens.test-support.ts';

const TYPED = 'hello next';

describe('readClear', () => {
  test('patched: the switch finishes first and the typed text stays', () => {
    const reading = readClear(
      [
        frame(13, `⠋ Starting new session...\n${stockBox('')}`),
        frame(26, `● ✓ New session created\n${stockBox('')}`),
        frame(600, stockBox(TYPED)),
      ],
      TYPED,
    );

    expect(reading).toEqual({ busyMs: 13, readyMs: 26, input: TYPED, kept: true });
    expect(describeClear(reading)).toContain('was kept');
  });

  test('patched box: a wiped draft reads as empty and is lost', () => {
    const reading = readClear(
      [frame(26, `● ✓ New session created\n${flatBox(TYPED)}`), frame(40, flatBox(''))],
      TYPED,
    );

    expect(reading.input).toBe('');
    expect(reading.kept).toBe(false);
  });
});
