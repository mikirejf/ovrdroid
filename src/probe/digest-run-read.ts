import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { MS_PER_SECOND } from '../cli.ts';
import { ovrdroidFile } from '../paths.ts';
import type { DigestKey } from './digest-key.ts';
import type { RunResult } from './digest-run-report.ts';
import { runResult } from './digest-run-report.ts';
import type { ExecEnd } from './exec-session.ts';
import { transcriptsIn } from './live-session.ts';
import type { Transcript } from './live-transcript.ts';
import { childOf, parentOf, turnOutcome } from './live-transcript.ts';

const USAGE_LOG = ovrdroidFile('cache-usage.jsonl');
const COMPLETED = 'completed';
const STDERR_TAIL = 2000;

export interface Job {
  binary: string;
  label: string;
  index: number;
  run: number;
}

export interface Context {
  prompt: string;
  key: DigestKey;
  timeoutMs: number;
  out: string;
  failingMcp: boolean;
}

export interface Ended {
  job: Job;
  folder: string;
  startedAt: number;
  end: ExecEnd;
}

export function jobName(job: Job): string {
  return `${job.index}-${job.label}-run${job.run}`;
}

function keepTranscripts(folder: string, transcripts: readonly Transcript[]): void {
  mkdirSync(folder, { recursive: true });
  for (const transcript of transcripts) {
    writeFileSync(path.join(folder, `${transcript.id}.jsonl`), transcript.text);
  }
}

export function readEnd(context: Context, ended: Ended): RunResult {
  const { job, folder, startedAt, end } = ended;
  const transcripts = transcriptsIn(folder);
  const parent = parentOf(transcripts);
  if (parent === undefined) {
    throw new Error(
      end.timedOut
        ? `no parent transcript appeared in ${folder} within ${context.timeoutMs / MS_PER_SECOND}s`
        : `droid exec exited with code ${end.exitCode} and left no parent transcript in ${folder}: ${end.stderr.slice(-STDERR_TAIL)}`,
    );
  }
  keepTranscripts(path.join(context.out, jobName(job)), transcripts);
  if (!end.timedOut && end.exitCode !== 0) {
    throw new Error(
      `droid exec exited with code ${end.exitCode}: ${end.stderr.slice(-STDERR_TAIL)}`,
    );
  }
  const child = childOf(transcripts, parent.id);
  const outcome = end.timedOut || child === undefined ? undefined : turnOutcome(child.text);
  if (outcome !== undefined && outcome !== COMPLETED) {
    throw new Error(`the helper turn ended as "${outcome}", not "${COMPLETED}"`);
  }
  return runResult({
    binary: job.label,
    run: job.run,
    parent,
    transcripts,
    log: existsSync(USAGE_LOG) ? readFileSync(USAGE_LOG, 'utf-8') : '',
    key: context.key,
    timedOut: end.timedOut,
    seconds: (performance.now() - startedAt) / MS_PER_SECOND,
  });
}
