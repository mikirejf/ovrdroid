import { describe, expect, test } from 'bun:test';

import { applies } from '../rebase.ts';
import { todoRenderPatches } from '../todo-render-patches.ts';
import { describeStrayNames, patchNamed, payloadFunction } from './payload.test-support.ts';
import { requireStock, shipped, stockDroid } from './stock-scanner.test-support.ts';

describeStrayNames(todoRenderPatches);

type Panel = () => null;

function wrappedBy(replace: string, memoName: string, panelName: string) {
  const wrapped: Panel[] = [];
  const memo = (component: Panel) => {
    wrapped.push(component);
    return { memo: component };
  };
  const panel = payloadFunction<[typeof memo], unknown>(
    [memoName],
    `${replace}}return ${panelName}`,
  )(memo);
  return { wrapped, panel };
}

describe('todo-panel-memo', () => {
  const patch = patchNamed(todoRenderPatches, 'todo-panel-memo');

  test('the panel that renders is the memo, and it wraps the original', () => {
    const { wrapped, panel } = wrappedBy(patch.replace, 'La', 'cA');
    expect(wrapped).toHaveLength(1);
    expect(panel).toEqual({ memo: wrapped[0] });
    expect(wrapped[0]).toBeInstanceOf(Function);
  });
});

describe.skipIf(stockDroid === undefined)('todo-panel-memo on stock Droid', () => {
  const rebase = shipped(todoRenderPatches).rebasedNamed('todo-panel-memo');
  const panel = rebase.renames['cA'] ?? 'cA';
  const memo = rebase.renames['La'] ?? 'La';
  const holder = requireStock().find((module) => module.text.includes(rebase.find));

  test('the patch finds the panel and the memo helper MessageList uses', () => {
    expect(applies(rebase)).toBe(true);
    const messageList = /(?<name>[\w$]+)\.displayName="MessageList";/u.exec(
      holder?.text ?? '',
    )?.groups;
    expect(holder?.text).toContain(`var ${messageList?.['name']}=${memo}(({`);
  });

  test('the payload wraps the stock panel in the stock memo helper', () => {
    const { wrapped, panel: rendered } = wrappedBy(rebase.replace, memo, panel);
    expect(rendered).toEqual({ memo: wrapped[0] });
  });

  test('the default scrollback site hands the panel only props a memo can compare', () => {
    const site = new RegExp(
      String.raw`[\w$]+\(${panel.replaceAll('$', String.raw`\$`)},\{todos:[\w$]+,width:[\w$]+,maxVisibleRows:[\w$]+\}\)`,
      'gu',
    );
    expect(holder?.text.match(site)).toHaveLength(1);
  });
});
