import { describe, expect, test } from 'bun:test';

import { rerenderPatches } from '../rerender-patches.ts';
import { patchNamed, payloadFunction } from './payload.test-support.ts';

interface FooterState {
  sessionId: string;
  timer: { accumulatedTimeMs: number; activeStart: number | null };
  pullRequest: { label: string; changes: { additions: number; deletions: number } } | null;
  scheduledTasks: { status: string; nextRunAt: Date | string | null }[];
}

interface FooterProps {
  state: FooterState;
  chrome: { $ODstatus: string; notice: string | null; hasSelection: () => boolean };
  statusLine: { config: { command: string }; display: { kind: string; text: string } } | null;
  width: number;
}

type Compare = (before: FooterProps, after: FooterProps) => boolean;

interface Memoed {
  compare: Compare | undefined;
}

interface Footer {
  wge: Memoed;
  q71: Memoed;
  USe: Memoed;
}

function memo(_render: () => string, compare?: Compare): Memoed {
  return { compare };
}

const FOOTER = payloadFunction<[object, typeof memo], Footer>(
  ['sG', 'Qc'],
  `let wge=()=>"footer",q71=()=>"tasks",USe=()=>"migration";${patchNamed(rerenderPatches, 'footer-memo').replace}return{wge,q71,USe}`,
)({}, memo);

function same(before: FooterProps, after: FooterProps): boolean {
  if (FOOTER.wge.compare === undefined) {
    throw new Error('the footer has no compare function');
  }
  return FOOTER.wge.compare(before, after);
}

function hasSelection(): boolean {
  return false;
}

function propsOf(state: Partial<FooterState> = {}): FooterProps {
  return {
    state: {
      sessionId: 'session',
      timer: { accumulatedTimeMs: 5, activeStart: null },
      pullRequest: { label: '#7', changes: { additions: 1, deletions: 2 } },
      scheduledTasks: [{ status: 'active', nextRunAt: 'soon' }],
      ...state,
    },
    chrome: { $ODstatus: 'idle', notice: null, hasSelection },
    statusLine: { config: { command: 'echo' }, display: { kind: 'text', text: 'main' } },
    width: 120,
  };
}

function nextRunAt(time: number): FooterProps {
  return propsOf({ scheduledTasks: [{ status: 'active', nextRunAt: new Date(time) }] });
}

describe('footer-memo', () => {
  test('the footer state stock builds afresh on every render is equal while its values are', () => {
    expect(same(propsOf(), propsOf())).toBe(true);
  });

  test.each<[string, Partial<FooterState>]>([
    ['the turn timer starting', { timer: { accumulatedTimeMs: 5, activeStart: 9 } }],
    [
      'one more added line',
      { pullRequest: { label: '#7', changes: { additions: 2, deletions: 2 } } },
    ],
    ['the pull request going away', { pullRequest: null }],
    ['a scheduled task ending', { scheduledTasks: [] }],
    ['a scheduled task moving', { scheduledTasks: [{ status: 'active', nextRunAt: 'later' }] }],
  ])('%s is different', (_name, state) => {
    expect(same(propsOf(), propsOf(state))).toBe(false);
    expect(same(propsOf(state), propsOf())).toBe(false);
  });

  test('a changed status, notice, width or status line text is different', () => {
    const before = propsOf();
    const { chrome } = before;
    expect(same(before, { ...before, chrome: { ...chrome, $ODstatus: 'streaming' } })).toBe(false);
    expect(same(before, { ...before, chrome: { ...chrome, notice: 'copied' } })).toBe(false);
    expect(same(before, { ...before, width: 100 })).toBe(false);
    expect(same(before, { ...before, statusLine: null })).toBe(false);
  });

  test('a fresh function is different', () => {
    const before = propsOf();
    const chrome = { ...before.chrome, hasSelection: () => true };
    expect(same(before, { ...before, chrome })).toBe(false);
  });

  test('two dates are different, as their value is not in their keys', () => {
    expect(same(nextRunAt(1), nextRunAt(2))).toBe(false);
  });
});

interface Settings {
  tokenUsage: boolean;
  nerdFont: boolean;
}

const settingsKey = payloadFunction<
  [
    () => { getShowTokenUsageIndicator: () => boolean; getNerdFont: () => boolean },
    () => boolean,
    null,
  ],
  { $ODsettings: string }
>(
  ['f', 'un', 'qYe'],
  `return{${patchNamed(rerenderPatches, 'footer-memo-key').replace.replace('}', '')}}`,
);

function keyFor({ tokenUsage, nerdFont }: Settings): string {
  const reader = () => ({
    getShowTokenUsageIndicator: () => tokenUsage,
    getNerdFont: () => nerdFont,
  });
  return settingsKey(reader, hasSelection, null).$ODsettings;
}

describe('footer-memo-key', () => {
  test('the key follows both settings the footer reads outside its props', () => {
    const keys = [true, false].flatMap((tokenUsage) =>
      [true, false].map((nerdFont) => keyFor({ tokenUsage, nerdFont })),
    );
    expect(new Set(keys).size).toBe(4);
  });
});
