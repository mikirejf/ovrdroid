import { describe, expect, test } from 'bun:test';

import { parseTrace } from '../trace.ts';

const TAB = String.fromCodePoint(9);

function row(parts: [string, string, string, string, string]): string {
  return parts.join(TAB);
}

describe('parseTrace', () => {
  test('sorts rows by start time', () => {
    const rows = parseTrace(
      [row(['1', 'b', 'joined', '20.0', '30.0']), row(['1', 'a', 'joined', '5.0', '9.0']), ''].join(
        '\n',
      ),
    );
    expect(rows.map((entry) => entry.phase)).toEqual(['a', 'b']);
  });

  test('keeps only the process that painted', () => {
    const rows = parseTrace(
      [
        row(['9', 'boot', 'joined', '0.0', '70.0']),
        row(['7', 'boot', 'joined', '0.0', '80.0']),
        row(['9', 'ready', 'boundary', '300.0', '300.0']),
        row(['7', 'first_paint', 'boundary', '600.0', '600.0']),
      ].join('\n'),
    );
    expect(rows.map((entry) => entry.phase)).toEqual(['boot', 'first_paint']);
  });
});
