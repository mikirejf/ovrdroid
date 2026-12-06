import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import { fileOf } from './clock-env.test-support.ts';
import { FooterWorld, SESSION } from './footer-harness.test-support.ts';
import {
  GRANDPARENT,
  HELP,
  NOW,
  PARENT,
  ResumeWorld,
  SETUP,
  TRUSTED_MS,
} from './resume-world.test-support.ts';
import { MINUTE_MS } from './warmer-harness.test-support.ts';

let footer: ResumeWorld;

beforeEach(() => {
  footer = new ResumeWorld();
});

afterEach(() => {
  FooterWorld.reset();
});

describe('a forked or rewound session in the footer', () => {
  test('inherits the parent setup and counts from the fork last message when that is older', async () => {
    footer.saveFor(PARENT, 10 * MINUTE_MS, { ...SETUP, proxy: 'old' });
    footer.transcript(SESSION, PARENT, [20 * MINUTE_MS, 15 * MINUTE_MS - 1000]);

    expect(await footer.resumed()).toBe(`[cache checking] ${HELP}`);
    expect(await footer.fingerprint({ ...SETUP, proxy: 'old' })).toBe(`[cache 30m] ${HELP}`);
    expect(footer.clock.files.has(fileOf(SESSION))).toBe(false);
  });

  test('names what changed against the setup the parent recorded', async () => {
    footer.saveFor(PARENT, 10 * MINUTE_MS, { ...SETUP, proxy: 'old' });
    footer.transcript(SESSION, PARENT, [12 * MINUTE_MS]);
    await footer.resumed();

    expect(await footer.fingerprint(SETUP)).toBe(`[cache cold: proxy changed] ${HELP}`);
  });

  test('counts from the parent request when the fork last message is newer', async () => {
    footer.saveFor(PARENT, 10 * MINUTE_MS - 1000);
    footer.transcript(SESSION, PARENT, [2 * MINUTE_MS]);
    await footer.resumed();

    expect(await footer.fingerprint(SETUP)).toBe(`[cache 35m] ${HELP}`);
  });

  test('says cold at once when the fork last message is past the trusted window', async () => {
    footer.saveFor(PARENT, 10 * MINUTE_MS);
    footer.transcript(SESSION, PARENT, [TRUSTED_MS + MINUTE_MS]);

    expect(await footer.resumed()).toBe(`[cache cold] ${HELP}`);
    expect(footer.clock.fingerprintTimerArmed).toBe(false);
  });

  test('shows nothing and logs nothing when no ancestor has a file', async () => {
    footer.transcript(PARENT, GRANDPARENT, [11 * MINUTE_MS]);
    footer.transcript(GRANDPARENT, undefined, [12 * MINUTE_MS]);
    footer.transcript(SESSION, PARENT, [11 * MINUTE_MS]);

    expect(await footer.resumed()).toBe(HELP);
    expect(footer.clock.logged).toHaveLength(0);
    expect(footer.clock.fingerprintTimerArmed).toBe(false);
  });

  test('keeps the live entry when a request arrives before the transcript is read', async () => {
    footer.saveFor(PARENT, 10 * MINUTE_MS, { ...SETUP, proxy: 'old' });
    footer.transcript(SESSION, PARENT, [11 * MINUTE_MS]);
    footer.render();
    footer.runtime.record(SESSION, NOW);
    await footer.clock.loaded();

    expect(footer.render()).toBe(`[cache 44m] ${HELP}`);
  });

  test('ignores resume hook records that never reach the model', async () => {
    footer.saveFor(PARENT, 10 * MINUTE_MS);
    footer.transcript(SESSION, PARENT, [51 * MINUTE_MS]);
    footer.appendHookRecord(SESSION, 2 * MINUTE_MS);

    expect(await footer.resumed()).toBe(`[cache cold] ${HELP}`);
  });

  test('logs a file whose timestamp is neither a number nor null', async () => {
    footer.clock.files.set(fileOf(SESSION), '{"at":"soon"}');

    expect(await footer.resumed()).toBe(HELP);
    expect(footer.clock.logged.map((line) => line.message)).toEqual([
      '[ovrdroid] cache clock load failed',
    ]);
  });
});
