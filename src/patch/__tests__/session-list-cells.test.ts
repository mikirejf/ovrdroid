import { describe, expect, test } from 'bun:test';

import { picker } from './session-mention-harness.test-support.ts';
import {
  contextLine,
  transcript,
  transcriptWith,
  userLine,
} from './session-mention-transcript.test-support.ts';

const STATUS = '% git status --short --branch';

function statusOf(line: string): string {
  return `<context>\n${STATUS}\n## ${line}\n\n% git log --oneline -5\nabc fix\n</context>`;
}

describe('the branch is the one git status printed in the first context message', () => {
  test.each([
    ['main...origin/main', 'main'],
    ['feat/session-list...origin/feat/session-list [ahead 2, behind 1]', 'feat/session-list'],
    ['scratch', 'scratch'],
    ['No commits yet on fresh', 'fresh'],
  ])('%j is %j', (line, branch) => {
    expect(picker.$ODstatusBranch(statusOf(line))).toBe(branch);
  });

  test('a detached HEAD has no branch', () => {
    expect(picker.$ODstatusBranch(statusOf('HEAD (no branch)'))).toBeNull();
  });

  test('the transcript read returns the branch next to the first message', () => {
    const raw = transcriptWith(contextLine(statusOf('main...origin/main')), userLine('fix it'));
    expect(picker.$ODsessionText(raw)).toMatchObject({ text: 'fix it', branch: 'main' });
  });

  test('a later context message never replaces the first one', () => {
    const later = contextLine(statusOf('other'), 'context-m2');
    const raw = transcriptWith(contextLine('no status here'), later, userLine('fix it'));
    expect(picker.$ODsessionText(raw).branch).toBeNull();
  });
});

describe('the first message is cleaned for display', () => {
  test('a leading /delegate goes, one later in the text stays', () => {
    expect(picker.$ODshown('/delegate run /delegate again')).toBe('run /delegate again');
  });

  test('every system block is gone and whitespace collapses', () => {
    const typed = userLine('<system-anything>\nx\n</system-anything>\nfix\n\n the  lag');
    expect(picker.$ODsessionText(transcript(typed)).text).toBe('fix the lag');
  });

  test('a system block left open runs to the end of the message', () => {
    const typed = userLine('fix the lag\n<system-reminder>\nnever closed');
    expect(picker.$ODsessionText(transcript(typed)).text).toBe('fix the lag');
  });
});

describe('wrapping the first message', () => {
  test('every line fits in cells, wide characters too', () => {
    for (const line of picker.$ODwrap(`${'\u7D44'.repeat(30)} x`, 9, 4)) {
      expect(Bun.stringWidth(line)).toBeLessThanOrEqual(9);
    }
  });
});
