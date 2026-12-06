import { describe, expect, test } from 'bun:test';

import {
  answerFor,
  FIRST_CHILD_PROMPT,
  FIRST_CHILD_TITLE,
  LAUNCH_WORD,
  roleOf,
  ROSTER_TITLES,
  rosterVerdicts,
  SECOND_CHILD_PROMPT,
  SECOND_CHILD_TITLE,
} from '../roster-view-report.ts';

function text(words: string) {
  return { type: 'text', text: words };
}

function request(options: {
  first: string;
  tools?: string[];
  tail?: { role: string; content: object[] }[];
}) {
  return {
    tools: (options.tools ?? ['Read', 'Task']).map((name) => ({ name })),
    messages: [{ role: 'user', content: [text(options.first)] }, ...(options.tail ?? [])],
  };
}

const TOOL_RESULT = { role: 'user', content: [{ type: 'tool_result', content: 'done' }] };
const ASSISTANT = { role: 'assistant', content: [{ type: 'tool_use', name: 'Task' }] };

describe('the stub tells the three droids apart by their opening message', () => {
  test('the prompt is the main session', () => {
    expect(roleOf(request({ first: LAUNCH_WORD }))).toBe('main');
  });

  test('a message with none of the words is some other request', () => {
    expect(roleOf(request({ first: 'name this chat' }))).toBe('other');
  });
});

describe('what the stub answers', () => {
  test('the main session launches both children, then says ok after the results', () => {
    expect(answerFor(request({ first: LAUNCH_WORD }))).toBe('launch-children');
    expect(answerFor(request({ first: LAUNCH_WORD, tail: [ASSISTANT, TOOL_RESULT] }))).toBe('ok');
  });

  test('without the Task tool nothing is launched and both children stay held', () => {
    expect(answerFor(request({ first: LAUNCH_WORD, tools: ['Read'] }))).toBe('ok');
    for (const prompt of [FIRST_CHILD_PROMPT, SECOND_CHILD_PROMPT]) {
      expect(answerFor(request({ first: `${prompt}hold`, tools: ['Read'] }))).toBe('hold');
    }
  });
});

const MODEL = ROSTER_TITLES.model;

function screen(rows: string[]): string[] {
  return [
    `   Ovrdroid-roster-probe "${FIRST_CHILD_TITLE}"`,
    '╭──────╮',
    '│ Start new chat  2 droids │',
    '│   Filter agents │',
    ...rows,
    '╰──────╯',
  ];
}

const SIBLINGS = screen([
  `│ › ⠇ Ovrdroid-roster-probe: ${FIRST_CHILD_TITLE} · ${MODEL} (Dynamic)   now │`,
  `│   ⠇ Ovrdroid-roster-probe: ${SECOND_CHILD_TITLE} · ${MODEL} (Dynamic)   now │`,
]);

describe('the roster verdicts', () => {
  test('two sibling child rows with chips both pass', () => {
    const verdicts = rosterVerdicts(SIBLINGS, ROSTER_TITLES);
    expect(verdicts).toHaveLength(2);
    expect(verdicts.every((verdict) => verdict.pass)).toBe(true);
  });

  test('a missing second child row fails', () => {
    const lines = screen([`│ › ⠇ Ovrdroid-roster-probe: ${FIRST_CHILD_TITLE} · ${MODEL} │`]);
    const verdicts = rosterVerdicts(lines, ROSTER_TITLES);
    expect(verdicts.map((verdict) => verdict.pass)).toEqual([true, false]);
    expect(verdicts[1]?.text).toContain('not on screen');
  });
});
