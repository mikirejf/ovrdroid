import { describe, expect, test } from 'bun:test';

import type { Tick } from '../sampler.ts';
import { activeSpan, parseRecord, serialiseRecord, timelineOf } from '../subagents-record.ts';

const MB = 1024;
const SEND = 20_000;
const DONE = 50_000;

function tickAt(atMs: number): Tick {
  return {
    atMs,
    root: 1,
    threads: 20,
    processes: [{ pid: 1, ppid: 0, cpuMs: atMs, rssKib: 300 * MB, command: 'droid' }],
  };
}

function steadyTicks(): Tick[] {
  return Array.from({ length: 91 }, (_, second) => tickAt(second * 1000));
}

function shell(pid: number, command: string) {
  return { pid, ppid: 1, cpuMs: 0, rssKib: 2 * MB, command };
}

describe('activeSpan finds when the sleep commands were running', () => {
  const SLEEP = 14;
  const run = { sendMs: SEND, doneMs: DONE, sleep: SLEEP, work: 'sleep' } as const;

  const inProcess = steadyTicks().map((entry) => {
    if (entry.atMs >= 30_000 && entry.atMs <= 44_000) {
      entry.processes.push(shell(2, `sleep ${SLEEP}`), shell(3, `sleep ${SLEEP}`));
    }
    if (entry.atMs === 25_000) {
      entry.processes.push(shell(9, 'sleep 2'));
    }
    return entry;
  });

  const outOfProcess = steadyTicks().map((entry) => {
    if (entry.atMs >= 28_000 && entry.atMs <= 46_000) {
      entry.processes.push({
        pid: 2,
        ppid: 1,
        cpuMs: 0,
        rssKib: 100 * MB,
        command: 'droid exec',
      });
    }
    if (entry.atMs >= 32_000 && entry.atMs <= 44_000) {
      entry.processes.push({ pid: 3, ppid: 2, cpuMs: 0, rssKib: 2 * MB, command: 'sleep 14' });
    }
    return entry;
  });

  test('in-process subagents, with only small shell children, are found', () => {
    expect(activeSpan(inProcess, run)).toEqual({ fromMs: 30_000, toMs: 44_000 });
  });

  test('out-of-process subagents are found by their sleep command too', () => {
    expect(activeSpan(outOfProcess, run)).toEqual({ fromMs: 32_000, toMs: 44_000 });
  });
});

describe('the run record round-trips through timeline.json', () => {
  const record = {
    sendMs: SEND,
    doneMs: DONE,
    excluded: [{ fromMs: 1000, toMs: 5000 }],
    count: 4,
    work: 'read' as const,
    sleep: 0,
    type: 'grunt',
  };

  test('what was written is read back', () => {
    expect(parseRecord(serialiseRecord(record))).toEqual(record);
  });

  test('the timeline is rebuilt from the ticks and the record', () => {
    const ticks = steadyTicks();
    expect(timelineOf(ticks, record)).toEqual({
      sendMs: SEND,
      doneMs: DONE,
      excluded: record.excluded,
      running: { fromMs: SEND, toMs: DONE },
    });
  });
});
