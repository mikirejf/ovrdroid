import { describe, expect, test } from 'bun:test';

import { rerenderPatches } from '../rerender-patches.ts';
import { patchNamed, payloadFunction } from './payload.test-support.ts';

interface Hint {
  canOpen: boolean;
  attentionCount: number;
}

interface PrState {
  status: string;
  prUrl?: string | undefined;
  additions?: number | undefined;
}

interface PullRequest {
  kind: string;
  state: PrState;
}

interface FooterProps {
  width?: number;
  statusState?: string;
  pullRequest?: PullRequest | null;
  droidsHint?: Hint | undefined;
  onNothing?: () => number;
  ideState?: { file: { name: string } };
  when?: Date;
  list?: number[];
  extra?: number;
  a?: undefined;
  b?: undefined;
}

type Compare = (before: FooterProps, after: FooterProps) => boolean;

interface Memoed {
  render: () => string;
  compare: Compare | undefined;
}

interface Footer {
  wge: Memoed;
  iu1: Memoed;
  q71: Memoed;
  USe: Memoed;
  footKey: (usage: number | null | undefined, ratio?: number | null) => string;
}

interface Settings {
  tokenUsage: boolean;
  nerdFont: boolean;
}

interface SettingsReader {
  getShowTokenUsageIndicator: () => boolean;
  getNerdFont: () => boolean;
}

function memo(render: () => string, compare?: Compare): Memoed {
  return { render, compare };
}

type PercentCall = [number | null, number | null];

function footerWith(settings: Settings, percentCalls: PercentCall[]): Footer {
  const reader = (): SettingsReader => ({
    getShowTokenUsageIndicator: () => settings.tokenUsage,
    getNerdFont: () => settings.nerdFont,
  });
  const percent = (usage: number | null, ratio: number | null): string | null => {
    percentCalls.push([usage, ratio]);
    if (usage !== null && usage > 0) {
      return `${usage}%`;
    }
    return ratio === null ? null : `${ratio * 100}%`;
  };
  return payloadFunction<[object, typeof memo, typeof reader, typeof percent], Footer>(
    ['sG', 'Qc', 'f', 'N81'],
    `let wge=()=>"footer",iu1=()=>"status line",q71=()=>"tasks",USe=()=>"migration";${patchNamed(rerenderPatches, 'footer-memo').replace};return{wge,iu1,q71,USe,footKey:$ODfootKey}`,
  )({}, memo, reader, percent);
}

function compareOf(memoed: Memoed): Compare {
  if (memoed.compare === undefined) {
    throw new Error('the component has no compare function');
  }
  return memoed.compare;
}

const DROIDS: Hint = { canOpen: true, attentionCount: 2 };
const PR: PrState = { status: 'found', prUrl: 'u', additions: 1 };
function NOTHING(): number {
  return 0;
}

function propsOf(extra: FooterProps = {}): FooterProps {
  return {
    width: 120,
    statusState: 'idle',
    pullRequest: { kind: 'branch', state: PR },
    droidsHint: DROIDS,
    onNothing: NOTHING,
    ...extra,
  };
}

describe('footer-memo', () => {
  const footer = footerWith({ tokenUsage: false, nerdFont: false }, []);
  const same = compareOf(footer.wge);

  test('a fresh flat object with the same fields is equal, so the pull request and hint objects do not rerender', () => {
    const after = propsOf({
      pullRequest: { kind: 'branch', state: PR },
      droidsHint: { canOpen: true, attentionCount: 2 },
    });
    expect(same(propsOf(), after)).toBe(true);
  });

  test('a pull request wrapping a fresh copy of the same state is different, so the service must keep its state', () => {
    const after = propsOf({ pullRequest: { kind: 'branch', state: { ...PR } } });
    expect(same(propsOf(), after)).toBe(false);
  });

  test('a changed scalar is different', () => {
    const before = propsOf();
    expect(same(before, { ...before, width: 100 })).toBe(false);
    expect(same(before, { ...before, statusState: 'streaming' })).toBe(false);
  });

  test('a hint that appears or goes away is different', () => {
    const shown = propsOf();
    const hidden = propsOf({ droidsHint: undefined });
    expect(same(shown, hidden)).toBe(false);
    expect(same(hidden, shown)).toBe(false);
  });

  test('a fresh function is different', () => {
    const before = propsOf();
    expect(same(before, { ...before, onNothing: () => 0 })).toBe(false);
  });
});

describe('footer-memo reads what the footer reads outside its props', () => {
  test('the key follows the percentage the footer would show, so a model switch rerenders it', () => {
    const calls: PercentCall[] = [];
    const { footKey } = footerWith({ tokenUsage: true, nerdFont: false }, calls);
    expect(footKey(5000, 0.2)).toBe('5000%|false');
    expect(calls).toEqual([[5000, 0.2]]);
  });

  test('the key follows the nerd font setting and the token usage setting', () => {
    const settings = { tokenUsage: true, nerdFont: false };
    const { footKey } = footerWith(settings, []);
    const before = footKey(100);
    settings.nerdFont = true;
    const withFont = footKey(100);
    settings.tokenUsage = false;
    const withoutUsage = footKey(100);
    expect(new Set([before, withFont, withoutUsage]).size).toBe(3);
  });
});
