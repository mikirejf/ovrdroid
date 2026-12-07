#!/usr/bin/env bun
import { Command } from 'commander';

import { choice, count, guard } from '../cli.ts';
import { registerCacheCommands } from './cache-commands.ts';
import { bodies, modules, trace } from './capture-report.ts';
import { codeCopy, COPY_CHUNK_CHARS, COPY_GAP_MS } from './code-copy.ts';
import { cpu } from './cpu-report.ts';
import type { ChurnKind } from './menu-report.ts';
import { CHURN_GAP_MS, CHURN_KINDS, DEFAULT_ROUNDS, menu, touches, watch } from './menu-report.ts';
import { buildProbe, DEFAULT_STOCK } from './probe-build.ts';
import { registerCommands } from './register-commands.ts';
import {
  ab,
  DEFAULT_CHARS,
  DEFAULT_CLEARS,
  DEFAULT_GAP_MS,
  DEFAULT_TRIALS,
  effort,
  effortClear,
  keys,
} from './speed-report.ts';
import { registerTurnCommands } from './turn-commands.ts';
import { registerWarmCommand } from './warm-command.ts';

const AB_RUNS = 30;
const COPY_COLS = 80;
const COPY_ROWS = 30;
const COPY_RESIZE_COLS = 100;
const KEYS_RUNS = 3;
const TOP_MODULES = 20;
const DEFAULT_CHURN: ChurnKind = 'startup';
const CHURN_DESCRIPTION = `what disturbs the menu: ${CHURN_KINDS.join(', ')}`;

const program = new Command().name('probe').description('Startup probe tooling for Droid');

program
  .command('build')
  .description('build a probe binary from the stock one')
  .option('-t, --target <path>', 'stock binary to patch', DEFAULT_STOCK)
  .option('-e, --extra <patches.json>', 'extra patches to include')
  .option('--trace', 'include the tracing patches')
  .option('--modules', 'include the module timing patches')
  .option('--watch', 'include the file-watcher and catalog logging patches')
  .option('--timers', 'include the timer census patches')
  .option('--scope', 'observe runtime scope and UI callback ownership in $OD_SCOPE_LOG JSONL')
  .option('--bodies', 'include the patches that write every LLM request body to $OD_BODIES')
  .option(
    '--counters',
    'include the patches that count commits, frames, renders and markdown parses into $OD_COUNTERS',
  )
  .option(
    '--heap',
    'include the heap sampler: appends memory rows to $OD_HEAP every $OD_HEAP_MS ms and writes a heap snapshot on SIGUSR1',
  )
  .option(
    '--lag',
    'include the event-loop lag meter: appends one row per second to $OD_LAG with how late a 50ms timer fires; combines with --heap',
  )
  .option(
    '--without <names...>',
    'leave out these shipped patches and their name- companions, to A/B what each one buys',
  )
  .requiredOption('-o, --out <path>', 'where to write the built binary')
  .action(guard(buildProbe));

program
  .command('bodies')
  .description(
    'read request bodies from a --bodies build: where each request stops extending the one before, which is where the prompt cache breaks',
  )
  .argument('<file>')
  .action(guard(bodies));

program
  .command('trace')
  .description('run a traced binary and print its startup timeline')
  .argument('<binary>')
  .option('-r, --runs <n>', 'number of runs', count, 1)
  .action(guard(trace));

program
  .command('modules')
  .description('run a module-timed binary and print the costliest module bodies')
  .argument('<binary>')
  .option('-n, --top <n>', 'how many modules to print', count, TOP_MODULES)
  .action(guard(modules));

program
  .command('ab')
  .description('interleaved A/B of paint time across binaries')
  .argument('<binaries...>')
  .option('-r, --runs <n>', 'number of runs', count, AB_RUNS)
  .action(guard(ab));

program
  .command('keys')
  .description('interleaved A/B of keystroke echo latency and typing lag across binaries')
  .argument('<binaries...>')
  .option('-r, --runs <n>', 'number of runs', count, KEYS_RUNS)
  .option('-n, --trials <n>', 'keypresses timed per run', count, DEFAULT_TRIALS)
  .option('-c, --chars <n>', 'keys in the sustained burst', count, DEFAULT_CHARS)
  .option('-g, --gap <ms>', 'gap between burst keys', count, DEFAULT_GAP_MS)
  .option(
    '--tails',
    'instead of the A/B, measure how long each key keeps writing and whether the quiet window between keys clears it',
  )
  .action(guard(keys));

registerCommands(program);
registerWarmCommand(program);
registerTurnCommands(program);

program
  .command('image-links')
  .description(
    'local stub: does the real prompt prefer image file links, and does the TUI emit a clickable encoded file URL without image graphics?',
  )
  .argument('<binary>')
  .option('--dump <prefix>', 'write the captured request and raw reply to <prefix>.json')
  .action(
    guard(async (binary: string, options: { dump?: string }) => {
      const { imageLinks } = await import('./image-links-command.ts');
      await imageLinks(binary, options);
    }),
  );

program
  .command('tool-images')
  .description(
    'local stub: do real Read and Script image results still reach the model while inlineImages off (and the inherited preference) suppress automatic tool previews but keep clickable file links? Requires a graphics-producing on control.',
  )
  .argument('<binary>')
  .option(
    '--dump <prefix>',
    'write captured model requests and raw terminal output to <prefix>.json',
  )
  .action(
    guard(async (binary: string, options: { dump?: string }) => {
      const { toolImages } = await import('./tool-images-command.ts');
      await toolImages(binary, options);
    }),
  );

function churnOptions(command: Command): Command {
  return command
    .option('--churn <kind>', CHURN_DESCRIPTION, choice(CHURN_KINDS), DEFAULT_CHURN)
    .option('-r, --rounds <n>', 'how many churn rounds', count, DEFAULT_ROUNDS)
    .option('-g, --gap <ms>', 'pause between churn rounds', count, CHURN_GAP_MS)
    .option('--with <path>', 'binary to launch for startup churn', '');
}

churnOptions(
  program
    .command('menu')
    .description('open the command menu under churn and report flicker')
    .argument('<binary>'),
).action(guard(menu));

churnOptions(
  program
    .command('watch')
    .description('log file events, watcher wake-ups and catalog rescans under churn')
    .argument('<binary>'),
).action(guard(watch));

program
  .command('effort')
  .description('cycle reasoning effort as early as it shows: does the label move at once and stay?')
  .argument('<binary>')
  .option('--after-clear', 'cycle it straight after /clear instead of at startup', false)
  .action(guard(effort));

program
  .command('effort-clear')
  .description('run /clear a few times: does each new session keep the effort startup showed?')
  .argument('<binary>')
  .option('-c, --clears <n>', 'how many times to run /clear', count, DEFAULT_CLEARS)
  .action(guard(effortClear));

program
  .command('touches')
  .description('show which config files a startup rewrites and which it only touches')
  .argument('<binary>')
  .action(guard(touches));

registerCacheCommands(program);

program
  .command('code-copy')
  .description(
    'reply with a shell command longer than the terminal is wide, then resize: does the command reach the terminal as one unbroken run, so selecting and copying it pastes into a shell whole?',
  )
  .argument('<binary>')
  .option('--cols <n>', 'terminal width', count, COPY_COLS)
  .option('--rows <n>', 'terminal height', count, COPY_ROWS)
  .option('--resize-to <n>', 'width to resize to after the reply', count, COPY_RESIZE_COLS)
  .option('--chunk <n>', 'chars per streamed delta', count, COPY_CHUNK_CHARS)
  .option('-g, --gap-ms <ms>', 'pause between deltas', count, COPY_GAP_MS)
  .option('--dump <prefix>', 'also write the raw bytes to <prefix>.reply and <prefix>.resize')
  .action(guard(codeCopy));

program
  .command('cpu')
  .description('record a CPU profile of startup and print the costliest self-time')
  .argument('<binary>')
  .requiredOption('-o, --out <dir>', 'where to write the profile')
  .action(guard(cpu));

await program.parseAsync();
