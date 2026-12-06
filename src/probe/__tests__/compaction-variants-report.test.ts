import { describe, expect, test } from 'bun:test';

import type { Usage } from '../anthropic.ts';
import type { Arm } from '../compaction-replay-plan.ts';
import type { SavedReply } from '../compaction-saved.ts';
import { variantsReport } from '../compaction-variants-report.ts';
import type { ModelPrice } from '../prices.ts';
import { REFUSAL, SUMMARY } from './compaction-replay-harness.test-support.ts';

const DOLLAR_PER_TOKEN = 1_000_000;

const PRICE: ModelPrice = {
  droidId: 'model-x',
  provider: 'anthropic',
  modelId: 'model-x',
  input: DOLLAR_PER_TOKEN,
  output: 2 * DOLLAR_PER_TOKEN,
  cacheRead: DOLLAR_PER_TOKEN / 10,
  cacheWrite5m: DOLLAR_PER_TOKEN,
  cacheWrite1h: 2 * DOLLAR_PER_TOKEN,
};

const OWN_LAYOUT = `# Summary of the conversation\n\n${'The session read many files. '.repeat(20)}`;

type Kind = 'summary' | 'refusal' | 'tool' | 'own-layout' | 'error';

interface Spec {
  arm?: Arm;
  row?: number;
  run?: number;
  kind?: Kind;
  warm?: boolean;
  usage?: Partial<Usage>;
}

const CONTENT: Record<Kind, unknown[]> = {
  summary: [{ type: 'text', text: SUMMARY }],
  refusal: [{ type: 'text', text: REFUSAL }],
  tool: [
    { type: 'text', text: 'Next.' },
    { type: 'tool_use', name: 'Read', input: {} },
  ],
  'own-layout': [{ type: 'text', text: OWN_LAYOUT }],
  error: [],
};

function reply({
  arm = 'reuse',
  row = 1,
  run = 1,
  kind = 'summary',
  warm = false,
  usage,
}: Spec = {}) {
  const failed = kind === 'error';
  const saved: SavedReply = {
    row,
    arm,
    run,
    warm,
    model: 'model-x',
    latencyMs: 10,
    content: CONTENT[kind],
    stopReason: failed ? '' : 'end_turn',
    usage: failed
      ? undefined
      : {
          inputTokens: 10,
          cacheRead: 90,
          cacheWrite: 0,
          write5m: 0,
          write1h: 0,
          outputTokens: 5,
          ...usage,
        },
    error: failed ? '529 Overloaded' : undefined,
  };
  return saved;
}

function cells(line: string | undefined): string[] {
  return (line ?? '').trim().split(/\s{2,}/u);
}

function rowFor(lines: string[], arm: string, from = 0): string[] {
  const start = lines.indexOf('all rows') + from;
  return cells(lines.slice(start).find((line) => line.startsWith(arm)));
}

describe('variantsReport counts outcomes per arm', () => {
  const replies = [
    reply({ run: 1 }),
    reply({ run: 2, kind: 'refusal' }),
    reply({ run: 3, kind: 'tool' }),
    reply({ run: 4, kind: 'own-layout' }),
    reply({ run: 5, kind: 'error' }),
    reply({ run: 0, warm: true, kind: 'refusal' }),
  ];
  const lines = variantsReport(replies, PRICE);

  test('the refusal rate counts answered requests only, with a Wilson interval', () => {
    expect(rowFor(lines, 'reuse')[8]).toBe('15-85%');
  });
});

describe('variantsReport prices what was sent', () => {
  test('a compaction costs the arm request plus one stock request when the reply is not a summary', () => {
    const usage = { inputTokens: 1, cacheRead: 0, cacheWrite: 0, outputTokens: 0 };
    const lines = variantsReport(
      [
        reply({ arm: 'reuse', run: 1, usage }),
        reply({ arm: 'reuse', run: 2, kind: 'refusal', usage }),
        reply({ arm: 'stock', run: 1, usage: { ...usage, inputTokens: 10 } }),
      ],
      PRICE,
    );
    expect(rowFor(lines, 'reuse').slice(12)).toEqual(['$1.00000', '$6.00000']);
    expect(rowFor(lines, 'stock').slice(12)).toEqual(['$10.00000', '$10.00000']);
  });
});
