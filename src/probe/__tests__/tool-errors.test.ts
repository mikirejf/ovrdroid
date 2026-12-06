import { describe, expect, test } from 'bun:test';

import {
  classify,
  parseMoment,
  pickSession,
  readSettings,
  readToolErrors,
} from '../tool-errors.ts';
import type { Filters } from '../tool-errors.ts';

const WINDOW: Filters = { since: Date.parse('2026-10-23'), until: Date.parse('2026-10-30') };
const DAY = '2026-10-24T10:00:00.000Z';
function notFound(name: string): string {
  return `Error: Not found: ${name}. Every tool this session can load is named in the Deferred tools reminder; if none provides this, the capability is unavailable.`;
}

interface Stamp {
  at?: string;
  visibility?: string;
}

function line(role: string, content: unknown[], { at = DAY, visibility }: Stamp = {}): string {
  return JSON.stringify({ type: 'message', timestamp: at, message: { role, content, visibility } });
}

function call(id: string, name: string, stamp: Stamp = {}): string {
  return line('assistant', [{ type: 'tool_use', id, name, input: {} }], stamp);
}

function failed(id: string, content: unknown, at = DAY): string {
  return line('user', [{ type: 'tool_result', tool_use_id: id, is_error: true, content }], { at });
}

function worked(id: string): string {
  return line('user', [{ type: 'tool_result', tool_use_id: id, is_error: false, content: 'ok' }]);
}

describe('classify', () => {
  test('a made-up tool name is not offered, but a ToolSearch miss is not', () => {
    expect(classify(notFound('mcp__hollow_pipe__Read'), 'mcp__hollow_pipe__Read')).toEqual({
      cause: 'not-offered',
      detail: ['mcp__hollow_pipe__Read'],
    });
    expect(
      classify('Error: Not found: "sheet". Every tool this session can load', 'ToolSearch').cause,
    ).toBe('other');
  });

  test('every wrong-typed field of an Invalid input is named with its tool', () => {
    const found = classify(
      'Error: Invalid Read input: offset: Expected number, received string; line_numbers: Expected boolean, received string; received keys: "file_path", "offset"',
      'Read',
    );
    expect(found.cause).toBe('argument-type');
    expect(found.detail).toEqual([
      'Read.offset: Expected number, received string',
      'Read.line_numbers: Expected boolean, received string',
    ]);
  });

  test.each([
    'Error: Error reading file: ENOENT: no such file or directory, open /x',
    'Error reading file: ENOENT: no such file or directory',
    'Error: Path does not exist: /x',
    'LS tool call failed: ENOENT: no such file or directory, scandir',
  ])('%s is a missing file', (text) => {
    expect(classify(text, 'Read').cause).toBe('missing-file');
  });
});

describe('readToolErrors', () => {
  test('splits top-level from nested calls and pairs results by id', () => {
    const reading = readToolErrors(
      [
        call('t1', 'Read'),
        failed('t1', 'Error: Error reading file: ENOENT: x'),
        call('n1', 'Read', { visibility: 'user_only' }),
        failed('n1', [{ type: 'text', text: 'Path does not exist: /y' }]),
        call('t2', 'Grep'),
        worked('t2'),
      ],
      WINDOW,
    );
    expect(reading.requests).toBe(2);
    expect(reading.calls).toEqual({ top: 2, nested: 1 });
    expect(reading.failures.map((found) => [found.level, found.cause, found.tool])).toEqual([
      ['top', 'missing-file', 'Read'],
      ['nested', 'missing-file', 'Read'],
    ]);
  });

  test('ignores lines outside the window, even when the result is inside it', () => {
    const reading = readToolErrors(
      [
        call('old', 'Read', { at: '2026-10-20T00:00:00.000Z' }),
        failed('old', 'Error: Path does not exist: /x', DAY),
        call('late', 'Read', { at: '2026-10-30T00:00:00.000Z' }),
        failed('late', 'Error: Path does not exist: /x', '2026-10-30T00:00:01.000Z'),
        'not json',
        '',
      ],
      WINDOW,
    );
    expect(reading).toEqual({ requests: 0, calls: { top: 0, nested: 0 }, failures: [] });
  });
});

describe('settings', () => {
  test('a missing settings file reads as unknown model and mode', () => {
    expect(readSettings()).toEqual({ model: 'unknown', mode: 'unknown' });
    expect(readSettings('{broken')).toEqual({ model: 'unknown', mode: 'unknown' });
  });

  test('model matches by substring ignoring case, mode exactly', () => {
    const settings = readSettings(
      '{"model":"custom:droidproxy:opus-5-5","toolExecutionMode":"script_only"}',
    );
    expect(pickSession(settings, { model: 'OPUS', mode: 'script_only' })).toBe(true);
    expect(pickSession(settings, { mode: 'direct_only' })).toBe(false);
    expect(pickSession(readSettings(), { model: 'opus' })).toBe(false);
  });
});

describe('parseMoment', () => {
  test('reads a date as UTC midnight and Nd as N days before now', () => {
    expect(parseMoment('2026-10-23', 0)).toBe(Date.parse('2026-10-23T00:00:00Z'));
    expect(parseMoment('7d', Date.parse('2026-10-30'))).toBe(Date.parse('2026-10-23'));
    expect(() => parseMoment('soon', 0)).toThrow();
  });
});
