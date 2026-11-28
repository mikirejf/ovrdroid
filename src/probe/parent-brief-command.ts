import path from 'node:path';

import type { Command } from 'commander';

import { count, guard, say } from '../cli.ts';
import { briefFindings, describeBriefs } from './parent-brief-report.ts';
import { briefSession } from './parent-brief.ts';
import type { BriefSession, BriefSessionOptions } from './parent-brief.ts';
import { inPool } from './pool.ts';

const DEFAULT_LIMIT = 2000;
const DEFAULT_TIMEOUT_S = 120;
const SINGLE_RUN = 1;

export function briefProbeFindings(binary: string, session: BriefSession): string[] {
  return briefFindings(binary, [{ run: SINGLE_RUN, ...session }]);
}

export function describeBriefSession(binary: string, session: BriefSession): string {
  const notice = session.noticeSeen ? 'MCP notice came before the task brief' : 'no MCP notice';
  return [
    binary,
    describeBriefs(session.briefs) ?? 'the helper never compacted',
    notice,
    `stub turns: ${session.turns.join(' > ')}`,
  ].join('; ');
}

async function parentBrief(
  binaries: readonly string[],
  options: BriefSessionOptions,
): Promise<void> {
  const failures: string[] = [];
  const sessions = await inPool(binaries, SINGLE_RUN, async (binary) => {
    const label = path.basename(binary);
    const session = await briefSession(binary, options);
    say(describeBriefSession(label, session));
    failures.push(...briefProbeFindings(label, session));
    return session;
  });
  say(`${sessions.length} stubbed sessions, no model calls`);
  for (const failure of failures) {
    process.stderr.write(`FAILED ${failure}\n`);
  }
  if (failures.length > 0) {
    process.exitCode = 1;
  }
}

export function registerParentBriefCommand(program: Command): void {
  program
    .command('parent-brief')
    .description(
      'NO MODEL CALLS: with a local stub model and one MCP server that fails to start, does the compaction summary of a helper end with the Task brief the parent gave it, word for word, when Droid put an MCP status notice in front of that brief? A stub request claims input tokens above a low compaction limit so the helper compacts. Fails when no notice came first, the helper never compacted, or the summary ends with anything but the brief',
    )
    .argument('<binaries...>')
    .option('--limit <tokens>', 'compaction token limit for the stub model', count, DEFAULT_LIMIT)
    .option('--timeout <seconds>', 'how long each session may take', count, DEFAULT_TIMEOUT_S)
    .action(guard(parentBrief));
}
