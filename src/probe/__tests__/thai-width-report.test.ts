import { describe, expect, test } from 'bun:test';

import { anyFailed } from '../busy-signal-report.ts';
import {
  answerFor,
  blankRowsAboveInput,
  ITEM_START,
  MAIN_WORD,
  strayEllipsisRows,
  thaiItem,
  thaiWidthVerdicts,
  todoList,
  TYPED,
  truncatedThaiRow,
} from '../thai-width-report.ts';
import type { Reading } from '../thai-width-report.ts';

function user(text: string) {
  return { role: 'user', content: [{ type: 'text', text }] };
}

const TODO_CALL = { role: 'assistant', content: [{ type: 'tool_use', id: 'toolu_1' }] };
const TODO_RESULT = { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_1' }] };

function reading(typed: string, blank: number, item = `┃ ○ ${ITEM_START} x…`): Reading {
  return {
    typed,
    rows: [
      'THAIWIDTH',
      ...Array.from({ length: blank }, () => ''),
      'Plan · 0/3',
      item,
      '╭────╮',
      `│ > ${typed} │`,
      '╰────╯',
    ],
  };
}

function typedReadings(blank: (at: number) => number): Reading[] {
  return Array.from({ length: TYPED.length + 1 }, (_key, at) => at).map((at) =>
    reading(TYPED.slice(0, at), blank(at)),
  );
}

describe('answerFor', () => {
  test('a request without the probe word gets a plain reply', () => {
    expect(answerFor({ messages: [user('hello')] })).toBe('ok');
  });

  test('the first request with the probe word gets the todo call', () => {
    expect(answerFor({ messages: [user(MAIN_WORD)] })).toBe('todo');
  });

  test('the request carrying the todo result gets the closing reply', () => {
    expect(answerFor({ messages: [user(MAIN_WORD), TODO_CALL, TODO_RESULT] })).toBe('done');
  });
});

describe('the todo list', () => {
  test('holds one long Thai item and two short ones, in the format TodoWrite parses', () => {
    expect(todoList().split('\n')).toHaveLength(3);
    expect(todoList()).toContain('[in_progress]');
    expect(thaiItem()).toContain('น้ำ');
    expect(thaiItem().length).toBeGreaterThan(200);
  });
});

describe('blankRowsAboveInput', () => {
  test('counts the blank rows between the first text and the input box', () => {
    expect(blankRowsAboveInput(reading('', 4).rows)).toBe(4);
  });

  test('has no answer without an input box', () => {
    expect(blankRowsAboveInput(['text', '', 'more'])).toBeUndefined();
  });
});

describe('strayEllipsisRows', () => {
  test('finds a row that starts with the ellipsis, as a wrapped one does', () => {
    expect(strayEllipsisRows(['┃ ○ a', '… ○ Write the step', '┃ …'])).toEqual([
      '… ○ Write the step',
    ]);
  });
});

describe('truncatedThaiRow', () => {
  test('finds the ellipsis on the rows of the item', () => {
    expect(truncatedThaiRow(reading('', 0).rows)).toContain('…');
  });

  test('has no answer when the item is missing', () => {
    expect(truncatedThaiRow(['nothing'])).toBeUndefined();
  });
});

describe('thaiWidthVerdicts', () => {
  test('a steady frame with the item cut passes', () => {
    const verdicts = thaiWidthVerdicts({ cols: 120, readings: typedReadings(() => 5) });
    expect(anyFailed(verdicts)).toBe(false);
    expect(verdicts).toHaveLength(3);
  });

  test('a frame that gains a blank row on the first key fails and says where', () => {
    const verdicts = thaiWidthVerdicts({
      cols: 120,
      readings: typedReadings((at) => 5 + at),
    });
    expect(anyFailed(verdicts)).toBe(true);
    expect(verdicts[1]?.text).toContain('went from 5 before typing to 6 after "a"');
  });

  test('a row starting with the ellipsis fails', () => {
    const readings = typedReadings(() => 5);
    readings[3] = reading(TYPED.slice(0, 3), 5, '… ○ Write the closing ascii step');
    const verdicts = thaiWidthVerdicts({ cols: 120, readings });
    expect(verdicts[2]?.pass).toBe(false);
    expect(verdicts[2]?.text).toContain('after "abc"');
  });

  test('a run whose item was never cut tested nothing', () => {
    const readings = typedReadings(() => 5).map((entry) =>
      reading(entry.typed, 5, `┃ ○ ${ITEM_START} x`),
    );
    const [tested] = thaiWidthVerdicts({ cols: 120, readings });
    expect(tested?.pass).toBe(false);
    expect(tested?.text).toContain('nothing was tested');
  });

  test('a run whose keys never reached the input box tested nothing', () => {
    const readings = typedReadings(() => 5).slice(0, 5);
    const [tested] = thaiWidthVerdicts({ cols: 120, readings });
    expect(tested?.pass).toBe(false);
  });

  test('no reading at all fails', () => {
    expect(anyFailed(thaiWidthVerdicts({ cols: 120, readings: [] }))).toBe(true);
  });
});
