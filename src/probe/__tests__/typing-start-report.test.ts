import { describe, expect, test } from 'bun:test';

import { hasInputBox, linesOf } from '../input-box.ts';
import { assertFlatStartupBox, StartupTimeline } from '../typing-start-report.ts';

const SYNC_START = '\u001B[?2026h';
const SHELL = 'logo\ntip\n╭────╮\n│ > │\n╰────╯';
const STOCK_BOX = '╭────╮\n│ > │\n╰────╯';
const PATCHED_BOX = '────\n  > \n────';
const FRAME = `${SYNC_START}frame\n${STOCK_BOX}`;
const PATCHED_FRAME = `${SYNC_START}frame\n${PATCHED_BOX}`;

function timelineOf(...chunks: [number, string][]): StartupTimeline {
  const timeline = new StartupTimeline();
  for (const [atMs, text] of chunks) {
    timeline.feed(text, atMs);
  }
  return timeline;
}

describe('StartupTimeline', () => {
  test.each([STOCK_BOX, PATCHED_BOX])(
    'accepts either complete shell across every chunk boundary: %s',
    (box) => {
      for (let cut = 0; cut <= box.length; cut += 1) {
        const first = box.slice(0, cut);
        const timeline = timelineOf([100, first], [110, box.slice(cut)], [700, PATCHED_FRAME]);
        expect(timeline.shellAt).toBe(hasInputBox(first) ? 100 : 110);
        expect(timeline.appAt).toBe(700);
      }
    },
  );

  test.each([STOCK_BOX, PATCHED_BOX])(
    'never calls synchronized boxes a shell at any split: %s',
    (box) => {
      const frame = `${SYNC_START}${box}`;
      for (let cut = 0; cut <= frame.length; cut += 1) {
        const timeline = timelineOf([100, frame.slice(0, cut)], [110, frame.slice(cut)]);
        expect(timeline.shellAt).toBeUndefined();
        expect(timeline.appAt).toBe(
          hasInputBox(frame.slice(SYNC_START.length, cut)) && cut >= SYNC_START.length ? 100 : 110,
        );
      }
    },
  );

  test('recognizes a flat shell and app arriving in one chunk', () => {
    const timeline = timelineOf([100, `${PATCHED_BOX}\n${PATCHED_FRAME}`]);
    expect(timeline.shellAt).toBe(100);
    expect(timeline.appAt).toBe(100);
  });

  test('does not count a corner or incomplete rule without an input as shell paint', () => {
    const timeline = timelineOf([100, '╰\n────\n'], [110, SYNC_START], [120, PATCHED_BOX]);
    expect(timeline.shellAt).toBeUndefined();
    expect(timeline.appAt).toBe(120);
  });
  test('stamps the shell at the first box and the app at the first synchronized box', () => {
    const timeline = timelineOf([90, 'probe'], [100, SHELL], [130, '/'], [760, FRAME]);
    expect(timeline.shellAt).toBe(100);
    expect(timeline.appAt).toBe(760);
  });

  test('keeps the first stamp when more boxes arrive', () => {
    const timeline = timelineOf([100, SHELL], [200, SHELL], [700, FRAME], [800, FRAME]);
    expect(timeline.shellAt).toBe(100);
    expect(timeline.appAt).toBe(700);
  });

  test('has no shell stamp when the first box is the app frame', () => {
    const timeline = timelineOf([300, FRAME]);
    expect(timeline.shellAt).toBeUndefined();
    expect(timeline.appAt).toBe(300);
  });

  test('stamps the shell from the part of a chunk before the sync start', () => {
    const timeline = timelineOf([100, `${SHELL}${SYNC_START}frame`], [500, `\n${STOCK_BOX}`]);
    expect(timeline.shellAt).toBe(100);
    expect(timeline.appAt).toBe(500);
  });

  test('does not take a box after a sync start split across chunks for the shell', () => {
    const cut = 4;
    const timeline = timelineOf(
      [100, SYNC_START.slice(0, cut)],
      [110, `${SYNC_START.slice(cut)}${STOCK_BOX}`],
    );
    expect(timeline.shellAt).toBeUndefined();
    expect(timeline.appAt).toBe(110);
  });
});

describe('assertFlatStartupBox', () => {
  test('accepts blank, typed, multiline and resized flat inputs', () => {
    for (const box of [
      PATCHED_BOX,
      '────\n  > typed\n    next row\n────',
      `${'─'.repeat(100)}\n  > typed\n${'─'.repeat(100)}`,
    ]) {
      expect(() => {
        assertFlatStartupBox(linesOf(box), 'shell');
      }).not.toThrow();
    }
  });

  test('rejects missing boxes and surviving corners or sides', () => {
    for (const box of ['', '────\n  > typed │\n────', '───╮\n  > typed\n────']) {
      expect(() => {
        assertFlatStartupBox(linesOf(box), 'shell');
      }).toThrow('shell');
    }
  });
});
