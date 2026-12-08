import type { Command } from 'commander';

import { count, guard } from '../cli.ts';
import { cachekey, DEFAULT_CACHEKEY_DIR } from './cachekey-report.ts';
import { defaultModel } from './exec.ts';
import { shield } from './session-report.ts';

const CACHEKEY_RUNS = 5;

export function registerExecCommands(program: Command): void {
  program
    .command('cachekey')
    .description(
      'start two fresh sessions on a custom OpenAI model: does the second reuse the prompt cache the first wrote?',
    )
    .argument('<binaries...>')
    .option('-m, --model <id>', 'custom OpenAI model to run both sessions on', defaultModel())
    .option('-r, --runs <n>', 'number of runs', count, CACHEKEY_RUNS)
    .option('--cwd <dir>', 'directory both sessions run in', DEFAULT_CACHEKEY_DIR)
    .action(guard(cachekey));

  program
    .command('shield')
    .description('which staged files does Droid-Shield block on commit, and does it miss a secret?')
    .argument('<binaries...>')
    .option('-m, --model <id>', 'model that runs the commit', defaultModel())
    .option('--stub', 'run the commit through a local stub, with no paid model calls', false)
    .action(guard(shield));
}
