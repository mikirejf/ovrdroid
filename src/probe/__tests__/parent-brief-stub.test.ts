import { describe, expect, test } from 'bun:test';

import { TASK_BRIEF_HEADER } from '../../patch/summary-format.ts';
import { briefProbeFindings, describeBriefSession } from '../parent-brief-command.ts';
import { nextTurn } from '../parent-brief-stub.ts';
import type { StubTurn } from '../parent-brief-stub.ts';
import type { BriefSession } from '../parent-brief.ts';

const CHILD = `${TASK_BRIEF_HEADER}\n\nSubagent type: x`;

describe('nextTurn', () => {
  test('the parent first asks for the helper, then wraps up once a tool result came back', () => {
    expect(nextTurn('Run the sub-agent.', [])).toBe('parent-task');
    expect(nextTurn('Run the sub-agent. tool_result child done', ['parent-task'])).toBe(
      'parent-done',
    );
  });

  test('the helper reads once, then answers', () => {
    expect(nextTurn(CHILD, ['parent-task'])).toBe('child-read');
    expect(nextTurn(`${CHILD} tool_result`, ['parent-task', 'child-read'])).toBe('child-done');
  });

  test('a summary request from the helper is answered once, before anything else', () => {
    const before: StubTurn[] = ['parent-task', 'child-read'];
    expect(nextTurn(`${CHILD} Summarize the entire conversation above`, before)).toBe('summary');
    expect(
      nextTurn(`${CHILD} Summarize the entire conversation above`, [...before, 'summary']),
    ).toBe('child-done');
  });

  test('a title request is answered with a title, not a turn of the story', () => {
    expect(nextTurn('Start new chat', [])).toBe('title');
  });
});

function aSession(overrides: Partial<BriefSession> = {}): BriefSession {
  return { noticeSeen: true, briefs: ['matches'], turns: ['child-read', 'summary'], ...overrides };
}

describe('the parent-brief report', () => {
  test('passes a helper that saw the notice and ended its summary with its brief', () => {
    expect(briefProbeFindings('droid-a', aSession())).toEqual([]);
    expect(describeBriefSession('droid-a', aSession())).toBe(
      "droid-a; 1 of 1 summaries end with the helper's task; MCP notice came before the task brief; stub turns: child-read > summary",
    );
  });

  test('fails a helper that never compacted, as testing nothing', () => {
    const [finding] = briefProbeFindings('droid-a', aSession({ briefs: [] }));
    expect(finding).toBe(
      'droid-a: runs 1 stored no compaction summary, so the brief was not tested',
    );
    expect(describeBriefSession('droid-a', aSession({ briefs: [] }))).toContain(
      'the helper never compacted',
    );
  });

  test('fails a summary that ends with something else, and a session with no notice', () => {
    expect(
      briefProbeFindings('droid-a', aSession({ noticeSeen: false, briefs: ['differs'] })),
    ).toEqual([
      'droid-a: runs 1 had no MCP status notice before the task brief, so the failing server did not exercise the bug',
      "droid-a: 1 of 1 compaction summaries ended with a block that is not the helper's task brief",
    ]);
  });
});
