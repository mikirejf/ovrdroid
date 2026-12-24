import { describe, expect, test } from 'bun:test';

import { holePattern } from '../tokens.ts';
import { stockDroid } from './stock-scanner.test-support.ts';
import {
  STOCK_DROID_RUN,
  STOCK_LAUNCH,
  STOCK_MODEL_SELECTION,
} from './subagent-launch-stock.test-support.ts';

function timesShipped(excerpt: string): number {
  const everyCopy = new RegExp(holePattern(excerpt).source, 'gu');
  return (stockDroid ?? []).flatMap(({ text }) => text.match(everyCopy) ?? []).length;
}

describe.skipIf(stockDroid === undefined)('the launch tests run the code Droid ships', () => {
  test.each([
    ['the droid run', STOCK_DROID_RUN],
    ['the model selection', STOCK_MODEL_SELECTION],
    ['the Task launch', STOCK_LAUNCH],
  ])('%s', (_label, excerpt) => {
    expect(timesShipped(excerpt)).toBe(1);
  });
});
