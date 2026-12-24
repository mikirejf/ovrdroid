import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { MS_PER_SECOND, say, whole } from '../cli.ts';
import { bodiesEnv, newBodiesFile, parseBodies } from './bodies.ts';
import {
  compactionTurnVerdict,
  describeRequests,
  nextTurnPairing,
} from './compaction-turn-report.ts';
import { digestFiles } from './digest-key.ts';
import type { LoggedUsage } from './effort-switch-turn.ts';
import { isolatedTurnLog } from './effort-switch-turn.ts';
import {
  mainTranscript,
  openLiveSession,
  sessionFolder,
  submit,
  withLiveDir,
} from './live-session.ts';
import { turnEnded } from './live-transcript.ts';
import { poll } from './poll.ts';
import { describeProxyEntries, proxyEntries } from './proxy-log.ts';
import { SETTLE_MS, SETTLE_TIMEOUT_MS } from './session.ts';
import { compactionsOf } from './summaries-report.ts';

const AUTONOMY = ['--auto', 'medium'];
const FLUSH_MS = 2000;

export interface CompactionTurnOptions {
  modelId: string;
  effort: string;
  limit: number;
  files: number;
  timeout: number;
  proxyLogs?: string;
}

interface Run {
  sessionId: string;
  compactions: number;
  compactedAt: number[];
  nextAt: number;
  marker: string;
  usage: LoggedUsage;
}

interface Wait {
  folder: string;
  timeoutMs: number;
}

interface Places {
  out: string;
  dir: string;
}

export function readingPrompt(files: readonly string[], tag: string): string {
  return [
    `Read each of these ${files.length} files in full, one file per tool call, in this order:`,
    ...files.map((file) => `- ${file}`),
    "Each call must bring its file's whole text into your context: if you read through the Script tool, run one Script per file and pass the file's full text to output().",
    'Then reply with the single word "done". Do no other work.',
    `(probe ${tag})`,
  ].join('\n');
}

async function finished({ folder, timeoutMs }: Wait, tag: string, what: string) {
  const found = await poll(() => {
    const transcript = mainTranscript(folder, tag);
    return transcript !== undefined && turnEnded(transcript.text) ? transcript : undefined;
  }, timeoutMs);
  if (found === undefined) {
    throw new Error(`${what} did not finish within ${timeoutMs / MS_PER_SECOND}s`);
  }
  return found;
}

async function drive(
  binary: string,
  options: CompactionTurnOptions,
  { out, dir }: Places,
): Promise<Run> {
  const cwd = path.join(dir, 'work');
  mkdirSync(cwd);
  const tag = crypto.randomUUID().slice(0, 8);
  const log = isolatedTurnLog(dir);
  const session = await openLiveSession(binary, {
    cwd,
    dir,
    model: options.modelId,
    effort: options.effort,
    args: AUTONOMY,
    env: { ...bodiesEnv(out), ...log.env },
    settings: { compactionTokenLimitPerModel: { [options.modelId]: options.limit } },
  });
  let run: Omit<Run, 'usage'>;
  try {
    await session.quiet(SETTLE_MS, SETTLE_TIMEOUT_MS);
    const wait = { folder: sessionFolder(cwd), timeoutMs: options.timeout * MS_PER_SECOND };
    await submit(session, readingPrompt(digestFiles(options.files), tag));
    const read = await finished(wait, tag, 'the reading turn');
    const compactions = compactionsOf(read.id, read.text).length;
    if (compactions === 0) {
      throw new Error(
        `the reading turn never compacted under a ${options.limit}-token limit; lower --limit or raise --files`,
      );
    }
    const nextAt = Date.now();
    await submit(session, `Reply with only the word two. (probe ${tag}-next)`);
    const after = await finished(wait, `${tag}-next`, 'the next turn');
    await Bun.sleep(FLUSH_MS);
    run = {
      sessionId: read.id,
      compactions,
      compactedAt: compactionsOf(after.id, after.text).map((record) =>
        Date.parse(record.timestamp),
      ),
      nextAt,
      marker: path.basename(dir),
    };
  } finally {
    await session.close();
  }
  return { ...run, usage: log.read(run.sessionId).usage };
}

export async function compactionTurn(
  binary: string,
  options: CompactionTurnOptions,
): Promise<void> {
  const out = newBodiesFile('compaction-turn');
  say(
    `${options.modelId} at effort ${options.effort} reads ${options.files} digest files under a ${whole(options.limit)}-token compaction limit, then answers one more message; request bodies go to ${out}`,
  );
  const startedAt = Date.now();
  const run = await withLiveDir(
    'compaction-turn',
    async (dir) => await drive(binary, options, { out, dir }),
  );
  say(`session ${run.sessionId} compacted ${run.compactions} time(s) during the reading turn`);
  for (const at of run.compactedAt) {
    say(`  compaction stored at ${new Date(at).toISOString()}`);
  }
  say(`next user message sent at ${new Date(run.nextAt).toISOString()}`);
  say('');
  say("Droid's usage log for the session:");
  const { usage } = run;
  for (const line of usage) {
    say(
      `  ${line.at} ${line.reason}: read ${whole(line.cacheReadInputTokens)}, wrote ${whole(line.cachedTokensWritten)}, uncached ${whole(line.inputTokens)}`,
    );
  }
  const rows = parseBodies(existsSync(out) ? readFileSync(out, 'utf-8') : '').filter(
    (row) => row.sessionId === run.sessionId,
  );
  say('');
  say('requests Droid sent:');
  for (const line of describeRequests(rows, run.nextAt)) {
    say(`  ${line}`);
  }
  say('');
  for (const line of nextTurnPairing(rows, run.nextAt)) {
    say(line);
  }
  if (options.proxyLogs !== undefined) {
    say('');
    say(`proxy request logs in ${options.proxyLogs} for the session in ${run.marker}:`);
    const entries = proxyEntries(options.proxyLogs, startedAt, run.marker);
    for (const line of describeProxyEntries(entries)) {
      say(line);
    }
  }
  const verdict = compactionTurnVerdict({
    rows,
    nextAt: run.nextAt,
    compactedAt: run.compactedAt,
    usage,
  });
  say('');
  say(verdict.text);
  if (!verdict.pass) {
    process.exitCode = 1;
  }
}
