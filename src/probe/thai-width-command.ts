import type { Command } from 'commander';

import { count, guard } from '../cli.ts';
import { DEFAULT_THAI_WIDTH_TIMEOUT_S, thaiWidth } from './thai-width.ts';

export function registerThaiWidthCommand(program: Command): void {
  program
    .command('thai-width')
    .description(
      'does a truncated todo line holding the Thai word น้ำ keep the live frame the height Ink thinks it has, so typing leaves no blank rows behind and no row starts with a stray …?',
    )
    .argument('<binary>')
    .option(
      '--timeout <seconds>',
      'how long to wait for each step',
      count,
      DEFAULT_THAI_WIDTH_TIMEOUT_S,
    )
    .action(guard(thaiWidth));
}
