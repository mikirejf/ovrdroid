import { describe, expect, test } from 'bun:test';

import { compactionPatches } from '../compaction-patches.ts';
import { PARENT_BRIEF_LEAD, PARENT_NOTE, TASK_BRIEF_HEADER } from '../summary-format.ts';
import { patchNamed, payloadFunction } from './payload.test-support.ts';

interface Block {
  type: string;
  text?: string;
}

interface MessageEvent {
  type: 'message';
  message: { role: string; content: Block[] };
}

interface SessionService {
  getCallingSessionId: (sessionId: string) => string | undefined;
  getAllMessageEvents: (sessionId: string) => Promise<MessageEvent[]>;
}

type Log = (message: string, fields: { length: number }) => void;

const SUMMARY = '<summary>\n1. Primary Request and Intent\nFix it.\n</summary>\n\n- [ ] todo one';
const SESSION = 'child';
const BRIEF = [
  TASK_BRIEF_HEADER,
  '',
  'Subagent type: coder',
  '',
  '---BEGIN TASK FROM PARENT AGENT---',
  'Fix the bug in `a.ts`.',
  '  Keep   the spacing.',
  '---END TASK FROM PARENT AGENT---',
].join('\n');

const MCP_FAILED = [
  'MCP status: some server tools are unavailable. Droid will continue with the tools that are currently available.',
  '- sentry: failed: Authentication required.',
  '- next-dev-web: failed: Failed to connect to MCP server.',
].join('\n');
const MCP_SLOW =
  'MCP status: some servers did not finish loading within 5000ms and their tools are unavailable.\n- sentry: pending';
const ACTX = 'actx: this session is recording its context for the parent.';

const PATCH = patchNamed(compactionPatches, 'compaction-parent-brief');
const STOCK_END =
  'return s("[Compaction] Summarizer response OK, extracted summary",{length:ae.length}),$ODonInputTokens?.($ODinputTokens),ae}';
const BODY = STOCK_END.replace(PATCH.find, PATCH.replace);

const finish = payloadFunction<
  [Log, string, () => SessionService, string, ((tokens: number) => void) | undefined, number],
  Promise<string>
>(['s', 'ae', 'p', 'a', '$ODonInputTokens', '$ODinputTokens'], `return (async()=>{${BODY})()`);

function post(role: string, ...blocks: Block[]): MessageEvent {
  return { type: 'message', message: { role, content: blocks } };
}

function text(value: string): Block {
  return { type: 'text', text: value };
}

const SUBAGENT_EVENTS = [
  post('user'),
  post(
    'user',
    text('<system-reminder>\nskills\n</system-reminder>'),
    text('<system-reminder>\ninfo\n</system-reminder>'),
  ),
  post('user', text(BRIEF)),
  post('assistant', { type: 'tool_use' }),
  post('user', text('a later user message')),
];

function service(events: () => Promise<MessageEvent[]>, callingSessionId?: string): SessionService {
  return {
    getCallingSessionId: () => callingSessionId,
    getAllMessageEvents: events,
  };
}

async function finishWith(
  session: SessionService,
  onInputTokens?: (tokens: number) => void,
): Promise<{ summary: string; logged: number[] }> {
  const logged: number[] = [];
  const summary = await finish(
    (_message, fields) => {
      logged.push(fields.length);
    },
    SUMMARY,
    () => session,
    SESSION,
    onInputTokens,
    3000,
  );
  return { summary, logged };
}

describe('compaction-parent-brief', () => {
  test('preserves the stock input token callback after appending the brief', async () => {
    const tokens: number[] = [];
    const { summary } = await finishWith(
      service(async () => await Promise.resolve(SUBAGENT_EVENTS), 'parent'),
      (count) => {
        tokens.push(count);
      },
    );
    expect(tokens).toEqual([3000]);
    expect(summary).toBe(`${SUMMARY}\n\n${PARENT_BRIEF_LEAD}\n\n${BRIEF}\n\n${PARENT_NOTE}`);
  });

  test('takes the brief from a user message that mixes reminders and the brief', async () => {
    const events = [post('user', text('<system-reminder>\nx\n</system-reminder>'), text(BRIEF))];
    const { summary } = await finishWith(
      service(async () => await Promise.resolve(events), 'parent'),
    );
    expect(summary).toBe(`${SUMMARY}\n\n${PARENT_BRIEF_LEAD}\n\n${BRIEF}\n\n${PARENT_NOTE}`);
  });

  test.each([
    ['a failed-server notice', MCP_FAILED],
    ['a slow-server notice', MCP_SLOW],
    ['an actx notice', ACTX],
  ])('takes the brief after %s sent as its own user message', async (_name, notice) => {
    const events = [post('user', text(notice)), post('user', text(BRIEF))];
    const { summary } = await finishWith(
      service(async () => await Promise.resolve(events), 'parent'),
    );
    expect(summary).toBe(`${SUMMARY}\n\n${PARENT_BRIEF_LEAD}\n\n${BRIEF}\n\n${PARENT_NOTE}`);
  });

  test('a user text without the task header is never taken as the brief', async () => {
    const events = [
      post('user', text(MCP_FAILED)),
      post('user', text(ACTX), text('Fix the bug in a.ts without a header.')),
    ];
    const { summary } = await finishWith(
      service(async () => await Promise.resolve(events), 'parent'),
    );
    expect(summary).toBe(`${SUMMARY}\n\n${PARENT_NOTE}`);
  });

  test('a main session summary is returned as stock returns it', async () => {
    let reads = 0;
    const { summary, logged } = await finishWith(
      service(async () => {
        reads += 1;
        return await Promise.resolve(SUBAGENT_EVENTS);
      }),
    );
    expect(summary).toBe(SUMMARY);
    expect(reads).toBe(0);
    expect(logged).toEqual([SUMMARY.length]);
  });

  test('a session that cannot be read leaves the summary unchanged', async () => {
    const { summary } = await finishWith(
      service(async () => await Promise.reject(new Error('disk gone')), 'parent'),
    );
    expect(summary).toBe(SUMMARY);
  });
});
