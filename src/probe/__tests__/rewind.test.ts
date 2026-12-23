import { describe, expect, test } from 'bun:test';

import type {
  ActiveChatEvidence,
  ChatFiles,
  RewindEvidence,
  TaskRecord,
} from '../rewind-report.ts';
import {
  answerFor,
  describeRewind,
  hasNotice,
  observedCallId,
  readRewind,
  rewindVerdicts,
} from '../rewind-report.ts';

const OLD = 'old-chat';
const NEW = 'new-chat';
const CHECK_CALL = 'toolu_check';
const AFTER_CALL = 'toolu_after';
const AFTER_PROMPT = 'LAUNCH after';
const TITLE = 'Launch kept';

const TASK_TOOLS = [{ name: 'Task' }, { name: 'WaitFor' }];

type Block = Record<string, string | boolean>;

interface Message {
  role: string;
  content: string | readonly Block[];
}

function user(content: string | readonly Block[]): Message {
  return { role: 'user', content };
}

describe('the stub model', () => {
  test('reads Droid-assigned call IDs by input, not the IDs emitted by the stub', () => {
    const body = {
      messages: [
        user([{ type: 'tool_use', name: 'Task', id: 'not-an-assistant' }]),
        {
          role: 'assistant',
          content: [
            {
              type: 'tool_use',
              name: 'Task',
              id: 'call_0123456789abcdef_0',
              input: { description: 'kept' },
            },
          ],
        },
      ],
    };
    expect(observedCallId([body], 'Task', (input) => input.get('description') === 'kept')).toBe(
      'call_0123456789abcdef_0',
    );
    expect(observedCallId([body], 'WaitFor', () => true)).toBeUndefined();
    expect(observedCallId([body], 'Task', () => false)).toBeUndefined();
  });

  test('launches a task when the last prompt asks for one and the Task tool is offered', () => {
    const body = { tools: TASK_TOOLS, messages: [user([{ type: 'text', text: 'LAUNCH kept' }])] };
    expect(answerFor(body)).toEqual({ kind: 'launch', tag: 'kept' });
  });

  test('answers with text once the tool result is back', () => {
    const body = {
      tools: TASK_TOOLS,
      messages: [
        user('LAUNCH kept'),
        { role: 'assistant', content: [{ type: 'tool_use', id: 'a' }] },
        user([{ type: 'tool_result', tool_use_id: 'a' }]),
      ],
    };
    expect(answerFor(body)).toEqual({ kind: 'text' });
  });

  test('asks WaitFor about the named child, even with older launch prompts above', () => {
    const body = {
      tools: TASK_TOOLS,
      messages: [user('LAUNCH kept'), { role: 'assistant', content: 'ok' }, user('CHECK child-1')],
    };
    expect(answerFor(body)).toEqual({ kind: 'check', taskId: 'child-1' });
  });

  test('answers a title request with text, since it offers no Task tool', () => {
    expect(answerFor({ messages: [user('LAUNCH kept')] })).toEqual({ kind: 'text' });
  });

  test('recognises the subagent by its hold tag', () => {
    const body = { tools: TASK_TOOLS, messages: [user('hold:kept')] };
    expect(answerFor(body)).toEqual({ kind: 'child', tag: 'kept' });
  });

  test('answers a later parent prompt that is neither launch nor check with text', () => {
    const body = {
      tools: TASK_TOOLS,
      messages: [user('LAUNCH kept'), user('Background task completed.')],
    };
    expect(answerFor(body)).toEqual({ kind: 'text' });
  });
});

function line(message: Message): string {
  return JSON.stringify({ type: 'message', message });
}

function notice(child: string): string {
  return line(user([{ type: 'text', text: `Background task completed.\ntask_id: ${child}\n` }]));
}

function checkResult(content: string, extra: Record<string, boolean> = {}): string {
  return line(user([{ type: 'tool_result', tool_use_id: CHECK_CALL, content, ...extra }]));
}

function sessionStart(fields: Record<string, string>): string {
  return JSON.stringify({ type: 'session_start', ...fields });
}

function afterTurn(): string {
  return [
    line(user(AFTER_PROMPT)),
    line({ role: 'assistant', content: [{ type: 'tool_use', id: AFTER_CALL }] }),
  ].join('\n');
}

function settingsWith(children: readonly string[]): string {
  return JSON.stringify({
    childInclusiveTokenUsageBySessionId: Object.fromEntries(children.map((child) => [child, {}])),
  });
}

function task(parent: string, child: string): TaskRecord {
  return { parentSessionId: parent, childSessionId: child, status: 'completed' };
}

interface Run {
  old: ChatFiles;
  fresh: ChatFiles;
  keptParent: string;
  footer: readonly string[];
  active?: Partial<ActiveChatEvidence>;
}

function evidence(run: Run): RewindEvidence {
  return {
    oldChat: OLD,
    newChat: NEW,
    chats: { old: run.old, new: run.fresh },
    tasks: {
      kept: task(run.keptParent, 'child-kept'),
      quiet: task(run.keptParent, 'child-quiet'),
      cut: task(OLD, 'child-cut'),
      after: task(NEW, 'child-after'),
    },
    childTagParents: { kept: run.keptParent, quiet: run.keptParent, cut: OLD, after: NEW },
    footer: run.footer,
    checkCallId: CHECK_CALL,
    active: {
      prompt: AFTER_PROMPT,
      afterCallId: AFTER_CALL,
      keptChildTranscript: [sessionStart({ callingSessionId: OLD }), line(user('hold:kept'))].join(
        '\n',
      ),
      afterChildTranscript: sessionStart({ callingSessionId: NEW }),
      titleAtRewind: TITLE,
      titleAtEnd: TITLE,
      ...run.active,
    },
  };
}

const moved: Run = {
  old: { transcript: '', settings: '{}' },
  fresh: {
    transcript: [
      sessionStart({ title: TITLE }),
      checkResult('Task ID: child-kept\nStatus: running'),
      afterTurn(),
      notice('child-kept'),
      notice('child-quiet'),
      notice('child-after'),
    ].join('\n'),
    settings: settingsWith(['child-kept', 'child-quiet', 'child-after']),
  },
  keptParent: NEW,
  footer: ['╰──╯', ' 2 droids working   ↓ to view', '? for help'],
};

const leftBehind: Run = {
  old: { transcript: notice('child-kept'), settings: settingsWith(['child-kept']) },
  fresh: {
    transcript: [
      sessionStart({ title: TITLE }),
      checkResult(
        'Error: No Script run, pending call or Task in this session has the id `child-kept`. No Tasks of this session are loaded.',
        { is_error: true },
      ),
      afterTurn(),
    ].join('\n'),
    settings: settingsWith(['child-after']),
  },
  keptParent: OLD,
  footer: ['╰──╯', '1 config issue — /diagnostics'],
};

describe('reading a rewind run', () => {
  test('a run where the agent moved passes every check', () => {
    const reading = readRewind(evidence(moved));
    expect(reading.footerAgents).toBe(2);
    expect(reading.waitFor).toBe('found');
    expect(reading.tasks.kept).toEqual({
      started: true,
      storeParent: 'the new chat',
      tagParent: 'the new chat',
      notice: 'the new chat',
      tokens: 'the new chat',
    });
    expect(reading.tasks.cut.storeParent).toBe('the old chat');
    expect(rewindVerdicts(reading).every((verdict) => verdict.pass)).toBe(true);
  });

  test('a run where the agent stayed behind fails the footer, WaitFor and hand-over checks', () => {
    const verdicts = rewindVerdicts(readRewind(evidence(leftBehind)));
    expect(verdicts.map((verdict) => verdict.pass)).toEqual([
      true,
      false,
      false,
      true,
      false,
      false,
      true,
    ]);
    expect(describeRewind(verdicts)).toContain(
      'FAIL  the footer after the rewind shows 0 running agents instead of 2, so a running agent was left behind in the old chat',
    );
    expect(describeRewind(verdicts)).toContain('sent its completion notice to the old chat');
  });

  test('a footer that counts one of the two moved agents fails', () => {
    const reading = readRewind(
      evidence({ ...moved, footer: ['╰──╯', ' 1 droid working   ↓ to view'] }),
    );
    expect(reading.footerAgents).toBe(1);
    expect(rewindVerdicts(reading)[1]?.pass).toBe(false);
  });

  test('a moved agent whose notice and tokens arrive only when asked about fails', () => {
    const run = {
      ...moved,
      fresh: {
        transcript: moved.fresh.transcript.replace(notice('child-quiet'), ''),
        settings: settingsWith(['child-kept', 'child-after']),
      },
    };
    const failed = rewindVerdicts(readRewind(evidence(run))).filter((verdict) => !verdict.pass);
    expect(failed.map((verdict) => verdict.text)).toEqual([
      'the moved agent the new chat never asked about sent its completion notice to neither chat; its token count rolled up into neither chat; the task store names the new chat as its parent and its tag names the new chat',
    ]);
  });

  test('the launch result naming the task id is not its completion notice', () => {
    const launched = line(
      user([
        {
          type: 'tool_result',
          tool_use_id: 'toolu_kept',
          content: 'Task launched in background.\ntask_id: child-kept\n',
        },
      ]),
    );
    expect(hasNotice(launched, 'child-kept')).toBe(false);
    expect(hasNotice([launched, notice('child-kept')].join('\n'), 'child-kept')).toBe(true);
  });

  test('reads that the new chat stayed active through the next prompt', () => {
    expect(readRewind(evidence(moved)).active).toEqual({
      promptInNewChat: true,
      promptInMovedAgent: false,
      callInNewChat: true,
      newAgentParent: 'the new chat',
      titleAtRewind: TITLE,
      titleAtEnd: TITLE,
    });
  });

  test('a WaitFor call that never ran is reported as such', () => {
    const run = {
      ...moved,
      fresh: {
        ...moved.fresh,
        transcript: [sessionStart({ title: TITLE }), afterTurn()].join('\n'),
      },
    };
    expect(readRewind(evidence(run)).waitFor).toBe('not run');
  });

  test('a WaitFor call that answered with another error fails', () => {
    const run = {
      ...moved,
      fresh: {
        ...moved.fresh,
        transcript: checkResult('Error: Invalid WaitFor input', { is_error: true }),
      },
    };
    expect(readRewind(evidence(run)).waitFor).toBe('failed');
  });

  test('a cut agent whose notice reached the new chat fails', () => {
    const run = {
      ...moved,
      fresh: { ...moved.fresh, transcript: `${moved.fresh.transcript}\n${notice('child-cut')}` },
    };
    const verdicts = rewindVerdicts(readRewind(evidence(run)));
    expect(verdicts.at(-1)?.pass).toBe(false);
  });

  test('a run where the first agent never started says nothing was tested', () => {
    const { kept: _kept, ...tasks } = evidence(moved).tasks;
    const verdicts = rewindVerdicts(readRewind({ ...evidence(moved), tasks }));
    expect(verdicts).toEqual([
      {
        pass: false,
        text: 'the agent launched before the rewind never ran, so nothing was tested',
      },
    ]);
  });
});
