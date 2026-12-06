import { describe, expect, test } from 'bun:test';

import type { JoinedBust, QuotaRate } from '../busts.ts';
import { joinBusts, summariseBusts } from '../busts.ts';
import type { BustLine, LogRecords, UsageLine } from '../logs.ts';

const OPUS = 'claude-opus-5';
const FABLE = 'custom:droidproxy:fable-5-1';
const TOOLS_LABEL = 'anthropic.tools.11';

const OPUS_WRITE_TOKENS_PER_PERCENT = 776_667;
const OPUS_RATE: QuotaRate = {
  tokensPerPercent: OPUS_WRITE_TOKENS_PER_PERCENT,
  provenance: 'measured 2026-09-19 on claude-opus-5 over 700 sends',
};

const BEFORE = '2026-09-17T10:00:00.000Z';
const CLOSER_BEFORE = '2026-09-17T10:00:09.000Z';
const AT = '2026-09-17T10:00:10.000Z';
const CLOSER_AFTER = '2026-09-17T10:00:20.000Z';
const LATER_AFTER = '2026-09-17T10:00:30.000Z';

interface Warm {
  read: number;
  written: number;
  sessionId?: string;
  modelId?: string;
}

function usageOf(at: string, warm: Warm): UsageLine {
  return {
    kind: 'usage',
    at,
    sessionId: warm.sessionId ?? 's1',
    modelId: warm.modelId ?? OPUS,
    version: '0.222.0',
    subagent: false,
    attempt: 1,
    reason: 'tool-calls',
    inputTokens: 4,
    cacheReadInputTokens: warm.read,
    totalInputTokens: warm.read + 4,
    reasoningTokens: 0,
    outputTokens: 10,
    cachedTokensWritten: warm.written,
  };
}

function bustOf(at: string, extra: Partial<BustLine> = {}): BustLine {
  return {
    kind: 'bust',
    at,
    sessionId: 's1',
    modelId: OPUS,
    previousModelId: OPUS,
    providerPath: 'anthropic',
    reason: 'prefix_mismatch',
    firstMismatchIndex: 18,
    previousSegmentLabel: 'anthropic.messages.0.user.metadata',
    currentSegmentLabel: TOOLS_LABEL,
    mismatchRegion: 'messages',
    mismatchKind: 'segment_changed',
    ...extra,
  };
}

function records(usage: readonly UsageLine[], busts: readonly BustLine[]): LogRecords {
  return { usage: [...usage], busts: [...busts] };
}

function onlyJoined(usage: readonly UsageLine[], bust: BustLine): JoinedBust {
  const { joined } = joinBusts(records(usage, [bust]));
  const first = joined.at(0);
  if (first === undefined) {
    throw new Error('expected the bust to join');
  }
  return first;
}

function rewritten(bust: JoinedBust): number {
  return Math.max(0, bust.warmBefore - bust.readAfter);
}

describe('a bust joins to the usage lines that bracket it in its own session', () => {
  test('the nearest line on each side wins, and other sessions are ignored', () => {
    const joined = onlyJoined(
      [
        usageOf(BEFORE, { read: 1000, written: 0 }),
        usageOf(CLOSER_BEFORE, { read: 4000, written: 500 }),
        usageOf('2026-09-17T10:00:09.500Z', { read: 9999, written: 9999, sessionId: 'other' }),
        usageOf('2026-09-17T10:00:10.500Z', { read: 9999, written: 9999, sessionId: 'other' }),
        usageOf(CLOSER_AFTER, { read: 3000, written: 100 }),
        usageOf(LATER_AFTER, { read: 7000, written: 0 }),
      ],
      bustOf(AT),
    );

    expect(joined.warmBefore).toBe(4500);
    expect(joined.readAfter).toBe(3000);
    expect(joined.wroteAfter).toBe(100);
    expect(rewritten(joined)).toBe(1500);
  });

  test('a bust with no usage line before it is unjoinable and adds no numbers', () => {
    const join = joinBusts(
      records([usageOf(CLOSER_AFTER, { read: 3000, written: 100 })], [bustOf(AT)]),
    );
    expect(join.joined).toHaveLength(0);
    expect(join.unjoinable).toBe(1);
    expect(summariseBusts(join.joined, join.unjoinable, OPUS_RATE)).toContain('1 unjoinable');
  });
});

function verdictFor(warm: Warm, readAfter: number): string {
  return onlyJoined(
    [usageOf(BEFORE, warm), usageOf(CLOSER_AFTER, { read: readAfter, written: 0 })],
    bustOf(AT),
  ).verdict;
}

describe('the verdict says what the pair of usage lines can prove', () => {
  test('reading more than was warm is grew, because the pair is not one prefix', () => {
    expect(verdictFor({ read: 1000, written: 0 }, 4000)).toBe('grew');
  });

  test('reading back exactly what was warm is harmless', () => {
    expect(verdictFor({ read: 1000, written: 500 }, 1500)).toBe('harmless');
  });
});

function eventFor(extra: Partial<BustLine>): string {
  return onlyJoined(
    [usageOf(BEFORE, { read: 1000, written: 0 }), usageOf(CLOSER_AFTER, { read: 500, written: 0 })],
    bustOf(AT, extra),
  ).event;
}

describe('the event kind comes only from fields the log really carries', () => {
  test('a label ending in the tools array names the tool list', () => {
    expect(eventFor({ currentSegmentLabel: TOOLS_LABEL })).toBe('tools');
  });

  test('a changed previousModelId wins over a label that also names the tools array', () => {
    expect(eventFor({ previousModelId: FABLE, currentSegmentLabel: TOOLS_LABEL })).toBe('model');
  });
});

function causeAt(at: string): string {
  return onlyJoined(
    [
      usageOf(BEFORE, { read: 1000, written: 0 }),
      usageOf('2026-09-17T10:00:50.000Z', { read: 500, written: 0 }),
    ],
    bustOf(at),
  ).cause;
}

describe('the cause says whether the session had only just started', () => {
  test('a bust 5 seconds after the first request of the session is session-start', () => {
    expect(causeAt('2026-09-17T10:00:05.000Z')).toBe('session-start');
  });

  test('a bust exactly 30 seconds after the first request is mid-session', () => {
    expect(causeAt(LATER_AFTER)).toBe('mid-session');
  });
});
