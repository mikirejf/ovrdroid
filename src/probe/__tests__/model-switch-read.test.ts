import { describe, expect, test } from 'bun:test';

import {
  fromFirstShown,
  describePresence,
  presenceHeld,
  readPresence,
} from '../model-switch-presence.ts';
import type { Screen } from '../model-switch-read.ts';
import {
  cutChunk,
  cycleChoice,
  describePicker,
  describeSteady,
  describeSwitch,
  effortCursor,
  markedModel,
  pickerHeld,
  pickerRows,
  readSteady,
  searchRow,
  readSwitch,
  shownLabel,
  shownStatusLine,
  splitLabel,
  steadyHeld,
  switchHeld,
} from '../model-switch-read.ts';

const BOX = `╭${'─'.repeat(40)}╮`;
const FLAT = '─'.repeat(42);

function footer(label: string, top = BOX, line = 'SL Anthropic 1 [medium]'): string[] {
  return [
    'some chat line',
    ` Auto (High) · allow all commands      ${label}`,
    top,
    '│ >                                      │',
    `╰${'─'.repeat(40)}╯`,
    line,
  ];
}

function at(atMs: number, label: string): Screen {
  return { atMs, rows: footer(label) };
}

const FROM = { model: 'Anthropic 1', effort: 'Medium' };
const TO = { model: 'Anthropic 3', effort: 'Medium' };

describe('cutting PTY chunks into frames', () => {
  const END = '\u001B[?2026l';

  test('a marker cut in the middle across two chunks ends exactly one frame', () => {
    const first = cutChunk('', `one${END.slice(0, 4)}`);
    expect(first.parts).toEqual(['one']);
    expect(first.held).toBe(END.slice(0, 4));
    const second = cutChunk(first.held, `${END.slice(4)}two`);
    expect(second.parts).toEqual(['', 'two']);
    expect(second.held).toBe('');
  });

  test('a chunk with two whole frames and a partial third', () => {
    const cut = cutChunk('', `a${END}b${END}c${END.slice(0, 2)}`);
    expect(cut.parts).toEqual(['a', 'b', 'c']);
    expect(cut.held).toBe(END.slice(0, 2));
  });

  test('an escape that is not the marker is released with the next chunk', () => {
    const first = cutChunk('', 'x\u001B[?20');
    expect(first.held).toBe('\u001B[?20');
    const second = cutChunk(first.held, '25hy');
    expect(second.parts).toEqual(['\u001B[?2025hy']);
    expect(second.held).toBe('');
  });
});

describe('reading the footer', () => {
  test('the label is the text after the gap on the row above the input box, either border', () => {
    expect(shownLabel(footer('Anthropic 3 (Extra High)'))).toEqual({
      model: 'Anthropic 3',
      effort: 'Extra High',
    });
    expect(shownLabel(footer('Chat 1', FLAT))).toEqual({ model: 'Chat 1', effort: null });
  });

  test('a model name with parentheses inside keeps them', () => {
    expect(splitLabel('GPT (beta) 2 (High)')).toEqual({ model: 'GPT (beta) 2', effort: 'High' });
  });

  test('no label while the picker hides the row above the box', () => {
    expect(shownLabel(['╭─ Select Model For This Session', BOX])).toBeUndefined();
  });

  test('the status line effort id reads as the label word, none as no effort', () => {
    expect(shownStatusLine(footer('x', BOX, 'SL Anthropic 1 [xhigh]'))).toEqual({
      model: 'Anthropic 1',
      effort: 'Extra High',
    });
    expect(shownStatusLine(footer('x', BOX, 'SL Chat 1 [None]'))).toEqual({
      model: 'Chat 1',
      effort: null,
    });
  });
});

describe('reading the picker', () => {
  const picker = [
    '╭── Select Model For This Session ──╮',
    '│ Anthropic                         │',
    '│ ● Anthropic 3 (Medium)  ★         │',
    '│   Anthropic 4                     │',
    '╰───────────────────────────────────╯',
    'below',
  ];
  const tabbed = [
    '│ Select Model For This Session     │',
    '│                                   │',
    '│ ◉ Main | ○ Spec                   │',
    '│                                   │',
    '│ Anthropic                         │',
    '│                                   │',
    '│ ● Anthropic 3 (Medium)  ★         │',
    '╰───────────────────────────────────╯',
  ];

  test('the marked row names the model without its effort', () => {
    expect(markedModel(picker)).toBe('Anthropic 3');
  });

  test('the picker rows run from the title to the bottom border', () => {
    expect(pickerRows(picker)).toEqual(picker.slice(0, 5));
  });

  test('the search row is the first plain row below the title, past the tab row', () => {
    expect(searchRow(picker)).toBe('Anthropic');
    expect(searchRow(tabbed)).toBe('Anthropic');
    expect(searchRow(['no picker'])).toBeUndefined();
  });

  test('a moved default star keeps the picker held, a moved mark does not', () => {
    const before = pickerRows(picker);
    const starMoved = before.map((row) => row.replace('  ★', '   '));
    expect(pickerHeld({ before, after: starMoved, open: true, frames: 1 })).toBe(true);
    expect(describePicker({ before, after: starMoved, open: true, frames: 1 })).toContain(
      'kept "Anthropic 3" marked as current; rows redrawn',
    );
    const lost = before.map((row) => row.replace('│ ●', '│  '));
    expect(pickerHeld({ before, after: lost, open: true, frames: 1 })).toBe(false);
    expect(describePicker({ before, after: lost, open: true, frames: 1 })).toContain(
      'the current-model mark moved from "Anthropic 3" to "nothing"',
    );
    expect(pickerHeld({ before, after: before, open: false, frames: 1 })).toBe(false);
  });

  test('a reset filter row is not held even with the same model marked as current', () => {
    const before = pickerRows(tabbed);
    const after = before.map((row) => row.replace('Anthropic   ', 'Filter models...'));
    expect(searchRow(after)).toBe('Filter models...');
    expect(markedModel(after)).toBe(markedModel(before));
    expect(pickerHeld({ before, after, open: true, frames: 7 })).toBe(false);
    expect(describePicker({ before, after, open: true, frames: 7 })).toBe(
      'picker: the typed filter was reset: "Anthropic" became "Filter models..." (7 frames drawn)',
    );
  });

  test('a filter row edited to other text reads as changed, not reset', () => {
    const before = pickerRows(picker);
    const after = before.map((row) => row.replace('Anthropic  ', 'Chat'));
    expect(describePicker({ before, after, open: true, frames: 2 })).toBe(
      'picker: the typed filter changed: "Anthropic" became "Chat" (2 frames drawn)',
    );
  });

  test('the effort step cursor drops the current marker', () => {
    expect(effortCursor(['│ Select Reasoning Effort │', '│ > Medium (current)      │'])).toBe(
      'Medium',
    );
  });

  test('the Ctrl+N list chooses its middle row', () => {
    expect(cycleChoice(['chat', '   GLM-5.3', '  Opus 5.5', ' GPT-6.1 Sol', BOX])).toBe('Opus 5.5');
    expect(cycleChoice(footer('Anthropic 1 (Medium)'))).toBeUndefined();
  });
});

describe('judging a switch', () => {
  test('one change to the new value within the limit holds', () => {
    const reading = readSwitch({
      screens: [
        at(0, 'Anthropic 1 (Medium)'),
        at(30, 'Anthropic 3 (Medium)'),
        at(60, 'Anthropic 3 (Medium)'),
      ],
      read: shownLabel,
      from: FROM,
      to: TO,
    });
    expect(reading.flips).toBe(1);
    expect(reading.firstNewMs).toBe(30);
    expect(switchHeld(reading)).toBe(true);
  });

  test('going back to the old value and forward again is flicker', () => {
    const reading = readSwitch({
      screens: [
        at(20, 'Anthropic 3 (Medium)'),
        at(40, 'Anthropic 1 (Medium)'),
        at(90, 'Anthropic 3 (Medium)'),
      ],
      read: shownLabel,
      from: FROM,
      to: TO,
    });
    expect(reading.flips).toBe(3);
    expect(switchHeld(reading)).toBe(false);
    expect(describeSwitch('label', reading)).toContain(
      'flickered: changed 3 times where 1 change was due',
    );
  });

  test('ending on the old value is a lost change', () => {
    const reading = readSwitch({
      screens: [at(20, 'Anthropic 1 (Medium)')],
      read: shownLabel,
      from: FROM,
      to: TO,
    });
    expect(switchHeld(reading)).toBe(false);
    expect(describeSwitch('label', reading)).toContain(
      'ended on "Anthropic 1 (Medium)": the change was lost',
    );
  });

  test('a value that is neither old nor new is a stray', () => {
    const reading = readSwitch({
      screens: [at(10, 'Anthropic 3 (Extra High)'), at(50, 'Anthropic 3 (Medium)')],
      read: shownLabel,
      from: FROM,
      to: TO,
    });
    expect(reading.strays).toEqual([{ model: 'Anthropic 3', effort: 'Extra High' }]);
    expect(switchHeld(reading)).toBe(false);
  });

  test('a new value later than the limit is too slow', () => {
    const reading = readSwitch({
      screens: [at(1500, 'Anthropic 3 (Medium)')],
      read: shownLabel,
      from: FROM,
      to: TO,
    });
    expect(switchHeld(reading)).toBe(false);
    expect(switchHeld(reading, 2000)).toBe(true);
  });
});

describe('judging a steady label', () => {
  test('frames without a label leave it steady', () => {
    const reading = readSteady(
      [at(0, 'Anthropic 1 (Medium)'), { atMs: 5, rows: [] }],
      shownLabel,
      FROM,
    );
    expect(steadyHeld(reading)).toBe(true);
  });

  test('a passing other value breaks it even when it comes back', () => {
    const reading = readSteady([at(0, 'Chat 2'), at(10, 'Anthropic 1 (Medium)')], shownLabel, FROM);
    expect(steadyHeld(reading)).toBe(false);
    expect(describeSteady('label', reading)).toBe(
      'label: was "Anthropic 1 (Medium)", then showed "Chat 2" and ended on "Anthropic 1 (Medium)" (2 frames drawn)',
    );
  });
});

function bare(atMs: number): Screen {
  return { atMs, rows: footer('Anthropic 1 (Medium)', BOX, '') };
}

describe('judging a line that must stay shown', () => {
  test('shown in every frame holds', () => {
    const reading = readPresence({
      screens: [at(0, 'Anthropic 1 (Medium)'), at(40, 'Anthropic 1 (Medium)')],
      read: shownStatusLine,
      expected: FROM,
      endMs: 2600,
    });
    expect(presenceHeld(reading)).toBe(true);
    expect(describePresence('status line', reading)).toBe(
      'status line: stayed "Anthropic 1 (Medium)" (2 frames drawn)',
    );
  });

  test('gone in the first frames after the key and back later is broken, with how long', () => {
    const reading = readPresence({
      screens: [bare(6), bare(14), at(150, 'Anthropic 1 (Medium)')],
      read: shownStatusLine,
      expected: FROM,
      endMs: 2600,
    });
    expect(reading.gaps).toEqual([{ fromMs: 6, toMs: 150 }]);
    expect(presenceHeld(reading)).toBe(false);
    expect(describePresence('status line', reading)).toBe(
      'status line: was "Anthropic 1 (Medium)" before the key (3 frames drawn)\n  gone from 6ms after the key, back at 150ms (144ms gone)',
    );
  });

  test('going away after the key and never coming back says so', () => {
    const reading = readPresence({
      screens: [at(0, 'Anthropic 1 (Medium)'), bare(30)],
      read: shownStatusLine,
      expected: FROM,
      endMs: 2600,
    });
    expect(presenceHeld(reading)).toBe(false);
    expect(describePresence('status line', reading)).toContain(
      'gone from 30ms after the key and still gone when the screen went quiet, 2600ms after the key',
    );
  });

  test('another value counts against it even with no gap', () => {
    const reading = readPresence({
      screens: [at(0, 'Anthropic 1 (Extra High)'), at(30, 'Anthropic 1 (Medium)')],
      read: shownLabel,
      expected: FROM,
      endMs: 2600,
    });
    expect(presenceHeld(reading)).toBe(false);
    expect(describePresence('label', reading)).toContain(
      'showed other values: "Anthropic 1 (Extra High)"',
    );
  });

  test('nothing shown before the key cannot hold', () => {
    const reading = readPresence({
      screens: [bare(0)],
      read: shownStatusLine,
      expected: undefined,
      endMs: 2600,
    });
    expect(presenceHeld(reading)).toBe(false);
    expect(describePresence('status line', reading)).toBe(
      'status line: not shown before the key, nothing to keep (1 frames drawn)',
    );
  });
});

function pickerFrame(atMs: number): Screen {
  return { atMs, rows: ['Select Model For This Session', ...footer('')] };
}

describe('judging from the frame the label is back', () => {
  test('frames while the picker hides the label are left out', () => {
    const back = [at(70, 'Anthropic 1 (Medium)'), bare(90)];
    expect(fromFirstShown([pickerFrame(10), pickerFrame(40), ...back], shownLabel)).toEqual(back);
  });

  test('a label that never comes back leaves nothing to judge', () => {
    expect(fromFirstShown([{ atMs: 10, rows: [] }], shownLabel)).toEqual([]);
  });

  test('a line missing in the frame the label is back is broken', () => {
    const reading = readPresence({
      screens: fromFirstShown(
        [pickerFrame(10), bare(70), at(190, 'Anthropic 1 (Medium)')],
        shownLabel,
      ),
      read: shownStatusLine,
      expected: FROM,
      endMs: 2600,
    });
    expect(presenceHeld(reading)).toBe(false);
    expect(reading.gaps).toEqual([{ fromMs: 70, toMs: 190 }]);
  });

  test('no frames cannot hold', () => {
    const reading = readPresence({ screens: [], read: shownLabel, expected: FROM, endMs: 2600 });
    expect(presenceHeld(reading)).toBe(false);
  });
});
