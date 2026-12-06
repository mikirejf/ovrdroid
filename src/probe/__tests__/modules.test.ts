import { describe, expect, test } from 'bun:test';

import { parseModules } from '../modules.ts';

const TAB = String.fromCodePoint(9);

function row(selfMs: string, body: string): string {
  return `${selfMs}${TAB}${body}`;
}

describe('parseModules', () => {
  test('sorts the most expensive labelled module first', () => {
    const report = parseModules([row('1.50', 'cheap'), row('12.25', 'costly'), ''].join('\n'));
    expect(report.rows.map((entry) => entry.body)).toEqual(['costly', 'cheap']);
  });

  test('totals every entry, labelled or not', () => {
    const report = parseModules(
      [row('1.5', 'a'), row('2.25', 'b'), row('0.1', ''), row('0.15', '')].join('\n'),
    );
    expect(report.totalMs).toBeCloseTo(4);
    expect(report.moduleCount).toBe(4);
  });
});
