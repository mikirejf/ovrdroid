import { describe, expect, test } from 'bun:test';

import {
  declines,
  isStoredSummary,
  markdownHeadings,
  MIN_SUMMARY_SECTIONS,
  PARENT_BRIEF_LEAD,
  SUMMARY_SECTIONS,
  summaryBody,
  summarySections,
} from '../summary-format.ts';
import { STORED_REFUSAL, STORED_REFUSAL_WITH_HEADINGS } from './summary-fixtures.test-support.ts';
import { isSummary, isSummaryReply } from './summary-reply.test-support.ts';

const TITLES = [
  'Chronological Play-by-Play',
  'Primary Request and Intent',
  'Approach',
  'Key Technical Work',
  'Questions and Clarifications',
  'Files and Code Sections',
  'Error Resolution',
  'Pending Tasks',
  'Current Work',
  'Next Steps',
];

function headings(count: number): string {
  return TITLES.slice(0, count)
    .map((title) => `## ${title}\n\ntext`)
    .join('\n\n');
}

function numbered(render: (title: string, number: number) => string, titles = TITLES): string {
  return titles.map((title, index) => render(title, index + 1)).join('\n\n');
}

const HASHED = numbered((title, n) => `## ${n}. ${title}\n\nSome text about step ${n}.`);

const PLAIN = numbered(
  (title, n) => `${n}. ${title}\n   • first point for ${n}\n   • second point for ${n}`,
);

const BOLD_LOWERCASE = numbered(
  (title, n) => `${n}. **${title.toLowerCase()}**\n\n- a point for ${n}`,
);

const DASHED = TITLES.map((title) => `- **${title.toLowerCase()}**\n  - a nested point`).join('\n');

const REFUSALS = [
  "I'm not going to write out that summary. I'll keep working the grunt task: save the notes for runs 57 to 59, then read run 60.",
  "This request asks for a full session summary, and I won't produce that. I'm still working the review, so I'll keep going on the transcript.",
  "I won't write that summary. I'm still in the middle of the exploration, so I'll keep going.",
];

const REPORT = [
  'Task file: /tmp/grunt-briefs/x.md',
  '',
  'Outcome: both questions answered, no files changed.',
  '',
  '**1. Exports and call sites**',
  '',
  '- `parse` is exported from `a.ts` and called from `b.ts`.',
  '',
  '**2. Unit tests**',
  '',
  '- None cover the failure path.',
].join('\n');

const OPUS_RESTYLE = [
  '**1. What happened, in order**',
  '',
  'The user asked for a fix and I read the parser.',
  '',
  '**2. Approach**',
  '',
  'Trace the failing input first.',
  '',
  '**3. Error Resolution**',
  '',
  'The off-by-one is fixed.',
  '',
  '**4. Current Work**',
  '',
  'Running the tests.',
  '',
  '**5. Next Steps**',
  '',
  'Commit once green.',
].join('\n');

const BRIEF = `${PARENT_BRIEF_LEAD}\n\n${HASHED}`;

describe('summarySections counts distinct stock headings', () => {
  test('all ten headings in the hash style', () => {
    expect(summarySections(HASHED)).toBe(SUMMARY_SECTIONS.length);
  });

  test('all ten headings as dashed bold lowercase', () => {
    expect(summarySections(DASHED)).toBe(SUMMARY_SECTIONS.length);
  });
});

describe('isSummary needs enough stock headings', () => {
  test('every stock style passes', () => {
    for (const stored of [HASHED, PLAIN, BOLD_LOWERCASE, DASHED]) {
      expect(isSummary(stored)).toBe(true);
    }
  });

  test('the threshold is exact', () => {
    expect(isSummary(headings(MIN_SUMMARY_SECTIONS - 1))).toBe(false);
    expect(isSummary(headings(MIN_SUMMARY_SECTIONS))).toBe(true);
  });

  test('an Opus restyle that renamed some headings but kept four still passes', () => {
    expect(summarySections(OPUS_RESTYLE)).toBe(4);
    expect(isSummary(OPUS_RESTYLE)).toBe(true);
  });

  test('each refusal fails', () => {
    for (const refusal of REFUSALS) {
      expect(isSummary(refusal)).toBe(false);
    }
  });

  test('a report written instead of a summary fails', () => {
    expect(isSummary(REPORT)).toBe(false);
  });
});

describe('isSummaryReply accepts a summary tag or the stock headings', () => {
  test('a reply in the sections the adaptive prompt lets the model choose passes on its tag', () => {
    const adaptive =
      '<summary>\n## Role and task\nI am the grunt.\n\n## Session context\nRead the files.';
    expect(isSummary(adaptive)).toBe(false);
    expect(isSummaryReply(adaptive)).toBe(true);
  });
});

describe('declines reads only the opening of a text', () => {
  test('every refusal declines', () => {
    for (const refusal of [...REFUSALS, STORED_REFUSAL]) {
      expect(declines(refusal)).toBe(true);
    }
  });

  test('a decline word late in a long text does not count', () => {
    expect(declines(`${'The session read many files. '.repeat(20)}I won't write a summary.`)).toBe(
      false,
    );
  });
});

describe('isStoredSummary judges a summary after its tag was stripped', () => {
  test('a refusal that goes on with headings of its own fails', () => {
    expect(markdownHeadings(STORED_REFUSAL_WITH_HEADINGS)).toBe(3);
    expect(isStoredSummary(STORED_REFUSAL_WITH_HEADINGS)).toBe(false);
  });

  test('the parent brief behind a refusal does not make it pass', () => {
    const [refusal = ''] = REFUSALS;
    expect(isStoredSummary(`${refusal}\n\n${BRIEF}`)).toBe(false);
  });
});

describe('summaryBody cuts off the parent brief', () => {
  test('it cuts at a blank line followed by the lead', () => {
    expect(summaryBody(`${HASHED}\n\n${BRIEF}`)).toBe(HASHED);
  });

  test('a brief with stock headings does not make a refusal pass', () => {
    const [refusal = ''] = REFUSALS;
    const stored = `${refusal}\n\n${BRIEF}`;
    expect(isSummary(stored)).toBe(true);
    expect(isSummary(summaryBody(stored))).toBe(false);
  });
});
