import { describe, expect, test } from 'bun:test';

import { renderPatches } from '../render-patches.ts';
import { describeStrayNames, patchNamed, payloadFunction } from './payload.test-support.ts';

describeStrayNames(renderPatches);

interface Manager {
  renderLimit: number | null;
  expandUiMessages: () => boolean;
}

interface Store {
  getMessages: () => unknown[];
  notifyMessagesChanged: () => void;
}

type ManagerClass = new (store: Store) => Manager;

const EXPAND = patchNamed(renderPatches, 'resume-expand-once');

function managerClassWith(method: string): ManagerClass {
  return payloadFunction<[], ManagerClass>(
    [],
    `return class{renderLimit=30;constructor(t){this.store=t}getDisplayMessagesBeforeLimit(){return this.store.getMessages()}${method}}`,
  )();
}

function storeOf(count: number, notifications: { count: number }): Store {
  return {
    getMessages: () => Array.from({ length: count }, (_unused, index) => index),
    notifyMessagesChanged: () => {
      notifications.count += 1;
    },
  };
}

describe('resume-expand-once', () => {
  test('the first tick shows every message and ends the loop', () => {
    const Patched = managerClassWith(EXPAND.replace);
    const notifications = { count: 0 };
    const manager = new Patched(storeOf(677, notifications));
    expect(manager.expandUiMessages()).toBe(false);
    expect(manager.renderLimit).toBeNull();
    expect(notifications.count).toBe(1);
  });
});

interface Element {
  type: string;
  props: { scopeKey?: string; children?: Element; units?: string[] };
}

const MAIN_TRANSCRIPT = patchNamed(renderPatches, 'main-transcript-markdown-cache');

function transcriptWith(statement: string): Element {
  return payloadFunction<[], Element>(
    [],
    `const n=(type,props)=>({type,props}),bee="List",Yue="Scope",_1=["unit"],g=80,x=86,I1=1,Ge=!1,D=!0,_=[],V=[],x1={liveUnits:[]},iee=()=>void 0;return ${statement}`,
  )();
}

describe('main-transcript-markdown-cache', () => {
  test('the markdown scope leaves every committed list prop intact', () => {
    const stock = transcriptWith(MAIN_TRANSCRIPT.find);
    expect(stock.type).toBe('List');
    expect(stock.props.units).toEqual(['unit']);
    expect(transcriptWith(MAIN_TRANSCRIPT.replace)).toEqual({
      type: 'Scope',
      props: { scopeKey: 'main', children: stock },
    });
  });
});
