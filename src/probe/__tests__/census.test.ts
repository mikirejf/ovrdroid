import { describe, expect, test } from 'bun:test';

import {
  buildFamilies,
  findOrphans,
  medianOf,
  otherOrphansToShow,
  parseCommands,
  parseProcesses,
} from '../census.ts';

const BEFORE = [
  '  100     1  0:10.00  0:05.00     01:00 /Applications/Droid/droid',
  '  101   100  0:01.00  0:00.00     01:00 /Applications/Droid/droid',
  '  200     1  0:00.00  0:00.00  2-03:04:05 /usr/local/bin/node',
  '  300     1  0:00.00  0:00.00     05:00 /Applications/Google Chrome Helper',
].join('\n');

const AFTER = [
  '  100     1  0:20.00  0:05.00     01:10 /Applications/Droid/droid',
  '  101   100  0:01.00  0:00.00     01:10 /Applications/Droid/droid',
  '  200     1  0:00.00  0:00.00  2-03:04:15 /usr/local/bin/node',
  '  201     1  0:00.00  0:00.00     00:10 /usr/local/bin/node',
  '  300     1  0:00.00  0:00.00     05:10 /Applications/Google Chrome Helper',
].join('\n');

const FOOTPRINTS = new Map([
  [100, 300 * 1024],
  [101, 100 * 1024],
  [200, 50 * 1024],
  [201, 70 * 1024],
  [300, 10 * 1024],
]);

const COMMANDS = parseCommands(
  [
    '  100 /Applications/Droid/droid',
    '  200 node /Users/a/proj/server.js',
    '  201 /usr/local/bin/node /var/T/.tmpAbC/local.cjs --ipc-path /x',
    '  300 /Applications/Google Chrome Helper --type=gpu',
  ].join('\n'),
);

function families() {
  return buildFamilies({
    before: parseProcesses(BEFORE),
    after: parseProcesses(AFTER),
    footprints: FOOTPRINTS,
    windowS: 10,
  });
}

describe('parseProcesses', () => {
  test('reads pid, parent, cpu, age and the last path part with spaces', () => {
    const rows = parseProcesses(AFTER);
    expect(rows).toHaveLength(5);
    expect(rows[0]).toEqual({ pid: 100, ppid: 1, cpuMs: 25_000, age: '01:10', name: 'droid' });
    expect(rows[2]?.age).toBe('2-03:04:15');
    expect(rows[4]?.name).toBe('Google Chrome Helper');
  });

  test('skips lines that are not process rows', () => {
    expect(parseProcesses('garbage\n\n')).toEqual([]);
  });
});

describe('buildFamilies', () => {
  test('sums footprint and counts CPU cores from the change over the window', () => {
    const droid = families().find((family) => family.name === 'droid');
    expect(droid?.count).toBe(2);
    expect(droid?.totalKib).toBe(400 * 1024);
    expect(droid?.cores).toBeCloseTo(1, 5);
  });

  test('counts a process that appeared in the window as zero CPU', () => {
    const node = families().find((family) => family.name === 'node');
    expect(node?.count).toBe(2);
    expect(node?.cores).toBe(0);
  });
});

describe('medianOf', () => {
  test('takes the middle value, or the mean of the two middle values', () => {
    expect(medianOf([3, 1, 2])).toBe(2);
    expect(medianOf([4, 1, 2, 3])).toBe(2.5);
    expect(medianOf([])).toBe(0);
  });
});

describe('findOrphans', () => {
  const orphans = findOrphans({
    rows: parseProcesses(AFTER),
    commands: COMMANDS,
    footprints: FOOTPRINTS,
  });

  test('keeps parentless dev processes by footprint and drops the rest', () => {
    expect(orphans.map((orphan) => orphan.pid)).toEqual([201, 200]);
  });

  test('lists the other orphans for the working directory lookup', () => {
    expect(otherOrphansToShow(orphans, 5).map((orphan) => orphan.pid)).toEqual([200]);
  });
});
