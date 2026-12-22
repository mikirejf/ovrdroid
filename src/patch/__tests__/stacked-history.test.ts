import { describe, expect, test } from 'bun:test';

import {
  DRAWS_NOTHING,
  HOOKS_SHOW,
  RUN_CALLS,
  RUN_UNIT,
  STACK,
  stackedViewPatches,
  TABLES,
} from '../stacked-view-patches.ts';
import { patchNamed, payloadFunction } from './payload.test-support.ts';

const SHELL_SEARCH_DIALECT = Symbol('shell search dialect');

interface Item {
  id: string;
  toolName?: string;
  status?: string;
}

interface Unit {
  kind: string;
  item?: Item;
  sourceIds: string[];
  group?: { tools: Item[]; $ODopen?: boolean };
}

interface PageProps {
  page: { messages: Unit[] };
  toolOutputMode: string;
}

function pass(units: Unit[]): Unit[] {
  return units;
}

const historyUnits = patchNamed(stackedViewPatches, 'stacked-view-history-units');

const segment = payloadFunction<
  [
    (item: Item) => boolean,
    () => object,
    typeof pass,
    typeof pass,
    (messages: Unit[]) => Unit[],
    () => void,
    () => symbol,
    (memo: () => Unit[]) => Unit[],
  ],
  (props: PageProps) => Unit[]
>(
  ['va', 'iD', 'SU', 'Yg', 'gM', 'ele', 'F7', 'E'],
  `${TABLES}${HOOKS_SHOW}${RUN_CALLS}${DRAWS_NOTHING}${RUN_UNIT}${STACK}` +
    'return ({page:p,toolOutputMode:P,hookRowsShown:D,showThinking:_=!1,images:N,sharedTranscript:U})=>{' +
    `let re=ele(N),se=F7(),${historyUnits.replace}return ae}`,
);

function call(id: string, toolName: string): Unit {
  return { kind: 'item', item: { id, toolName, status: 'completed' }, sourceIds: [id] };
}

function page(mode: string): Unit[] {
  const text: Unit = { kind: 'item', item: { id: 'text' }, sourceIds: ['text'] };
  const renderPage = segment(
    (item) => 'toolName' in item && 'status' in item,
    () => ({}),
    pass,
    pass,
    (messages) => messages,
    () => {},
    () => SHELL_SEARCH_DIALECT,
    (memo) => memo(),
  );
  return renderPage({
    toolOutputMode: mode,
    page: { messages: [call('r1', 'Read'), call('g1', 'Grep'), text] },
  });
}

function labels(units: Unit[]): string[] {
  return units.map((unit) =>
    unit.group === undefined ? unit.sourceIds.join(',') : `run:${unit.group.tools.length}`,
  );
}

describe('the scroll view', () => {
  test('a history page folds its calls into a closed run when the display is stacked', () => {
    const out = page('stacked');
    expect(labels(out)).toEqual(['run:2', 'text']);
    expect(out[0]?.group?.$ODopen).toBe(false);
  });

  test('a history page keeps every call when the display is not stacked', () => {
    expect(labels(page('expanded'))).toEqual(['r1', 'g1', 'text']);
  });
});
