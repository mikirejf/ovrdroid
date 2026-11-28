import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { MS_PER_SECOND, say } from '../cli.ts';
import { makeTempDir } from '../temp.ts';
import { digestKey, readDigestFolder } from './digest-key.ts';
import { DIGEST_PARENT_PROMPT, withDigestReader } from './digest-prompt.ts';
import { jobName, readEnd } from './digest-run-read.ts';
import type { Context, Job } from './digest-run-read.ts';
import type { RunResult } from './digest-run-report.ts';
import {
  describeBinary,
  describeRun,
  digestFindings,
  summariseBinary,
} from './digest-run-report.ts';
import { runDirectExec } from './exec-session.ts';
import { FAILING_MCP_NAME, FAILING_MCP_SETTINGS, writeFailingMcp } from './failing-mcp.ts';
import { PROBE_MODEL } from './launch.ts';
import { sessionFolder, withLiveDir } from './live-session.ts';
import { inPool } from './pool.ts';

const EFFORT = 'medium';
const AUTONOMY = 'high';
const TRAILING_NEWLINES = /\n+$/u;

export interface DigestRunOptions {
  runs: number;
  parallel: number;
  timeout: number;
  out?: string;
  prompt?: string;
  folder: string;
  failingMcp?: boolean;
}

function labelOf(binary: string): string {
  return path.basename(binary);
}

function jobsFor(binaries: readonly string[], runs: number): Job[] {
  return Array.from({ length: runs }, (_, at) =>
    binaries.map((binary, index) => ({ binary, label: labelOf(binary), index, run: at + 1 })),
  ).flat();
}

async function sessionResult(job: Job, context: Context, dir: string): Promise<RunResult> {
  const cwd = path.join(dir, 'work');
  mkdirSync(cwd);
  if (context.failingMcp) {
    writeFailingMcp(cwd);
  }
  const startedAt = performance.now();
  const folder = sessionFolder(cwd);
  return await withDigestReader(
    cwd,
    async () =>
      await runDirectExec(
        job.binary,
        {
          cwd,
          dir,
          model: PROBE_MODEL,
          effort: EFFORT,
          autonomy: AUTONOMY,
          prompt: context.prompt,
          timeoutMs: context.timeoutMs,
          settings: context.failingMcp ? FAILING_MCP_SETTINGS : undefined,
        },
        (end) => readEnd(context, { job, folder, startedAt, end }),
      ),
  );
}

async function runJob(job: Job, context: Context): Promise<RunResult> {
  const result = await withLiveDir(
    'digest-run',
    async (dir) => await sessionResult(job, context, dir),
  );
  writeFileSync(path.join(context.out, `${jobName(job)}.json`), JSON.stringify(result, null, 2));
  say(describeRun(result));
  return result;
}

function promptText(file: string | undefined): string {
  return file === undefined
    ? DIGEST_PARENT_PROMPT
    : readFileSync(file, 'utf-8').replace(TRAILING_NEWLINES, '');
}

export async function digestRun(
  binaries: readonly string[],
  options: DigestRunOptions,
): Promise<void> {
  const out = options.out ?? makeTempDir('digest-run-out');
  mkdirSync(out, { recursive: true });
  const context: Context = {
    prompt: promptText(options.prompt),
    key: digestKey(readDigestFolder(options.folder)),
    timeoutMs: options.timeout * MS_PER_SECOND,
    out,
    failingMcp: options.failingMcp === true,
  };
  const jobs = jobsFor(binaries, options.runs);
  say(
    `${jobs.length} direct-mode exec sessions on ${PROBE_MODEL}, ${options.parallel} at a time, interleaved across ${binaries.length} binaries; results go to ${out}`,
  );
  if (context.failingMcp) {
    say(
      `every scratch project carries one MCP server (${FAILING_MCP_NAME}) that fails to start, so Droid adds its MCP status notice to the helper session before the task brief`,
    );
  }

  const failures: string[] = [];
  const finished = await inPool(jobs, options.parallel, async (job) => {
    try {
      return [{ index: job.index, result: await runJob(job, context) }];
    } catch (error) {
      failures.push(
        `${job.label} run ${job.run}: ${error instanceof Error ? error.message : String(error)}`,
      );
      return [];
    }
  });

  for (const [index, binary] of binaries.entries()) {
    const own = finished.flat().flatMap((done) => (done.index === index ? [done.result] : []));
    const summary = summariseBinary(labelOf(binary), own);
    say('');
    for (const line of describeBinary(summary)) {
      say(line);
    }
    failures.push(...digestFindings(summary, context.failingMcp));
  }
  if (failures.length > 0) {
    say('');
    for (const failure of failures) {
      process.stderr.write(`FAILED ${failure}\n`);
    }
    process.exitCode = 1;
  }
}
