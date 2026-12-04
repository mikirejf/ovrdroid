import { FIXTURE_TOOL } from './mcp-fixture.ts';
import type { FixtureMark } from './mcp-fixture.ts';
import type { ToolCall } from './stub-model.ts';

export interface Exchange {
  heardAt: number;
  repliedAt: number;
  body: unknown;
  call?: ToolCall | undefined;
}

export type CallPath = 'tool' | 'script';

export interface CallSpans {
  path: CallPath;
  toAnswerMs: number;
  toResultMs: number;
}

export function spansBetween(
  calling: Exchange & { call: ToolCall },
  resulting: Exchange,
  marks: readonly FixtureMark[],
): CallSpans | undefined {
  const answered = marks.find(
    (mark) =>
      mark.event === 'answered' && mark.at >= calling.repliedAt && mark.at <= resulting.heardAt,
  );
  if (answered === undefined) {
    return undefined;
  }
  return {
    path: calling.call.name === 'Script' ? 'script' : 'tool',
    toAnswerMs: answered.at - calling.repliedAt,
    toResultMs: resulting.heardAt - answered.at,
  };
}

const PATH_WORDS = { tool: 'as a top-level tool', script: 'inside a Script' } as const;

export function describeSpans(spans: CallSpans | undefined): string {
  if (spans === undefined) {
    return `no call timing: the fixture recorded no answer between the model's ${FIXTURE_TOOL} call and its result`;
  }
  return `${FIXTURE_TOOL} called ${PATH_WORDS[spans.path]}: the server answered ${spans.toAnswerMs}ms after the model's call, and the model got the result ${spans.toResultMs}ms after that`;
}
