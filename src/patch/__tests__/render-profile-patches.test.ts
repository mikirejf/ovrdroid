import { describe, expect, test } from 'bun:test';

import { applies, rebaseAll } from '../rebase.ts';
import { ownNames, reconcilerPatch, renderProfilePatches } from '../render-profile-patches.ts';
import { freeNames } from '../tokens.ts';
import { patchNamed, payloadFunction } from './payload.test-support.ts';
import { stockDroid } from './stock-scanner.test-support.ts';

const STAND_IN_RECONCILER =
  '"use strict";module.exports=function(config){var React=require("react"),Scheduler=require("scheduler");return{React,Scheduler,config}};';

type Factory = (config: { tag: string }) => object;

interface WorkingManager {
  droidWorkingState: string;
  anticipatedTurnId: string | undefined;
  updateDroidWorkingState: (state: string) => void;
}

function evaluateModule(source: string): Factory {
  return payloadFunction<[], Factory>(
    [],
    `const module={exports:{}};${source}return module.exports`,
  )();
}

describe('owning the library names', () => {
  const LIBRARY =
    'module.exports=function(config){b:for(var j=0;;j++){if(j>1)break b}var tag=config.tag,out={tag:tag,seen:[j]};a:{for(var i=0;i<5;i++){if(i===3)break a;out.seen.push(i)}}return out};';

  test('every short name becomes a payload name and the code does the same thing', () => {
    const owned = ownNames(LIBRARY);
    expect(freeNames(owned)).toEqual([]);
    const original = evaluateModule(LIBRARY);
    const renamed = evaluateModule(owned);
    expect(renamed({ tag: 'x' })).toEqual(original({ tag: 'x' }));
  });

  test('a short global would be renamed into a name nothing defines, so it fails the build', () => {
    expect(() => ownNames('module.exports=function(){return new URL("http://x").host};')).toThrow(
      'renaming changed what the code means',
    );
  });
});

describe.skipIf(stockDroid === undefined)('the render patches fit the shipped bundle', () => {
  const standIn = reconcilerPatch(() => STAND_IN_RECONCILER);
  const list = renderProfilePatches.map((patch) => (patch.name === standIn.name ? standIn : patch));
  const modules = (stockDroid ?? []).map((module) => module.text);

  test('working transitions record once without changing stock anticipated-turn handling', () => {
    const method =
      /updateDroidWorkingState\([\w$]+\)\{.*?\}(?=transitionDroidWorkingState\()/u.exec(
        modules.join('\n'),
      )?.[0];
    if (method === undefined) {
      throw new Error('stock working-state method not found');
    }
    const patch = patchNamed(list, 'render-profile-working');
    const [rebase] = rebaseAll([patch], [method]);
    if (rebase === undefined || !applies(rebase)) {
      throw new Error('working-state recorder did not rebase');
    }
    const states: string[] = [];
    const working = (_manager: WorkingManager, state: string): void => {
      states.push(state);
    };
    const manager = payloadFunction<[{ $ODr: { working: typeof working } }], WorkingManager>(
      ['globalThis'],
      `return{droidWorkingState:"idle",anticipatedTurnId:"turn",${method.replace(rebase.find, rebase.replace)}}`,
    )({ $ODr: { working } });
    manager.updateDroidWorkingState('idle');
    expect(manager.anticipatedTurnId).toBe('turn');
    expect(states).toEqual([]);
    manager.updateDroidWorkingState('thinking');
    expect(manager.anticipatedTurnId).toBeUndefined();
    expect(manager.droidWorkingState).toBe('thinking');
    expect(states).toEqual(['thinking']);
    manager.anticipatedTurnId = 'next-turn';
    manager.updateDroidWorkingState('thinking');
    expect(manager.anticipatedTurnId).toBeUndefined();
    expect(states).toEqual(['thinking']);
    manager.updateDroidWorkingState('idle');
    expect(manager.droidWorkingState).toBe('idle');
    expect(states).toEqual(['thinking', 'idle']);
  });
});
