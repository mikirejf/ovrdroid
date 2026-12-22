import { describe, expect, test } from 'bun:test';

import { MARKDOWN_MEMO_ENTRIES } from '../stream-render-patches.ts';
import { STOCK } from './ink-frame-harness.test-support.ts';
import type { Cell, GridClass } from './stream-render-code.test-support.ts';
import {
  patchedGrid,
  patchedMarkdown,
  stockGrid,
  stockMarkdown,
  stockPainters,
} from './stream-render-code.test-support.ts';
import { prefixesOf, render, REPLY, SAMPLES } from './stream-render-frames.test-support.ts';
import { guarded } from './stream-render-harness.test-support.ts';

function highlightIn(output: string): string | undefined {
  return ['\u001B[7m', '\u001B[48;2;'].find((code) => output.includes(code));
}

function expectedHighlight(
  kind: 'selection' | 'hover',
  color: string | undefined,
): string | undefined {
  if (color !== undefined) {
    return '\u001B[48;2;';
  }
  return kind === 'selection' ? '\u001B[7m' : undefined;
}

const UNCLOSED_FENCE = '```\ncode\n***\nmore\n***\nend';
const FIRST_CUT = UNCLOSED_FENCE.indexOf('***');
const SECOND_CUT = UNCLOSED_FENCE.lastIndexOf('***');

function offsetsOf(...offsets: number[]): Iterable<number> {
  return new Map(offsets.map((offset) => [offset, 'block'])).keys();
}

describe.skipIf(STOCK === undefined)('markdown-parse-memo', () => {
  test('the second call with the same string returns the first result without parsing', () => {
    const patched = patchedMarkdown();
    const first = patched.parse(REPLY);
    expect(patched.parse(REPLY)).toBe(first);
    expect(patched.parses()).toBe(1);
    expect(stockMarkdown().parse(REPLY)).not.toBe(stockMarkdown().parse(REPLY));
  });

  test('the offsets reach the parser', () => {
    const stock = stockMarkdown();
    const cut = patchedMarkdown().parse(UNCLOSED_FENCE, offsetsOf(FIRST_CUT));
    expect(cut).toStrictEqual(stock.parse(UNCLOSED_FENCE, offsetsOf(FIRST_CUT)));
    expect(cut).not.toStrictEqual(stock.parse(UNCLOSED_FENCE));
  });

  test('the same string with different offsets is parsed again', () => {
    const patched = patchedMarkdown();
    const stock = stockMarkdown();
    const plain = patched.parse(UNCLOSED_FENCE);
    const once = patched.parse(UNCLOSED_FENCE, offsetsOf(FIRST_CUT));
    const twice = patched.parse(UNCLOSED_FENCE, offsetsOf(FIRST_CUT, SECOND_CUT));
    expect(patched.parses()).toBe(3);
    expect(plain).toStrictEqual(stock.parse(UNCLOSED_FENCE));
    expect(once).toStrictEqual(stock.parse(UNCLOSED_FENCE, offsetsOf(FIRST_CUT)));
    expect(twice).toStrictEqual(stock.parse(UNCLOSED_FENCE, offsetsOf(FIRST_CUT, SECOND_CUT)));
  });

  test('equal offsets in a new object return the first result', () => {
    const patched = patchedMarkdown();
    const first = patched.parse(UNCLOSED_FENCE, offsetsOf(FIRST_CUT, SECOND_CUT));
    expect(patched.parse(UNCLOSED_FENCE, offsetsOf(FIRST_CUT, SECOND_CUT))).toBe(first);
    expect(patched.parses()).toBe(1);
  });

  test('the newest strings stay cached and older ones are parsed again', () => {
    const patched = patchedMarkdown();
    const stock = stockMarkdown();
    const inputs = Array.from(
      { length: MARKDOWN_MEMO_ENTRIES + 1 },
      (_blank, index) => `paragraph ${index} with *emphasis*`,
    );
    const results = inputs.map((input) => patched.parse(input));
    expect(patched.parses()).toBe(inputs.length);
    for (const [offset, result] of results.slice(1).entries()) {
      expect(patched.parse(inputs[offset + 1] ?? '')).toBe(result);
    }
    expect(patched.parses()).toBe(inputs.length);
    const [oldest = ''] = inputs;
    expect(patched.parse(oldest)).toStrictEqual(stock.parse(oldest));
    expect(patched.parses()).toBe(inputs.length + 1);
  });

  test('a parse that throws is not remembered and throws again', () => {
    const patched = patchedMarkdown({ throwOn: 'BAD' });
    expect(() => patched.parse('a BAD line')).toThrow('parser failure');
    expect(() => patched.parse('a BAD line')).toThrow('parser failure');
    expect(patched.parses()).toBe(2);
    expect(patched.parse('fine')).toBe(patched.parse('fine'));
    expect(patched.parses()).toBe(3);
  });

  test('the cut offsets of a streamed reply match stock while the tree is write-protected', () => {
    const stock = stockMarkdown();
    const patched = patchedMarkdown({ guardResults: true });
    let stockCuts: number[] = [];
    let patchedCuts: number[] = [];
    let moved = 0;
    for (const prefix of prefixesOf(REPLY, 11)) {
      const next = stock.cuts(prefix, stockCuts);
      patchedCuts = patched.cuts(prefix, patchedCuts);
      expect(patchedCuts).toStrictEqual(next);
      moved += next.length === stockCuts.length ? 0 : 1;
      stockCuts = next;
    }
    expect(moved).toBeGreaterThan(3);
  });
});

describe.skipIf(STOCK === undefined)('ink-blank-cell-shared', () => {
  test.each(SAMPLES.map((sample) => [sample.name, sample] as const))(
    'the grid prints what stock prints for %s',
    (_name, sample) => {
      expect(render(patchedGrid(), sample)).toStrictEqual(render(stockGrid(), sample));
    },
  );

  test('one grid class prints the same frame again after another frame', () => {
    const Grid = patchedGrid();
    const sample = SAMPLES.find((entry) => entry.name === 'plain and styled text');
    if (sample === undefined) {
      throw new Error('the samples changed');
    }
    const first = render(Grid, sample);
    render(Grid, { name: 'other', size: { width: 9, height: 9 }, operations: [] });
    expect(render(Grid, sample)).toStrictEqual(first);
  });

  test('the frames print the same when nothing may write to the shared cell or its styles', () => {
    const Grid = patchedGrid({ blank: (cell) => guarded(cell) });
    for (const sample of SAMPLES) {
      expect(render(Grid, sample)).toStrictEqual(render(stockGrid(), sample));
    }
  });

  test.each(['selection', 'hover'] as const)(
    'the stock %s painter replaces guarded blank slots without changing other positions',
    (kind) => {
      const painters = stockPainters();
      for (const color of [undefined, '#345678']) {
        let blank: Cell | undefined;
        const Grid = patchedGrid({
          blank: (cell) => {
            blank = guarded(cell);
            return blank;
          },
        });
        const paint = (cells: Cell[][], box: { x: number; y: number }) => {
          const spans = [{ row: 0, start: 0, end: 2 }];
          if (kind === 'selection') {
            painters.selection(cells, box, spans, color);
          } else {
            painters.hover(cells, box, { spans, text: '  X', contrastGlyph: true }, color);
          }
        };
        const frame = (Output: GridClass) => {
          const grid = new Output({ width: 8, height: 3 });
          grid.paint(paint, { x: 1, y: 1 });
          grid.write(3, 1, '\u001B[31mX\u001B[39m', { transformers: [] });
          return grid.get();
        };
        const expected = frame(stockGrid());
        expect(frame(Grid)).toStrictEqual(expected);
        expect(expected.output).toContain('X');
        expect(highlightIn(expected.output)).toBe(expectedHighlight(kind, color));
        expect(blank?.type).toBe('char');
        expect(blank?.value).toBe(' ');
        expect(blank?.fullWidth).toBe(false);
        expect(blank?.styles.length).toBe(0);
        expect(
          render(Grid, { name: 'after paint', size: { width: 8, height: 3 }, operations: [] }),
        ).toStrictEqual({ output: '\n\n', height: 3 });
      }
    },
  );
});
