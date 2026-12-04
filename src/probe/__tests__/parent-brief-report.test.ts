import { describe, expect, test } from 'bun:test';

import {
  appendedBrief,
  PARENT_BRIEF_LEAD,
  PARENT_NOTE,
  summaryBody,
} from '../../patch/summary-format.ts';
import {
  briefFindings,
  briefState,
  briefStates,
  describeBriefs,
  noticeBeforeBrief,
  taskBriefOf,
  userTexts,
} from '../parent-brief-report.ts';
import {
  BRIEF,
  helperTranscript,
  NOTICE,
  NOTICE_CONTEXT,
  summaryEnding,
  SUMMARY,
  userMessage,
} from './parent-brief-fixtures.test-support.ts';

function stringContent(): string {
  return JSON.stringify({ type: 'message', message: { role: 'user', content: 'plain string' } });
}

describe('appendedBrief', () => {
  test('reads back what the patch appends, blank lines inside the brief included', () => {
    expect(appendedBrief(summaryEnding())).toBe(BRIEF);
  });

  test('is undefined for a summary with the note alone or nothing appended', () => {
    expect(appendedBrief(`${SUMMARY}\n\n${PARENT_NOTE}`)).toBeUndefined();
    expect(appendedBrief(SUMMARY)).toBeUndefined();
  });

  test('is undefined when the note does not close the summary', () => {
    expect(appendedBrief(`${SUMMARY}\n\n${PARENT_BRIEF_LEAD}\n\n${BRIEF}`)).toBeUndefined();
  });
});

describe('a stored summary whose body already holds the lead and an older brief', () => {
  const older = BRIEF.replace('Read-only lookup.', 'An older lookup.');
  const copied = `${SUMMARY}\n\n${PARENT_BRIEF_LEAD}\n\n${older}`;
  const stored = `${copied}\n\n${PARENT_BRIEF_LEAD}\n\n${BRIEF}\n\n${PARENT_NOTE}`;

  test('appendedBrief returns the brief the patch appended last', () => {
    expect(appendedBrief(stored)).toBe(BRIEF);
  });

  test('summaryBody cuts at the appended block and keeps the whole body', () => {
    expect(summaryBody(stored)).toBe(copied);
  });

  test('briefState compares the appended brief, not the model copy', () => {
    expect(briefState(stored, BRIEF)).toBe('matches');
    expect(briefState(stored, older)).toBe('differs');
  });
});

describe('reading the helper transcript', () => {
  const notified = helperTranscript(
    ['<system-reminder>\nx\n</system-reminder>', NOTICE, BRIEF],
    [],
  );

  test('lists the user text blocks in order and skips string content and junk', () => {
    const text = [notified, stringContent(), 'not json'].join('\n');
    expect(userTexts(text)).toEqual(['<system-reminder>\nx\n</system-reminder>', NOTICE, BRIEF]);
  });

  test('takes the first block that starts with the task header, whatever came before it', () => {
    expect(taskBriefOf(userTexts(notified))).toBe(BRIEF);
  });

  test('takes a brief the model never sees too, as the patch does', () => {
    const hidden = [helperTranscript([], []), userMessage(BRIEF, 'user_only')].join('\n');
    expect(taskBriefOf(userTexts(hidden))).toBe(BRIEF);
  });

  test('finds no brief in a transcript without a task header', () => {
    expect(taskBriefOf(userTexts(helperTranscript([NOTICE, 'Fix it.'], [])))).toBeUndefined();
  });

  test('sees the notice that sits before the brief', () => {
    expect(noticeBeforeBrief(userTexts(notified))).toBe(true);
    expect(
      noticeBeforeBrief([
        NOTICE.replace(
          'some server tools',
          'some servers did not finish loading within 5000ms and their tools',
        ),
        BRIEF,
      ]),
    ).toBe(true);
  });

  test('does not count the context block the model gets, a notice after the brief or none', () => {
    expect(noticeBeforeBrief([NOTICE_CONTEXT, BRIEF])).toBe(false);
    expect(noticeBeforeBrief([BRIEF, NOTICE])).toBe(false);
    expect(noticeBeforeBrief([BRIEF])).toBe(false);
  });
});

describe('briefState', () => {
  test.each([
    ['matches', summaryEnding(), BRIEF],
    ['differs', summaryEnding(NOTICE), BRIEF],
    ['differs', summaryEnding(BRIEF.replace('Read-only', 'Read only')), BRIEF],
    ['missing', `${SUMMARY}\n\n${PARENT_NOTE}`, BRIEF],
    ['no-task-brief', summaryEnding(), undefined],
  ] as const)('%s', (state, summary, brief) => {
    expect(briefState(summary, brief)).toBe(state);
  });

  test('briefStates compares every compaction with the one brief of the helper', () => {
    const transcript = helperTranscript([NOTICE, BRIEF], []);
    expect(briefStates(transcript, [summaryEnding(), summaryEnding(NOTICE), SUMMARY])).toEqual({
      noticeSeen: true,
      briefs: ['matches', 'differs', 'missing'],
    });
  });
});

describe('briefFindings', () => {
  const good = { run: 1, noticeSeen: true, briefs: ['matches', 'matches'] } as const;

  test('has none when every run saw the notice and every summary carries the brief', () => {
    expect(briefFindings('droid-a', [good, { ...good, run: 2 }])).toEqual([]);
  });

  test('fails a run that saw no notice, because the bug was not exercised', () => {
    expect(briefFindings('droid-a', [good, { ...good, run: 2, noticeSeen: false }])).toEqual([
      'droid-a: runs 2 had no MCP status notice before the task brief, so the failing server did not exercise the bug',
    ]);
  });

  test('fails a binary with no finished run', () => {
    expect(briefFindings('droid-a', [])).toEqual([
      'droid-a: no session finished, so the failing server did not exercise the bug',
    ]);
  });

  test('fails a run that stored no summary', () => {
    expect(briefFindings('droid-a', [good, { ...good, run: 2, briefs: [] }])).toEqual([
      'droid-a: runs 2 stored no compaction summary, so the brief was not tested',
    ]);
  });

  test('counts every summary that did not end with the brief', () => {
    const bad = { run: 2, noticeSeen: true, briefs: ['differs', 'missing', 'matches'] } as const;
    expect(briefFindings('droid-a', [good, bad])).toEqual([
      "droid-a: 1 of 5 compaction summaries ended with a block that is not the helper's task brief",
      "droid-a: 1 of 5 compaction summaries ended with no parent's-task block",
    ]);
  });
});

describe('describeBriefs', () => {
  test('says nothing for a run without compactions', () => {
    expect(describeBriefs([])).toBeUndefined();
  });

  test('counts the matches and names the rest', () => {
    expect(describeBriefs(['matches', 'matches'])).toBe(
      "2 of 2 summaries end with the helper's task",
    );
    expect(describeBriefs(['matches', 'differs', 'differs', 'missing'])).toBe(
      "1 of 4 summaries end with the helper's task (2 differs, 1 missing)",
    );
  });
});
