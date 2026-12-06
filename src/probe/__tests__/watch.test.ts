import { describe, expect, test } from 'bun:test';

import { watchPatches } from '../../patch/watch-patches.ts';
import { parseWatch } from '../watch.ts';

const LOG = [
  '100\tfsevent\trelevant\tsettings.json',
  '101\tfsevent\tignored\tlogs/droid.log',
  '102\tschedule\tsettings\t/Users/x/.factory',
  '150\tstatus\tready->refreshing\t122 commands',
  '300\tstatus\trefreshing->ready\t122 commands',
  '310\tcache-write\t/Users/x/.factory/cache/slash-command-catalogs/a.json',
].join('\n');

describe('parseWatch turns the log into counts a person can read', () => {
  const report = parseWatch(LOG);

  test('relevant and ignored events are separated', () => {
    expect(report.relevantEvents).toBe(1);
    expect(report.ignoredEvents).toBe(1);
  });

  test('a rescan is counted only when the status enters refreshing', () => {
    expect(report.rescans).toBe(1);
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
