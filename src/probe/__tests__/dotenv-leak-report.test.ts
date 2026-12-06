import { describe, expect, test } from 'bun:test';

import { parseEnvDump, plantsFor, readDotenvLeak } from '../dotenv-leak-report.ts';

const PLANTS = plantsFor('abc123');
const [, LOCAL] = PLANTS;
const BASE_ENV = 'PATH=/usr/bin\nHOME=/Users/someone\nTERM=xterm-256color\n';

function dumpWith(...lines: string[]): string {
  return `${BASE_ENV}${lines.join('\n')}\n`;
}

describe('plantsFor', () => {
  test('gives each file its own key and a value that carries the run token', () => {
    expect(PLANTS.map((plant) => plant.file)).toEqual(['.env', '.env.local']);
    expect(new Set(PLANTS.map((plant) => plant.key)).size).toBe(2);
    expect(PLANTS.every((plant) => plant.value.includes('abc123'))).toBe(true);
  });
});

describe('parseEnvDump', () => {
  test('reads KEY=VALUE lines and keeps an = inside a value', () => {
    expect(parseEnvDump('A=1\nB=x=y\nC=\n').get('B')).toBe('x=y');
    expect(parseEnvDump('A=1\nB=x=y\nC=\n').get('C')).toBe('');
  });

  test('ignores continuation lines of a multi-line value', () => {
    expect([...parseEnvDump('A=first\nsecond line\nB=2\n').keys()]).toEqual(['A', 'B']);
  });
});

describe('readDotenvLeak', () => {
  test('a planted value in the dump leaks, and names the file it came from', () => {
    const reading = readDotenvLeak(dumpWith(`${LOCAL.key}=${LOCAL.value}`), PLANTS);

    expect(reading.outcome).toBe('leaks');
    expect(reading.leaked).toEqual([LOCAL]);
  });

  test('an environment without the planted keys is clean', () => {
    expect(readDotenvLeak(BASE_ENV, PLANTS).outcome).toBe('clean');
  });
});
