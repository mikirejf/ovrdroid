import { afterEach, describe, expect, test } from 'bun:test';

import type {
  ScopeKey,
  Driver,
  FirstMessages,
  Session,
} from './session-mention-harness.test-support.ts';
import { picker, sessionDriver, stock } from './session-mention-harness.test-support.ts';
import { session } from './session-mention-transcript.test-support.ts';

function withFirst(first: FirstMessages): Driver {
  if (stock === undefined) {
    throw new Error('no stock Droid to read');
  }
  return sessionDriver(stock, first);
}

function shownIds(input: Driver): (string | undefined)[] {
  return input.suggestions.items.map((item) => item.$ODsession);
}

const OTHER: Session[] = [session('oooo1111', 'Other', 5)];
const NEEDLE: FirstMessages = { oooo1111: 'a needle in the first message' };
async function zeroMatch(): Promise<Driver> {
  const input = withFirst(NEEDLE);
  await input.update('#needle', 7);
  await input.finishLoad(OTHER);
  expect(input.suggestions.shown).toBe(false);
  return input;
}

const POOL = [session('s0', 'Other', 1), session('s1', 'Needle title', 2)];
const FIRST: FirstMessages = { s0: 'zellij here', s1: 'zellij there' };

async function reordered(): Promise<Driver> {
  const input = withFirst(FIRST);
  await input.update('#needle', 7);
  await input.finishLoad(POOL);
  expect(shownIds(input)).toEqual(['s1']);
  input.view();
  await input.update('#zellij', 7);
  expect(shownIds(input)).toEqual(['s1']);
  return input;
}

function chats(count: number): Session[] {
  return Array.from({ length: count }, (_, index) => session(`s${index}`, `Chat ${index}`, index));
}

describe.skipIf(stock === undefined)('Enter and Tab select the right kind of suggestion', () => {
  const quoted = '@"src"';

  test('a session suggestion restores Enter after a closed file tag', async () => {
    const input = withFirst({});
    await input.update(quoted, quoted.length - 1);
    await input.runFileDebounce();
    expect(input.pressEnter()).toBeUndefined();
    await input.update('#', 1);
    await input.finishLoad(chats(2));
    expect(input.pressEnter()).toBe('#session-s0 ');
  });
});

describe.skipIf(stock === undefined)('stock Esc on the session list', () => {
  test('stops later refreshes from opening a list that had no rows', async () => {
    const input = await zeroMatch();
    input.pressEscape();
    input.runAllBatches();
    expect(input.suggestions.shown).toBe(false);
    expect(shownIds(input)).toEqual([]);
  });

  test('in bash mode it leaves bash mode and stops later refreshes too', async () => {
    const input = await zeroMatch();
    input.bash.active = true;
    input.pressEscape();
    expect(input.bash.active).toBe(false);
    input.runAllBatches();
    expect(input.suggestions.shown).toBe(false);
    expect(shownIds(input)).toEqual([]);
  });

  test('outside bash mode the stock Esc handler runs once', async () => {
    const input = await zeroMatch();
    input.pressEscape();
    expect(input.stockEscapes).toEqual(['escape']);
    expect(input.bash.active).toBe(false);
  });
});

describe.skipIf(stock === undefined)('a refresh never moves the rows already shown', () => {
  test('several new matches go below in newest-first order', async () => {
    const input = withFirst({ ...FIRST, s2: 'zellij old', s3: 'zellij older' });
    await input.update('#needle', 7);
    await input.finishLoad([...POOL, session('s2', 'Other', 3), session('s3', 'Other', 4)]);
    input.view();
    await input.update('#zellij', 7);
    expect(shownIds(input)).toEqual(['s1']);
    input.runBatch();
    expect(shownIds(input)).toEqual(['s1', 's0', 's2', 's3']);
  });

  test('Enter before the next render inserts the session that was highlighted', async () => {
    const input = await reordered();
    input.runBatchUnrendered();
    expect(shownIds(input)).toEqual(['s1', 's0']);
    expect(input.pressEnter()).toBe('#session-s1 ');
  });
});

async function opened(): Promise<Driver> {
  const input = withFirst({});
  await input.update('#', 1);
  await input.finishLoad(chats(3));
  expect(input.suggestions.shown).toBe(true);
  return input;
}

describe.skipIf(stock === undefined)('Left and Right in the session list', () => {
  afterEach(() => {
    picker.$ODwide = false;
  });

  test('Right shows every repo and Left goes back to this repo', async () => {
    const input = await opened();
    expect(input.pressScope('right')).toBe(true);
    expect(picker.$ODwide).toBe(true);
    expect(input.pressScope('left')).toBe(true);
    expect(picker.$ODwide).toBe(false);
  });

  test('the list starts with this repo only, and showing every repo adds the others', async () => {
    const input = withFirst({});
    await input.update('#', 1);
    await input.finishLoad([
      session('here', 'Here', 2),
      { ...session('away', 'Away', 1), cwd: '/elsewhere' },
    ]);
    expect(shownIds(input)).toEqual(['here']);
    picker.$ODwide = true;
    input.redraw();
    expect(shownIds(input)).toEqual(['here', 'away']);
    picker.$ODwide = false;
    input.redraw();
    expect(shownIds(input)).toEqual(['here']);
  });

  test.each<ScopeKey>(['shift-right', 'ctrl-left'])('%s is left to the text box', async (key) => {
    const input = await opened();
    expect(input.pressScope(key)).toBe(false);
    expect(picker.$ODwide).toBe(false);
  });
});
