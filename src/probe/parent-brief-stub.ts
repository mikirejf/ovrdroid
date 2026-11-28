import { TASK_BRIEF_HEADER } from '../patch/summary-format.ts';
import { streamEvents, TITLE_MARKER, toolEvents } from './stub-model.ts';

export const STUB_DROID = 'ovrdroid-brief-reader';

const SUMMARY_WORDS = ['Summarize the entire conversation', '<summary>'];
const SUMMARY_REPLY =
  '<summary>\n1. Primary Request and Intent:\nRead the file.\n\n2. Current Work:\nReading it.\n\n3. Next Steps:\nAnswer.\n</summary>';
const STUB_INPUT_TOKENS = '"input_tokens":1';
const REPORTED_INPUT_TOKENS = '"input_tokens":5000';

export type StubTurn =
  | 'parent-task'
  | 'parent-done'
  | 'child-read'
  | 'summary'
  | 'child-done'
  | 'title';

export function nextTurn(body: string, before: readonly StubTurn[]): StubTurn {
  if (body.includes(TASK_BRIEF_HEADER)) {
    if (!before.includes('summary') && SUMMARY_WORDS.some((words) => body.includes(words))) {
      return 'summary';
    }
    return before.includes('child-read') ? 'child-done' : 'child-read';
  }
  if (body.includes(TITLE_MARKER)) {
    return 'title';
  }
  return body.includes('tool_result') ? 'parent-done' : 'parent-task';
}

const EVENTS: Record<StubTurn, (bigFile: string) => string[]> = {
  'parent-task': () =>
    toolEvents({
      id: 'toolu_brief_task',
      name: 'Task',
      input: { subagent_type: STUB_DROID, description: 'Read a file', prompt: 'Read the file.' },
    }),
  'child-read': (bigFile) =>
    toolEvents({ id: 'toolu_brief_read', name: 'Read', input: { file_path: bigFile } }).map(
      (event) => event.replaceAll(STUB_INPUT_TOKENS, REPORTED_INPUT_TOKENS),
    ),
  summary: () => streamEvents([SUMMARY_REPLY]),
  title: () => streamEvents(['Stub title']),
  'child-done': () => streamEvents(['child done']),
  'parent-done': () => streamEvents(['parent done']),
};

export interface BriefStub {
  url: string;
  turns: () => readonly StubTurn[];
  stop: () => Promise<void>;
}

export function startBriefStub(bigFile: string): BriefStub {
  const turns: StubTurn[] = [];
  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    async fetch(request) {
      if (request.method !== 'POST' || !new URL(request.url).pathname.endsWith('/messages')) {
        return new Response('not found', { status: 404 });
      }
      const turn = nextTurn(await request.text(), turns);
      turns.push(turn);
      return new Response(EVENTS[turn](bigFile).join(''), {
        headers: { 'content-type': 'text/event-stream' },
      });
    },
  });
  return {
    url: `http://127.0.0.1:${server.port}`,
    turns: () => turns,
    stop: async () => {
      await server.stop(true);
    },
  };
}
