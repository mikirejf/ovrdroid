import { describe, expect, test } from 'bun:test';

import {
  DRAWS_NOTHING,
  HOOKS_SHOW,
  RUN_CALLS,
  RUN_UNIT,
  STACK,
  stackedViewPatches,
  SUBTITLE,
  TABLES,
} from '../stacked-view-patches.ts';
import { describeStrayNames, patchNamed, payloadFunction } from './payload.test-support.ts';

interface Call {
  id: string;
  toolName: string;
  status: string;
  isError?: boolean;
  toolInput?: { command?: string };
  sourceMessageStreaming?: boolean;
}

interface Note {
  id: string;
  text: string;
  drawsNothing?: boolean;
}

interface ItemUnit {
  kind: 'item';
  item: Call | Note;
  sourceIds: string[];
  pinnedToStatic?: boolean;
}

interface GroupUnit {
  kind: 'collapsed-group';
  unitId?: string;
  sourceIds: string[];
  signature?: string;
  group: {
    tools: Call[];
    toolName?: string;
    $ODstack?: boolean;
    $ODopen?: boolean;
    $ODlive?: boolean;
  };
}

type Unit = ItemUnit | GroupUnit;

interface StackOptions {
  open: boolean;
  showThinking: boolean;
  awaiting: (id: string) => boolean;
}

interface Helpers {
  stack: (units: Unit[], options: StackOptions) => Unit[];
  subtitle: (call: Call) => string | null;
}

function isCall(item: Call | Note): item is Call {
  return 'toolName' in item && 'status' in item;
}

const helpers = payloadFunction<
  [typeof isCall, (item: Call | Note) => object | null, (call: Call) => string],
  Helpers
>(
  ['va', 'iD', 'Jxe'],
  `${TABLES}${HOOKS_SHOW}${RUN_CALLS}${DRAWS_NOTHING}${RUN_UNIT}${STACK}${SUBTITLE}` +
    'return{stack:$ODstack,subtitle:$ODsubtitle}',
)(
  isCall,
  (item) => ('drawsNothing' in item && item.drawsNothing ? null : {}),
  (call) => `subtitle of ${call.id}`,
);

function toolCall(id: string, toolName: string, extra: Partial<Call> = {}): ItemUnit {
  return { kind: 'item', item: { id, toolName, status: 'completed', ...extra }, sourceIds: [id] };
}

function note(id: string, drawsNothing = false): ItemUnit {
  return { kind: 'item', item: { id, text: id, drawsNothing }, sourceIds: [id] };
}

function group(...ids: string[]): GroupUnit {
  return {
    kind: 'collapsed-group',
    sourceIds: ids,
    group: { tools: ids.map((id) => ({ id, toolName: 'Read', status: 'completed' })) },
  };
}

const CLOSED: StackOptions = { open: false, showThinking: false, awaiting: () => false };
const OPEN: StackOptions = { ...CLOSED, open: true };

function runs(units: Unit[]): string[][] {
  return units.flatMap((unit) =>
    unit.kind === 'collapsed-group' && unit.group.$ODstack === true
      ? [unit.group.tools.map((tool) => tool.id)]
      : [],
  );
}

function unitLabels(units: Unit[]): string[] {
  return units.map((unit) =>
    unit.kind === 'collapsed-group' ? `run:${unit.group.tools.length}` : unit.sourceIds.join(','),
  );
}

describeStrayNames(stackedViewPatches);

describe('folding calls into runs', () => {
  test('consecutive calls of any tool become one run in arrival order', () => {
    const out = helpers.stack(
      [
        toolCall('r1', 'Read'),
        group('r2', 'r3'),
        toolCall('g1', 'Grep'),
        toolCall('x1', 'Execute'),
      ],
      CLOSED,
    );
    expect(runs(out)).toEqual([['r1', 'r2', 'r3', 'g1', 'x1']]);
    const [unit] = out;
    expect(unit?.kind === 'collapsed-group' && unit.unitId).toBe('collapsed-group:r1');
    expect(unit?.sourceIds).toEqual(['r1', 'r2', 'r3', 'g1', 'x1']);
  });

  test('an item that draws nothing passes through without splitting the run', () => {
    const out = helpers.stack(
      [toolCall('r1', 'Read'), note('hook', true), toolCall('r2', 'Read')],
      CLOSED,
    );
    expect(unitLabels(out)).toEqual(['run:2', 'hook']);
  });

  test('a call awaiting approval draws on its own and leaves the run open', () => {
    const out = helpers.stack(
      [toolCall('r1', 'Read'), toolCall('x1', 'Execute', { status: 'pending' })],
      { ...OPEN, awaiting: (id) => id === 'x1' },
    );
    expect(unitLabels(out)).toEqual(['run:1', 'x1']);
    const [run] = out;
    expect(run?.kind === 'collapsed-group' && run.group.$ODopen).toBe(true);
  });

  test('while the turn runs only the last run is open and live', () => {
    const out = helpers.stack([toolCall('r1', 'Read'), note('text'), toolCall('r2', 'Read')], OPEN);
    const flags = out.flatMap((unit) =>
      unit.kind === 'collapsed-group' ? [[unit.group.$ODopen, unit.group.$ODlive]] : [],
    );
    expect(flags).toEqual([
      [false, false],
      [true, true],
    ]);
  });
});

describe('the open line', () => {
  test('an Execute call shows its command on one line', () => {
    const subtitle = helpers.subtitle({
      id: 'x',
      toolName: 'Execute',
      status: 'executing',
      toolInput: { command: 'cd /tmp &&\n  ls -la\n' },
    });
    expect(subtitle).toBe('cd /tmp && ls -la');
  });
});

describe('Scripts', () => {
  test('nested calls join the run and the outer Script draws nothing', () => {
    const out = helpers.stack(
      [
        toolCall('r1', 'Read'),
        note('script', true),
        toolCall('n1', 'Execute'),
        toolCall('n2', 'Grep'),
      ],
      CLOSED,
    );
    expect(unitLabels(out)).toEqual(['run:3', 'script']);
    expect(runs(out)).toEqual([['r1', 'n1', 'n2']]);
  });
});

describe('the setting', () => {
  test.each([
    [false, ['compact', 'stacked', 'expanded']],
    [true, ['concise', 'minimal', 'stacked', 'expanded']],
  ] as const)(
    'the settings item preserves stock modes and cycles stacked, concise flag %s',
    (flag, expected) => {
      const patch = patchNamed(stackedViewPatches, 'stacked-view-setting-cycle');
      let current = 'expanded';
      const cycle = payloadFunction<[], (value: string, enabled: boolean) => string>(
        [],
        `${patch.replace}return I3e`,
      )();
      const seen = expected.map(() => {
        current = cycle(current, flag);
        return current;
      });
      expect(seen).toEqual([...expected]);
    },
  );
});

interface LiveUnit {
  kind: string;
  awaitsImages?: boolean;
  group?: { $ODlive?: boolean };
  item?: { awaitsEarlierRows?: boolean };
}

describe('keeping the open run live', () => {
  const patch = patchNamed(stackedViewPatches, 'stacked-view-open-run-live');
  const live = payloadFunction<[(unit: LiveUnit) => boolean], (unit: LiveUnit) => boolean>(
    ['Xhe'],
    `${patch.replace}return Wr1`,
  )(
    (unit) =>
      (unit.kind === 'item' || unit.kind === 'ask-user-context') && unit.awaitsImages === true,
  );

  test.each(['item', 'proposal-body', 'ask-user-context'])(
    '%s stays live while waiting for earlier rows',
    (kind) => {
      expect(live({ kind, item: { awaitsEarlierRows: true } })).toBe(true);
      expect(live({ kind, item: {} })).toBe(false);
    },
  );
});
