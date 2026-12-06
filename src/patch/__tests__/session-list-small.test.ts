import { describe, expect, test } from 'bun:test';

import type { Given } from './session-list-items.test-support.ts';
import {
  blockIn,
  BORDER_AND_PADDING,
  contentOf,
  gutterOf,
  item,
  LONG,
  NOW,
  plain,
} from './session-list-items.test-support.ts';
import { picker } from './session-mention-picker.test-support.ts';

const LONG_ASK: Given = { text: LONG };

const META = '12 messages \u00B7 started 3h ago';

function selectedIn(room: number, given = LONG_ASK): string[] {
  return blockIn(given, { selected: true, width: 80, room }).map((line) => contentOf(line, 80));
}

describe('the selected session fits the window it is given', () => {
  test('with three lines one message line sits between them', () => {
    const lines = selectedIn(3);
    expect(lines).toHaveLength(3);
    expect(lines[1]).toEndWith('\u2026');
    expect(lines[2]).toBe(META);
  });
});

function lowView(rows: number) {
  const items = Array.from({ length: 12 }, (_unused, index) =>
    item({ id: `s${index}`, title: `Title ${index}`, text: LONG }),
  );
  return picker.$ODsessionView(items, 5, 76, rows, 0, NOW);
}

describe('in a low terminal the selected session is still whole', () => {
  test.each([
    [18, 3],
    [20, 4],
    [22, 6],
  ])('at %i rows it shows %i lines, ending with the counts', (rows, size) => {
    const marked = lowView(rows).lines.filter((line) => plain(line).startsWith('\u258C'));
    expect(marked).toHaveLength(size);
    expect(plain(marked.at(-1) ?? { bg: '', segs: [] })).toContain(META);
  });
});

function titleLine(width: number): string {
  const inner = width - BORDER_AND_PADDING;
  const given = { title: 'Add session name autocomplete', text: LONG, label: 'ovrdroid' };
  return plain(
    picker.$ODsessionBlock(item(given), true, 'band', inner, NOW, 40)[0] ?? { bg: '', segs: [] },
  );
}

describe('narrow boxes keep room for the title', () => {
  test.each([20, 30, 40, 50, 80, 120])('at %i columns the title line shows the title', (width) => {
    const content = contentOf(titleLine(width), width);
    expect(content.length).toBeGreaterThanOrEqual(4);
    expect('Add session name autocomplete').toStartWith(content.replace(/\u2026$/u, ''));
    expect(Bun.stringWidth(titleLine(width))).toBeLessThanOrEqual(width - BORDER_AND_PADDING);
  });

  test.each([40, 50])('at %i columns the time still fits the gutter', (width) => {
    expect(gutterOf(titleLine(width), width)).toBe('1h');
  });
});
