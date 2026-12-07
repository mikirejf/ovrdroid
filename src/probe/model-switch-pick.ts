import { setTimeout as delay } from 'node:timers/promises';

import type { Screen, Shown } from './model-switch-read.ts';
import {
  describeSwitch,
  effortCursor,
  effortStepOpen,
  markedModel,
  pickerOpen,
  readSwitch,
  shownLabel,
  shownStatusLine,
  switchHeld,
} from './model-switch-read.ts';
import type { Rig } from './model-switch-world.ts';
import { waitFor } from './model-switch-world.ts';
import { STUB_END } from './stub-model.ts';

const QUIET_MS = 2500;
const TIMEOUT_MS = 30_000;
export const PICKER_MS = 10_000;
const TURN_MS = 60_000;
export const KEY_GAP_MS = 300;
const STATUS_LINE_LIMIT_MS = QUIET_MS;
export const ENTER = '\r';
export const ESC = '\u001B';
const REPLY_HEADING = 'A long answer about a small pipeline';

export interface Check {
  held: boolean;
  text: string;
}

export async function settle(rig: Rig): Promise<void> {
  await rig.session.quiet(QUIET_MS, TIMEOUT_MS);
}

export async function openPicker(rig: Rig): Promise<void> {
  await rig.session.type('/model');
  await delay(KEY_GAP_MS);
  rig.session.press(ENTER);
  await waitFor(rig, {
    read: (rows) => (pickerOpen(rows) ? true : undefined),
    timeoutMs: PICKER_MS,
    what: 'the model picker',
  });
  await delay(KEY_GAP_MS);
}

export async function filterPicker(rig: Rig, name: string): Promise<void> {
  await rig.session.type(name);
  await delay(KEY_GAP_MS * 2);
}

export interface Picked {
  before: Screen[];
  from: Shown | undefined;
  fromLine: Shown | undefined;
  to: Shown;
  screens: Screen[];
}

export function shifted(screens: readonly Screen[], byMs: number): Screen[] {
  return screens.map((screen) => ({ atMs: screen.atMs - byMs, rows: screen.rows }));
}

export async function chooseEffort(
  rig: Rig,
  beforeKey?: () => void,
): Promise<{ effort: string | null; commitMs: number }> {
  const step = await waitFor(rig, {
    read: (rows) => {
      if (effortStepOpen(rows)) {
        return 'effort';
      }
      return pickerOpen(rows) ? undefined : 'closed';
    },
    timeoutMs: PICKER_MS,
    what: 'the effort step or the picker closing',
  });
  if (step === 'closed') {
    return { effort: null, commitMs: 0 };
  }
  const effort = await waitFor(rig, {
    read: effortCursor,
    timeoutMs: PICKER_MS,
    what: 'the effort cursor',
  });
  await delay(KEY_GAP_MS);
  beforeKey?.();
  const commitMs = rig.sinceMs();
  rig.session.press(ENTER);
  return { effort, commitMs };
}

export async function pick(rig: Rig, name: string, beforeKey?: () => void): Promise<Picked> {
  const from = shownLabel(rig.view());
  const fromLine = shownStatusLine(rig.view());
  await openPicker(rig);
  await filterPicker(rig, name);
  const before = [...rig.screens()];
  rig.mark();
  rig.session.press(ENTER);
  const { effort, commitMs } = await chooseEffort(rig, beforeKey);
  await settle(rig);
  return {
    before,
    from,
    fromLine,
    to: { model: name, effort },
    screens: shifted(rig.screens(), commitMs),
  };
}

export async function reopened(rig: Rig, expected: string): Promise<Check> {
  await openPicker(rig);
  const marked = markedModel(rig.view());
  rig.session.press(ESC);
  await settle(rig);
  return {
    held: marked === expected,
    text:
      marked === expected
        ? `picker reopened: marks "${expected}"`
        : `picker reopened: marks "${marked ?? 'nothing'}" instead of "${expected}"`,
  };
}

export type Switched = Pick<Picked, 'from' | 'fromLine' | 'to' | 'screens'>;

export function switchChecks(switched: Switched): Check[] {
  const { screens, to } = switched;
  const label = readSwitch({ screens, read: shownLabel, from: switched.from, to });
  const line = readSwitch({ screens, read: shownStatusLine, from: switched.fromLine, to });
  return [
    { held: switchHeld(label), text: describeSwitch('label', label) },
    {
      held: switchHeld(line, STATUS_LINE_LIMIT_MS),
      text: describeSwitch('status line', line, STATUS_LINE_LIMIT_MS),
    },
  ];
}

export async function pickAndCheck(
  rig: Rig,
  name: string,
  beforeKey?: () => void,
): Promise<Check[]> {
  const picked = await pick(rig, name, beforeKey);
  return [...switchChecks(picked), await reopened(rig, name)];
}

export function prefixed(prefix: string, checks: readonly Check[]): Check[] {
  return checks.map((check) => ({ held: check.held, text: `${prefix}${check.text}` }));
}

export async function runTurn(rig: Rig, wait: 'end' | 'start'): Promise<void> {
  await rig.session.type('hello');
  rig.session.press(ENTER);
  const text = wait === 'end' ? STUB_END : REPLY_HEADING;
  await waitFor(rig, {
    read: (rows) => (rows.some((row) => row.includes(text)) ? true : undefined),
    timeoutMs: TURN_MS,
    what: wait === 'end' ? 'the end of the stub reply' : 'the start of the stub reply',
  });
  if (wait === 'end') {
    await settle(rig);
  }
}
