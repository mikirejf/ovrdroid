import { describe, expect, test } from 'bun:test';

import type { HeapRow } from '../heap.ts';
import type { Tick } from '../sampler.ts';
import {
  chooseType,
  hasSettled,
  isFinished,
  parseDroidName,
  readHeapPhases,
  readRun,
} from '../subagents.ts';

const MB = 1024;

interface TickOptions {
  rssMb: number;
  cpuMs: number;
  threads?: number;
  footprintMb?: number;
}

function tick(atMs: number, options: TickOptions): Tick {
  return {
    atMs,
    root: 1,
    threads: options.threads ?? 20,
    processes: [
      {
        pid: 1,
        ppid: 0,
        cpuMs: options.cpuMs,
        rssKib: options.rssMb * MB,
        command: 'droid',
        ...(options.footprintMb !== undefined && { footprintKib: options.footprintMb * MB }),
      },
    ],
  };
}

const SEND = 20_000;
const DONE = 50_000;

function cpuRate(at: number): number {
  if (at >= SEND && at < SEND + 10_000) {
    return 900;
  }
  return at >= SEND + 10_000 && at < DONE ? 300 : 100;
}

function rssAt(at: number): number {
  if (at >= SEND && at < SEND + 10_000) {
    return 800;
  }
  if (at >= SEND + 10_000 && at < DONE) {
    return 500;
  }
  return at >= DONE ? 440 : 300;
}

function steadyTicks(): Tick[] {
  const ticks: Tick[] = [];
  let cpuMs = 0;
  for (let at = 0; at <= 90_000; at += 1000) {
    const running = at >= SEND + 10_000 && at < DONE;
    cpuMs += at === 0 ? 0 : cpuRate(at - 1000);
    ticks.push(
      tick(at, {
        rssMb: rssAt(at),
        cpuMs,
        threads: running ? 28 : 20,
        ...(at % 10_000 === 0 && { footprintMb: rssAt(at) - 100 }),
      }),
    );
  }
  return ticks;
}

describe('isFinished reads the final reply from the screen', () => {
  test('the reply word is found', () => {
    expect(isFinished('some text\n● ALLDONE\n')).toBe(true);
  });

  test('a subagent that only said DONE does not end the run', () => {
    expect(isFinished('Task sleeper 1: DONE')).toBe(false);
  });
});

describe('the subagent type is checked against what is offered', () => {
  test('a name is read from the front matter', () => {
    expect(parseDroidName('---\nname: grunt\ndescription: x\n---\n# Grunt')).toBe('grunt');
  });

  test('a name below the front matter does not count', () => {
    expect(parseDroidName('---\ndescription: x\n---\nname: grunt')).toBeUndefined();
  });

  test('an offered type is used as asked', () => {
    expect(chooseType('grunt', ['grunt', 'worker'], 'worker')).toEqual({
      type: 'grunt',
      wanted: 'grunt',
      fellBack: false,
    });
  });

  test('a missing type falls back and says so', () => {
    expect(chooseType('grunt', ['worker', 'other'], 'worker')).toEqual({
      type: 'worker',
      wanted: 'grunt',
      fellBack: true,
    });
  });
});

describe('hasSettled waits until memory is back near the target', () => {
  test('still inflated is not settled', () => {
    expect(hasSettled([900, 900, 900, 900, 900, 900], 300)).toBe(false);
  });

  test('six quiet ticks in a row are settled', () => {
    expect(hasSettled([900, 800, 310, 305, 300, 320, 310, 300], 300)).toBe(true);
  });
});

describe('readRun splits a run into baseline, peak, running and after', () => {
  const timeline = {
    sendMs: SEND,
    doneMs: DONE,
    running: { fromMs: SEND, toMs: DONE },
    excluded: [],
  };
  const reading = readRun(steadyTicks(), timeline, 4);

  test('peak is the highest tick after sending', () => {
    expect(reading.rss?.peak).toBe(800 * MB);
  });

  test('running is the middle value once the spawn is over', () => {
    expect(reading.rss?.running).toBe(500 * MB);
  });
});

describe('heap phases and growth per subagent', () => {
  const rows: HeapRow[] = [0, 10_000, 25_000, 40_000, 60_000, 75_000].map((t, index) => ({
    t,
    pid: 1,
    rss: 0,
    heapUsed: 0,
    heapTotal: 0,
    external: 0,
    arrayBuffers: 0,
    jscHeap: (100 + index * 40) * 1_000_000,
    jscCapacity: undefined,
    jscExtra: undefined,
    objects: 1000 * (index + 1),
    top: undefined,
    costMs: undefined,
  }));
  const phases = readHeapPhases(rows, {
    sendMs: 20_000,
    doneMs: 50_000,
    running: { fromMs: 20_000, toMs: 50_000 },
    excluded: [],
  });

  test('the js heap has its own baseline and peak', () => {
    expect(phases.jsHeap?.baseline).toBe(120_000_000);
    expect(phases.jsHeap?.peak).toBe(220_000_000);
  });

  test('a sparse series is read at its last value inside the after span', () => {
    const sparse = rows.filter((row) => row.t !== 75_000);
    const timeline = {
      sendMs: 20_000,
      doneMs: 50_000,
      running: { fromMs: 20_000, toMs: 50_000 },
      excluded: [],
    };
    expect(readHeapPhases(sparse, timeline).objects?.after).toBe(5000);
  });
});
