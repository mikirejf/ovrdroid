import { describe, expect, test } from 'bun:test';

import { hookModules, hooksSeenBy } from '../../probe/hooks.ts';
import { rebaseAll } from '../rebase.ts';
import { sessionListPatches } from '../session-list-patches.ts';
import { describeStrayNames, rebasedNamed } from './payload.test-support.ts';
import { stock } from './session-mention-harness.test-support.ts';

describeStrayNames(sessionListPatches);

const rebases = rebaseAll(
  sessionListPatches,
  (stock ?? []).map((module) => module.text),
);

describe.skipIf(stock === undefined)('the session list in the shipped bundle', () => {
  test('the cleanup captures useEffect, not the suggestion reset callback', () => {
    const view = rebasedNamed(rebases, 'session-list-view');
    const module = stock?.find((entry) => entry.text.includes(view.find));
    if (stock === undefined || module === undefined) {
      throw new Error('the stock session picker module was not found');
    }
    const hooks = hookModules(stock).flatMap((source) => hooksSeenBy(module, source));
    expect(hooks).toContainEqual({ hook: 'useEffect', local: view.renames['v'] ?? 'v' });
    expect(hooks).toContainEqual({ hook: 'useRef', local: view.renames['S'] ?? 'S' });
  });
});
