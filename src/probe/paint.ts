import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

import type { Command } from 'commander';

import { guard, say } from '../cli.ts';
import { sessionFolder, withLiveDir } from './live-session.ts';
import { driveFrames } from './paint-drive.ts';
import type { Marker, PaintFixture, PaintFrames } from './paint-markers.ts';
import {
  describeFrame,
  describeResult,
  FRAME_NAMES,
  missingMarkers,
  NARROW_COLS,
  paintMarkers,
  readPaint,
  UPDATE_FILE_UNDER_HOME,
} from './paint-markers.ts';
import { startStub } from './rewind.ts';
import { openSettledSession } from './session.ts';
import { stubSettings } from './stub-model.ts';

const COMMITTED = 'one\ntwo\nthree\n';
const CHANGED = 'one\nTWO\nthree\nfour\n';
const CHANGED_FILE = 'notes.txt';
const PROJECT_SETTINGS = { hideChangelog: true };

export const PAINT_FIXTURE: PaintFixture = {
  updateVersion: '0.0.0-ovrdroid-paint-probe',
  additions: 2,
  deletions: 1,
};

const GIT_IDENTITY = [
  '-c',
  'user.name=probe',
  '-c',
  'user.email=probe@example.invalid',
  '-c',
  'commit.gpgsign=false',
  '-c',
  'core.hooksPath=/dev/null',
];

async function git(cwd: string, args: readonly string[]): Promise<void> {
  const child = Bun.spawn(['git', ...GIT_IDENTITY, ...args], {
    cwd,
    stdout: 'ignore',
    stderr: 'pipe',
  });
  const [stderr] = await Promise.all([new Response(child.stderr).text(), child.exited]);
  if (child.exitCode !== 0) {
    throw new Error(`git ${args.join(' ')} failed: ${stderr.trim()}`);
  }
}

async function makeRepo(dir: string): Promise<string> {
  const repo = path.join(dir, 'repo');
  mkdirSync(repo);
  await git(repo, ['init', '--quiet']);
  writeFileSync(path.join(repo, CHANGED_FILE), COMMITTED);
  mkdirSync(path.join(repo, '.factory'));
  writeFileSync(path.join(repo, '.factory', 'settings.json'), JSON.stringify(PROJECT_SETTINGS));
  await git(repo, ['add', '--all']);
  await git(repo, ['commit', '--quiet', '-m', 'probe']);
  writeFileSync(path.join(repo, CHANGED_FILE), CHANGED);
  return repo;
}

function announceUpdate(version: string): () => void {
  const file = path.join(homedir(), UPDATE_FILE_UNDER_HOME);
  const announced = JSON.stringify({ version });
  const found = existsSync(file) ? readFileSync(file, 'utf-8') : undefined;
  const before = found === announced ? undefined : found;
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, announced);
  return () => {
    if (!existsSync(file) || readFileSync(file, 'utf-8') !== announced) {
      return;
    }
    if (before === undefined) {
      rmSync(file, { force: true });
    } else {
      writeFileSync(file, before);
    }
  };
}

export async function capturePaint(
  binary: string,
  markers: readonly Marker[],
): Promise<PaintFrames> {
  const stub = startStub((tag) => `toolu_paint_${tag}`);
  try {
    return await withLiveDir('paint', async (dir) => {
      const repo = await makeRepo(dir);
      const folder = sessionFolder(repo);
      const settings = path.join(dir, 'settings.json');
      writeFileSync(settings, JSON.stringify(stubSettings(stub.url)));
      const restore = announceUpdate(PAINT_FIXTURE.updateVersion);
      try {
        const { session } = await openSettledSession(binary, {
          cwd: repo,
          env: { FACTORY_RUNTIME_SETTINGS_PATH: settings },
          screen: true,
        });
        try {
          return await driveFrames(session, markers, folder);
        } finally {
          await session.close();
        }
      } finally {
        restore();
        rmSync(folder, { recursive: true, force: true });
      }
    });
  } finally {
    await stub.stop();
  }
}

export async function paint(binary: string): Promise<void> {
  const markers = paintMarkers(PAINT_FIXTURE);
  say(
    `launch in a git repo with an uncommitted +${PAINT_FIXTURE.additions} -${PAINT_FIXTURE.deletions} change and an update notice for v${PAINT_FIXTURE.updateVersion}, run one turn on a stub model, then /keep-warm on, /compress, and /keep-warm off, then /clear at ${NARROW_COLS} columns: is every painted patch on screen?`,
  );
  const frames = await capturePaint(binary, markers);
  for (const result of readPaint(frames, markers)) {
    say(describeResult(result));
  }
  const missing = missingMarkers(frames, markers);
  if (missing.length > 0) {
    const shown = new Set(missing.map((result) => result.marker.frame));
    for (const name of FRAME_NAMES.filter((frame) => shown.has(frame))) {
      say(`\n${describeFrame(name, frames[name])}`);
    }
    process.exitCode = 1;
  }
}

export function registerPaintCommand(program: Command): void {
  program
    .command('paint')
    .description(
      'launch in a PTY, run one stub-model turn, turn /keep-warm on, compact the session with /compress, turn it off, then /clear at a narrow width: does every patch that paints text show it (wordmark, compact wordmark, update notice, diff stats, turn clock, cache clock, keep-warm footer segment)? Writes a fake update notice to the update file for the run and restores it',
    )
    .argument('<binary>')
    .action(guard(paint));
}
