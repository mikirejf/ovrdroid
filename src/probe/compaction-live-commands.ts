import type { Command } from 'commander';

import { count, guard } from '../cli.ts';
import { compactionCapture } from './compaction-capture.ts';
import { compactionTurn } from './compaction-turn.ts';
import { DEFAULT_DIGEST_FOLDER } from './digest-key.ts';
import { digestRun } from './digest-run.ts';
import { PROBE_MODEL } from './launch.ts';
import { registerParentBriefCommand } from './parent-brief-command.ts';

const DEFAULT_RUNS = 3;
const DEFAULT_PARALLEL = 3;
const DEFAULT_DIGEST_TIMEOUT_S = 900;
const DEFAULT_CAPTURE_TIMEOUT_S = 300;
const DEFAULT_CAPTURE_FILES = 8;
const DEFAULT_CAPTURE_EFFORT = 'medium';
const DEFAULT_TURN_EFFORT = 'high';
const DEFAULT_TURN_LIMIT = 30_000;
const DEFAULT_TURN_FILES = 8;

export function registerCompactionLiveCommands(program: Command): void {
  program
    .command('digest-run')
    .description(
      'MAKES REAL MODEL CALLS: on each binary, does a Haiku helper still answer the 84-file digest task correctly after its context compacts, and which compaction path did each compaction take? Sessions are interleaved across the binaries. Each run saves its transcripts in a folder next to its result, so probe digest-grade can read the helper transcript after Droid has cleared its own copy. For each compaction it also reports whether the summary ends with the parent task block and whether that block equals the Task brief of the helper word for word. With --failing-mcp the scratch project carries one MCP server that fails to start, so Droid puts its MCP status notice in front of the brief, and the probe fails when a run saw no notice, did not compact, or appended anything but the brief of the helper',
    )
    .argument('<binaries...>')
    .option('-r, --runs <n>', 'sessions per binary', count, DEFAULT_RUNS)
    .option('--parallel <n>', 'sessions at once, across all binaries', count, DEFAULT_PARALLEL)
    .option(
      '--timeout <seconds>',
      'how long each session may take to reach the final reply',
      count,
      DEFAULT_DIGEST_TIMEOUT_S,
    )
    .option(
      '-o, --out <dir>',
      'where each session result is written as JSON (default: a new /tmp folder)',
    )
    .option('--prompt <file>', 'text file replacing the built-in parent prompt')
    .option('--folder <dir>', 'folder holding the digest files', DEFAULT_DIGEST_FOLDER)
    .option(
      '--failing-mcp',
      'give the scratch project an MCP server that fails to start, so the helper session starts with an MCP status notice before the brief',
    )
    .action(guard(digestRun));

  program
    .command('compaction-capture')
    .description(
      'MAKES REAL MODEL CALLS: what exact reuse compaction request does Droid send for a main session on a given model? Reads digest files, runs /compress, and checks the bodies file for the reuse row that `compaction-replay` replays. The binary must be a `probe build --bodies` build',
    )
    .argument('<binary>')
    .option('--model-id <id>', 'customModels id the session runs on', PROBE_MODEL)
    .option('--effort <level>', 'reasoning effort of the session', DEFAULT_CAPTURE_EFFORT)
    .option('-o, --out <file>', 'bodies file to write (default: a new /tmp file)')
    .option(
      '--files <n>',
      'digest files the session reads before compressing',
      count,
      DEFAULT_CAPTURE_FILES,
    )
    .option(
      '--timeout <seconds>',
      'how long to wait for the reads, and again for the summary',
      count,
      DEFAULT_CAPTURE_TIMEOUT_S,
    )
    .action(guard(compactionCapture));

  program
    .command('compaction-turn')
    .description(
      'MAKES REAL MODEL CALLS: does a session that auto-compacts mid-turn keep its prompt cache? Reads digest files under a low compaction limit so Droid compacts mid-turn, then sends one more message. Fails when a request stops extending the one before it (bar the first after each compaction), or when the next user message reads less than 90% of its cached prefix; shows where a request stops extending, in what Droid sent and, with --proxy-logs, in what CLIProxyAPI forwarded. The binary must be a `probe build --bodies` build',
    )
    .argument('<binary>')
    .option('--model-id <id>', 'customModels id the session runs on', PROBE_MODEL)
    .option('--effort <level>', 'reasoning effort of the session', DEFAULT_TURN_EFFORT)
    .option('--limit <tokens>', 'compaction token limit for the model', count, DEFAULT_TURN_LIMIT)
    .option('--files <n>', 'digest files the reading turn reads', count, DEFAULT_TURN_FILES)
    .option('--timeout <seconds>', 'how long each turn may take', count, DEFAULT_CAPTURE_TIMEOUT_S)
    .option(
      '--proxy-logs <dir>',
      'CLIProxyAPI logs folder with request-log on; compares what Droid sent with what the proxy forwarded',
    )
    .action(guard(compactionTurn));

  registerParentBriefCommand(program);
}
