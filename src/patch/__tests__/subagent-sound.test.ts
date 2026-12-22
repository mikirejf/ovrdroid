import { describe, expect, test } from 'bun:test';

import { payloadFunction } from './payload.test-support.ts';
import { completionHarness, patched, WAIT_SOUND } from './sound-harness.test-support.ts';

const TRIGGER_STOCK =
  'function dA(o){return o==="cancelled"||o==="permission_rejected"}' +
  'ne(()=>{if(!Ho)return;return F().subscribeToSessionNotifications(Ho,(tt)=>{if(tt.type==="agent_turn_completed"&&!dA(tt.reason))SZt()})},[Ho]);';

const trigger = patched(TRIGGER_STOCK, 'turn-end-reports-running-subagents');

interface Notification {
  type: string;
  reason?: string;
}

type Listener = (note: Notification) => null;

interface StateManager {
  name: string;
}

interface Sessions {
  getSessionStateManager: () => StateManager;
  subscribeToSessionNotifications: (id: string, next: Listener) => Cleanup;
}

interface Agent {
  status: 'running' | 'idle';
}

type ListAgents = (manager: StateManager, id: string) => Agent[];

type Cleanup = () => null;

function runEffect(effect: () => Cleanup): null {
  effect();
  return null;
}

interface TriggerHarness {
  fire: (note: Notification) => null;
  calls: boolean[];
}

const SESSION = 'session-1';

function triggerHarness(agents: Agent[]): TriggerHarness {
  const calls: boolean[] = [];
  let listener: Listener | undefined;
  const manager: StateManager = { name: 'state manager' };
  const sessions: Sessions = {
    getSessionStateManager: () => manager,
    subscribeToSessionNotifications: (_id, next) => {
      listener = next;
      return () => null;
    },
  };
  const listAgents: ListAgents = (given, id) => {
    expect(given).toBe(manager);
    expect(id).toBe(SESSION);
    return agents;
  };
  const report = (busy: boolean): null => {
    calls.push(busy);
    return null;
  };
  payloadFunction<[typeof runEffect, () => Sessions, ListAgents, typeof report, string], null>(
    ['ne', 'F', 'qme', 'SZt', 'Ho'],
    trigger,
  )(runEffect, () => sessions, listAgents, report, SESSION);
  return {
    fire: (note) => {
      listener?.(note);
      return null;
    },
    calls,
  };
}

describe('the completion callback chooses the sound', () => {
  test('without a running subagent it plays the completion sound', () => {
    const { finish, played } = completionHarness({ completionSound: 'fx-ok01' });
    finish(false);
    expect(played).toEqual([{ sound: 'fx-ok01', focus: 'always' }]);
  });

  test('with a running subagent it plays the wait sound from the sounds folder', () => {
    const { finish, played } = completionHarness({ completionSound: 'fx-ok01' });
    finish(true);
    expect(played).toEqual([{ sound: WAIT_SOUND, focus: 'always' }]);
  });
});

describe('the turn-end trigger reports whether subagents run', () => {
  test('a finished turn with a running subagent passes true', () => {
    const { fire, calls } = triggerHarness([{ status: 'idle' }, { status: 'running' }]);
    fire({ type: 'agent_turn_completed' });
    expect(calls).toEqual([true]);
  });

  test('a finished turn with no subagents passes false', () => {
    const { fire, calls } = triggerHarness([]);
    fire({ type: 'agent_turn_completed' });
    expect(calls).toEqual([false]);
  });

  test('a cancelled turn and other notifications stay silent', () => {
    const { fire, calls } = triggerHarness([{ status: 'running' }]);
    fire({ type: 'agent_turn_completed', reason: 'cancelled' });
    fire({ type: 'metadata_updated' });
    expect(calls).toEqual([]);
  });

  test('a turn that ends on a rejected permission stays silent', () => {
    const { fire, calls } = triggerHarness([{ status: 'running' }]);
    fire({ type: 'agent_turn_completed', reason: 'permission_rejected' });
    expect(calls).toEqual([]);
  });
});
