import { describe, expect, test } from 'bun:test';

import { anyFailed, describeVerdicts } from '../busy-signal-report.ts';
import { copySelectVerdicts } from '../copy-select-report.ts';
import type { CopySelectEvidence } from '../copy-select-report.ts';

const STOCK_REPLY = [
  '⛬  Here is a quote:',
  '',
  '   │ A quoted paragraph that is long enough to wrap around the right edge',
  '   │ of the terminal.',
  '   │',
  '   │ - first item inside the quote',
  '   │   - nested item',
  '   │ │ a nested quote line',
  '',
  '   - A list item holding a quote:',
  '     │ quote inside a list item',
  '',
  ' End of reply.',
];

const PATCHED_REPLY = [
  '⛬  Here is a quote:',
  '',
  '   A quoted paragraph that is long enough to wrap around the right edge',
  '   of the terminal.',
  '',
  '   - first item inside the quote',
  '     - nested item',
  '   a nested quote line',
  '',
  '   - A list item holding a quote:',
  '     quote inside a list item',
  '',
  ' End of reply.',
];

const FOOTER = [' 1 config issue — /diagnostics'];

const STOCK_DRAFT = [
  ' Auto (High)',
  '╭──────────────────────────────╮',
  '│ > first draft line           │',
  '│   second draft line          │',
  '╰──────────────────────────────╯',
  ...FOOTER,
];

const PATCHED_DRAFT = [
  ' Auto (High)',
  '──────────────────────────────',
  '  > first draft line',
  '    second draft line',
  '──────────────────────────────',
  ...FOOTER,
];

const PATCHED: CopySelectEvidence = { reply: PATCHED_REPLY, draft: PATCHED_DRAFT };
const STOCK: CopySelectEvidence = { reply: STOCK_REPLY, draft: STOCK_DRAFT };

describe('copySelectVerdicts', () => {
  test('a quote and a draft with no side glyphs pass in words', () => {
    const verdicts = copySelectVerdicts(PATCHED);
    expect(anyFailed(verdicts)).toBe(false);
    expect(describeVerdicts(verdicts)).toBe(
      [
        'pass  quote: selecting its 6 lines copies no box-drawing glyph',
        'pass  draft: selecting its 2 rows copies no box-drawing glyph',
      ].join('\n'),
    );
  });

  test('the stock quote bar and the stock box sides both fail, naming the glyph', () => {
    const verdicts = copySelectVerdicts(STOCK);
    expect(anyFailed(verdicts)).toBe(true);
    expect(describeVerdicts(verdicts)).toBe(
      [
        'FAIL  quote: selecting its 7 lines copies box-drawing glyphs: 7 of them carry │, e.g. "│ A quoted paragraph that is long enough to wrap around the "',
        'FAIL  draft: selecting its 2 rows copies box-drawing glyphs: 2 of them carry │, e.g. "│ > first draft line │"',
      ].join('\n'),
    );
  });
});
