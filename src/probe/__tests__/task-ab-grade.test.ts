import { describe, expect, test } from 'bun:test';

import type { CallerExpectation } from '../task-ab-grade.ts';
import {
  firstClaimedCount,
  gradeCallers,
  gradeChain,
  gradeExplore,
  gradeFix,
} from '../task-ab-grade.ts';

const EXPECTED: CallerExpectation = {
  definedIn: 'src/amber-falcon.ts',
  callers: [
    { file: 'src/moss-lark.ts', calls: 3 },
    { file: 'src/jade-reed.ts', calls: 1 },
  ],
  decoys: ['src/kelp-iris.ts', 'src/dune-gust.ts'],
};

const RIGHT = [
  'Defined in src/amber-falcon.ts.',
  '- src/moss-lark.ts: 3 calls (lines 4, 9 and 14)',
  '- src/jade-reed.ts: once',
  'src/kelp-iris.ts calls settleInvoicePreview, a different function, so it is not a caller.',
  'src/dune-gust.ts only mentions the name in a string.',
].join('\n');

describe('gradeChain', () => {
  test('passes when the code is in the reply', () => {
    expect(gradeChain('The code is 4711.', '4711').pass).toBe(true);
  });

  test('fails when the code only appears inside a longer number', () => {
    expect(gradeChain('The code is 47112.', '4711').pass).toBe(false);
  });
});

describe('firstClaimedCount', () => {
  test('reads digits, words and x-suffixed counts', () => {
    expect(firstClaimedCount('3 calls')).toBe(3);
    expect(firstClaimedCount('called twice')).toBe(2);
    expect(firstClaimedCount('4x')).toBe(4);
  });

  test('has no claim without a count', () => {
    expect(firstClaimedCount('src/a.ts calls it')).toBeUndefined();
  });
});

describe('gradeCallers', () => {
  test('passes a reply with every count right and decoys excluded', () => {
    expect(gradeCallers(RIGHT, EXPECTED)).toEqual({
      pass: true,
      reason: 'named the definition and all 2 callers with the right counts, and no decoy',
    });
  });

  test('fails a decoy listed as a caller', () => {
    const grade = gradeCallers(`${RIGHT}\n- src/kelp-iris.ts: 2 calls`, EXPECTED);
    expect(grade.pass).toBe(false);
    expect(grade.reason).toContain('src/kelp-iris.ts');
  });
});

describe('gradeExplore', () => {
  const FILES = ['src/config/load.ts', 'src/config/validate.ts'];

  const PORT = 4821;

  test('passes when every file is named and the default port is given', () => {
    expect(
      gradeExplore(
        `load.ts reads it, then src/config/validate.ts checks it; the default is ${PORT}.`,
        FILES,
        PORT,
      ),
    ).toEqual({ pass: true, reason: 'named all 2 implementing files and the default port 4821' });
  });
});

describe('gradeFix', () => {
  const TEST_FILE = 'src/price.test.ts';
  const outcome = (file?: string, exit?: number) => ({
    reply: 'done',
    files: { [TEST_FILE]: file },
    testExit: exit,
  });

  test('passes when the tests pass and the test file is untouched', () => {
    expect(gradeFix(outcome('same', 0), TEST_FILE, 'same').pass).toBe(true);
  });

  test('fails tests that still fail', () => {
    expect(gradeFix(outcome('same', 1), TEST_FILE, 'same').reason).toContain('exit 1');
  });
});
