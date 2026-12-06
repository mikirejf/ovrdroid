import { describe, expect, test } from 'bun:test';

import { fieldsOf } from '../fields.ts';
import type { CustomModel, ModelPrice } from '../prices.ts';
import {
  costOf,
  customModelsIn,
  formatPrices,
  modelsDevIdFor,
  parseCatalog,
  resolvePrices,
} from '../prices.ts';

const RAW_CATALOG = {
  anthropic: {
    id: 'anthropic',
    name: 'Anthropic',
    models: {
      'claude-opus-5': {
        id: 'claude-opus-5',
        name: 'Claude Opus 5',
        cost: { input: 5, output: 25, cache_read: 0.5, cache_write: 6.25 },
      },
      'claude-haiku-4-5-20251001': {
        id: 'claude-haiku-4-5-20251001',
        name: 'Claude Haiku 4.5',
        cost: { input: 1, output: 5, cache_read: 0.1, cache_write: 1.25 },
      },
      'shared-model': {
        id: 'shared-model',
        cost: { input: 2, output: 8, cache_read: 0.2, cache_write: 2.5 },
      },
      'no-price-model': { id: 'no-price-model' },
    },
  },
  openai: {
    id: 'openai',
    name: 'OpenAI',
    models: {
      'gpt-5.6-sol': {
        id: 'gpt-5.6-sol',
        name: 'GPT 5.6 Sol',
        cost: { input: 4, output: 20, cache_read: 0.4, cache_write: 5 },
      },
      'shared-model': {
        id: 'shared-model',
        cost: { input: 3, output: 9, cache_read: 0.3, cache_write: 3.75 },
      },
    },
  },
  openrouter: {
    id: 'openrouter',
    name: 'OpenRouter',
    models: {
      'MiniMax-M3': {
        id: 'MiniMax-M3',
        cost: { input: 0.3, output: 1.2, cache_read: 0.03, cache_write: 0.375 },
      },
      'shared-model': { id: 'shared-model', cost: { input: 4, output: 12 } },
    },
  },
  zebra: {
    id: 'zebra',
    name: 'Zebra',
    models: {
      'zebra-only': { id: 'zebra-only', cost: { input: 9, output: 18, cache_read: 0.9 } },
    },
  },
};

const CATALOG = parseCatalog(RAW_CATALOG);

const CUSTOM_MODELS: readonly CustomModel[] = [
  { id: 'custom:droidproxy:opus-5', model: 'claude-opus-5', provider: 'anthropic' },
  { id: 'custom:droidproxy:gpt-5.6-sol', model: 'gpt-5.6-sol', provider: 'openai' },
  {
    id: 'custom:[OpenRouter]-MiniMax-M3-0',
    model: 'MiniMax-M3',
    provider: 'generic-chat-completion-api',
  },
  { id: 'custom:declared:shared', model: 'shared-model', provider: 'openai' },
];

const NO_CUSTOM_MODELS: readonly CustomModel[] = [];

describe('the catalog keeps only the models whose price it actually knows', () => {
  test('every provider is kept, priced models under it', () => {
    expect(CATALOG.get('anthropic')?.get('claude-opus-5')).toEqual({
      input: 5,
      output: 25,
      cacheRead: 0.5,
      cacheWrite: 6.25,
    });
  });

  test('a model with no cost block is dropped rather than priced at zero', () => {
    expect(CATALOG.get('anthropic')?.has('no-price-model')).toBe(false);
  });
});

describe('settings give up only the three fields a price lookup needs', () => {
  test('id, model and provider are read and nothing else is carried', () => {
    expect(
      customModelsIn(
        fieldsOf({
          customModels: [
            {
              id: 'custom:droidproxy:opus-5',
              model: 'claude-opus-5',
              provider: 'anthropic',
              apiKey: 'sk-secret',
              baseUrl: 'https://example.invalid',
            },
          ],
        }),
      ),
    ).toEqual([{ id: 'custom:droidproxy:opus-5', model: 'claude-opus-5', provider: 'anthropic' }]);
  });

  test('an entry with no id or no model is skipped', () => {
    expect(
      customModelsIn(fieldsOf({ customModels: [{ id: 'only-id' }, { model: 'only-model' }] })),
    ).toEqual([]);
  });
});

describe('a droid id maps to a models.dev id by three rules in order', () => {
  test('a declared custom model wins, its model field is the id', () => {
    expect(modelsDevIdFor('custom:droidproxy:opus-5', CUSTOM_MODELS)).toEqual({
      modelId: 'claude-opus-5',
      hint: 'anthropic',
    });
  });

  test('an undeclared droidproxy name becomes a claude id under anthropic', () => {
    expect(modelsDevIdFor('custom:droidproxy:opus-4-8', NO_CUSTOM_MODELS)).toEqual({
      modelId: 'claude-opus-4-8',
      hint: 'anthropic',
    });
  });
});

describe('a mapped id finds its provider by preference', () => {
  test('the hint is tried before anything else', () => {
    const { priced } = resolvePrices(CATALOG, ['custom:declared:shared'], CUSTOM_MODELS);
    expect(priced[0]).toMatchObject({ provider: 'openai', modelId: 'shared-model', input: 3 });
  });

  test('with no hint anthropic comes first, then openai, then openrouter', () => {
    const { priced } = resolvePrices(CATALOG, ['shared-model'], NO_CUSTOM_MODELS);
    expect(priced[0]).toMatchObject({ provider: 'anthropic', input: 2 });
  });
});

describe('the 1 hour cache write price is derived for anthropic only', () => {
  test('anthropic gets twice its input price', () => {
    const { priced } = resolvePrices(CATALOG, ['custom:droidproxy:opus-5'], CUSTOM_MODELS);
    expect(priced[0]).toEqual({
      droidId: 'custom:droidproxy:opus-5',
      provider: 'anthropic',
      modelId: 'claude-opus-5',
      input: 5,
      output: 25,
      cacheRead: 0.5,
      cacheWrite5m: 6.25,
      cacheWrite1h: 10,
    });
  });

  test('a non-anthropic provider has no 1 hour price at all', () => {
    const { priced } = resolvePrices(CATALOG, ['custom:droidproxy:gpt-5.6-sol'], CUSTOM_MODELS);
    expect(priced[0]?.cacheWrite1h).toBeUndefined();
  });
});

describe('costOf turns tokens into dollars at per-million prices', () => {
  const opus: ModelPrice = {
    droidId: 'custom:droidproxy:opus-5',
    provider: 'anthropic',
    modelId: 'claude-opus-5',
    input: 5,
    output: 25,
    cacheRead: 0.5,
    cacheWrite5m: 6.25,
    cacheWrite1h: 10,
  };

  const sol: ModelPrice = {
    droidId: 'custom:droidproxy:gpt-5.6-sol',
    provider: 'openai',
    modelId: 'gpt-5.6-sol',
    input: 4,
    output: 20,
    cacheRead: 0.4,
    cacheWrite5m: 5,
  };

  test('each bucket is priced with its own rate and summed', () => {
    expect(
      costOf(opus, {
        inputTokens: 1_000_000,
        outputTokens: 1_000_000,
        cacheReadTokens: 1_000_000,
        cacheWrite5mTokens: 1_000_000,
        cacheWrite1hTokens: 1_000_000,
      }),
    ).toBeCloseTo(46.75, 10);
  });

  test('1 hour tokens against a model with no 1 hour price throw instead of guessing', () => {
    expect(() =>
      costOf(sol, {
        inputTokens: 10,
        outputTokens: 10,
        cacheReadTokens: 0,
        cacheWrite5mTokens: 0,
        cacheWrite1hTokens: 1,
      }),
    ).toThrow('custom:droidproxy:gpt-5.6-sol has no 1 hour cache write price');
  });
});

describe('the table shows the prices and the multiples the TTL maths uses', () => {
  const { priced } = resolvePrices(
    CATALOG,
    ['custom:droidproxy:opus-5', 'custom:droidproxy:gpt-5.6-sol'],
    CUSTOM_MODELS,
  );
  const report = formatPrices(priced);

  test('the multiples of input are spelled out per model', () => {
    expect(report).toContain('custom:droidproxy:opus-5: read 0.1x, write5m 1.25x, write1h 2x');
  });

  test('a model with no 1 hour price says so in its multiples', () => {
    expect(report).toContain('custom:droidproxy:gpt-5.6-sol: read 0.1x, write5m 1.25x, write1h -');
  });
});
