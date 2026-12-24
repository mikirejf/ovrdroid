import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import { diffStatsPatches } from '../diff-stats-patches.ts';
import { FooterWorld } from './footer-harness.test-support.ts';
import { describeStrayNames, patchNamed, payloadFunction } from './payload.test-support.ts';

interface Run {
  ok: boolean;
  stdout: string;
  stderr: string;
}

type Runner = (cwd: string, command: string, args: string[]) => Run;

interface Stats {
  additions?: number;
  deletions?: number;
}

type State = Stats & { status: string };

interface PullRequest {
  url?: string;
  label?: string;
  changes: Stats | null;
}

interface FooterState {
  machine: { kind: string };
  pullRequest: PullRequest | null;
}

interface Outcome {
  status: 'error' | 'absent';
}

interface Service {
  published: State[];
  pendingDetection: object | null;
  stale: State | null;
  applyOutcome: (cwd: string, outcome: Outcome) => State | Promise<State>;
  $ODstats: (cwd: string) => Promise<Stats>;
}

type ServiceClass = new () => Service;

interface Part {
  text: string;
  color: string | undefined;
}

type Display = (pullRequest: PullRequest) => Part[];

const DETECTION = patchNamed(diffStatsPatches, 'diff-stats-without-pr');
const REACH = patchNamed(diffStatsPatches, 'diff-stats-reach-footer');
const DISPLAY = patchNamed(diffStatsPatches, 'diff-stats-footer-without-pr');

const SERVICE_FIELDS =
  'state={status:"idle"};stateCwd=null;pendingDetection=null;lastFound=null;lookupFailing=!1;stale=null;published=[];' +
  'publish(t,s){this.state=t;this.stateCwd=s;this.published.push(t);return t}';
const APPLY_OUTCOME = `applyOutcome(t,s){switch(s.status){case"error":${DETECTION.replace}t){return this.stale}`;
const CWD = '/repo';
const THEME = { gitAdditions: 'green', gitDeletions: 'red', toolName: 'orange' };

function diffSays(stdout: string | null): Runner {
  return (_cwd, _command, args) =>
    stdout !== null && args.includes('diff')
      ? { ok: true, stdout, stderr: '' }
      : { ok: false, stdout: '', stderr: 'fatal' };
}

const FAKE_STATS = diffSays(' 1 file changed, 4 insertions(+), 2 deletions(-)');
const BROKEN = diffSays(null);

const OBJECT_FORMATS = { sha1: 'sha1', sha256: 'sha256' };

function emptyTree(format: string | undefined): string {
  return format === undefined ? '..' : `empty-${format}`;
}

function serviceOver(runner: Runner, methods: string, onMachine = true): Service {
  const build = payloadFunction<
    [Runner, (value: never) => never, () => boolean, typeof emptyTree, typeof OBJECT_FORMATS],
    ServiceClass
  >(['f', 're', 'vn', 'kTe', 'OXe'], `return class{${SERVICE_FIELDS}${methods}}`);
  const Class = build(
    runner,
    (value) => value,
    () => onMachine,
    emptyTree,
    OBJECT_FORMATS,
  );
  return new Class();
}

async function published(runner: Runner, failing: boolean): Promise<State[]> {
  const service = serviceOver(runner, APPLY_OUTCOME);
  await service.applyOutcome(CWD, { status: failing ? 'error' : 'absent' });
  return service.published;
}

const display = payloadFunction<[typeof THEME], Display>(
  ['a'],
  'let rt=(text,style)=>({text,color:style?.color});' +
    `return function(l){${DISPLAY.replace}return[C]}`,
)(THEME);

const reach = payloadFunction<[FooterState, State], FooterState>(
  ['Rj', 'Nt'],
  `return ${REACH.replace}!0}}.state`,
);

describeStrayNames(diffStatsPatches);

describe('what the service publishes when no PR is found', () => {
  test('the not-found state carries the counts', async () => {
    expect(await published(FAKE_STATS, false)).toEqual([
      { status: 'not-found', additions: 4, deletions: 2 },
    ]);
  });

  test('a failed diff leaves the state as stock publishes it', async () => {
    expect(await published(BROKEN, false)).toEqual([{ status: 'not-found' }]);
    expect(await published(BROKEN, true)).toEqual([{ status: 'error' }]);
  });

  test('a failed lookup that keeps a recent PR publishes that PR without running git', async () => {
    const calls: string[][] = [];
    const runner: Runner = (cwd, command, args) => {
      calls.push(args);
      return FAKE_STATS(cwd, command, args);
    };
    const service = serviceOver(runner, APPLY_OUTCOME);
    const recent = { status: 'found', prUrl: 'u', prNumber: '7', additions: 9, deletions: 1 };
    service.stale = recent;
    await service.applyOutcome(CWD, { status: 'error' });

    expect(service.published).toEqual([recent]);
    expect(calls).toEqual([]);
  });

  test('on the machine it diffs with the repository attributes, as stock does', async () => {
    const calls: string[][] = [];
    const runner: Runner = (cwd, command, args) => {
      calls.push(args);
      return FAKE_STATS(cwd, command, args);
    };
    await serviceOver(runner, APPLY_OUTCOME).applyOutcome(CWD, { status: 'absent' });

    expect(calls.find((args) => args.includes('diff'))).toEqual([
      'diff',
      '--shortstat',
      'HEAD',
      '--',
    ]);
  });

  test('off the machine it ignores repository attributes, as stock does', async () => {
    const calls: string[][] = [];
    const runner: Runner = (cwd, command, args) => {
      calls.push(args);
      return args[0] === 'rev-parse'
        ? { ok: true, stdout: 'sha256', stderr: '' }
        : FAKE_STATS(cwd, command, args);
    };
    const service = serviceOver(runner, APPLY_OUTCOME, false);
    await service.applyOutcome(CWD, { status: 'absent' });

    expect(calls.find((args) => args.includes('diff'))).toEqual([
      '--attr-source=empty-sha256',
      'diff',
      '--shortstat',
      'HEAD',
      '--',
    ]);
    expect(service.published).toEqual([{ status: 'not-found', additions: 4, deletions: 2 }]);
  });

  test('a lookup overtaken by a newer one while counting publishes nothing', async () => {
    const service = serviceOver(FAKE_STATS, APPLY_OUTCOME);
    service.pendingDetection = {};
    const outcome = service.applyOutcome(CWD, { status: 'absent' });
    service.pendingDetection = {};
    await outcome;

    expect(service.published).toEqual([]);
  });
});

describe('what the footer shows', () => {
  const local: FooterState = { machine: { kind: 'local' }, pullRequest: null };
  const counted = { status: 'not-found', additions: 3, deletions: 1 };

  test('with no PR and counts, it shows plus and minus in the diff colours', () => {
    const { pullRequest } = reach(local, counted);

    expect(pullRequest).toEqual({ changes: counted });
    expect(pullRequest === null ? [] : display(pullRequest)).toEqual([
      { text: '+3', color: 'green' },
      { text: ' ', color: undefined },
      { text: '-1', color: 'red' },
    ]);
  });

  test('the counts stay out of the state the status line command reads', () => {
    reach(local, counted);

    expect(local.pullRequest).toBeNull();
  });

  test.each(['idle', 'loading', 'not-found', 'error'])(
    'with no counts while %s, it gets the stock state',
    (status) => {
      expect(reach(local, { status })).toBe(local);
    },
  );

  test('a remote session gets the stock state, as the counts belong to this machine', () => {
    const remote = { ...local, machine: { kind: 'remote' } };

    expect(reach(remote, counted)).toBe(remote);
  });

  test('a found PR is left to the stock code', () => {
    const pullRequest = { url: 'u', label: '#7', changes: { additions: 3, deletions: 1 } };
    const state = { ...local, pullRequest };

    expect(reach(state, { ...counted, status: 'found' })).toBe(state);
    expect(display(pullRequest)).toEqual([{ text: '#7', color: 'orange' }]);
  });
});

describe('when the PR service refreshes after a turn', () => {
  let footer: FooterWorld;

  beforeEach(() => {
    footer = new FooterWorld();
  });

  afterEach(() => {
    FooterWorld.reset();
  });

  test('it refreshes once when a turn ends', () => {
    footer.render('idle');
    footer.render('streaming');
    footer.render('idle');
    footer.runMicrotasks();

    expect(footer.prRefreshes).toBe(1);
  });

  test('a tool call in the middle of a turn is not the end of the turn', () => {
    footer.render('idle');
    footer.render('thinking');
    footer.render('executing_tool');
    footer.render('streaming');
    footer.runMicrotasks();

    expect(footer.prRefreshes).toBe(0);
  });

  test('each turn refreshes once', () => {
    footer.render('idle');
    for (let turn = 0; turn < 3; turn += 1) {
      footer.render('streaming');
      footer.render('idle');
    }
    footer.runMicrotasks();

    expect(footer.prRefreshes).toBe(3);
  });
});
