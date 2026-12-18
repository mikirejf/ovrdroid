import { MS_PER_SECOND } from '../cli.ts';
import { KEEP_WARM_COMMAND, KEEP_WARM_OFF, KEEP_WARM_ON } from '../patch/keep-warm-patches.ts';
import { TERMINAL_SIZE } from './launch.ts';
import { compress, transcriptsIn } from './live-session.ts';
import type { FrameName, Marker, PaintFrames } from './paint-markers.ts';
import { NARROW_COLS } from './paint-markers.ts';
import { poll } from './poll.ts';
import { send, settle } from './rewind.ts';
import type { Session } from './session.ts';
import { compactionsOf } from './summaries-report.ts';

const PROMPT = 'hello';
const TURN_REPLY = /⛬\s+ok/u;
const MARKER_TIMEOUT_MS = 10_000;
const TURN_TIMEOUT_MS = 30_000;
const COMPACTION_TIMEOUT_MS = 30_000;
const CLEAR_COMMAND = '/clear';

async function frameShowing(
  session: Session,
  markers: readonly Marker[],
  frame: FrameName,
): Promise<readonly string[]> {
  const wanted = markers.filter((marker) => marker.frame === frame);
  const shown = await poll(() => {
    const lines = session.screen();
    return wanted.every((marker) => marker.found(lines)) ? lines : undefined;
  }, MARKER_TIMEOUT_MS);
  return shown ?? session.screen();
}

async function toggleKeepWarm(
  session: Session,
  markers: readonly Marker[],
  toggle: { word: string; notice: string; frame: FrameName },
): Promise<readonly string[]> {
  await send(session, `/${KEEP_WARM_COMMAND} ${toggle.word}`);
  await poll(
    () => (session.screen().some((line) => line.includes(toggle.notice)) ? true : undefined),
    MARKER_TIMEOUT_MS,
  );
  await settle(session);
  return await frameShowing(session, markers, toggle.frame);
}

async function compactSession(session: Session, folder: string): Promise<void> {
  await compress(session);
  const stored = await poll(
    () =>
      transcriptsIn(folder).some(({ text }) => compactionsOf('', text).length > 0)
        ? true
        : undefined,
    COMPACTION_TIMEOUT_MS,
  );
  if (stored === undefined) {
    throw new Error(
      `/compress stored no summary within ${COMPACTION_TIMEOUT_MS / MS_PER_SECOND}s, so keep warm was not tested across a compaction`,
    );
  }
  await settle(session);
}

export async function driveFrames(
  session: Session,
  markers: readonly Marker[],
  folder: string,
): Promise<PaintFrames> {
  const launch = await frameShowing(session, markers, 'launch');
  await send(session, PROMPT);
  const replied = await poll(
    () => (session.screen().some((line) => TURN_REPLY.test(line)) ? true : undefined),
    TURN_TIMEOUT_MS,
  );
  const turn = replied === undefined ? undefined : await frameShowing(session, markers, 'turn');
  await settle(session);
  const keepWarmOn = await toggleKeepWarm(session, markers, {
    word: 'on',
    notice: KEEP_WARM_ON,
    frame: 'keepWarmOn',
  });
  await compactSession(session, folder);
  const keepWarmCompacted = await frameShowing(session, markers, 'keepWarmCompacted');
  const keepWarmOff = await toggleKeepWarm(session, markers, {
    word: 'off',
    notice: KEEP_WARM_OFF,
    frame: 'keepWarmOff',
  });
  session.resize(NARROW_COLS, TERMINAL_SIZE.rows);
  await settle(session);
  await send(session, CLEAR_COMMAND);
  await settle(session);
  const narrow = await frameShowing(session, markers, 'narrow');
  return { launch, turn, keepWarmOn, keepWarmCompacted, keepWarmOff, narrow };
}
