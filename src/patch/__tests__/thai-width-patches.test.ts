import { describe, expect, test } from 'bun:test';

import { thaiWidthPatches } from '../thai-width-patches.ts';
import { STOCK } from './ink-frame-harness.test-support.ts';
import { describeStrayNames } from './payload.test-support.ts';
import {
  COPIES,
  patchedTextModule,
  patchedTruncate,
  patchedWidth,
  stockTextModule,
  stockTruncate,
  stockWidth,
} from './thai-width.test-support.ts';

describeStrayNames(thaiWidthPatches);

const ESC = '\u001B';

interface Case {
  name: string;
  text: string;
  width: number;
  narrow: boolean;
}

const UPSTREAM: Case[] = [
  { name: 'ANSI codes around Thai AM', text: `${ESC}[31mกำ${ESC}[39m`, width: 2, narrow: true },
  { name: 'Thai consonant and SARA AM', text: 'กำ', width: 2, narrow: true },
  { name: 'Thai word with SARA AM', text: 'ทำงาน', width: 5, narrow: true },
  { name: 'Thai consonant, tone mark and SARA AM', text: 'น้ำ', width: 2, narrow: true },
  { name: 'Lao consonant and AM', text: 'ນຳ', width: 2, narrow: true },
  { name: 'Thai SARA AM alone', text: 'ำ', width: 1, narrow: true },
  { name: 'Thai SARA AM with ambiguous wide', text: 'กำ±', width: 4, narrow: false },
  { name: 'Thai word with an above vowel', text: 'ปฏัก', width: 3, narrow: true },
  { name: 'Thai AM, decomposed', text: 'ก\u0E4D\u0E32', width: 2, narrow: true },
  { name: 'Lao AM, decomposed', text: 'ຄ\u0ECD\u0EB2', width: 2, narrow: true },
];

const UNCHANGED: Case[] = [
  { name: 'ascii', text: 'hello world', width: 11, narrow: true },
  { name: 'CJK', text: '日本語', width: 6, narrow: true },
  { name: 'emoji', text: '👍', width: 2, narrow: true },
  { name: 'halfwidth katakana with dakuten', text: 'ｶﾞ', width: 2, narrow: true },
  { name: 'Thai without AM', text: 'สวัสดี', width: 4, narrow: true },
  { name: 'combining accent', text: 'e\u0301', width: 1, narrow: true },
  { name: 'Devanagari spacing mark', text: 'का', width: 1, narrow: true },
];

describe.skipIf(STOCK === undefined).each(COPIES)('$patch ($says)', ({ patch }) => {
  test.each(UPSTREAM)('$name: $text is $width wide', ({ text, width, narrow }) => {
    expect(patchedWidth(patch)(text, { ambiguousIsNarrow: narrow })).toBe(width);
  });

  test.each(UNCHANGED)('$name keeps its stock width', ({ text, width, narrow }) => {
    expect(stockWidth(patch)(text, { ambiguousIsNarrow: narrow })).toBe(width);
    expect(patchedWidth(patch)(text, { ambiguousIsNarrow: narrow })).toBe(width);
  });

  test('stock measures a Thai AM after a base as nothing, so the cases above exercise the patch', () => {
    expect(stockWidth(patch)('น้ำ')).toBe(1);
    expect(stockWidth(patch)('ทำงาน')).toBe(4);
    expect(patchedWidth(patch)('น้ำ')).toBe(2);
  });

  test('a line measured twice has the same width, cached or not', () => {
    const width = patchedWidth(patch);
    expect(width('น้ำ น้ำ')).toBe(5);
    expect(width('น้ำ น้ำ')).toBe(5);
  });
});

const COLUMNS = [60, 79, 80, 100, 117, 118];

const LINE = `Add the word-family rule น้ำ ${Array.from({ length: 40 }, (_word, at) => `word${at}`).join(' ')}`;

const ASCII_LINE = Array.from({ length: 60 }, (_word, at) => `word${at}`).join(' ');

describe.skipIf(STOCK === undefined)('thai-am-width-slice', () => {
  test.each(COLUMNS)('a line cut to %d columns is that wide on the terminal', (columns) => {
    expect(Bun.stringWidth(patchedTruncate()(LINE, columns))).toBe(columns);
  });

  test('a cut line is as wide as the Ink width of it', () => {
    const width = patchedWidth('thai-am-width-truncate');
    for (const columns of COLUMNS) {
      expect(width(patchedTruncate()(LINE, columns))).toBe(columns);
    }
  });

  test('stock cuts the same line one column too wide, so the patch is what is tested', () => {
    for (const columns of COLUMNS) {
      expect(Bun.stringWidth(stockTruncate()(LINE, columns))).toBe(columns + 1);
    }
  });

  test.each(COLUMNS)(
    'a line opening with a lone AM cut to %d columns is that wide on the terminal',
    (columns) => {
      expect(Bun.stringWidth(patchedTruncate()(`ำ ${ASCII_LINE}`, columns))).toBe(columns);
    },
  );

  test('a line with no AM vowel is cut as stock cuts it', () => {
    for (const columns of COLUMNS) {
      expect(patchedTruncate()(ASCII_LINE, columns)).toBe(stockTruncate()(ASCII_LINE, columns));
    }
  });
});

describe.skipIf(STOCK === undefined)('thai-am-width-text-module', () => {
  test.each(UPSTREAM.filter((entry) => entry.narrow))(
    '$name: $text is $width wide',
    ({ text, width }) => {
      expect(patchedTextModule().width(text)).toBe(width);
    },
  );

  test.each(UNCHANGED)('$name keeps its stock width', ({ text, width }) => {
    expect(stockTextModule().width(text)).toBe(width);
    expect(patchedTextModule().width(text)).toBe(width);
  });

  test('stock measures a Thai AM after a base as nothing, so the cases above exercise the patch', () => {
    expect(stockTextModule().width('น้ำ')).toBe(1);
    expect(patchedTextModule().width('น้ำ')).toBe(2);
  });

  test.each(COLUMNS)('a todo line cut to %d columns is that wide on the terminal', (columns) => {
    expect(Bun.stringWidth(patchedTextModule().truncate(LINE, columns))).toBe(columns);
  });

  test('stock cuts the same line one column too wide', () => {
    for (const columns of COLUMNS) {
      expect(Bun.stringWidth(stockTextModule().truncate(LINE, columns))).toBe(columns + 1);
    }
  });
});
