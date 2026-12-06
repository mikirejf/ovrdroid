import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import { pureClock } from './clock-env.test-support.ts';
import { FooterWorld, SESSION } from './footer-harness.test-support.ts';
import { HELP, NOW, ResumeWorld, SETUP, TRUSTED_MS } from './resume-world.test-support.ts';
import { MINUTE_MS } from './warmer-harness.test-support.ts';

let footer: ResumeWorld;

beforeEach(() => {
  footer = new ResumeWorld();
});

afterEach(() => {
  FooterWorld.reset();
});

describe('what the pure part decides', () => {
  const { $ODCd: diff, $ODCv: view } = pureClock();
  const settled = { done: true, setup: SETUP };

  test('lists the differing keys in the current setup order', () => {
    const recorded = { ...SETUP, proxy: 'zzz', 'AGENTS.md': 'yyy' };

    expect(diff(recorded, SETUP)).toEqual(['proxy', 'AGENTS.md']);
  });

  test('ignores skills, droids and commands, which a resumed transcript replays', () => {
    const recorded = { ...SETUP, skills: 'old', droids: 'old', commands: 'old' };
    const current = { ...SETUP, droids: 'new', commands: 'new' };

    expect(diff(recorded, current)).toEqual([]);
    expect(diff(current, recorded)).toEqual([]);
  });

  test('says cold at once for an entry past the trusted window, whatever the setup', () => {
    const entry = { at: NOW - TRUSTED_MS, setup: null };

    expect(view(entry, NOW, { done: false, setup: null })).toEqual({
      text: 'cache cold',
      warn: true,
    });
  });

  test('says unchecked when either fingerprint is missing', () => {
    const unchecked = { text: 'cache unchecked', warn: true };

    expect(view({ at: NOW, setup: null }, NOW, settled)).toEqual(unchecked);
    expect(view({ at: NOW, setup: SETUP }, NOW, { done: true, setup: null })).toEqual(unchecked);
  });

  test('names the changed parts when the setups differ', () => {
    const entry = { at: NOW, setup: { ...SETUP, mcp: 'old' } };

    expect(view(entry, NOW, settled)).toEqual({ text: 'cache cold: mcp changed', warn: true });
  });

  test('hands over to the live countdown when the setups match', () => {
    expect(view({ at: NOW, setup: { ...SETUP } }, NOW, settled)).toBeNull();
  });
});

describe('a resumed session in the footer', () => {
  test('shows nothing until its file has been read, then re-renders by itself', async () => {
    footer.saved(10 * MINUTE_MS);

    expect(footer.render()).toBe(HELP);
    await footer.clock.loaded();

    expect(footer.text).toBe(`[cache checking] ${HELP}`);
  });

  test('says cold at once past the trusted window, and never runs the fingerprint', async () => {
    footer.saved(TRUSTED_MS + MINUTE_MS);

    expect(await footer.resumed()).toBe(`[cache cold] ${HELP}`);
    expect(footer.colorOf('cache cold')).toBe('warning');
    expect(footer.pending).toHaveLength(0);
    expect(footer.clock.fingerprintTimerArmed).toBe(false);
  });

  test('counts down like a live entry when the setups match', async () => {
    footer.saved(13 * MINUTE_MS + 1000);
    await footer.resumed();

    expect(await footer.fingerprint({ ...SETUP })).toBe(`[cache 31m] ${HELP}`);
    expect(footer.colorOf('cache 31m')).toBe('muted');
    expect(footer.pending.map((timer) => timer.delay)).toEqual([59 * 1000 + 1]);
    expect(footer.fireOnlyTimer()).toBe(`[cache 30m] ${HELP}`);
  });

  test('says unchecked when this process has no fingerprint', async () => {
    footer.saved(10 * MINUTE_MS);
    await footer.resumed();

    footer.clock.startFingerprint();
    footer.clock.reply(new Error('spawn move-work ENOENT'), '');
    await footer.clock.idle();

    expect(footer.text).toBe(`[cache unchecked] ${HELP}`);
    expect(footer.colorOf('cache unchecked')).toBe('warning');
  });

  test('goes cold on its own when the window ends while the setups match', async () => {
    footer.saved(TRUSTED_MS - 30 * 1000);
    await footer.resumed();
    await footer.fingerprint(SETUP);

    expect(footer.text).toBe(`[cache <1m] ${HELP}`);
    expect(footer.fireOnlyTimer()).toBe(`[cache cold] ${HELP}`);
  });

  test('keeps the live entry when the file arrives after a request', async () => {
    footer.saved(10 * MINUTE_MS, { ...SETUP, proxy: 'old' });
    footer.render();
    footer.runtime.record(SESSION, NOW);
    await footer.clock.loaded();

    expect(footer.render()).toBe(`[cache 44m] ${HELP}`);
  });
});
