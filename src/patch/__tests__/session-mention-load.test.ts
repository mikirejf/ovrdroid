import { describe, expect, test } from 'bun:test';

import { SCAN_BATCH } from '../session-mention-patches.ts';
import type { Driver, FirstMessages, Session } from './session-mention-harness.test-support.ts';
import { sessionDriver, stock } from './session-mention-harness.test-support.ts';
import { session } from './session-mention-transcript.test-support.ts';

const SESSIONS = [session('aaaa1111', 'Fix herdr lag', 5), session('bbbb2222', 'Plan the week', 9)];

function driver(): Driver {
  if (stock === undefined) {
    throw new Error('no stock Droid to read');
  }
  return sessionDriver(stock);
}

function sessionRows(state: Driver['suggestions']): number {
  return state.items.filter((item) => item.$ODsession !== undefined).length;
}

describe.skipIf(stock === undefined)('a session load that finishes late', () => {
  test('opens the list when the input still asks for it', async () => {
    const input = driver();
    await input.update('#', 1);
    expect(input.suggestions.shown).toBe(false);
    await input.finishLoad(SESSIONS);
    expect(input.suggestions.shown).toBe(true);
    expect(sessionRows(input.suggestions)).toBe(2);
  });

  test('stays closed once the file picker took over, before its debounce fires', async () => {
    const input = driver();
    await input.update('#', 1);
    await input.update('# @src', 6);
    await input.finishLoad(SESSIONS);
    expect(sessionRows(input.suggestions)).toBe(0);
  });
});

function shownIds(input: Driver): (string | undefined)[] {
  return input.suggestions.items.map((item) => item.$ODsession);
}

function withFirst(first: FirstMessages): Driver {
  if (stock === undefined) {
    throw new Error('no stock Droid to read');
  }
  return sessionDriver(stock, first);
}

function many(count: number): Session[] {
  return Array.from({ length: count }, (_, index) => session(`s${index}`, `Chat ${index}`, index));
}

describe.skipIf(stock === undefined)(
  'first messages are read in the background after the load',
  () => {
    test('a query that only a first message answers opens the list once it is read', async () => {
      const input = withFirst({ aaaa1111: 'the vpisem field is empty' });
      await input.update('#vpisem', 7);
      await input.finishLoad(SESSIONS);
      expect(input.suggestions.shown).toBe(false);
      input.runAllBatches();
      expect(input.suggestions.shown).toBe(true);
      expect(shownIds(input)).toEqual(['aaaa1111']);
    });

    test('title matches show at once and first-message matches follow below them', async () => {
      const input = withFirst({ aaaa1111: 'plan to fix herdr' });
      await input.update('#plan', 5);
      await input.finishLoad(SESSIONS);
      expect(shownIds(input)).toEqual(['bbbb2222']);
      input.runAllBatches();
      expect(shownIds(input)).toEqual(['bbbb2222', 'aaaa1111']);
    });

    test('reads the pool in batches of the scan size, one batch per timer', async () => {
      const input = withFirst({});
      await input.update('#zzz', 4);
      await input.finishLoad(many(120));
      expect(input.transcriptsRead).toHaveLength(0);
      input.runBatch();
      expect(input.transcriptsRead).toHaveLength(SCAN_BATCH);
      input.runBatch();
      expect(input.transcriptsRead).toHaveLength(2 * SCAN_BATCH);
      input.runAllBatches();
      expect(input.transcriptsRead).toHaveLength(120);
      expect(input.background.pending()).toBe(0);
    });

    test('a refresh keeps the selected row', async () => {
      const input = withFirst({ s60: 'herdr here', s100: 'herdr there' });
      await input.update('#herdr', 6);
      await input.finishLoad(many(120));
      input.runBatch();
      expect(shownIds(input)).toEqual([]);
      input.runBatch();
      input.runBatch();
      input.runBatch();
      input.runBatch();
      input.runBatch();
      input.runBatch();
      expect(shownIds(input)).toEqual(['s60']);
      input.runAllBatches();
      expect(shownIds(input)).toEqual(['s60', 's100']);
      expect(input.selected()).toBe(0);
    });

    test('the read stops when the input unmounts', async () => {
      const input = withFirst({ s100: 'needle' });
      await input.update('#needle', 7);
      await input.finishLoad(many(120));
      input.runBatch();
      expect(input.transcriptsRead).toHaveLength(SCAN_BATCH);
      input.unmount();
      input.runAllBatches();
      expect(input.transcriptsRead).toHaveLength(SCAN_BATCH);
      expect(input.suggestions.shown).toBe(false);
    });

    test('a refresh follows the query as it is now, not the one that started the read', async () => {
      const input = withFirst({ aaaa1111: 'vpisem', bbbb2222: 'zellij' });
      await input.update('#vpisem', 7);
      await input.finishLoad(SESSIONS);
      await input.update('#zellij', 7);
      expect(shownIds(input)).toEqual([]);
      input.runAllBatches();
      expect(shownIds(input)).toEqual(['bbbb2222']);
    });
  },
);

describe.skipIf(stock === undefined)(
  'the stock session list is read once while Droid is idle',
  () => {
    test('when the timer fires it reads the list for the working directory', () => {
      const input = driver();
      input.warmup.timers[0]?.run();
      expect(input.warmup.loaded).toEqual(['/work']);
    });
  },
);
