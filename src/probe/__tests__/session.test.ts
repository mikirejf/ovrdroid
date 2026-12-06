import { describe, expect, test } from 'bun:test';

import { plain } from '../ansi.ts';
import { cutFrames } from '../session.ts';

const END = '\u001B[?2026l';

describe('cutFrames splits on the synchronised-update marker', () => {
  test('a whole frame is returned and the buffer drained', () => {
    const cut = cutFrames(`one${END}`);
    expect(cut.frames).toEqual(['one']);
    expect(cut.rest).toBe('');
  });

  test('a partial frame is held back for the next chunk', () => {
    const cut = cutFrames(`one${END}two`);
    expect(cut.frames).toEqual(['one']);
    expect(cut.rest).toBe('two');
  });
});

describe('plain strips terminal control sequences', () => {
  test('colour codes go and the words stay', () => {
    expect(plain('\u001B[31mred\u001B[0m')).toBe('red');
  });

  test('window title sequences go too', () => {
    expect(plain('\u001B]0;title\u0007body')).toBe('body');
  });
});
