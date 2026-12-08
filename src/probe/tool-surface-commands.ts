import type { Command } from 'commander';

import { registerDeferredLoadCommand } from './deferred-load.ts';
import { registerSystemPromptCommand } from './system-prompt.ts';
import { registerToolErrorsCommand } from './tool-errors-command.ts';
import { registerToolSurfaceCommand } from './tool-surface.ts';

export function registerToolSurfaceCommands(program: Command): void {
  registerToolSurfaceCommand(program);
  registerToolErrorsCommand(program);
  registerDeferredLoadCommand(program);
  registerSystemPromptCommand(program);
}
