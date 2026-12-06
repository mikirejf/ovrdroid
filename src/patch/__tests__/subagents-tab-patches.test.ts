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

const rows = payloadFunction<[], Rows>([], `${SUBAGENT_ROWS};return $ODsubagentRows`)();
const tab = patchNamed(subagentsTabPatches, 'subagent-tab-def');
const filter = payloadFunction<[], Parameters<Rows>[1]>(
  [],
  `return (${tab.replace.split('filter:').at(-1)?.split('}')[0]})`,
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
  const { listed, subagentsByCaller } = rows(all, filter, needle);
  return listed.flatMap((row) => {
    const head = `${row.$ODhead === true ? '*' : ''}${row.title}`;
    return [head].concat((subagentsByCaller.get(row.id) ?? []).map((child) => `  ${child.title}`));
  });
}

const PARENT_A = plain('a', 'Delegate A', 5);
const PARENT_B = plain('b', 'Portrait skill', 20);
const CHILD = under('a', helper('a1', 'One', 1));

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
  const sourceForTab = payloadFunction<[Row[], string], Row[]>(
    ['g', 'S2'],
    `let A2,T1=new Map,nqe=($ODsessions)=>$ODsessions,UEe=()=>({});${replace}`,
  );

  test.each(['currentFolder', 'all', 'exec'])('%s omits helpers before grouping', (id) => {
    expect(sourceForTab([PARENT_A, CHILD], id)).toEqual([PARENT_A]);
  });

  test.each(['favorites', 'archived'])('%s leaves membership to stock grouping', (id) => {
    expect(sourceForTab([PARENT_A, CHILD], id)).toEqual([PARENT_A, CHILD]);
  });
});
