import { describe, expect, test } from 'bun:test';

import {
  describeBinary,
  describeRun,
  digestFindings,
  runResult,
  summariseBinary,
} from '../digest-run-report.ts';
import type { RunResult } from '../digest-run-report.ts';
import { aRun, KEY, parentTranscript } from './digest-run-fixtures.test-support.ts';
import {
  BRIEF,
  helperTranscript,
  NOTICE,
  summaryEnding,
} from './parent-brief-fixtures.test-support.ts';

function briefed(texts: readonly string[], summaries: readonly string[]) {
  return runResult({
    binary: 'droid-a',
    run: 1,
    parent: { id: 'parent', text: parentTranscript() },
    transcripts: [
      { id: 'parent', text: parentTranscript() },
      { id: 'grunt', text: helperTranscript(texts, summaries) },
    ],
    log: '',
    key: KEY,
    timedOut: false,
    seconds: 100,
  });
}

function forced(results: RunResult[]): string[] {
  return digestFindings(summariseBinary('droid-a', results), true);
}

function findings(results: RunResult[]): string[] {
  return digestFindings(summariseBinary('droid-a', results));
}

describe('the appended parent brief in a helper session', () => {
  test('reads the notice and the brief of every compaction from the helper transcript', () => {
    const result = briefed(
      [NOTICE, BRIEF],
      [summaryEnding(), summaryEnding(NOTICE), summaryEnding(), 'no brief appended'],
    );
    expect(result.noticeSeen).toBe(true);
    expect(result.briefs).toEqual(['matches', 'differs', 'matches', 'missing']);
  });

  test('sees no notice in a helper that started clean', () => {
    const result = briefed([BRIEF], [summaryEnding()]);
    expect(result.noticeSeen).toBe(false);
    expect(result.briefs).toEqual(['matches']);
  });

  test('describeRun and describeBinary say how many summaries end with the helper task', () => {
    const result = aRun(1, { noticeSeen: true, briefs: ['matches', 'differs'] });
    expect(describeRun(result)).toContain(
      "1 of 2 summaries end with the helper's task (1 differs); MCP notice came before the task brief; 0 Script calls",
    );
    expect(
      describeBinary(summariseBinary('droid-a', [result, aRun(2, { briefs: ['matches'] })])),
    ).toContain("  2 of 3 summaries end with the helper's task (1 differs)");
  });

  test('without --failing-mcp a missing notice or a differing brief is not a finding', () => {
    expect(findings([aRun(1, { noticeSeen: false, briefs: ['differs'] })])).toEqual([]);
  });

  test('with --failing-mcp every run needs the notice and every summary the helper brief', () => {
    expect(forced([aRun(1, { noticeSeen: true, briefs: ['matches'] })])).toEqual([]);
    expect(forced([aRun(1, { noticeSeen: false, briefs: ['matches'] })])).toEqual([
      'droid-a: runs 1 had no MCP status notice before the task brief, so the failing server did not exercise the bug',
    ]);
    expect(forced([aRun(1, { noticeSeen: true, briefs: ['differs'] })])).toEqual([
      "droid-a: 1 of 1 compaction summaries ended with a block that is not the helper's task brief",
    ]);
  });

  test('with --failing-mcp a run that logged a failed compaction and stored no summary fails', () => {
    const failed = aRun(1, { paths: ['error'], summaries: [], noticeSeen: true });
    expect(forced([aRun(2, { noticeSeen: true, briefs: ['matches'] }), failed])).toContain(
      'droid-a: runs 1 stored no compaction summary, so the brief was not tested',
    );
  });
});
