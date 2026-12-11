import { describe, expect, test } from 'bun:test';

import { hookModules, hooksSeenBy } from '../../probe/hooks.ts';
import { rebaseAll } from '../rebase.ts';
import { sessionListPatches } from '../session-list-patches.ts';
import { describeStrayNames, payloadFunction, rebasedNamed } from './payload.test-support.ts';
import { stock } from './session-mention-harness.test-support.ts';

describeStrayNames(sessionListPatches);

const rebases = rebaseAll(
  sessionListPatches,
  (stock ?? []).map((module) => module.text),
);

describe.skipIf(stock === undefined)('the session list in the shipped bundle', () => {
  test('only session suggestions switch away from the stock drawer', () => {
    const render = rebasedNamed(rebases, 'session-list-render');
    expect(['rebased', 'unchanged']).toContain(render.status);
    const view = rebasedNamed(rebases, 'session-list-view');
    expect(stock?.some(({ text }) => text.includes(render.find) && text.includes(view.find))).toBe(
      true,
    );

    const names = ['n', 'Pv', 'Wq', 'ede', 'gt', 'E2', 'Ht'].map(
      (name) => render.renames[name] ?? name,
    );
    const draw = payloadFunction<unknown[], unknown>(
      [...names, '$ODSessionList'],
      `return ${render.replace}"navigate",width:80,maxRows:12})})`,
    );
    const context = { Provider: 'provider' };
    const file = [{ fullPath: '/project/image.png' }];
    const session = [{ $ODsession: 'session-id' }];
    const props = { selectedIndex: 0, helpText: 'navigate', width: 80, maxRows: 12 };

    expect(draw(Array.of, context, 'value', 'file', false, file, 0, 'session')).toBe(false);
    expect(draw(Array.of, context, 'value', 'file', true, [], 0, 'session')).toBe(false);
    expect(draw(Array.of, context, 'value', 'file', true, file, 0, 'session')).toEqual([
      'provider',
      { value: 'value', children: ['file', { ...props, suggestions: file }] },
    ]);
    expect(draw(Array.of, context, 'value', 'file', true, session, 0, 'session')).toEqual([
      'provider',
      { value: 'value', children: ['session', { ...props, suggestions: session }] },
    ]);
  });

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
