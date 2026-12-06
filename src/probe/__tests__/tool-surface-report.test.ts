import { describe, expect, test } from 'bun:test';

import type { BodyRow } from '../bodies.ts';
import { readToolSurface } from '../tool-surface-report.ts';

function row(tools: readonly string[], assistantMessageId = 'a'): BodyRow {
  return {
    t: 0,
    sessionId: 's',
    assistantMessageId,
    route: 'anthropic',
    body: { tools: tools.map((name) => ({ name })) },
  };
}

function chatRow(tools: readonly string[]): BodyRow {
  return {
    ...row([]),
    route: 'openai_chat',
    body: { tools: tools.map((name) => ({ type: 'function', function: { name } })) },
  };
}

describe('readToolSurface', () => {
  test('reads the tool list of the last request', () => {
    const surface = readToolSurface([row(['Script']), row(['Script', 'TodoWrite'])], 'TodoWrite');
    expect(surface?.names).toEqual(['Script', 'TodoWrite']);
    expect(surface?.scriptOnly).toBe(true);
    expect(surface?.direct).toBe(true);
  });

  test('skips a one-shot side request, such as the session title, that lands after the turn', () => {
    const surface = readToolSurface(
      [row(['Script', 'TodoWrite']), row([], 'oneshot-assistant-1793180297120')],
      'TodoWrite',
    );
    expect(surface?.names).toEqual(['Script', 'TodoWrite']);
  });

  test('has no reading while only a one-shot side request was recorded', () => {
    expect(readToolSurface([row([], 'oneshot-assistant-1')], 'TodoWrite')).toBeUndefined();
  });
});

describe('readToolSurface on an openai_chat body', () => {
  test('reads the names from tools[].function.name', () => {
    const surface = readToolSurface([chatRow(['Script', 'TodoWrite'])], 'TodoWrite');
    expect(surface?.names).toEqual(['Script', 'TodoWrite']);
    expect(surface?.scriptOnly).toBe(true);
    expect(surface?.direct).toBe(true);
  });

  test('says a tool is not direct when only Script carries it', () => {
    expect(readToolSurface([chatRow(['Script', 'WaitForScript'])], 'Read')?.direct).toBe(false);
  });
});
