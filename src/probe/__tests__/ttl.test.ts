import { describe, expect, test } from 'bun:test';

import type { MessagesRequest, SystemBlock } from '../anthropic.ts';
import { parseUsage } from '../anthropic.ts';
import type { SendStep } from '../ttl.ts';
import { buildRequest, maxTokensFor } from '../ttl.ts';
import { send } from './usage.test-support.ts';

const REAL_USAGE = {
  input_tokens: 2,
  cache_read_input_tokens: 0,
  cache_creation_input_tokens: 27_136,
  cache_creation: { ephemeral_5m_input_tokens: 0, ephemeral_1h_input_tokens: 27_136 },
  output_tokens: 4,
};

const NO_SPLIT_USAGE = {
  input_tokens: 2,
  cache_read_input_tokens: 27_136,
  cache_creation_input_tokens: 0,
  output_tokens: 4,
};

function requestFor(step: SendStep, promptTokens = 2000, runId = 'r1'): MessagesRequest {
  return buildRequest({ model: 'm', promptTokens, step, maxTokens: maxTokensFor(step), runId });
}

function blocksFor(step: SendStep, promptTokens = 2000, runId = 'r1'): SystemBlock[] {
  return requestFor(step, promptTokens, runId).system;
}

function textAt(blocks: readonly SystemBlock[], index: number): string {
  return blocks[index]?.text ?? '';
}

describe('parseUsage reads the Anthropic usage object', () => {
  test('a 1h write comes back with the whole split', () => {
    expect(parseUsage(REAL_USAGE)).toEqual({
      inputTokens: 2,
      cacheRead: 0,
      cacheWrite: 27_136,
      write5m: 0,
      write1h: 27_136,
      outputTokens: 4,
    });
  });

  test('a usage object with no cache_creation split reads as zeros', () => {
    expect(parseUsage(NO_SPLIT_USAGE)).toEqual({
      inputTokens: 2,
      cacheRead: 27_136,
      cacheWrite: 0,
      write5m: 0,
      write1h: 0,
      outputTokens: 4,
    });
  });
});

describe('buildRequest places cache_control where the schedule needs it', () => {
  test('a mixed send puts the 1h head before the 5m tail', () => {
    const blocks = blocksFor(send('mixed'));
    expect(blocks).toHaveLength(2);
    expect(blocks[0]?.cache_control).toEqual({ type: 'ephemeral', ttl: '1h' });
    expect(blocks[1]?.cache_control).toEqual({ type: 'ephemeral' });
    expect(textAt(blocks, 0).length).toBeGreaterThan(textAt(blocks, 1).length);
  });

  test('the mixed blocks rejoin into exactly the plain prompt', () => {
    const mixed = blocksFor(send('mixed'));
    expect(`${textAt(mixed, 0)}${textAt(mixed, 1)}`).toBe(textAt(blocksFor(send('5m')), 0));
  });

  test('a lead block goes in front uncached, so the cached prefix is unchanged', () => {
    const step = send('5m');
    const lead = buildRequest({
      model: 'm',
      promptTokens: 2000,
      step,
      maxTokens: maxTokensFor(step),
      runId: 'r1',
      leadText: 'You are Claude Code.',
    }).system;
    expect(lead).toHaveLength(2);
    expect(lead[0]?.cache_control).toBeUndefined();
    expect(textAt(lead, 0)).toBe('You are Claude Code.');
    expect(textAt(lead, 1)).toBe(textAt(blocksFor(step), 0));
  });

  test('every run gets its own prefix, so an earlier run cannot warm it', () => {
    expect(textAt(blocksFor(send('5m'), 2000, 'a'), 0)).not.toBe(
      textAt(blocksFor(send('5m'), 2000, 'b'), 0),
    );
    expect(textAt(blocksFor(send('split'), 2000, 'a'), 0)).not.toBe(
      textAt(blocksFor(send('split'), 2000, 'b'), 0),
    );
  });

  test('an unrelated send has a different prefix of the same size and its own cache_control', () => {
    const main = blocksFor(send('5m'));
    const other = blocksFor(send('5m', false, true));
    expect(other).toHaveLength(1);
    expect(other[0]?.cache_control).toEqual({ type: 'ephemeral' });
    expect(textAt(other, 0)).toHaveLength(textAt(main, 0).length);
    expect(textAt(other, 0).slice(0, 200)).not.toBe(textAt(main, 0).slice(0, 200));
  });

  test('a split send caches a quarter head and the rest as a tail, both 5m', () => {
    const blocks = blocksFor(send('split'));
    expect(blocks).toHaveLength(2);
    expect(blocks[0]?.cache_control).toEqual({ type: 'ephemeral' });
    expect(blocks[1]?.cache_control).toEqual({ type: 'ephemeral' });
    expect(textAt(blocks, 0).length * 3).toBeLessThanOrEqual(textAt(blocks, 1).length + 3);
    expect(`${textAt(blocks, 0)}${textAt(blocks, 1)}`).toBe(textAt(blocksFor(send('5m')), 0));
  });

  test('the other split send keeps the head and swaps the tail for one of the same size', () => {
    const main = blocksFor(send('split'));
    const other = blocksFor(send('split', false, true));
    expect(textAt(other, 0)).toBe(textAt(main, 0));
    expect(textAt(other, 1)).not.toBe(textAt(main, 1));
    expect(textAt(other, 1)).toHaveLength(textAt(main, 1).length);
    expect(other[1]?.cache_control).toEqual({ type: 'ephemeral' });
  });
});
