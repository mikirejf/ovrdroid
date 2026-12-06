import { describe, expect, test } from 'bun:test';

import { launchEnv } from '../launch.ts';

describe('launchEnv', () => {
  const injected = {
    FACTORY_ENV: 'droid',
    FACTORY_DISABLE_SETTINGS_PERSISTENCE: 'true',
    DROID_PROFILE: '1',
    HERDR_PANE_ID: '7',
    FORCE_COLOR: '3',
    BUN_OPTIONS: '--cpu-prof',
  };

  test('strips injected names, keeps BUN_ and forces auto-update off', () => {
    for (const [key, value] of Object.entries(injected)) {
      Bun.env[key] = value;
    }
    try {
      const env = launchEnv();
      expect(env['BUN_OPTIONS']).toBe('--cpu-prof');
      expect(env['FORCE_COLOR']).toBeUndefined();
      expect(env['FACTORY_ENV']).toBeUndefined();
      expect(env['FACTORY_DISABLE_SETTINGS_PERSISTENCE']).toBeUndefined();
      expect(env['DROID_PROFILE']).toBeUndefined();
      expect(env['HERDR_PANE_ID']).toBeUndefined();
      expect(env['FACTORY_DROID_AUTO_UPDATE_ENABLED']).toBe('false');
      expect(env['TERM']).toBe('xterm-256color');
    } finally {
      for (const key of Object.keys(injected)) {
        Reflect.deleteProperty(Bun.env, key);
      }
    }
  });

  test('lets caller entries win', () => {
    expect(launchEnv({ TERM: 'dumb' })['TERM']).toBe('dumb');
  });
});
