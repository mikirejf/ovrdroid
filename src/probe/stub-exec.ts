import path from 'node:path';

import { MS_PER_SECOND } from '../cli.ts';
import { launchEnv, race } from './launch.ts';
import { Ledger } from './owned-sessions.ts';

const STDERR_TAIL = 2000;

export interface StubExec {
  cwd: string;
  settingsFile: string;
  model: string;
  prompt: string;
  timeoutMs: number;
}

export async function runStubExec(binary: string, exec: StubExec): Promise<void> {
  const { cwd, settingsFile, model, prompt, timeoutMs } = exec;
  const ledger = new Ledger(cwd);
  try {
    const child = Bun.spawn(
      [
        binary.includes(path.sep) ? path.resolve(binary) : binary,
        'exec',
        '--tool-execution-mode',
        'direct-only',
        '--auto',
        'high',
        '-m',
        model,
        '--cwd',
        cwd,
        prompt,
      ],
      {
        cwd,
        stdin: 'ignore',
        stdout: 'ignore',
        stderr: 'pipe',
        env: launchEnv({ ...ledger.env, FACTORY_RUNTIME_SETTINGS_PATH: settingsFile }),
      },
    );
    ledger.adopt(child);
    ledger.expectSession();
    const [stderr] = await race(
      Promise.all([new Response(child.stderr).text(), child.exited]),
      timeoutMs,
      `${binary} exec was still running ${timeoutMs / MS_PER_SECOND}s in`,
    );
    if (child.exitCode !== 0) {
      throw new Error(
        `droid exec exited with code ${child.exitCode}: ${stderr.slice(-STDERR_TAIL)}`,
      );
    }
  } finally {
    await ledger.release();
  }
}
