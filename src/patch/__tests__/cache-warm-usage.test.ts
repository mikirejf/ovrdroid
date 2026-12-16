import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import { usagePatches } from '../usage-patches.ts';
import { patchNamed, payloadFunction } from './payload.test-support.ts';

interface TurnUsage {
  inputTokens: number;
  outputTokens: number;
  cacheCreationTokens: number;
  cacheReadTokens: number;
  thinkingTokens: number;
  odWarm?: boolean;
}

interface UsageLine {
  s: string;
  m: string;
  cr: number;
}

interface Session {
  commitTurnTokenUsage: (
    usage: TurnUsage,
    turn: { sessionId: string; modelId: string; viaFactoryProxy: boolean },
  ) => string;
}

const LOG = patchNamed(usagePatches, 'cache-usage-log').replace;

const TURN = { sessionId: 'parent', modelId: 'claude', viaFactoryProxy: true };

const COUNTED = {
  inputTokens: 3,
  outputTokens: 1,
  cacheCreationTokens: 0,
  cacheReadTokens: 12_562,
  thinkingTokens: 0,
};

function buildSession(): Session {
  return payloadFunction<[], Session>(
    [],
    `return{currentSessionId:"parent",commitTurnTokenUsage(t,q){let{sessionId:s,modelId:m,viaFactoryProxy:o}=q;${LOG};return b?"committed":"other session"}}`,
  )();
}

let logged: UsageLine[] = [];

beforeEach(() => {
  logged = [];
  Object.assign(globalThis, {
    __odUsage: (line: UsageLine): void => {
      logged.push(line);
    },
  });
});

afterEach(() => {
  Reflect.deleteProperty(globalThis, '__odUsage');
});

describe('cache-usage-log', () => {
  const session = buildSession();

  test('logs a normal request', () => {
    expect(session.commitTurnTokenUsage({ ...COUNTED, odWarm: false }, TURN)).toBe('committed');
    expect(logged).toHaveLength(1);
    expect(logged[0]).toMatchObject({ s: 'parent', m: 'claude', cr: 12_562 });
  });
});
