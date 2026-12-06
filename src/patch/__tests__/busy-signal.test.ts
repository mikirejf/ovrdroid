import { describe, expect, test } from 'bun:test';

import { busySignalPatches } from '../busy-signal-patches.ts';
import { pane } from './busy-signal-harness.test-support.ts';
import type { Agent } from './busy-signal-harness.test-support.ts';
import { describeStrayNames } from './payload.test-support.ts';

describeStrayNames(busySignalPatches);

const HERDR = { HERDR_ENV: '1', TERM_PROGRAM: 'herdr' };

const BUSY = '4;3;';
const IDLE = '4;0;';
const TICK_MS = 5000;
const CLEAR_MS = 1500;

const RUNNING: Agent = { sessionId: 'a', status: 'running' };
const SECOND: Agent = { sessionId: 'b', status: 'running' };

function shown(env: Record<string, string>) {
  const view = pane(env);
  view.setWorking('main', 'idle');
  view.show('main');
  return view;
}

describe('the progress signal is switched on by the terminal', () => {
  test('Herdr turns it on', () => {
    const herdr = shown(HERDR);
    herdr.setWorking('main', 'streaming');
    herdr.emit();
    expect(herdr.last()).toBe(BUSY);
  });

  test('another terminal gets nothing and subscribes to nothing', () => {
    const other = shown({ TERM_PROGRAM: 'iTerm.app' });
    other.setWorking('main', 'streaming');
    other.setAgents('main', [RUNNING]);
    other.emit();
    expect(other.payloads()).toEqual([]);
    expect(other.subscriptions()).toBe(0);
    expect(other.timers()).toBe(0);
  });
});

describe('the pane is busy while the main turn runs', () => {
  test('a session that is already working when it is shown writes busy at once', () => {
    const herdr = pane(HERDR);
    herdr.setWorking('main', 'streaming');
    herdr.show('main');
    expect(herdr.payloads()).toEqual([BUSY]);
  });

  test('busy is re-sent every five seconds', () => {
    const herdr = shown(HERDR);
    herdr.setWorking('main', 'streaming');
    herdr.emit();
    herdr.advance(TICK_MS * 2);
    expect(herdr.payloads()).toEqual([BUSY, BUSY, BUSY]);
  });

  test('a finished turn with no sub-agent clears it and stops the re-sending', () => {
    const herdr = shown(HERDR);
    herdr.setWorking('main', 'streaming');
    herdr.emit();
    herdr.setWorking('main', 'idle');
    herdr.emit();
    herdr.advance(CLEAR_MS);
    herdr.advance(TICK_MS * 2);
    expect(herdr.payloads()).toEqual([BUSY, IDLE]);
    expect(herdr.timers()).toBe(0);
  });
});

describe('the pane stays busy while only sub-agents run', () => {
  test('a turn that ends with a sub-agent running does not clear', () => {
    const herdr = shown(HERDR);
    herdr.setWorking('main', 'streaming');
    herdr.setAgents('main', [RUNNING]);
    herdr.emit();
    herdr.setWorking('main', 'idle');
    herdr.emit();
    herdr.advance(TICK_MS);
    expect(herdr.payloads()).toEqual([BUSY, BUSY]);
    expect(herdr.last()).toBe(BUSY);
  });
});

describe('the pane clears once the turn and every sub-agent are idle', () => {
  test('the last sub-agent finishing after the turn ended clears it', () => {
    const herdr = shown(HERDR);
    herdr.setAgents('main', [RUNNING, SECOND]);
    herdr.emit();
    herdr.setAgents('main', [{ ...RUNNING, status: 'idle' }, SECOND]);
    herdr.emit();
    expect(herdr.last()).toBe(BUSY);
    herdr.setAgents('main', [
      { ...RUNNING, status: 'idle' },
      { ...SECOND, status: 'idle' },
    ]);
    herdr.emit();
    expect(herdr.payloads()).toEqual([BUSY]);
    herdr.advance(CLEAR_MS);
    expect(herdr.payloads()).toEqual([BUSY, IDLE]);
    expect(herdr.timers()).toBe(0);
  });
});

function finished() {
  const herdr = shown(HERDR);
  herdr.setAgents('main', [RUNNING]);
  herdr.emit();
  herdr.setAgents('main', [{ ...RUNNING, status: 'idle' }]);
  herdr.emit();
  return herdr;
}

describe('the clear is delayed so a short idle gap never reaches the pane', () => {
  test('the clear is written once the delay has passed, and only once', () => {
    const herdr = finished();
    herdr.advance(CLEAR_MS - 1);
    expect(herdr.payloads()).toEqual([BUSY]);
    herdr.advance(1);
    herdr.advance(TICK_MS * 3);
    expect(herdr.payloads()).toEqual([BUSY, IDLE]);
  });

  test('busy again inside the window cancels the clear and writes nothing', () => {
    const herdr = finished();
    herdr.advance(CLEAR_MS - 1);
    herdr.setWorking('main', 'streaming');
    herdr.emit();
    herdr.advance(CLEAR_MS * 2);
    expect(herdr.payloads()).toEqual([BUSY]);
  });
});

describe('the pane ends at idle when the session switches or the process exits', () => {
  test('switching to an idle session clears a busy one', () => {
    const herdr = shown(HERDR);
    herdr.setAgents('main', [RUNNING]);
    herdr.emit();
    herdr.setWorking('next', 'idle');
    herdr.show('next');
    herdr.advance(CLEAR_MS);
    expect(herdr.payloads()).toEqual([BUSY, IDLE]);
  });

  test('exiting while busy ends with a clear', () => {
    const herdr = shown(HERDR);
    herdr.setAgents('main', [RUNNING]);
    herdr.emit();
    herdr.exit();
    expect(herdr.payloads()).toEqual([BUSY, IDLE]);
  });
});

describe('the subscription', () => {
  test('a throwing state manager does not break the render', () => {
    const herdr = pane(HERDR);
    herdr.setAgents(
      'main',
      Object.assign([], {
        [Symbol.iterator]: () => {
          throw new Error('roster unavailable');
        },
      }),
    );
    expect(() => herdr.show('main')).not.toThrow();
    expect(herdr.payloads()).toEqual([]);
  });
});
