import type { Command } from 'commander';

import { count, guard } from '../cli.ts';
import { compactionFallback, DEFAULT_FALLBACK_TIMEOUT_S } from './compaction-fallback.ts';
import { DEFAULT_SESSIONS, DEFAULT_SINCE_DAYS, external } from './external-report.ts';
import {
  clear,
  DEFAULT_BUSY_TIMEOUT_S,
  DEFAULT_NOTICE_TYPE,
  DEFAULT_REWIND_TIMEOUT_S,
  DEFAULT_SETTLE_S,
  busySignal,
  envPair,
  FIRST_SEND_PROMPT,
  firstSend,
  highlight,
  mcpChildren,
  notice,
  rewind,
} from './session-report.ts';
import { sessions, waitMs } from './sessions-report.ts';
import { DEFAULT_OPENS, DEFAULT_RUNS, DEFAULT_WAIT_MS } from './sessions.ts';

export function registerSessionCommands(program: Command): void {
  program
    .command('highlight')
    .description(
      'render a code block from a local stub model in a real session: do lazily loaded chunks still resolve?',
    )
    .argument('<binary>')
    .action(guard(highlight));

  program
    .command('sessions')
    .description(
      'run /sessions in a fresh Droid, then again in the same Droid: how long after Enter does the session list show?',
    )
    .argument('<binary>')
    .option('-r, --runs <n>', 'number of fresh launches', count, DEFAULT_RUNS)
    .option('--opens <n>', 'how many times each launch opens the list', count, DEFAULT_OPENS)
    .option(
      '--wait <ms>',
      'pause between the input box showing and typing /sessions; 0 types at once, while startup work still runs',
      waitMs,
      DEFAULT_WAIT_MS,
    )
    .option(
      '--cwd <dir>',
      'directory to start Droid in, which decides the Current Folder tab',
      process.cwd(),
    )
    .action(guard(sessions));

  program
    .command('external')
    .description(
      "who changed the files Droid called modified externally: the agent's own tools, or someone else",
    )
    .option(
      '--since <days>',
      'only transcripts touched in the last N days',
      count,
      DEFAULT_SINCE_DAYS,
    )
    .option('--sessions <dir>', 'where Droid keeps its session transcripts', DEFAULT_SESSIONS)
    .option('--json', 'print the counts as JSON', false)
    .action(guard(external));

  program
    .command('compaction-fallback')
    .description(
      'MAKES REAL MODEL CALLS: when the model refuses the reuse compaction request, does the patched Droid reject that reply, fall back to the stock summarizer, and store a real summary? A relay forces the refusal',
    )
    .argument('<binary>')
    .option(
      '--cwd <dir>',
      'directory to start Droid in; Droid must already trust it',
      process.cwd(),
    )
    .option(
      '--timeout <seconds>',
      'how long to wait for the compaction to store a summary',
      count,
      DEFAULT_FALLBACK_TIMEOUT_S,
    )
    .option('--reply <file>', 'text file whose contents replace the canned refusal')
    .action(guard(compactionFallback));

  program
    .command('mcp-children')
    .description(
      "launch Droid with a fixture stdio MCP server in a scratch project: once its tools are cached, does the second launch keep the server dormant instead of starting it, and is the model still offered the fixture tool and able to call it (pong) in a stub-model turn, both in that second launch and in droid exec? Then, in a third session with a 2s idle time and Droid's own tool copy deleted, is a sub-agent offered the tool and given pong by a dormant server, does the main agent's own call then wake it, does the idle stop (not a teardown) take it down once the idle time has passed, and does the next call wake it again and get pong? Fails when Droid never started the fixture, since then nothing was tested",
    )
    .argument('[binary]', 'Droid binary to launch (default: the installed one)')
    .option('--settle <seconds>', 'how long to wait after the input box', count, DEFAULT_SETTLE_S)
    .option('--env <KEY=VALUE>', 'extra environment for Droid, repeatable', envPair, {})
    .option(
      '--mcp <file>',
      'test the stdio servers of this mcp.json instead of the fixture; Droid starts in the current directory and must load the file itself (from ~/.factory or the project)',
    )
    .action(guard(mcpChildren));

  program
    .command('notice')
    .description(
      'run a background subagent whose first act is a tool call: does its completion notice carry the report? Installs the PreToolUse hook on Read it needs; fails when the run did not exercise the bug',
    )
    .argument('<binary>')
    .option('--cwd <dir>', 'directory to start Droid in', process.cwd())
    .option('--type <droid>', 'subagent type to launch', DEFAULT_NOTICE_TYPE)
    .action(guard(notice));

  program
    .command('rewind')
    .description(
      'rewind past a turn while background agents run: does a running agent whose call the rewind kept move to the new chat, and does one whose call it cut stay with the old chat?',
    )
    .argument('<binary>')
    .option(
      '--timeout <seconds>',
      'how long to wait for the held agents to finish and report',
      count,
      DEFAULT_REWIND_TIMEOUT_S,
    )
    .action(guard(rewind));

  program
    .command('busy-signal')
    .description(
      'launch with HERDR_ENV=1 and hold a background sub-agent in a stub model: does the OSC 9;4 progress stay at 3 (busy) from the turn through the sub-agent and the droids view (Alt+S), reach 0 once it finishes, on a session switch and at exit, and does the droids view show the model chip?',
    )
    .argument('<binary>')
    .option('--timeout <seconds>', 'how long to wait for each step', count, DEFAULT_BUSY_TIMEOUT_S)
    .option('--out <dir>', 'save the payload timeline and the droids-view screen in this directory')
    .option('--view', 'fail when the droids view does not open', false)
    .option(
      '--skip-switch',
      'skip the extra launches: switching session with /new and quitting, both while a sub-agent runs',
      false,
    )
    .action(guard(busySignal));

  program
    .command('clear')
    .description(
      'run /clear and type straight away: how fast is the new session, is the text kept?',
    )
    .argument('<binary>')
    .action(guard(clear));

  program
    .command('first-send')
    .description(
      'send the first message of a session: does it show at once, and does the turn run?',
    )
    .argument('<binary>')
    .option('--cwd <dir>', 'directory to start Droid in, for its MCP servers', process.cwd())
    .option('--text <msg>', 'the message to send', FIRST_SEND_PROMPT)
    .option(
      '--at-paint',
      'paste as soon as the input box shows, not after the screen settles',
      false,
    )
    .option(
      '--after-clear',
      'run /clear first, then send the first message of the new session',
      false,
    )
    .action(guard(firstSend));
}
