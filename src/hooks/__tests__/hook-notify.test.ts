import { afterAll, describe, expect, test } from 'bun:test';
import { writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import path from 'node:path';

import { FACTORY_SOUNDS } from '../../paths.ts';
import { makeTempDir } from '../../temp.ts';
import { isBackgroundSession } from '../background-session.ts';
import type { Surroundings } from '../notify-sound.ts';
import { playSound, readSound } from '../notify-sound.ts';

const base = makeTempDir('notify');

afterAll(async () => {
  await rm(base, { recursive: true, force: true });
});

function settingsFile(name: string, contents: string): string {
  const file = path.join(base, name);
  writeFileSync(file, contents);
  return file;
}

describe('readSound', () => {
  test('falls back to the default when the file is malformed', async () => {
    expect(await readSound(settingsFile('broken.json', '{ not json'))).toBe('fx-ack01');
  });

  test('reads the configured sound', async () => {
    expect(await readSound(settingsFile('set.json', '{"awaitingInputSound":"bell"}'))).toBe('bell');
  });
});

describe('isBackgroundSession', () => {
  test('a subagent session is background', async () => {
    const file = settingsFile(
      'subagent.json',
      '{"tags":[{"name":"subagent","metadata":{"callingSessionId":"x"}}]}',
    );
    expect(await isBackgroundSession(file)).toBe(true);
  });

  test('a droid exec session is background', async () => {
    expect(await isBackgroundSession(settingsFile('exec.json', '{"tags":[{"name":"exec"}]}'))).toBe(
      true,
    );
  });

  test('an untagged session is the user at the keyboard', async () => {
    expect(await isBackgroundSession(settingsFile('main.json', '{"model":"x"}'))).toBe(false);
  });
});

interface Launched {
  command: string;
  args: string[];
}

interface Heard {
  launched: Launched[];
  bells: number;
}

type Conditions = Partial<Pick<Surroundings, 'platform' | 'herdr' | 'herdrBinary'>>;

const HERDR_REQUEST = ['notification', 'show', 'Droid needs approval', '--sound', 'request'];

function hear(
  sound: string,
  { platform = 'darwin', herdr = false, herdrBinary = 'herdr' }: Conditions = {},
): Heard {
  const heard: Heard = { launched: [], bells: 0 };
  playSound(sound, {
    platform,
    herdr,
    herdrBinary,
    launch: (command, args) => {
      heard.launched.push({ command, args });
    },
    ringBell: () => {
      heard.bells += 1;
    },
  });
  return heard;
}

describe('playSound inside herdr', () => {
  test('asks herdr for the request sound', () => {
    expect(hear('fx-ack01', { herdr: true })).toEqual({
      launched: [{ command: 'herdr', args: HERDR_REQUEST }],
      bells: 0,
    });
  });

  test('a custom sound is ignored in favour of the request sound', () => {
    const heard = hear('/sounds/mine.wav', { herdr: true });
    expect(heard.launched).toEqual([{ command: 'herdr', args: HERDR_REQUEST }]);
  });

  test('bell still rings the terminal bell and does not call herdr', () => {
    expect(hear('bell', { herdr: true })).toEqual({ launched: [], bells: 1 });
  });
});

describe('playSound outside herdr', () => {
  test('a named sound plays through afplay on macOS', () => {
    expect(hear('fx-ack01')).toEqual({
      launched: [{ command: '/usr/bin/afplay', args: [path.join(FACTORY_SOUNDS, 'fx-ack01.wav')] }],
      bells: 0,
    });
  });

  test('a platform other than macOS stays silent', () => {
    expect(hear('fx-ack01', { platform: 'linux' })).toEqual({ launched: [], bells: 0 });
  });
});
