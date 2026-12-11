import { describe, expect, test } from 'bun:test';
import path from 'node:path';

import { agentBrowserPatches } from '../agent-browser-patches.ts';
import { describeStrayNames, patchNamed, payloadFunction } from './payload.test-support.ts';

const EXECUTE = patchNamed(agentBrowserPatches, 'agent-browser-execute-system-binary');
const BROWSER_COMMAND = 'agent-browser open https://example.com';
const FACTORY_BIN = '/home/test/.factory/bin';
const RG_DIR = '/opt/rg/bin';
const BASE_PATH = ['/usr/bin', '/bin'].join(path.delimiter);
const SYSTEM_DIR = '/opt/browser/bin';

interface EmbeddedToolDirs {
  dirs: string[];
  rgPath: string | undefined;
}

function executePath(dirs: string[]) {
  const skipped: (string | undefined)[] = [];
  const run = payloadFunction<
    [
      { resolveEmbeddedToolDirs: (command: string) => EmbeddedToolDirs },
      { isAgentBrowserInvocation: (command: string) => boolean },
      typeof path,
      (env: Record<string, string>) => void,
      (currentPath: string, bundledDir: string | undefined) => string,
      string,
    ],
    (command: string) => Promise<string>
  >(
    ['Wi', 'to', 'no', 'DDe', '$ODabPath', 'basePath'],
    `return async(n)=>{let v={PATH:basePath},${EXECUTE.lookups?.[0]},M=[...new Set(P)];` +
      'let D="PATH",A=v.PATH,H=A.split(no.delimiter),F=M.filter((J)=>!H.includes(J));' +
      `${EXECUTE.replace}return v[D]}`,
  )(
    { resolveEmbeddedToolDirs: () => ({ dirs, rgPath: undefined }) },
    { isAgentBrowserInvocation: (command) => command === BROWSER_COMMAND },
    path,
    () => {},
    (currentPath, bundledDir) => {
      skipped.push(bundledDir);
      return [SYSTEM_DIR, currentPath].join(path.delimiter);
    },
    BASE_PATH,
  );
  return { run, skipped };
}

describeStrayNames([EXECUTE]);

describe('agent-browser execute PATH', () => {
  test('puts the system agent-browser ahead of the merged PATH, skipping the Factory bin folder', async () => {
    const { run, skipped } = executePath([RG_DIR, FACTORY_BIN]);
    expect(await run(BROWSER_COMMAND)).toBe(
      [SYSTEM_DIR, RG_DIR, FACTORY_BIN, BASE_PATH].join(path.delimiter),
    );
    expect(skipped).toEqual([FACTORY_BIN]);
  });

  test('still resolves the system agent-browser when no embedded tool folders are added', async () => {
    const { run, skipped } = executePath([]);
    expect(await run(BROWSER_COMMAND)).toBe([SYSTEM_DIR, BASE_PATH].join(path.delimiter));
    expect(skipped).toEqual([undefined]);
  });

  test('keeps the standard PATH merge for other commands', async () => {
    const { run, skipped } = executePath([RG_DIR, FACTORY_BIN]);
    expect(await run('pwd')).toBe([RG_DIR, FACTORY_BIN, BASE_PATH].join(path.delimiter));
    expect(skipped).toEqual([]);
  });
});
