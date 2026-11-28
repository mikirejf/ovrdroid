import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { MS_PER_SECOND } from '../cli.ts';
import { FAILING_MCP_SETTINGS, writeFailingMcp } from './failing-mcp.ts';
import { launchEnv, race } from './launch.ts';
import { sessionFolder, transcriptsIn, withLiveDir } from './live-session.ts';
import { childOf, parentOf } from './live-transcript.ts';
import { Ledger } from './owned-sessions.ts';
import type { BriefReading } from './parent-brief-report.ts';
import { briefStates } from './parent-brief-report.ts';
import { startBriefStub, STUB_DROID } from './parent-brief-stub.ts';
import type { StubTurn } from './parent-brief-stub.ts';
import { stubSettings } from './stub-model.ts';
import { compactionsOf } from './summaries-report.ts';

const BIG_FILE = 'big.txt';
const BIG_LINES = 2000;
const AUTONOMY = 'high';
const EFFORT = 'none';

export interface BriefSessionOptions {
  limit: number;
  timeout: number;
}

export interface BriefSession extends BriefReading {
  turns: readonly StubTurn[];
}

function droidFile(model: string): string {
  return `---\nname: ${STUB_DROID}\ndescription: Reads one file for an ovrdroid probe.\nmodel: ${model}\n---\nDo what the task says.\n`;
}

export async function briefSession(
  binary: string,
  options: BriefSessionOptions,
): Promise<BriefSession> {
  return await withLiveDir('parent-brief', async (dir) => {
    const cwd = path.join(dir, 'work');
    mkdirSync(path.join(cwd, '.factory', 'droids'), { recursive: true });
    writeFileSync(path.join(cwd, BIG_FILE), 'lorem ipsum dolor sit amet\n'.repeat(BIG_LINES));
    writeFailingMcp(cwd);
    const stub = startBriefStub(path.join(cwd, BIG_FILE));
    const { customModels, sessionTitleModel, ...settings } = stubSettings(stub.url);
    const { model } = settings.sessionDefaultSettings;
    writeFileSync(path.join(cwd, '.factory', 'droids', `${STUB_DROID}.md`), droidFile(model));
    const settingsFile = path.join(dir, 'settings.json');
    writeFileSync(
      settingsFile,
      JSON.stringify({
        ...settings,
        ...FAILING_MCP_SETTINGS,
        compactionModel: model,
        customModels,
        sessionTitleModel,
        compactionTokenLimitPerModel: { [model]: options.limit },
      }),
    );
    const ledger = new Ledger(cwd);
    try {
      const child = Bun.spawn(
        [
          binary,
          'exec',
          '--tool-execution-mode',
          'direct-only',
          '-m',
          model,
          '-r',
          EFFORT,
          '--auto',
          AUTONOMY,
          '--cwd',
          cwd,
          'Run the sub-agent.',
        ],
        {
          cwd,
          env: launchEnv({ ...ledger.env, FACTORY_RUNTIME_SETTINGS_PATH: settingsFile }),
          stdin: 'ignore',
          stdout: 'ignore',
          stderr: 'ignore',
        },
      );
      ledger.adopt(child);
      ledger.expectSession();
      await race(
        child.exited,
        options.timeout * MS_PER_SECOND,
        `the stubbed session did not end within ${options.timeout}s`,
      );
      const transcripts = transcriptsIn(sessionFolder(cwd));
      const parent = parentOf(transcripts);
      const helper = parent === undefined ? undefined : childOf(transcripts, parent.id);
      if (helper === undefined) {
        throw new Error('the stub model never launched the helper, so nothing was tested');
      }
      return {
        ...briefStates(
          helper.text,
          compactionsOf(helper.id, helper.text).map(({ text }) => text),
        ),
        turns: stub.turns(),
      };
    } finally {
      await ledger.release();
      await stub.stop();
    }
  });
}
