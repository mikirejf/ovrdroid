import { describe, expect, test } from 'bun:test';

import { patchSource } from '../../binary/apply.ts';
import { rootRenderPatches } from '../root-render-patches.ts';
import { sourceApp, STOCK } from './ink-frame-harness.test-support.ts';
import { payloadFunction } from './payload.test-support.ts';

interface Summary {
  decompSessionType?: string;
  decompMissionId?: string;
}

interface Host {
  summaries: Record<string, Summary | null>;
  reads: number;
}

interface Service {
  currentSessionId: string | undefined;
  currentDecompSessionType: string | undefined;
  currentDecompMissionId: string | undefined;
  sessionSettings: { tags: { role: string; missionId: string }[] | undefined };
  getDecompSessionType: () => string | undefined;
}

type ServiceClass = new (host: Host) => Service;

const METHOD_START = 'getDecompSessionType(){if(this.currentDecompSessionType)';
const METHOD = /^getDecompSessionType\(\)\{[\s\S]*?(?=getCurrentSessionTags\(\)\{)/u;
const TAG_HELPERS =
  /let \w+=(?<role>[\w$]+)\(this\.sessionSettings\.tags\);if\(\w+\)return this\.currentDecompSessionType=\w+,this\.currentDecompMissionId=(?<mission>[\w$]+)\(/u;

function methodIn(app: readonly { text: string }[]): string {
  const holder = app.find((module) => module.text.includes(METHOD_START));
  const method = METHOD.exec(holder?.text.slice(holder.text.indexOf(METHOD_START)) ?? '')?.[0];
  if (method === undefined) {
    throw new Error('the bundle has no getDecompSessionType method');
  }
  return method;
}

function serviceWith(method: string): ServiceClass {
  const helpers = TAG_HELPERS.exec(method)?.groups;
  const role = helpers?.['role'];
  const mission = helpers?.['mission'];
  if (role === undefined || mission === undefined) {
    throw new Error('the method does not read the tags through two helpers');
  }
  return payloadFunction<[], ServiceClass>(
    [],
    `const ${role}=(tags)=>tags?.[0]?.role,${mission}=(tags)=>tags?.[0]?.missionId;return class{currentSessionId;currentDecompSessionType;currentDecompMissionId;sessionSettings={tags:void 0};constructor(host){this.host=host}getSessionSummary(){this.host.reads+=1;return this.host.summaries[this.currentSessionId]??null}${method}}`,
  )();
}

type Step =
  | { kind: 'ask' }
  | { kind: 'session'; id: string | undefined }
  | { kind: 'tags'; role: string | undefined }
  | { kind: 'forget' }
  | { kind: 'summary'; id: string; value: Summary | null };

const ASK: Step = { kind: 'ask' };
const WORKER: Summary = { decompSessionType: 'worker', decompMissionId: 'mission-1' };
const ASKS_FIVE: readonly Step[] = [ASK, ASK, ASK, ASK, ASK];

function forgetType(service: Service): void {
  service.currentDecompSessionType = undefined;
  service.currentDecompMissionId = undefined;
}

function play(Class: ServiceClass, summaries: Host['summaries'], steps: readonly Step[]) {
  const host: Host = { summaries: { ...summaries }, reads: 0 };
  const service = new Class(host);
  const answers: (string | undefined)[] = [];
  for (const step of steps) {
    switch (step.kind) {
      case 'ask': {
        answers.push(service.getDecompSessionType());
        break;
      }
      case 'session': {
        service.currentSessionId = step.id;
        forgetType(service);
        break;
      }
      case 'tags': {
        service.sessionSettings.tags =
          step.role === undefined ? undefined : [{ role: step.role, missionId: 'tag-mission' }];
        break;
      }
      case 'forget': {
        forgetType(service);
        break;
      }
      case 'summary': {
        host.summaries[step.id] = step.value;
        break;
      }
    }
  }
  return {
    answers,
    reads: host.reads,
    type: service.currentDecompSessionType,
    mission: service.currentDecompMissionId,
  };
}

describe.skipIf(STOCK === undefined)('decomp-miss-cache', () => {
  const patchedText = methodIn(patchSource(sourceApp(), rootRenderPatches));
  const Stock = serviceWith(methodIn(sourceApp()));
  const Patched = serviceWith(patchedText);

  const both = (summaries: Host['summaries'], steps: readonly Step[]) => {
    const stock = play(Stock, summaries, steps);
    const patched = play(Patched, summaries, steps);
    expect({ ...patched, reads: 0 }).toEqual({ ...stock, reads: 0 });
    return { stock, patched };
  };

  test('a summary without a type is read once, where stock reads it every time', () => {
    const { stock, patched } = both({ s1: {} }, [{ kind: 'session', id: 's1' }, ...ASKS_FIVE]);
    expect(stock.reads).toBe(5);
    expect(patched.reads).toBe(1);
    expect(patched.answers).toEqual([undefined, undefined, undefined, undefined, undefined]);
  });

  test('a missing summary is read every time, so a file that appears later is seen', () => {
    const { stock, patched } = both({}, [
      { kind: 'session', id: 's1' },
      ASK,
      ASK,
      { kind: 'summary', id: 's1', value: WORKER },
      ASK,
      ASK,
    ]);
    expect(patched.answers).toEqual([undefined, undefined, 'worker', 'worker']);
    expect(patched.reads).toBe(3);
    expect(stock.reads).toBe(3);
  });

  test('a summary with a type gives the type and its mission, then stops reading', () => {
    const { patched } = both({ s1: WORKER }, [{ kind: 'session', id: 's1' }, ...ASKS_FIVE]);
    expect(patched.answers).toEqual(['worker', 'worker', 'worker', 'worker', 'worker']);
    expect(patched.mission).toBe('mission-1');
    expect(patched.reads).toBe(1);
  });

  test('a role in the tags wins on every call, even after a cached miss', () => {
    const { patched } = both({ s1: {} }, [
      { kind: 'session', id: 's1' },
      ASK,
      ASK,
      { kind: 'tags', role: 'orchestrator' },
      ASK,
      { kind: 'tags', role: undefined },
      { kind: 'forget' },
      ASK,
    ]);
    expect(patched.answers).toEqual([undefined, undefined, 'orchestrator', undefined]);
    expect(patched.reads).toBe(1);
  });

  test('a session switch drops the cached miss', () => {
    const { patched } = both({ s1: {}, s2: WORKER, s3: {} }, [
      { kind: 'session', id: 's1' },
      ASK,
      ASK,
      { kind: 'session', id: 's2' },
      ASK,
      ASK,
      { kind: 'session', id: 's3' },
      ASK,
      ASK,
    ]);
    expect(patched.answers).toEqual([
      undefined,
      undefined,
      'worker',
      'worker',
      undefined,
      undefined,
    ]);
    expect(patched.reads).toBe(3);
  });
});
