import { describe, expect, test } from 'bun:test';

import { SUBAGENT_ROWS, subagentsTabPatches } from '../subagents-tab-patches.ts';
import { describeStrayNames, patchNamed, payloadFunction } from './payload.test-support.ts';

describeStrayNames(subagentsTabPatches);

interface Row {
  id: string;
  title: string;
  modifiedTime: Date;
  isSubagent?: boolean;
  archivedAt?: string;
  callingSessionId?: string;
  $ODhead?: boolean;
}

interface Partition {
  listed: Row[];
  subagentsByCaller: Map<string, Row[]>;
  subagentCounts: Map<string, number>;
}

type Rows = (all: Row[], filter: (row: Row) => boolean, needle: string) => Partition;

interface TabSelection {
  tab: string;
  filter: string | null;
}

const rows = payloadFunction<[], Rows>([], `${SUBAGENT_ROWS};return $ODsubagentRows`)();
const tab = patchNamed(subagentsTabPatches, 'subagent-tab-def');
const [, subagentTab] = payloadFunction<[], [unknown, { filter: Parameters<Rows>[1] }]>(
  [],
  `const dP=($ODsession)=>Boolean($ODsession.archivedAt);return [${tab.replace}`,
)();

function plain(id: string, title: string, hours: number): Row {
  return {
    id,
    title,
    modifiedTime: new Date(Date.UTC(2026, 9, 31, 12) - hours * 3_600_000),
  };
}

function helper(id: string, title: string, hours: number): Row {
  return { ...plain(id, title, hours), isSubagent: true };
}

function under(parent: string, row: Row): Row {
  return { ...row, callingSessionId: parent };
}

function view(all: Row[], needle = ''): string[] {
  const { listed, subagentsByCaller } = rows(all, subagentTab.filter, needle);
  return listed.flatMap((row) => {
    const head = `${row.$ODhead === true ? '*' : ''}${row.title}`;
    return [head].concat((subagentsByCaller.get(row.id) ?? []).map((child) => `  ${child.title}`));
  });
}

const PARENT_A = plain('a', 'Delegate A', 5);
const PARENT_B = plain('b', 'Portrait skill', 20);
const CHILD = under('a', helper('a1', 'One', 1));

test('rerendering the Subagents tab reuses the partition for the same sessions and query', () => {
  const { replace } = patchNamed(subagentsTabPatches, 'subagent-tab-rows');
  const render = payloadFunction<
    [
      Row[],
      TabSelection,
      string,
      typeof subagentTab,
      Rows,
      (make: () => Partition | null, deps: unknown[]) => Partition | null,
    ],
    Partition
  >(
    ['m', 'He', 'We', '$ODtab', '$ODsubagentRows', 'S'],
    `let Fe=He.tab,$Ve=()=>$ODtab,Pe=()=>{throw Error("expected Subagents partition")},k=($ODcallback)=>$ODcallback,${replace};return tt`,
  );
  const all = [PARENT_A, CHILD];
  let keys: unknown[] = [];
  let cached: Partition | null = null;
  const memo = (make: () => Partition | null, deps: unknown[]): Partition | null => {
    if (deps.length !== keys.length || deps.some((dep, i) => !Object.is(dep, keys[i]))) {
      keys = deps;
      cached = make();
    }
    return cached;
  };
  const draw = (query: string) =>
    render(all, { tab: 'subagents', filter: null }, query, subagentTab, rows, memo);

  const first = draw('');
  expect(draw('')).toBe(first);
  expect(draw('not present').listed).toEqual([]);
});

describe('the Subagents tab draws helpers under their parent', () => {
  test('a head row, then its helpers newest first', () => {
    const all = [
      PARENT_A,
      under('a', helper('a1', 'Older', 4)),
      under('a', helper('a2', 'Newer', 1)),
      under('a', helper('a3', 'Oldest', 6)),
    ];
    expect(view(all)).toEqual(['*Delegate A', '  Newer', '  Older', '  Oldest']);
  });

  test('a helper whose parent is not loaded is a plain top-level row', () => {
    const all = [under('gone', helper('o1', 'Orphan', 1)), helper('o2', 'No parent id', 2)];
    expect(view(all)).toEqual(['Orphan', 'No parent id']);
  });

  test('an archived helper is not shown', () => {
    const all = [
      PARENT_A,
      { ...under('a', helper('a1', 'Archived helper', 3)), archivedAt: '2026-10-31' },
      under('a', helper('a2', 'Visible helper', 1)),
    ];
    expect(view(all)).toEqual(['*Delegate A', '  Visible helper']);
  });
});

describe('searching the Subagents tab', () => {
  const all = [
    PARENT_A,
    PARENT_B,
    under('a', helper('a1', 'Recon picker', 3)),
    under('a', helper('a2', 'Fetch checklist', 2)),
    under('b', helper('b1', 'Other', 4)),
  ];

  test('a title that matches only the parent keeps every helper under it', () => {
    expect(view(all, 'delegate')).toEqual(['*Delegate A', '  Fetch checklist', '  Recon picker']);
  });
});

describe('session picker tab membership', () => {
  const { replace } = patchNamed(subagentsTabPatches, 'subagent-tab-exclude-from-primary-tabs');
  const sourceForTab = payloadFunction<[Row[], TabSelection], Row[]>(
    ['m', 'o3'],
    `let s3,St=new Map,V2="",c7e=($ODsessions)=>$ODsessions,WVe=()=>({});${replace}`,
  );

  test.each([
    ['currentFolder', null],
    ['all', null],
    ['all', 'exec'],
  ])('%s / %s omits helpers before grouping', (tabId, filter) => {
    expect(sourceForTab([PARENT_A, CHILD], { tab: tabId, filter })).toEqual([PARENT_A]);
  });

  test.each([
    ['favorites', null],
    ['archived', null],
    ['all', 'subagents'],
    ['all', 'sdk'],
    ['all', 'acp'],
  ])('%s / %s leaves membership to stock grouping', (tabId, filter) => {
    expect(sourceForTab([PARENT_A, CHILD], { tab: tabId, filter })).toEqual([PARENT_A, CHILD]);
  });
});
