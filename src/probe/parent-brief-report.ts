import { appendedBrief, TASK_BRIEF_HEADER } from '../patch/summary-format.ts';
import { entriesOf, fieldsOf, fieldsOfJson, worded } from './fields.ts';
import { ofKind } from './live-transcript.ts';

export const MCP_NOTICE_LEAD = 'MCP status:';

export type BriefState = 'matches' | 'differs' | 'missing' | 'no-task-brief';

const MISMATCHES: readonly BriefState[] = ['differs', 'missing', 'no-task-brief'];

export const BRIEF_STATE_WORDS: Readonly<Record<BriefState, string>> = {
  matches: "ended with the helper's task brief word for word",
  differs: "ended with a block that is not the helper's task brief",
  missing: "ended with no parent's-task block",
  'no-task-brief': 'could not be compared, because the helper transcript holds no task brief',
};

export function userTexts(transcript: string): string[] {
  return transcript.split('\n').flatMap((line) => {
    const fields = fieldsOfJson(line);
    const message = fieldsOf(fields.get('message'));
    if (worded(fields, 'type') !== 'message' || worded(message, 'role') !== 'user') {
      return [];
    }
    return ofKind(entriesOf(message, 'content'), 'text')
      .map((block) => worded(block, 'text'))
      .filter((text) => text !== '');
  });
}

export function taskBriefOf(texts: readonly string[]): string | undefined {
  return texts.find((text) => text.startsWith(TASK_BRIEF_HEADER));
}

export function noticeBeforeBrief(texts: readonly string[]): boolean {
  const at = texts.findIndex((text) => text.startsWith(TASK_BRIEF_HEADER));
  return texts
    .slice(0, at === -1 ? texts.length : at)
    .some((text) => text.startsWith(MCP_NOTICE_LEAD));
}

export function briefState(stored: string, taskBrief: string | undefined): BriefState {
  if (taskBrief === undefined) {
    return 'no-task-brief';
  }
  const appended = appendedBrief(stored);
  if (appended === undefined) {
    return 'missing';
  }
  return appended === taskBrief ? 'matches' : 'differs';
}

export interface BriefReading {
  noticeSeen: boolean;
  briefs: BriefState[];
}

export function briefStates(transcript: string, stored: readonly string[]): BriefReading {
  const texts = userTexts(transcript);
  const taskBrief = taskBriefOf(texts);
  return {
    noticeSeen: noticeBeforeBrief(texts),
    briefs: stored.map((text) => briefState(text, taskBrief)),
  };
}

export interface BriefRun {
  run: number;
  noticeSeen: boolean;
  briefs: readonly BriefState[];
}

export function briefFindings(binary: string, runs: readonly BriefRun[]): string[] {
  const findings: string[] = [];
  const quiet = runs.filter((result) => !result.noticeSeen).map((result) => result.run);
  if (runs.length === 0 || quiet.length > 0) {
    findings.push(
      `${binary}: ${runs.length === 0 ? 'no session finished' : `runs ${quiet.join(', ')} had no MCP status notice before the task brief`}, so the failing server did not exercise the bug`,
    );
  }
  const unsummarised = runs
    .filter((result) => result.briefs.length === 0)
    .map((result) => result.run);
  if (unsummarised.length > 0) {
    findings.push(
      `${binary}: runs ${unsummarised.join(', ')} stored no compaction summary, so the brief was not tested`,
    );
  }
  const states = runs.flatMap((result) => result.briefs);
  for (const state of MISMATCHES) {
    const count = states.filter((found) => found === state).length;
    if (count > 0) {
      findings.push(
        `${binary}: ${count} of ${states.length} compaction summaries ${BRIEF_STATE_WORDS[state]}`,
      );
    }
  }
  return findings;
}

export function describeBriefs(states: readonly BriefState[]): string | undefined {
  if (states.length === 0) {
    return undefined;
  }
  const matching = states.filter((state) => state === 'matches').length;
  const others = [
    ...Map.groupBy(
      states.filter((state) => state !== 'matches'),
      (state) => state,
    ),
  ]
    .map(([state, found]) => `${found.length} ${state}`)
    .join(', ');
  return `${matching} of ${states.length} summaries end with the helper's task${others === '' ? '' : ` (${others})`}`;
}
