import type { Verdict } from './busy-signal-report.ts';
import { entriesOf, fieldsOf, worded } from './fields.ts';
import { carriesToolResult, openingText } from './frame-gap-report.ts';
import { draftOf, findInputBox } from './input-box.ts';

export const MAIN_WORD = 'THAIWIDTH';
export const DONE_REPLY = 'Thai width todo noted.';
export const TYPED = 'abcdefghijklmnopqrst';
export const THAI_WORD = 'น้ำ';
export const ASCII_TAIL = 'Write the closing ascii step';
export const ITEM_START = 'Add the word-family rule';

const ELLIPSIS = '…';
const ITEM_ROWS = 3;

export type ThaiAnswer = 'todo' | 'done' | 'ok';

export interface Reading {
  typed: string;
  rows: readonly string[];
}

export interface ThaiWidthEvidence {
  cols: number;
  readings: readonly Reading[];
}

export function thaiItem(): string {
  const words = Array.from({ length: 40 }, (_word, at) => `word${at}`).join(' ');
  return `${ITEM_START} ${THAI_WORD} ${words}`;
}

export function todoList(): string {
  return [
    '1. [in_progress] Read the list of Thai words',
    `2. [pending] ${thaiItem()}`,
    `3. [pending] ${ASCII_TAIL}`,
  ].join('\n');
}

export function answerFor(body: unknown): ThaiAnswer {
  const messages = entriesOf(fieldsOf(body), 'messages');
  if (!openingText(messages).includes(MAIN_WORD)) {
    return 'ok';
  }
  if (!messages.some((message) => worded(message, 'role') === 'assistant')) {
    return 'todo';
  }
  return carriesToolResult(messages.at(-1)) ? 'done' : 'ok';
}

export function blankRowsAboveInput(rows: readonly string[]): number | undefined {
  const box = findInputBox(rows);
  const first = rows.findIndex((row) => row.trim() !== '');
  if (box === undefined || first === -1) {
    return undefined;
  }
  return rows.slice(first, box.top).filter((row) => row.trim() === '').length;
}

export function strayEllipsisRows(rows: readonly string[]): string[] {
  return rows.map((row) => row.trim()).filter((row) => row.startsWith(ELLIPSIS));
}

export function truncatedThaiRow(rows: readonly string[]): string | undefined {
  const start = rows.findLastIndex((row) => row.includes(ITEM_START));
  if (start === -1) {
    return undefined;
  }
  return rows.slice(start, start + ITEM_ROWS).find((row) => row.includes(ELLIPSIS));
}

function label(reading: Reading): string {
  return reading.typed === '' ? 'before typing' : `after "${reading.typed}"`;
}

function testedVerdict({ readings }: ThaiWidthEvidence): Verdict {
  const [first] = readings;
  const last = readings.at(-1);
  const shown = first === undefined ? undefined : truncatedThaiRow(first.rows);
  const typedAll = last !== undefined && draftOf(last.rows) === TYPED;
  if (shown !== undefined && typedAll && readings.length === TYPED.length + 1) {
    return {
      pass: true,
      text: `the todo list showed the Thai item cut with "${ELLIPSIS}", and all ${TYPED.length} typed keys reached the input box`,
    };
  }
  return {
    pass: false,
    text:
      shown === undefined
        ? `the todo list never showed a Thai item cut with "${ELLIPSIS}", so nothing was tested`
        : `the input box did not hold the ${TYPED.length} typed keys after the last reading, so nothing was tested`,
  };
}

function heightVerdict({ readings }: ThaiWidthEvidence): Verdict {
  const counts = readings.map((reading) => blankRowsAboveInput(reading.rows));
  const [first] = counts;
  const moved = readings.findIndex((_reading, at) => counts[at] !== first);
  const reading = readings[moved];
  if (first === undefined) {
    return { pass: false, text: 'no reading held an input box with text above it' };
  }
  if (reading === undefined) {
    return {
      pass: true,
      text: `the blank rows above the input box stay at ${first} while typing ${TYPED.length} keys`,
    };
  }
  return {
    pass: false,
    text: `the blank rows above the input box went from ${first} ${label(readings[0] ?? reading)} to ${counts[moved]} ${label(reading)}, so each redraw leaves blank rows behind`,
  };
}

function strayVerdict({ readings }: ThaiWidthEvidence): Verdict {
  for (const reading of readings) {
    const [stray] = strayEllipsisRows(reading.rows);
    if (stray !== undefined) {
      return {
        pass: false,
        text: `${label(reading)}, a screen row starts with "${ELLIPSIS}": "${stray.slice(0, 60)}"`,
      };
    }
  }
  return {
    pass: true,
    text: `no screen row starts with "${ELLIPSIS}" in any of the ${readings.length} readings`,
  };
}

export function thaiWidthVerdicts(evidence: ThaiWidthEvidence): Verdict[] {
  if (evidence.readings.length === 0) {
    return [{ pass: false, text: 'the run recorded no reading, so nothing was tested' }];
  }
  return [testedVerdict(evidence), heightVerdict(evidence), strayVerdict(evidence)];
}
