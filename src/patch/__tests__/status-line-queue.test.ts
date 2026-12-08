import { describe, expect, test } from 'bun:test';

import { modelSelectPatches } from '../model-select-patches.ts';
import { patchNamed, payloadFunction } from './payload.test-support.ts';

const QUEUE = patchNamed(modelSelectPatches, 'status-line-queue-drops-stale-snapshot');

interface Snapshot {
  effort: string;
}

interface Service {
  execute: (snapshot: Snapshot) => Promise<string>;
}

interface Run {
  effort: string;
  finish: () => void;
}

type ServiceClass = new (runs: Run[], gate: { open: boolean }) => Service;

function serviceWith(line: string): ServiceClass {
  return payloadFunction<[], ServiceClass>(
    [],
    `return class{
      constructor(runs,gate){this.runs=runs;this.gate=gate}
      tick=0;
      now(){return this.tick+=1000}
      lastExecutionTime=0;pendingExecution=null;pendingSnapshotKey=null;
      queuedExecution=null;queuedSnapshot=null;cachedResult=null;cachedSnapshotKey=null;
      buildSnapshotKey(t){return t.effort}
      runCommand(t){return this.gate.open?Promise.resolve(t.effort):new Promise((resolve)=>{this.runs.push({effort:t.effort,finish:()=>resolve(t.effort)})})}
      async execute(t){
        let e={};
        let n=this.buildSnapshotKey(t,e);
        ${line}
        if(this.now()-this.lastExecutionTime<300&&n===this.cachedSnapshotKey)return this.cachedResult;
        if(this.pendingExecution)return this.queuedSnapshot=t,this.queuedExecution??=this.pendingExecution.then(()=>this.executeQueuedSnapshot()),this.queuedExecution;
        return this.startExecution(e,t,n)
      }
      async startExecution(t,e,n){
        this.lastExecutionTime=this.now();this.cachedSnapshotKey=n;
        this.pendingExecution=this.runCommand(e);this.pendingSnapshotKey=n;
        try{return this.cachedResult=await this.pendingExecution,this.cachedResult}
        finally{this.pendingExecution=null,this.pendingSnapshotKey=null}
      }
      async executeQueuedSnapshot(){
        let t=this.queuedSnapshot;
        if(this.queuedExecution=null,this.queuedSnapshot=null,!t)return this.cachedResult;
        let e={};
        return this.startExecution(e,t,this.buildSnapshotKey(t,e))
      }
    }`,
  )();
}

async function shownAfter(line: string, efforts: readonly string[]): Promise<string[]> {
  const runs: Run[] = [];
  const gate = { open: false };
  const service = new (serviceWith(line))(runs, gate);
  const shown: string[] = [];
  const calls = efforts.map(async (effort) => {
    const result = await service.execute({ effort });
    shown.push(result);
  });
  await Promise.resolve();
  gate.open = true;
  for (const run of runs) {
    run.finish();
  }
  await Promise.all(calls);
  return shown;
}

const STOCK_LINE = QUEUE.find;
const PATCHED_LINE = QUEUE.replace;
const CYCLE = ['medium', 'high', 'xhigh', 'low', 'medium'];

describe('the status line service while a command runs and the effort cycles', () => {
  test('stock ends on a queued effort after Tab cycles back to the running one', async () => {
    const shown = await shownAfter(STOCK_LINE, CYCLE);
    expect(shown.at(-1)).toBe('low');
  });

  test('the patched service ends on the running effort', async () => {
    const shown = await shownAfter(PATCHED_LINE, CYCLE);
    expect(shown.at(-1)).toBe('medium');
  });

  test('a new effort still runs after the running command', async () => {
    const shown = await shownAfter(PATCHED_LINE, ['medium', 'high', 'xhigh']);
    expect(shown.at(-1)).toBe('xhigh');
  });

  test('the same effort as the running command shares its result', async () => {
    expect(await shownAfter(PATCHED_LINE, ['medium', 'medium'])).toEqual(['medium', 'medium']);
  });
});
