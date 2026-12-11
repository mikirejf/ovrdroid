import { describe, expect, test } from 'bun:test';
import path from 'node:path';

import { agentBrowserPatches } from '../agent-browser-patches.ts';
import { describeStrayNames, patchNamed, payloadFunction } from './payload.test-support.ts';

const TERMINAL = patchNamed(agentBrowserPatches, 'agent-browser-terminal-system-binary');
const BROWSER_COMMAND = 'agent-browser --version';
const FACTORY_BIN = '/home/test/.factory/bin';
const RG_DIR = '/opt/rg/bin';
const BASE_PATH = ['/usr/bin', '/bin'].join(path.delimiter);
const SYSTEM_PATH = ['/opt/browser/bin', BASE_PATH].join(path.delimiter);

interface TerminalCommand {
  command: string;
  commandAsWritten?: string;
}

interface EmbeddedToolDirs {
  dirs: string[];
  rgPath: string | undefined;
}

function terminalPath(dirs: string[]) {
  return payloadFunction<
    [
      { resolveEmbeddedToolDirs: (command: string) => EmbeddedToolDirs },
      (command: string) => boolean,
      (currentPath: string, bundledDir: string | undefined) => string,
      string,
    ],
    (command: TerminalCommand) => string
  >(
    ['Wi', 'MBe', '$ODabPath', 'basePath'],
    `return(e)=>{let s={PATH:basePath},o=e.commandAsWritten??e.command,${TERMINAL.lookups?.join(',')};${TERMINAL.replace}return s.PATH}`,
  )(
    { resolveEmbeddedToolDirs: () => ({ dirs, rgPath: undefined }) },
    (command) => command === BROWSER_COMMAND,
    (currentPath, bundledDir) => {
      expect(currentPath).toBe(BASE_PATH);
      expect(bundledDir).toBe(dirs.at(-1));
      return SYSTEM_PATH;
    },
    BASE_PATH,
  );
}

describeStrayNames([TERMINAL]);

describe('agent-browser terminal PATH', () => {
  test('classifies the original command instead of the shell-wrapped command', () => {
    expect(
      terminalPath([RG_DIR, FACTORY_BIN])({
        command: `. /tmp/droid-env.sh 2>/dev/null; ${BROWSER_COMMAND}`,
        commandAsWritten: BROWSER_COMMAND,
      }),
    ).toBe(SYSTEM_PATH);
  });

  test('skips the Factory bin folder, the last of the embedded tool folders', () => {
    expect(terminalPath([FACTORY_BIN])({ command: BROWSER_COMMAND })).toBe(SYSTEM_PATH);
  });

  test('skips nothing when the run environment adds no embedded tool folders', () => {
    expect(terminalPath([])({ command: BROWSER_COMMAND })).toBe(SYSTEM_PATH);
  });

  test('leaves PATH alone for other commands', () => {
    expect(terminalPath([RG_DIR, FACTORY_BIN])({ command: 'pwd' })).toBe(BASE_PATH);
  });
});
