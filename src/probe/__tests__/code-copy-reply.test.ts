import { describe, expect, test } from 'bun:test';

import { INLINE_REPLY_COMMAND, inlineParagraph } from '../code-copy-reply.ts';

const WIDTHS = [80, 100];

describe('inlineParagraph', () => {
  test.each(WIDTHS)('puts the command across the end of a %i-column line', (width) => {
    const lead = inlineParagraph(INLINE_REPLY_COMMAND, width).indexOf('`');
    const indent = 3;
    expect(lead).toBeLessThan(width - indent);
    expect(lead + INLINE_REPLY_COMMAND.length).toBeGreaterThan(width);
  });
});
