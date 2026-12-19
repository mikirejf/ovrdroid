import { describe, expect, mock, test } from 'bun:test';

import { patchSource } from '../../binary/apply.ts';
import { subagentDetailStepsPatches } from '../subagent-detail-steps-patches.ts';
import { blockEnd } from '../tokens.ts';
import { declarationText } from './module-closure.test-support.ts';
import { describeStrayNames, payloadFunction } from './payload.test-support.ts';
import { requireStock, shipped, stockDroid } from './stock-scanner.test-support.ts';

describeStrayNames(subagentDetailStepsPatches);

interface Update {
  type: string;
  text?: string;
}

interface HookInput {
  input: object;
  toolUseId: string | undefined;
  progressUpdates: Update[] | undefined;
}

type Hook = (input: HookInput) => { updates: Update[] };

interface Props {
  children?: Node;
}

interface Element {
  type: unknown;
  props: Props;
}

type Node = string | boolean | null | undefined | Element | Node[];

interface DetailInput {
  input: object;
  toolUseId: string;
  progressUpdates?: Update[];
  result?: string;
  hideHeader?: boolean;
  outputLineLimit?: number;
}

type Render = (input: DetailInput) => Node;
type Component = (props: Props) => Node;

function element(type: unknown, props: Props): Element {
  return { type, props };
}

function linesOf(node: Node, components: ReadonlyMap<unknown, Component>): string[] {
  if (Array.isArray(node)) {
    return node.flatMap((child) => linesOf(child, components));
  }
  if (typeof node === 'string') {
    return [node];
  }
  if (typeof node !== 'object' || node === null) {
    return [];
  }
  const component = components.get(node.type);
  if (component !== undefined) {
    return linesOf(component(node.props), components);
  }
  const children = [node.props.children].flat();
  if (children.length > 0 && children.every((child) => typeof child === 'string')) {
    return [children.join('')];
  }
  return linesOf(children, components);
}

function detailView(hook: Hook) {
  const app = requireStock();
  const { rebasedNamed } = shipped(subagentDetailStepsPatches);
  const named = (patch: string, name: string) => rebasedNamed(patch).renames[name] ?? name;
  const args = rebasedNamed('subagent-ui-detail-tool-use-id').replace;
  const chunk = patchSource(app, subagentDetailStepsPatches).find((module) =>
    module.text.includes(args),
  );
  if (chunk === undefined) {
    throw new Error('no patched module carries the Task detail view');
  }
  const { text } = chunk;
  const start = text.indexOf(args);
  const method = text.slice(start, blockEnd(text, text.indexOf('){', start) + 1) + 1);
  const locals = [
    '$ODDetailSteps',
    named('subagent-detail-steps-component', '$ve'),
    named('subagent-ui-detail-step-returns', 'Eu'),
    named('subagent-ui-detail-live-steps', 'Vve'),
  ];
  const stands = new Map<string, unknown>([
    [named('subagent-detail-steps-component', 'zSt'), hook],
    [named('subagent-ui-detail-live-steps', 's'), { text: { muted: 'muted' }, error: 'error' }],
    [
      named('subagent-ui-detail-live-steps', 'h'),
      () => ({
        t: (key: string, values?: { count: number }) =>
          values === undefined ? key : `${key}:${values.count}`,
      }),
    ],
  ]);
  const scope = new Proxy(
    {},
    {
      has: (_target, key) =>
        typeof key === 'string' && !(key in globalThis) && !locals.includes(key),
      get: (_target, key) => (typeof key === 'string' ? (stands.get(key) ?? element) : undefined),
    },
  );
  const [render, steps] = payloadFunction<[object], [Render, Component]>(
    ['$ODscope'],
    `with($ODscope){${locals.map((name) => declarationText(text, name)).join(';')};` +
      `return[({${method}}).renderDetailedView,$ODDetailSteps]}`,
  )(scope);
  const components = new Map<unknown, Component>([[steps, steps]]);
  return (input: DetailInput) => linesOf(render(input), components);
}

function statuses(count: number): Update[] {
  return Array.from({ length: count }, (_, index) => ({ type: 'status', text: `Update ${index}` }));
}

const OUTPUT = 'common:toolDisplay.task.outputLabel';
const INITIALIZING = 'common:toolDisplay.task.initializingDetail';

function outputOf(lines: string[]): string[] {
  return lines.slice(lines.indexOf(OUTPUT) + 1);
}

describe.skipIf(stockDroid === undefined)('the expanded Task view', () => {
  test('shows the child session steps the store holds, not the progress events', () => {
    const progressUpdates: Update[] = [{ type: 'status', text: 'Stale event' }];
    const hook = mock<Hook>(() => ({
      updates: [
        { type: 'status', text: 'Starting' },
        { type: 'message', text: 'Reviewing callers' },
      ],
    }));
    const input = { subagent_type: 'reviewer' };

    expect(outputOf(detailView(hook)({ input, toolUseId: 'task-1', progressUpdates }))).toEqual([
      '\u21B3 Starting',
      '\u21B3 Reviewing callers',
    ]);
    expect(hook.mock.calls).toEqual([[{ input, progressUpdates, toolUseId: 'task-1' }]]);
  });

  test('says it is initializing until the child has a step to show', () => {
    const updates: Update[] = [{ type: 'message' }];
    const render = detailView(() => ({ updates }));

    expect(outputOf(render({ input: {}, toolUseId: 'task-1' }))).toEqual([INITIALIZING]);
    updates.push({ type: 'status', text: 'Starting' });
    expect(outputOf(render({ input: {}, toolUseId: 'task-1' }))).toEqual(['\u21B3 Starting']);
  });

  test('shows the last ten steps and counts the earlier ones', () => {
    const render = detailView(() => ({ updates: [...statuses(12), { type: 'message' }] }));

    expect(outputOf(render({ input: {}, toolUseId: 'task-1' }))).toEqual([
      'common:toolDisplay.task.earlierUpdates:2',
      ...statuses(12)
        .slice(2)
        .map((update) => `\u21B3 ${update.text}`),
    ]);
  });

  test('without a header, shows as many store steps as the line limit allows', () => {
    const render = detailView(() => ({ updates: statuses(5) }));

    expect(
      render({ input: {}, toolUseId: 'task-1', hideHeader: true, outputLineLimit: 3 }),
    ).toEqual([
      'common:toolDisplay.task.earlierUpdates:2',
      '\u21B3 Update 2',
      '\u21B3 Update 3',
      '\u21B3 Update 4',
    ]);
  });

  test('without a header, shows nothing until the child has a step', () => {
    const render = detailView(() => ({ updates: [] }));

    expect(
      render({ input: {}, toolUseId: 'task-1', hideHeader: true, outputLineLimit: 3 }),
    ).toEqual([]);
  });
});
