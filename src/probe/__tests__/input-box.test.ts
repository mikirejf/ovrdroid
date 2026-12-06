import { describe, expect, test } from 'bun:test';

import { draftOf, findInputBox, hasInputBox, linesOf } from '../input-box.ts';

const RULE = '─'.repeat(20);

const STOCK = ['╭────────────────────╮', '│ > hello            │', '╰────────────────────╯'];
const PATCHED = [RULE, '  > hello', RULE];
const BOXES: [string, string[]][] = [
  ['stock', STOCK],
  ['patched', PATCHED],
];

describe.each(BOXES)('the %s input box', (_, box) => {
  const screen = ['reply', ' status row', ...box, ' footer'];

  test('is found by its rows and its edges', () => {
    const found = findInputBox(screen);
    expect(found?.top).toBe(2);
    expect(found?.bottom).toBe(4);
    expect(found?.rows).toEqual(['> hello']);
  });

  test('gives the text typed after the prompt', () => {
    expect(draftOf(screen)).toBe('hello');
  });
});

describe('findInputBox', () => {
  test('reads every row of a multi-line draft, without the padding', () => {
    const stock = ['╭───────╮', '│ > one │', '│ two   │', '╰───────╯'];
    const patched = [RULE, '  > one', '    two', RULE];
    expect(findInputBox(stock)?.rows).toEqual(['> one', 'two']);
    expect(findInputBox(patched)?.rows).toEqual(['> one', '  two']);
  });

  test('the box nearest the bottom wins, and a rule alone is not a box', () => {
    const lines = [RULE, 'text', RULE, ...PATCHED, ...STOCK];
    expect(findInputBox(lines)?.top).toBe(6);
    expect(findInputBox([RULE, 'text', RULE])).toBeUndefined();
  });
});

describe('hasInputBox', () => {
  test('strips terminal colour before it looks', () => {
    const colored = `\u001B[2m${RULE}\u001B[22m\r\n  > hi\r\n${RULE}`;
    expect(hasInputBox(colored)).toBe(true);
    expect(linesOf('a\r\nb\nc')).toEqual(['a', 'b', 'c']);
  });
});
