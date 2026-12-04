import type { Command } from 'commander';

import { choice, count, guard } from '../cli.ts';
import { busts, DEFAULT_BUST_SOURCE } from './busts-report.ts';
import {
  DEFAULT_EFFORT_MODEL,
  DEFAULT_EFFORT_PROMPT_TOKENS,
  DEFAULT_EFFORT_RUNS,
  effortCache,
} from './effort-cache-report.ts';
import {
  DEFAULT_SWITCH_FROM,
  DEFAULT_SWITCH_MODEL,
  DEFAULT_SWITCH_RUNS,
  DEFAULT_SWITCH_TIMEOUT,
  DEFAULT_SWITCH_TO,
  effortSwitch,
} from './effort-switch.ts';
import { DEFAULT_LOG_SOURCE, DEFAULT_LOG_STORE, logs } from './logs-report.ts';
import { prices } from './prices-report.ts';
import {
  ARM_NAMES,
  DEFAULT_QUOTA_MODEL,
  DEFAULT_QUOTA_PROMPT_TOKENS,
  DEFAULT_QUOTA_RUNS,
  DEFAULT_QUOTA_STEPS,
  quota,
} from './quota-report.ts';
import { reopens, reopensOptions } from './reopens-report.ts';
import {
  DEFAULT_CLIFF_MINUTES,
  DEFAULT_MODEL,
  DEFAULT_PROMPT_TOKENS,
  DEFAULT_TTL_RUNS,
  minuteList,
  SCHEDULE_NAMES,
  ttl,
} from './ttl-report.ts';

export function registerCacheCommands(program: Command): void {
  program
    .command('logs')
    .description(
      "copy Droid's request logs out of rotation and say what per-request cache truth they hold",
    )
    .option('--from <dir>', 'where Droid rotates its logs', DEFAULT_LOG_SOURCE)
    .option('--to <dir>', 'where to preserve them', DEFAULT_LOG_STORE)
    .action(guard(logs));

  program
    .command('busts')
    .description(
      'join every cache-miss warning to the quota it actually rewrote: what kills the cache, and what that costs',
    )
    .option('--from <dir>', 'where the preserved logs are', DEFAULT_BUST_SOURCE)
    .option('--runs <file>', 'quota runs to price the rewrites against', DEFAULT_QUOTA_RUNS)
    .action(guard(busts));

  reopensOptions(
    program
      .command('reopens')
      .description('on a session reopen, does the first request read its history from the cache?'),
  ).action(guard(reopens));

  program
    .command('prices')
    .description('the per-model price table every dollar figure rests on, from models.dev')
    .argument('[ids...]')
    .option('--refresh', 'fetch the catalog again instead of using the cached copy', false)
    .action(guard(prices));

  program
    .command('ttl')
    .description(
      'measure the prompt cache through DroidProxy: one schedule per documented rule, live usage back',
    )
    .argument('<schedule>', SCHEDULE_NAMES.join(', '), choice(SCHEDULE_NAMES))
    .option('-m, --model <id>', 'customModels entry to send through', DEFAULT_MODEL)
    .option('--prompt-tokens <n>', 'size of the cached prefix', count, DEFAULT_PROMPT_TOKENS)
    .option('--minutes <list>', 'gaps to try, cliff only', minuteList, DEFAULT_CLIFF_MINUTES)
    .option('--yes', 'actually send, and spend the tokens', false)
    .option(
      '--direct',
      'talk to Anthropic with the OAuth token instead of DroidProxy, which rewrites every ttl to 1h; --model then takes an API model id',
      false,
    )
    .option('--out <file>', 'where every send is appended', DEFAULT_TTL_RUNS)
    .action(guard(ttl));

  program
    .command('effort-cache')
    .description(
      'switch reasoning effort, or drop thinking, mid-conversation through DroidProxy: does the prompt cache survive?',
    )
    .option('-m, --model <id>', 'customModels entry to send through', DEFAULT_EFFORT_MODEL)
    .option('--prompt-tokens <n>', 'size of the cached prefix', count, DEFAULT_EFFORT_PROMPT_TOKENS)
    .option('--yes', 'actually send, and spend the tokens', false)
    .option(
      '--direct',
      'talk to Anthropic with the OAuth token instead of DroidProxy; --model then takes an API model id',
      false,
    )
    .option('--out <file>', 'where every send is appended', DEFAULT_EFFORT_RUNS)
    .action(guard(effortCache));

  program
    .command('effort-switch')
    .description(
      'MAKES A REAL MODEL CALL: press Tab to change reasoning effort mid-conversation in a real Droid session: does the next request extend the previous one with only the effort changed, and did the conversation stay in the prompt cache? The verdict rests on the request bodies, so the binary must be a `probe build --bodies` build',
    )
    .argument('<binary>')
    .option('-m, --model <id>', 'customModels entry to run the session on', DEFAULT_SWITCH_MODEL)
    .option('--from <effort>', 'effort the session starts at', DEFAULT_SWITCH_FROM)
    .option('--to <effort>', 'status-line label to reach by pressing Tab', DEFAULT_SWITCH_TO)
    .option('--timeout <s>', 'seconds to wait for each turn', count, DEFAULT_SWITCH_TIMEOUT)
    .option('--yes', 'actually run, and spend the tokens', false)
    .option('--out <file>', 'where every run is appended', DEFAULT_SWITCH_RUNS)
    .action(guard(effortSwitch));

  program
    .command('quota')
    .description(
      'measure what a cache write, a cache read and plain input each cost against the Claude Max quota, talking to Anthropic directly',
    )
    .argument('<arm>', ARM_NAMES.join(', '), choice(ARM_NAMES))
    .option('-m, --model <id>', 'model to send to', DEFAULT_QUOTA_MODEL)
    .option('--prompt-tokens <n>', 'size of the prompt', count, DEFAULT_QUOTA_PROMPT_TOKENS)
    .option('--steps <n>', 'how many 1% crossings to observe', count, DEFAULT_QUOTA_STEPS)
    .option('--yes', 'actually send, and spend the quota', false)
    .option('--out <file>', 'where every send is appended', DEFAULT_QUOTA_RUNS)
    .action(guard(quota));
}
