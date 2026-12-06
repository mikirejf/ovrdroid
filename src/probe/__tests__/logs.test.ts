import { describe, expect, test } from 'bun:test';

import { parseLog, parseLogLine } from '../logs.ts';

const USAGE_LINE =
  '[2026-09-17T22:02:49.597Z] INFO: [Agent] Streaming result | Context: {"count":4,"inputTokens":4,"cacheReadInputTokens":15699,"totalInputTokens":15703,"reasoningTokens":0,"outputTokens":218,"reason":"tool-calls","hasReasoningContent":false,"type":"message_delta","streamTerminalToEndMs":39,"cachedTokensWritten":127572,"attempt":1,"tags":{"clientType":"cli","version":"0.221.0","sessionId":"16925e03-5cfe-41e2-996c-6e75e5c271c5","callingSessionIdPresent":"false","modelId":"custom:droidproxy:fable-5-1","isByok":"true"}}';

const SUBAGENT_LINE =
  '[2026-09-17T22:03:10.000Z] INFO: [Agent] Streaming result | Context: {"inputTokens":10,"cacheReadInputTokens":20,"totalInputTokens":30,"reasoningTokens":5,"outputTokens":40,"reason":"stop","cachedTokensWritten":0,"attempt":2,"tags":{"version":"0.221.0","sessionId":"other-session","callingSessionIdPresent":"true","modelId":"claude-opus-5"}}';

const BUST_LINE =
  '[2026-09-17T22:06:04.777Z] WARN: [Prompt-Caching] Outgoing request is not append-only; prompt cache may be broken | Context: {"sessionId":"c3e62523-cb71-49ae-91cb-7d891796314d","assistantMessageId":"093c1760-7e14-4b85-a3f1-aeb0ae0104d5","modelId":"claude-opus-5","name":"prompt_cache_miss_detected","type":"llm_prompt_cache","value":{"previousModelId":"claude-opus-5","providerPath":"anthropic","reason":"prefix_mismatch","previousSegmentCount":33,"currentSegmentCount":48,"firstMismatchIndex":18,"previousSegmentLabel":"anthropic.messages.0.user.metadata","currentSegmentLabel":"anthropic.tools.11","mismatchRegion":"messages","mismatchKind":"segment_changed","isStablePrefixMismatch":true},"tags":{"clientType":"cli"}}';

const OTHER_INFO_LINE =
  '[2026-09-17T22:02:49.000Z] INFO: [Agent] Something else entirely | Context: {"inputTokens":9}';

const BROKEN_USAGE_LINE =
  '[2026-09-17T22:02:49.000Z] INFO: [Agent] Streaming result | Context: {"inputTokens":4,';

describe('a usage line carries the per-request token truth', () => {
  test('every token field and tag is read off the context', () => {
    expect(parseLogLine(USAGE_LINE)).toEqual({
      kind: 'usage',
      at: '2026-09-17T22:02:49.597Z',
      sessionId: '16925e03-5cfe-41e2-996c-6e75e5c271c5',
      modelId: 'custom:droidproxy:fable-5-1',
      version: '0.221.0',
      subagent: false,
      attempt: 1,
      reason: 'tool-calls',
      inputTokens: 4,
      cacheReadInputTokens: 15_699,
      totalInputTokens: 15_703,
      reasoningTokens: 0,
      outputTokens: 218,
      cachedTokensWritten: 127_572,
    });
  });
});

describe('a bust line carries where the prefix stopped matching', () => {
  test('the reason, index and both segment labels are read off value', () => {
    expect(parseLogLine(BUST_LINE)).toEqual({
      kind: 'bust',
      at: '2026-09-17T22:06:04.777Z',
      sessionId: 'c3e62523-cb71-49ae-91cb-7d891796314d',
      modelId: 'claude-opus-5',
      previousModelId: 'claude-opus-5',
      providerPath: 'anthropic',
      reason: 'prefix_mismatch',
      firstMismatchIndex: 18,
      previousSegmentLabel: 'anthropic.messages.0.user.metadata',
      currentSegmentLabel: 'anthropic.tools.11',
      mismatchRegion: 'messages',
      mismatchKind: 'segment_changed',
    });
  });
});

describe('parseLog sorts a whole file into the two shapes', () => {
  test('only the matching lines land, in their own arrays', () => {
    const records = parseLog(
      [OTHER_INFO_LINE, USAGE_LINE, BROKEN_USAGE_LINE, BUST_LINE, SUBAGENT_LINE, ''].join('\n'),
    );
    expect(records.usage).toHaveLength(2);
    expect(records.busts).toHaveLength(1);
  });
});
