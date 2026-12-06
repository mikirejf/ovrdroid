import { describe, expect, test } from 'bun:test';

import {
  CUTS,
  DRAWS_NOTHING,
  HOOKS_SHOW,
  MODE,
  RUN_CALLS,
  RUN_UNIT,
  STACK,
  SUMMARIZE,
  TABLES,
  THINKING_ROW,
  THINKING_ROWS,
} from '../stacked-view-patches.ts';
import { payloadFunction } from './payload.test-support.ts';

interface Message {
  id: string;
  messageType?: string;
  thinkingBlock?: { thinking: string };
  drawsNothing?: boolean;
  $ODsummary?: boolean;
}

interface Unit {
  kind: 'item';
  item: Message;
  sourceIds: string[];
}

interface Block {
  type?: string;
  thinking?: string;
}

interface Element {
  type: string;
  props: {
    children?: Element | string;
    width?: number;
    marginLeft?: number;
    maxHeight?: number;
    overflow?: string;
  };
}

const OPTIONS = { open: false, showThinking: true, awaiting: () => false };

const stack = payloadFunction<
  [(item: Message) => boolean, (item: Message) => object | null],
  (units: Unit[], options: typeof OPTIONS) => Unit[]
>(
  ['va', 'iD'],
  `${TABLES}${HOOKS_SHOW}${RUN_CALLS}${DRAWS_NOTHING}${RUN_UNIT}${STACK}return $ODstack`,
)(
  () => false,
  (item) => (item.drawsNothing === true ? null : {}),
);

const summarize = payloadFunction<[], (text: string) => string>(
  [],
  `${SUMMARIZE}return $ODsummarize`,
)();

const row = payloadFunction<
  [() => { t: (key: string) => string }, (type: string, props: Element['props']) => Element],
  (props: { block: Block; contentWidth: number }) => Element | null
>(
  ['u', 't'],
  `var c="Box",o="Text",a={text:{muted:"muted"}};${SUMMARIZE}${THINKING_ROW}return $ODThinkingRow`,
)(
  () => ({
    t: (key) => (key === 'common:thinking.thinkingLabel' ? 'Thinking:' : '[Content encrypted]'),
  }),
  (type, props) => ({ type, props }),
);

function thinking(id: string, text: string): Unit {
  return {
    kind: 'item',
    item: { id, messageType: 'thinking', thinkingBlock: { thinking: text } },
    sourceIds: [id],
  };
}

function textUnit(id: string): Unit {
  return { kind: 'item', item: { id }, sourceIds: [id] };
}

function summaryOf(unit: Unit | undefined): boolean | undefined {
  return unit?.item.$ODsummary;
}

describe('thinking summaries', () => {
  test('use the first sentence of plain thinking', () => {
    expect(summarize('I will read the files first. Then I will edit one.')).toBe(
      'I will read the files first.',
    );
    expect(summarize('Should I grep? Probably.')).toBe('Should I grep?');
    expect(summarize('Wow! Done.')).toBe('Wow!');
  });

  test('use the last heading of a reasoning summary', () => {
    const text = '**Planning the run**\n\nI will read.\n\n**Reading the files**\n\nOpening a.txt.';
    expect(summarize(text)).toBe('Reading the files');
    expect(summarize('**Planning the run**\n\nI will read the files first.')).toBe(
      'Planning the run',
    );
  });

  test('stay on the latest heading once it closes while the text streams', () => {
    const text = '**First part**\n\nBody one.\n\n**Second part**\n\nBody two.';
    const seen = Array.from({ length: text.length }, (_, end) => summarize(text.slice(0, end + 1)));
    const second = seen.indexOf('Second part');
    expect(second).toBeGreaterThan(-1);
    expect(new Set(seen.slice(second))).toEqual(new Set(['Second part']));
    expect(seen.slice(0, second).every((summary) => summary !== 'Second part')).toBe(true);
  });
});

describe('marking thinking units', () => {
  test('a thinking item is marked for the summary row and closes a run', () => {
    const out = stack([thinking('t1', 'Hmm.'), textUnit('text')], OPTIONS);
    expect(out.map((unit) => summaryOf(unit))).toEqual([true, undefined]);
    expect(out[0]?.sourceIds).toEqual(['t1']);
  });
});

function textOf(element: Element | null): Element | undefined {
  const child = element?.props.children;
  return typeof child === 'object' ? child : undefined;
}

describe('the thinking row', () => {
  test('is one muted italic Text that wraps within a clipped box, with the label and the summary', () => {
    const element = row({
      block: { thinking: '**Planning the run**\n\nI will read the files first.' },
      contentWidth: 80,
    });
    expect(element?.props).toMatchObject({
      marginLeft: 3,
      width: 77,
      maxHeight: THINKING_ROWS,
      overflow: 'hidden',
    });
    expect(textOf(element)).toMatchObject({
      type: 'Text',
      props: {
        color: 'muted',
        italic: true,
        wrap: 'wrap',
        children: 'Thinking: Planning the run',
      },
    });
  });
});

interface CutMessage {
  messageType?: string;
  toolName?: string;
  status?: string;
}

interface CutsState {
  staticKey: number;
  drawnSessionId?: string;
  state: { baseStaticKey: number | string };
  cuts: Map<string, number[]>;
}

const readMode = payloadFunction<
  [
    (subscribe: symbol, snapshot: () => string | boolean) => string | boolean,
    symbol,
    () => { getToolOutputDisplay: () => string; getShowHookOutput: () => boolean },
    (initial: undefined) => { current: CutsState | undefined },
    number,
    string | undefined,
    (compute: () => CutMessage[]) => CutMessage[],
    (previous: Map<string, number[]>, messages: CutMessage[]) => CutMessage[],
    CutMessage[],
  ],
  { compact: boolean; stacked: boolean; baseStaticKey: number | string; messages: CutMessage[] }
>(
  ['ge', 'ad', 'f', 'S', 'O', 'B', 'y', 'ND', 'pe'],
  `let ${MODE}${CUTS.slice(0, -1)};return{compact:De,stacked:$ODstacked,baseStaticKey:He,messages:s1}`,
);

function readCuts(
  mode: string,
  previous: CutsState,
  {
    messages = [],
    staticKey,
    sessionId,
  }: {
    messages?: CutMessage[];
    staticKey?: number;
    sessionId?: string;
  } = {},
) {
  const subscription = Symbol('settings subscription');
  const snapshots: (string | boolean)[] = [];
  const priors: CutsState['cuts'][] = [];
  const result = readMode(
    (subscribe, snapshot) => {
      expect(subscribe).toBe(subscription);
      const value = snapshot();
      snapshots.push(value);
      return value;
    },
    subscription,
    () => ({ getToolOutputDisplay: () => mode, getShowHookOutput: () => true }),
    () => ({ current: previous }),
    staticKey ?? previous.staticKey,
    sessionId,
    (compute) => compute(),
    (prior, items) => {
      priors.push(prior);
      return items;
    },
    messages,
  );
  expect(snapshots).toEqual([mode, true]);
  return { ...result, prior: priors[0] };
}

describe('wiring', () => {
  const previous: CutsState = {
    staticKey: 1,
    drawnSessionId: 'original-session',
    state: { baseStaticKey: 1 },
    cuts: new Map([['previous', [4]]]),
  };

  test('streaming cuts skip thinking only in stacked; neither mode cuts tool calls', () => {
    const thinkingMessage = { messageType: 'thinking' };
    const reply = { messageType: 'text' };
    const call = { toolName: 'Read', status: 'executing' };
    const messages = [thinkingMessage, reply, call];
    expect(readCuts('stacked', previous, { messages }).messages).toEqual([reply]);
    expect(readCuts('expanded', previous, { messages }).messages).toEqual([thinkingMessage, reply]);
  });

  test('stacked preserves the stock session key and isolates its streaming cuts', () => {
    const sameSession = { sessionId: 'original-session' };
    const nextSession = { sessionId: 'next-session' };
    const unchanged = readCuts('expanded', previous, sameSession);
    const switched = readCuts('stacked', previous, sameSession);
    const resumed = readCuts('stacked', previous, nextSession);
    const parentReset = readCuts('stacked', previous, { ...nextSession, staticKey: 2 });
    expect(unchanged.baseStaticKey).toBe(1);
    expect(unchanged.prior).toBe(previous.cuts);
    expect(switched.baseStaticKey).toBe('1:stacked');
    expect(switched.prior?.size).toBe(0);
    expect(resumed.baseStaticKey).toBe('1@next-session:stacked');
    expect(parentReset.baseStaticKey).toBe('2:stacked');
    const stacked = { ...previous, state: { baseStaticKey: switched.baseStaticKey } };
    expect(readCuts('stacked', stacked, sameSession).prior).toBe(previous.cuts);
  });
});
