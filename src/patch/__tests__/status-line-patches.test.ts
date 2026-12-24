import { describe, expect, test } from 'bun:test';

import { modelSelectPatches } from '../model-select-patches.ts';
import { patchNamed, payloadFunction } from './payload.test-support.ts';

const KEEP = patchNamed(modelSelectPatches, 'status-line-stays-across-clear');

interface Config {
  command: string;
}

interface Job {
  config: Config;
  sessionId: string;
}

interface Latest {
  job: Job;
  display: string;
}

interface Line {
  config: Config;
  display: string;
}

interface Settings {
  statusLine: Config | undefined;
}

interface Render {
  sessionId: string | null;
  config: Config | undefined;
  latest: Latest | null;
}

type Hook = (render: Render) => Line | null;

const CONFIG: Config = { command: 'echo' };

function lineOver(source: string, settings: Settings): Hook {
  const stands: [(effect: () => void) => null, (left: Job, right: Job) => boolean, () => object] = [
    () => null,
    (left, right) =>
      left.sessionId === right.sessionId &&
      JSON.stringify(left.config) === JSON.stringify(right.config),
    () => ({ getStatusLine: () => settings.statusLine }),
  ];
  return payloadFunction<typeof stands, Hook>(
    ['cr', 'mke', 'E'],
    `let h={request(){}};return function({sessionId:D,config:C,latest:b}){let l=D===null?null:{sessionId:D};return ${source}`,
  )(...stands);
}

const FIRST: Latest = { job: { config: CONFIG, sessionId: 'first' }, display: 'main' };
const SHOWN: Line = { config: CONFIG, display: 'main' };

function started(source = KEEP.replace) {
  const settings: Settings = { statusLine: { ...CONFIG } };
  const line = lineOver(source, settings);
  expect(line({ sessionId: 'first', config: CONFIG, latest: FIRST })).toEqual(SHOWN);
  return { settings, line };
}

describe('the status line while /clear moves to a new session', () => {
  test('stock drops it until the command has run for the new session', () => {
    const { line } = started(KEEP.find);
    expect(line({ sessionId: 'second', config: CONFIG, latest: null })).toBeNull();
  });

  test('it stays while the switch is pending and while the new command runs', () => {
    const { line } = started();
    expect(line({ sessionId: null, config: undefined, latest: FIRST })).toEqual(SHOWN);
    expect(line({ sessionId: 'second', config: CONFIG, latest: null })).toEqual(SHOWN);
  });

  test('the result for the new session replaces it', () => {
    const { line } = started();
    const second = { job: { config: CONFIG, sessionId: 'second' }, display: 'feature' };
    line({ sessionId: 'second', config: CONFIG, latest: null });
    expect(line({ sessionId: 'second', config: CONFIG, latest: second })?.display).toBe('feature');
  });

  test.each([
    ['removed', undefined],
    ['changed', { command: 'date' }],
  ])('it goes away when the status line setting is %s', (_name, statusLine) => {
    const { settings, line } = started();
    settings.statusLine = statusLine;
    expect(line({ sessionId: 'first', config: statusLine, latest: null })).toBeNull();
  });

  test('nothing is shown before the first command has run', () => {
    const line = lineOver(KEEP.replace, { statusLine: CONFIG });
    expect(line({ sessionId: 'first', config: CONFIG, latest: null })).toBeNull();
  });
});
