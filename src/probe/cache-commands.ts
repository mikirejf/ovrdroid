import type { Command } from 'commander';

import { choice, count, guard } from '../cli.ts';
import {
  DEFAULT_SWITCH_FROM,
  DEFAULT_SWITCH_MODEL,
  DEFAULT_SWITCH_RUNS,
  DEFAULT_SWITCH_TIMEOUT,
  DEFAULT_SWITCH_TO,
  effortSwitch,
} from './effort-switch.ts';
import {
  ARM_NAMES,
  DEFAULT_QUOTA_MODEL,
  DEFAULT_QUOTA_PROMPT_TOKENS,
  DEFAULT_QUOTA_RUNS,
  DEFAULT_QUOTA_STEPS,
  quota,
} from './quota-report.ts';

export function registerCacheCommands(program: Command): void {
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
