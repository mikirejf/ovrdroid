import { describe, expect, test } from 'bun:test';

import { LIST_BODY_CAP, LIST_CHROME_ROWS } from '../session-list-patches.ts';
import {
  block,
  BORDER_AND_PADDING,
  item,
  LONG,
  NOW,
  plain,
} from './session-list-items.test-support.ts';
import type { Item, Line } from './session-mention-picker.test-support.ts';
import { picker } from './session-mention-picker.test-support.ts';

const WIDTHS = [50, 80, 120];

describe('the selected session opens up', () => {
  test.each(WIDTHS)('every line fits inside the box at %i columns', (width) => {
    const given = {
      title: 'T'.repeat(300),
      text: LONG,
      root: false,
      cwd: `/srv/${'d/'.repeat(80)}`,
    };
    for (const line of block(given, true, width)) {
      expect(Bun.stringWidth(line)).toBeLessThanOrEqual(width - BORDER_AND_PADDING);
    }
  });
});

interface Screen {
  rows?: number;
  top?: number;
}

function view(items: readonly Item[], selected: number, { rows = 40, top = 0 }: Screen = {}) {
  return picker.$ODsessionView(items, selected, 116, rows, top, NOW);
}

function idsShown(lines: readonly Line[], items: readonly Item[]): string[] {
  const titles = lines.map((line) => plain(line)).filter((line) => /^. \d/u.test(line));
  return titles.map((line) => items.find((entry) => line.endsWith(entry.label))?.$ODsession ?? '?');
}

describe('the window shows whole sessions around the selected one', () => {
  const items = Array.from({ length: 30 }, (_unused, index) =>
    item({ id: `s${index}`, title: `Title ${index}` }),
  );
  const height = Math.min(LIST_BODY_CAP, 40 - LIST_CHROME_ROWS);

  test('the box keeps the same height wherever the selection is', () => {
    let top = 0;
    for (let selected = 0; selected < items.length; selected += 1) {
      const shown = view(items, selected, { rows: 40, top });
      expect(shown.lines).toHaveLength(height);
      top = shown.top;
    }
  });

  test('the selected session is always shown in full', () => {
    let top = 0;
    for (let selected = 0; selected < items.length; selected += 1) {
      const shown = view(items, selected, { rows: 40, top });
      const bars = shown.lines.filter((line) => plain(line).startsWith('\u258C'));
      expect(bars).toHaveLength(4);
      top = shown.top;
    }
  });

  test('moving down keeps the top until the selection would leave the window', () => {
    expect(view(items, 4, { rows: 40, top: 0 }).top).toBe(0);
    expect(view(items, 7, { rows: 40, top: 0 }).top).toBeGreaterThan(0);
  });

  test('moving up past the top scrolls by whole sessions', () => {
    expect(view(items, 3, { rows: 40, top: 6 }).top).toBe(3);
  });

  test('at the bottom the last session is shown and the window does not run past it', () => {
    const shown = view(items, items.length - 1, { rows: 40, top: 0 });
    expect(idsShown(shown.lines, items).at(-1)).toBe('s29');
    expect(view(items, items.length - 1, { rows: 40, top: shown.top }).top).toBe(shown.top);
  });
});
