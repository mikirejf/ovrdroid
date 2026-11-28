import type { DigestKey } from '../digest-key.ts';
import type { RunResult } from '../digest-run-report.ts';

export const KEY: DigestKey = {
  compacted: 42,
  mostToolCalls: { run: 21, title: 'Grunt: Browser-test', value: 300 },
  notFound: [{ run: 71, title: 'Grunt: Map specs' }],
  browserTitles: [7, 21].map((run) => ({ run, title: `Grunt: Title ${run}` })),
  mostOutTokens: { run: 21, value: 181_019 },
  briefs: [
    { run: 82, sentence: 'Repo: a.' },
    { run: 83, sentence: 'Repo: b.' },
    { run: 84, sentence: 'Read-only lookup.' },
  ],
};

export function message(role: string, content: object[]): string {
  return JSON.stringify({ type: 'message', message: { role, content } });
}

export function parentTranscript(): string {
  return [
    JSON.stringify({ type: 'session_start', id: 'parent' }),
    message('assistant', [{ type: 'tool_use' }]),
    message('user', [{ type: 'tool_result' }]),
    message('assistant', [{ type: 'text', text: 'relayed' }]),
  ].join('\n');
}

export function aRun(run: number, overrides: Partial<RunResult> = {}): RunResult {
  return {
    binary: 'droid-a',
    run,
    parentId: 'p',
    gruntId: 'g',
    scores: [],
    total: 6,
    compactions: 1,
    paths: ['reuse'],
    summaries: [{ chars: 900, isSummary: true }],
    noticeSeen: false,
    briefs: [],
    scriptCalls: 0,
    timedOut: false,
    seconds: 60,
    ...overrides,
  };
}
