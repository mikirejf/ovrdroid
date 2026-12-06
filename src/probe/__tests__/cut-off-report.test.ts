import { describe, expect, test } from 'bun:test';

import { cutOffVerdict, readCutOff } from '../cut-off-report.ts';
import { STUB_END } from '../stub-model.ts';

const HALF = 'A long answer about a small pipeline\n first section';
const FULL = `${HALF}\n${STUB_END}`;

describe('cutOffVerdict', () => {
  test('passes when the cut stream was asked for again and the full reply showed', () => {
    const verdict = cutOffVerdict(readCutOff(['title', 'cut', 'full'], [HALF, FULL]));

    expect(verdict.pass).toBe(true);
    expect(verdict.reason).toContain('2 requests');
  });

  test('fails when Droid kept the half reply after one request', () => {
    const verdict = cutOffVerdict(readCutOff(['title', 'cut'], [HALF]));

    expect(verdict.pass).toBe(false);
    expect(verdict.reason).toContain('kept the half reply');
  });
});
