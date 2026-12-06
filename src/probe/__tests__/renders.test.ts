import { describe, expect, test } from 'bun:test';

import type { App } from '../../binary/graph.ts';
import { EMBED_PREFIX } from '../../binary/graph.ts';
import { busiestProcess } from '../counters.ts';
import { parseRenders } from '../renders-parse.ts';
import { placeSource, placeSources } from '../renders-print.ts';
import type { CommitLine, RenderTuple } from '../renders.ts';
import { emptyTally, renderWindow, renderWindows, summariseWindows, typesOf } from '../renders.ts';

const APP = 'function App(){return h(Main)}';
const LIST = 'function yc(A){return A.items.map(Row)}';
const ROW = 'function Row(A){return h(Box,A)}';
const OTHER_YC = 'function yc(A){return h(Text,{children:A.label})}';
const LATE = 'function Late(){return null}';

const APP_ID = 1;
const LIST_ID = 2;
const ROW_ID = 3;
const OTHER_YC_ID = 4;
const LATE_ID = 5;

function commit(
  t: number,
  renders: readonly RenderTuple[],
  over: Partial<CommitLine> = {},
): CommitLine {
  return { t, pid: 7, renderMs: 2, walkMs: 0.5, renders, ...over };
}

function text(lines: readonly CommitLine[]): string {
  return lines.map((line) => JSON.stringify(line)).join('\n');
}

const STREAM: readonly CommitLine[] = [
  commit(100, [[APP_ID, 1, 'mount']], {
    types: [
      [APP_ID, 'App', APP],
      [LIST_ID, 'yc', LIST],
      [ROW_ID, 'Row', ROW],
      [OTHER_YC_ID, 'yc', OTHER_YC],
    ],
  }),
  commit(1000, [
    [LIST_ID, 4, 'props', ['items']],
    [ROW_ID, 1, 'parent'],
    [ROW_ID, 1, 'parent'],
    [OTHER_YC_ID, 2, 'state'],
  ]),
  commit(1100, [
    [LIST_ID, 6, 'props+state', ['items', 'width']],
    [ROW_ID, 1, 'parent'],
  ]),
  commit(5000, [[LATE_ID, 9, 'state']], { types: [[LATE_ID, 'Late', LATE]] }),
];

describe('reading the render file', () => {
  test('takes the process that committed most, not the second Droid', () => {
    const other = commit(1000, [], { pid: 8 });
    expect(busiestProcess([other, ...STREAM]).every((line) => line.pid === 7)).toBe(true);
  });

  test('collects each type description from whichever line first carried it', () => {
    const types = typesOf(STREAM);
    expect(types.get(LATE_ID)).toEqual({ name: 'Late', source: LATE, hookLabels: {} });
    expect(types.size).toBe(5);
  });
});

describe('a render window', () => {
  test('counts only commits inside it, per component type, with its causes and changed props', () => {
    const window = renderWindow(STREAM, { from: 900, to: 1200 });
    expect(window.commits).toBe(2);
    expect(window.renderMs).toBe(4);
    expect(window.walkMs).toBe(1);
    expect(window.components.get(LIST_ID)).toEqual({
      ...emptyTally(),
      renders: 2,
      selfMs: 10,
      reasons: { props: 2, state: 1 },
      props: { items: 2, width: 1 },
      activityRenders: { unknown: 2 },
      activityMs: { unknown: 10 },
    });
    expect(window.components.get(ROW_ID)).toEqual({
      ...emptyTally(),
      renders: 3,
      selfMs: 3,
      reasons: { parent: 3 },
      activityRenders: { unknown: 3 },
      activityMs: { unknown: 3 },
    });
    expect(window.components.has(APP_ID)).toBe(false);
  });

  test('a window reads types described before it started', () => {
    const windows = renderWindows(STREAM, {
      stream: { from: 900, to: 1200 },
      late: { from: 4000, to: 6000 },
    });
    expect([...(windows['late']?.components.keys() ?? [])]).toEqual([LATE_ID]);
    expect(windows['stream']?.types.get(ROW_ID)?.name).toBe('Row');
  });

  test('a render of a type nobody described fails loud', () => {
    expect(() => renderWindow([commit(10, [[99, 1, 'mount']])], { from: 0, to: 100 })).toThrow(
      'component type 99',
    );
  });
});

describe('summing runs up', () => {
  const first = renderWindow(STREAM, { from: 900, to: 1200 });
  const second = renderWindow(
    [
      commit(10, [[20, 20, 'props', ['items']]], {
        types: [
          [20, 'yc', LIST],
          [21, 'Other', 'function Other(){}'],
        ],
      }),
      commit(20, [[21, 1, 'mount']]),
    ],
    { from: 0, to: 100 },
  );
  const third = renderWindow([commit(10, [[30, 2, 'parent']], { types: [[30, 'yc', LIST]] })], {
    from: 0,
    to: 100,
  });
  const summary = summariseWindows('stream', [first, second, third]);

  test('matches a component across runs by its code, though its id differs per run', () => {
    const list = summary.components.find((entry) => entry.source === LIST);
    expect(list?.renders).toBe(1);
    expect(list?.selfMs).toBe(10);
    expect(list?.reasons).toEqual({ props: 1, state: 0, parent: 0 });
  });

  test('drops a component that rendered in fewer than half the runs', () => {
    expect(summary.components.map((entry) => entry.source)).toEqual([LIST]);
  });
});

describe('placing components by their code', () => {
  const app: App = [
    { name: `${EMBED_PREFIX}entry-a.js`, text: `var x=1;\n${APP}\nvar y=2;` },
    { name: `${EMBED_PREFIX}chunk-b.js`, text: `${ROW};\n\n${ROW}` },
    { name: `${EMBED_PREFIX}chunk-c.js`, text: `\n${ROW}` },
  ];

  test('names the module and line of the one place the code sits', () => {
    expect(placeSource(app, APP)).toEqual({ place: 'entry-a.js:2', others: 0 });
  });

  test('gives the first place and counts the others when the code repeats', () => {
    expect(placeSource(app, ROW)).toEqual({ place: 'chunk-b.js:1', others: 2 });
  });

  test('looks each distinct source up once', () => {
    expect([...placeSources(app, [APP, APP, LATE]).keys()]).toEqual([APP, LATE]);
  });
});

describe('the printed list', () => {
  test('a line carrying activity, hooks and a snapshot cause reads back, and a bad cause drops it', () => {
    const line = commit(10, [[APP_ID, 1, 'state', [], [3], ['metadata_updated', 1]]], {
      activity: 'streaming',
      hookTypes: [[APP_ID, 3, 'messages', '()=>m']],
    });
    expect(parseRenders(text([line]))).toEqual([line]);
    const bad = { ...line, renders: [[APP_ID, 1, 'state', [], [3], ['metadata_updated']]] };
    expect(parseRenders(JSON.stringify(bad))).toEqual([]);
  });
});
