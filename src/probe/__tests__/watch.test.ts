import { afterEach, describe, expect, test } from 'bun:test';

import { payloadFunction } from '../../patch/__tests__/payload.test-support.ts';
import { WATCH_VARIABLE, watchPatches } from '../../patch/watch-patches.ts';
import { formatWatch, parseWatch } from '../watch.ts';

const LOG = [
  '100\tfsevent\trelevant\tsettings.json',
  '101\tfsevent\tignored\tlogs/droid.log',
  '102\tschedule\tsettings\t/Users/x/.factory',
  '150\tstatus\tready->stale\t122 commands',
  '300\tstatus\tstale->ready\t122 commands',
  '305\tfsevent\trelevant\t(unknown)',
  '310\tcache-write\t/Users/x/.factory/cache/slash-command-catalogs/a.json',
].join('\n');

describe('parseWatch turns the log into counts a person can read', () => {
  const report = parseWatch(LOG);

  test('relevant and ignored events are separated', () => {
    expect(report.relevantEvents).toBe(2);
    expect(report.ignoredEvents).toBe(1);
  });

  test('a rescan is counted only when the status goes stale', () => {
    expect(report.rescans).toBe(1);
  });
});

describe('the table of a watch run', () => {
  const report = parseWatch(LOG);

  test('leaves out ignored file events and keeps every other row', () => {
    const table = formatWatch(report.rows);
    expect(table).not.toContain('logs/droid.log');
    expect(table.split('\n')).toHaveLength(report.rows.length - 1);
  });

  test('the summary still counts the ignored events and a file event without a path reads as a row', () => {
    expect(report.ignoredEvents).toBe(1);
    expect(report.rows.find((row) => row.subject === '(unknown)')?.detail).toBe('relevant');
  });
});

interface Host {
  isRelevantChange: (path: string) => boolean;
  isRelevantRootEntry: (path: string) => boolean;
  isSharedSkillPath: (path: string) => boolean;
  isSkillAttributionFile: (path: string) => boolean;
  scheduleChange: (renamed: boolean) => void;
}

type MemberEvent = (event: string, path: string | null) => void;

function fileEventOf(host: Host, written: string[]): MemberEvent {
  const fileSystem = {
    openSync: () => 9,
    writeSync: (_fd: number, row: string) => written.push(row),
  };
  const patch = watchPatches.find((candidate) => candidate.name === 'watch-fsevent');
  return payloadFunction<
    [object, () => typeof fileSystem, object, () => boolean, Host],
    MemberEvent
  >(
    ['process', 'require', 'performance', '$r', 'host'],
    `return (function(){return {onMemberEvent:(s,l)=>{${patch?.replace ?? ''}}}.onMemberEvent}).call(host)`,
  )(
    { env: { [WATCH_VARIABLE]: 'watch.tsv' } },
    () => fileSystem,
    { now: () => 12 },
    () => false,
    host,
  );
}

function stand() {
  const checks: string[] = [];
  const scheduled: boolean[] = [];
  const written: string[] = [];
  const host: Host = {
    isRelevantChange: (path) => {
      checks.push(path);
      return path === 'settings.json';
    },
    isRelevantRootEntry: () => false,
    isSharedSkillPath: () => false,
    isSkillAttributionFile: () => false,
    scheduleChange: (renamed) => {
      scheduled.push(renamed);
    },
  };
  return { checks, scheduled, written, event: fileEventOf(host, written) };
}

describe('the file event patch', () => {
  afterEach(() => {
    Reflect.deleteProperty(globalThis, '__owd');
  });

  test('decides relevance once, logs it and schedules only a relevant event', () => {
    const { checks, scheduled, written, event } = stand();
    event('rename', 'settings.json');
    event('change', 'logs/droid.log');
    expect(checks).toEqual(['settings.json', 'logs/droid.log']);
    expect(scheduled).toEqual([true]);
    expect(written).toEqual([
      '12\tfsevent\trelevant\tsettings.json\n',
      '12\tfsevent\tignored\tlogs/droid.log\n',
    ]);
  });

  test('an event with no path is relevant, is logged as unknown and schedules', () => {
    const { checks, scheduled, written, event } = stand();
    event('change', null);
    expect(checks).toEqual([]);
    expect(scheduled).toEqual([false]);
    expect(parseWatch(written.join('')).rows.map((row) => row.subject)).toEqual(['(unknown)']);
  });
});

describe('the watch patches stay anchored', () => {
  test('every patch has a distinct name', () => {
    const names = watchPatches.map((patch) => patch.name);
    expect(new Set(names).size).toBe(names.length);
  });

  test('the status patch logs before the early return that hides equal states', () => {
    const status = watchPatches.find((patch) => patch.name === 'watch-catalog-status');
    expect(status?.replace.indexOf('__owd("status')).toBeLessThan(
      status?.replace.indexOf('return!1') ?? 0,
    );
  });
});
