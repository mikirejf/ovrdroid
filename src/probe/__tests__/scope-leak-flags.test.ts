import { describe, expect, test } from 'bun:test';

import { FLAG_OBSERVE_MS, flagCoverage, flagLifecycle, flagOutcome } from '../scope-leak-flags.ts';
import type { FlagEvidence } from '../scope-leak-flags.ts';

function covered(): FlagEvidence {
  return {
    firstFlagMs: 1,
    armedMs: 65_001,
    flagRequests: [
      { atMs: 1, status: 503 },
      { atMs: 66_100, status: 200 },
    ],
    child: 'child',
    childStartedMs: 66_000,
    requestMs: 66_100,
    teardownMs: 67_000,
    hostClosedMs: 67_100,
    releasedMs: 70_100,
    responseChanged: true,
    aborted: false,
    observedMs: FLAG_OBSERVE_MS,
    exited: false,
    fatalMs: 0,
    fatal: '',
    failure: '',
  };
}
describe('flag coverage', () => {
  test('accepts a covered survival and a post-release scope crash', () => {
    expect(flagCoverage(covered())).toEqual([]);
    expect(flagOutcome(covered())).toBe('survived');
    expect(
      flagOutcome({
        ...covered(),
        exited: true,
        observedMs: 1,
        fatalMs: 70_101,
        fatal: 'Startup failed: Agent runtime scope is disposed',
      }),
    ).toBe('crashed');
  });
  test.each([
    { firstFlagMs: 0 },
    { armedMs: 0 },
    { armedMs: 65_000 },
    { flagRequests: [] },
    { flagRequests: [{ atMs: 1, status: 200 }] },
    { child: '' },
    { childStartedMs: 0 },
    { requestMs: 0 },
    { requestMs: 65_999 },
    { requestMs: 67_000 },
    { teardownMs: 0 },
    { hostClosedMs: 0 },
    { releasedMs: 70_099 },
    { responseChanged: false },
    { aborted: true },
    { observedMs: FLAG_OBSERVE_MS - 1 },
    { failure: 'timeout' },
    { exited: true },
    { exited: true, fatal: 'Agent runtime scope is disposed', fatalMs: 70_000 },
  ])('rejects missing or mistimed evidence %j', (override) => {
    expect(flagOutcome({ ...covered(), ...override })).toBe('unproven');
  });
});
function row(sessionId: string, message: string, { pid = 42, offsetMs = 0 } = {}) {
  const stamp = new Date(Date.parse('2026-11-10T16:00:00.000Z') + offsetMs).toISOString();
  return `[${stamp}] INFO: ${message} | Context: ${JSON.stringify({ sessionId, 'process.pid': pid })}\n`;
}
describe('flag lifecycle', () => {
  test('attributes the child start and multiline scope fatal to the correct pid', () => {
    const log =
      row('other', '[Daemon] Starting agent run', { pid: 5 }) +
      row('main', '[Daemon] Starting agent run') +
      row('child', '[Daemon] Starting agent run') +
      row('main', 'CLI startup failed\nError: Agent runtime scope is disposed');
    const reading = flagLifecycle(log, 42);
    expect(reading.main).toBe('main');
    expect(reading.child).toBe('child');
    expect(reading.childStartedMs).toBe(Date.parse('2026-11-10T16:00:00.000Z'));
    expect(reading.fatal).toContain('Agent runtime scope is disposed');
    expect(reading.fatalMs).toBe(reading.childStartedMs);
  });
});
