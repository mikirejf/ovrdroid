import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import { FooterWorld, OTHER_SESSION, SESSION } from './footer-harness.test-support.ts';
import { MINUTE_MS } from './warmer-harness.test-support.ts';

const SENT_AT = Date.UTC(2026, 8, 29, 12, 0, 0);
const TRUSTED_MS = 45 * MINUTE_MS;
const SECOND_MS = 1000;

let footer: FooterWorld;

beforeEach(() => {
  footer = new FooterWorld();
  FooterWorld.at(SENT_AT);
});

afterEach(() => {
  FooterWorld.reset();
});

function runTurn(sentAt: number, doneAt: number): void {
  FooterWorld.at(sentAt);
  footer.render('idle');
  footer.render('streaming');
  FooterWorld.at(doneAt);
  footer.render('idle');
}

describe('what the footer says', () => {
  test('shows the trusted 45 minutes minus the seconds already spent, right after a send', () => {
    FooterWorld.cache({ [SESSION]: SENT_AT });
    FooterWorld.at(SENT_AT + SECOND_MS);

    expect(footer.render()).toBe('[cache 44m] ? for help');
    expect(footer.colorOf('cache 44m')).toBe('muted');
  });

  test('says cold in the warning colour the moment the trusted window is up', () => {
    FooterWorld.cache({ [SESSION]: SENT_AT });
    FooterWorld.at(SENT_AT + TRUSTED_MS);

    expect(footer.render()).toBe('[cache cold] ? for help');
    expect(footer.colorOf('cache cold')).toBe('warning');
  });

  test('sits after the turn clock, separated by a comma', () => {
    FooterWorld.cache({ [SESSION]: SENT_AT });
    runTurn(SENT_AT, SENT_AT + 5 * SECOND_MS);

    expect(footer.render()).toBe('[\u2191<1m \u2193<1m, cache 44m] ? for help');
  });

  test('keeps the comma muted when the countdown turns cold', () => {
    runTurn(SENT_AT, SENT_AT);
    FooterWorld.cache({ [SESSION]: SENT_AT - TRUSTED_MS });

    expect(footer.render()).toBe('[\u2191<1m \u2193<1m, cache cold] ? for help');
    expect(footer.colorOf(',')).toBe('muted');
    expect(footer.colorOf('cache cold')).toBe('warning');
  });
});

describe('where the clocks sit in the footer', () => {
  const DURATION_AND_CONTEXT = '[\u23F1 21m 6s, context: 35%]';

  test('go between the duration and the context', () => {
    FooterWorld.cache({ [SESSION]: SENT_AT });
    runTurn(SENT_AT, SENT_AT + 5 * SECOND_MS);
    footer.bracket = DURATION_AND_CONTEXT;

    expect(footer.render()).toBe(
      '[\u23F1 21m 6s, \u2191<1m \u2193<1m, cache 44m, context: 35%] ? for help',
    );
  });

  test('leave the stock bracket untouched when there is nothing to show', () => {
    footer.bracket = DURATION_AND_CONTEXT;

    expect(footer.render()).toBe(`${DURATION_AND_CONTEXT} ? for help`);
    expect(footer.colorOf(DURATION_AND_CONTEXT)).toBe('muted');
  });
});

describe('when the footer wakes up', () => {
  test('wakes one millisecond past the cache minute boundary, so the digit has changed', () => {
    FooterWorld.cache({ [SESSION]: SENT_AT });
    FooterWorld.at(SENT_AT + 10 * SECOND_MS);
    footer.render();

    expect(footer.pending.map((timer) => timer.delay)).toEqual([50 * SECOND_MS + 1]);
    expect(footer.fireOnlyTimer()).toBe('[cache 43m] ? for help');
    expect(footer.pending.map((timer) => timer.delay)).toEqual([MINUTE_MS]);
  });

  test('wakes at the exact expiry moment to say cold, then sleeps', () => {
    FooterWorld.cache({ [SESSION]: SENT_AT });
    FooterWorld.at(SENT_AT + TRUSTED_MS - 55 * SECOND_MS);
    footer.render();

    expect(footer.pending.map((timer) => timer.delay)).toEqual([55 * SECOND_MS + 1]);
    expect(footer.fireOnlyTimer()).toBe('[cache cold] ? for help');
    expect(footer.pending).toHaveLength(0);
  });

  test('keeps the turn clock running after the cache goes cold', () => {
    runTurn(SENT_AT, SENT_AT);
    FooterWorld.cache({ [SESSION]: SENT_AT - 2 * TRUSTED_MS });
    FooterWorld.at(SENT_AT + 5 * SECOND_MS);
    footer.render();

    expect(footer.pending.map((timer) => timer.delay)).toEqual([55 * SECOND_MS]);
  });
});

describe('the keep warm segment', () => {
  test('shows the flame muted while waiting for the first request', () => {
    FooterWorld.keepWarm(SESSION);

    expect(footer.render()).toBe('[\u{1F525}] ? for help');
    expect(footer.colorOf('\u{1F525}')).toBe('muted');
    expect(footer.pending).toHaveLength(0);
  });

  test('shows the flame alone in the primary colour when a warm is armed', () => {
    FooterWorld.keepWarm(SESSION);
    FooterWorld.armed(SESSION);

    expect(footer.render()).toBe('[\u{1F525}] ? for help');
    expect(footer.colorOf('\u{1F525}')).toBe('primary');
    expect(footer.pending).toHaveLength(0);
  });

  test('follows the turn clock and the cache, separated by a muted comma', () => {
    FooterWorld.cache({ [SESSION]: SENT_AT });
    FooterWorld.keepWarm(SESSION);
    FooterWorld.armed(SESSION);
    runTurn(SENT_AT, SENT_AT + 5 * SECOND_MS);

    expect(footer.render()).toBe('[\u2191<1m \u2193<1m, cache 44m, \u{1F525}] ? for help');
    expect(footer.colorOf('\u{1F525}')).toBe('primary');
    expect(footer.colorOf(',')).toBe('muted');
    expect(footer.colorOf('cache 44m')).toBe('muted');
  });

  test('is absent when keep warm is on for another session only', () => {
    FooterWorld.keepWarm(OTHER_SESSION);

    expect(footer.render()).toBe('? for help');
  });
});
