import { describe, expect, test } from 'bun:test';

import { patchSource } from '../../binary/apply.ts';
import { rebaseAll } from '../rebase.ts';
import {
  DRAWS_NOTHING,
  HOOKS_SHOW,
  RUN_CALLS,
  RUN_UNIT,
  STACK,
  stackedViewPatches,
  TABLES,
} from '../stacked-view-patches.ts';
import { patchNamed, payloadFunction, rebasedNamed } from './payload.test-support.ts';
import { stock } from './session-mention-harness.test-support.ts';

const STOCK_READINESS =
  'function Sre(l){return(l.kind==="item"||l.kind==="ask-user-context")&&l.awaitsImages===!0}' +
  'function HEe(l,p){let S=l.findIndex(Sre);return S!==-1&&' +
  'l.some((R,P)=>P>=S&&R.pinnedToStatic&&R.kind==="item"&&p.has(R.item.id))}';

interface Item {
  id: string;
  toolName?: string;
  status?: string;
}

interface Unit {
  kind: string;
  item?: Item;
  sourceIds: string[];
  pinnedToStatic?: boolean;
  awaitsImages?: boolean;
  group?: { tools: { id: string }[]; $ODopen?: boolean; $ODlive?: boolean };
}

interface Readiness {
  held: (units: Unit[], pending: Set<string>) => boolean;
  live: (unit: Unit) => boolean;
}

function stockReadiness(): Readiness {
  if (stock === undefined) {
    throw new Error('no stock Droid to patch');
  }
  const openRunLive = patchNamed(stackedViewPatches, 'stacked-view-open-run-live');
  const texts = patchSource(stock, [openRunLive]).map((module) => module.text);
  const [predicates] = rebaseAll(
    [{ name: 'approval-readiness', find: STOCK_READINESS, replace: STOCK_READINESS }],
    stock.map((module) => module.text),
  );
  const live = rebasedNamed(
    rebaseAll(
      [openRunLive],
      stock.map((module) => module.text),
    ),
    openRunLive.name,
  );
  if (predicates === undefined || !texts.some((text) => text.includes(predicates.find))) {
    throw new Error('stock approval readiness no longer matches');
  }
  return payloadFunction<[], Readiness>(
    [],
    `${predicates.find}${live.replace}return{held:${predicates.renames['HEe'] ?? 'HEe'},` +
      `live:${live.renames['Wr1'] ?? 'Wr1'}}`,
  )();
}

const stack = payloadFunction<
  [(item: Item) => boolean, () => object],
  (
    units: Unit[],
    options: { open: boolean; showThinking: boolean; awaiting: (id: string) => boolean },
  ) => Unit[]
>(
  ['va', 'iD'],
  `${TABLES}${HOOKS_SHOW}${RUN_CALLS}${DRAWS_NOTHING}${RUN_UNIT}${STACK}return $ODstack`,
)(
  (item) => 'toolName' in item && 'status' in item,
  () => ({}),
);

function turn(replyAwaitsImages: boolean): Unit[] {
  const reads = ['r1', 'r2'].map((id) => ({ id, toolName: 'Read', status: 'completed' }));
  return [
    { kind: 'item', item: { id: 'reply' }, sourceIds: ['reply'], awaitsImages: replyAwaitsImages },
    { kind: 'collapsed-group', sourceIds: ['r1', 'r2'], group: { tools: reads } },
    {
      kind: 'item',
      item: { id: 'x1', toolName: 'Execute', status: 'pending' },
      sourceIds: ['x1'],
      pinnedToStatic: true,
    },
  ];
}

describe.skipIf(stock === undefined)('approval readiness under a stacked run', () => {
  const readiness = stock === undefined ? undefined : stockReadiness();

  test.each([
    ['nothing above it waits for images', false],
    ['the reply above it waits for images', true],
  ])('a pinned call is ready exactly when stock is ready: %s', (_case, waiting) => {
    if (readiness === undefined) {
      throw new Error('no stock readiness');
    }
    const pending = new Set(['x1']);
    const units = turn(waiting);
    const stacked = stack(units, {
      open: true,
      showThinking: false,
      awaiting: (id) => pending.has(id),
    });
    const [, run] = stacked;
    expect(run?.group).toMatchObject({ $ODopen: false, $ODlive: false });
    expect(run === undefined || readiness.live(run)).toBe(false);
    expect(readiness.held(units, pending)).toBe(waiting);
    expect(readiness.held(stacked, pending)).toBe(waiting);
  });
});
