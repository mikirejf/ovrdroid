import { describe, expect, test } from 'bun:test';

import { patchSource } from '../../binary/apply.ts';
import { patches } from '../patches.ts';
import { rebaseAll } from '../rebase.ts';
import { blockEnd } from '../tokens.ts';
import { evaluate, renamed } from './first-message-harness.test-support.ts';
import { joinApp, patchNamed, payloadFunction, rebasedNamed } from './payload.test-support.ts';
import type { Stand } from './session-mention-scope.test-support.ts';
import { requireStock, stockDroid } from './stock-scanner.test-support.ts';

const NAMES = [
  'shutdown-flush-deadline',
  'web-fetch-always-loaded',
  'web-search-always-loaded',
  'first-message-shows-at-once',
  'escape-stop-hint-says-twice',
] as const;

function site(name: (typeof NAMES)[number]) {
  const app = requireStock();
  const list = [patchNamed(patches, name)];
  return {
    rebase: rebasedNamed(
      rebaseAll(
        list,
        app.map((module) => module.text),
      ),
      name,
    ),
    text: joinApp(patchSource(app, list)),
  };
}

interface HintState {
  isRewindProcessing?: boolean;
  isInterruptPending?: boolean;
  isStartingNewSession?: boolean;
  isEscClaimed?: boolean;
  isWritingRecap?: boolean;
}

describe.skipIf(stockDroid === undefined)('core patches on stock source', () => {
  test('shutdown retains cleanup budgets but caps telemetry flushing at ten milliseconds', () => {
    const { rebase } = site('shutdown-flush-deadline');
    const named = renamed(rebase);
    const values = payloadFunction<[], number[]>(
      [],
      `${rebase.replace};return [${['H', 'M', 'R', 'A'].map((name) => named(name)).join(',')}]`,
    )();
    expect(values).toEqual([2000, 10_000, 10, 250]);
  });

  test('the stop hint still respects waiting, Esc ownership and the recap', () => {
    const { rebase, text } = site('escape-stop-hint-says-twice');
    const at = text.indexOf(rebase.replace);
    const start = text.lastIndexOf('function ', at);
    const open = text.indexOf('{', start);
    const translate = { t: (key: string) => `t:${key}` };
    const hint = evaluate<(state: HintState) => string>(
      text.slice(start, blockEnd(text, open) + 1),
      new Map<string, Stand>([[renamed(rebase)('p'), () => translate]]),
    );
    expect(hint({})).toBe('(Esc twice to stop)');
    expect(hint({ isEscClaimed: true })).toBe('');
    expect(hint({ isWritingRecap: true })).toBe('t:common:recap.pressEscToHide');
    expect(hint({ isRewindProcessing: true })).toBe('(Please wait)');
    expect(hint({ isInterruptPending: true })).toBe('(Please wait)');
    expect(hint({ isStartingNewSession: true, isEscClaimed: true })).toBe('(Please wait)');
  });
});
