import { setTimeout as delay } from 'node:timers/promises';

import {
  cycleHeld,
  describeCycle,
  effortAfter,
  effortsAgree,
  readCycle,
} from './model-switch-cycle.ts';
import type { Check } from './model-switch-pick.ts';
import { PICKER_MS, settle } from './model-switch-pick.ts';
import { shownLabel, shownStatusLine, showText } from './model-switch-read.ts';
import type { Rig } from './model-switch-world.ts';
import { waitFor } from './model-switch-world.ts';

const TAB = '\t';
const TAB_GAP_MS = 150;
const CATCH_UP_MS = 15_000;
const CATCH_UP_POLL_MS = 100;

interface TabContext {
  rig: Rig;
}

async function tabbed(rig: Rig, presses: number, what: string): Promise<Check[]> {
  const label = shownLabel(rig.view());
  const line = shownStatusLine(rig.view());
  const expected = effortAfter(label, presses);
  rig.mark();
  for (let press = 0; press < presses; press += 1) {
    if (press > 0) {
      await delay(TAB_GAP_MS);
    }
    rig.session.press(TAB);
  }
  await waitFor(rig, {
    read: () => (rig.screens().length > 0 ? true : undefined),
    timeoutMs: PICKER_MS,
    what: 'a frame after Tab',
  });
  await settle(rig);
  const deadline = performance.now() + CATCH_UP_MS;
  while (!effortsAgree(rig.view()) && performance.now() < deadline) {
    await delay(CATCH_UP_POLL_MS);
  }
  await settle(rig);
  const screens = [...rig.screens()];
  const labelReading = readCycle({ screens, read: shownLabel, from: label, presses, expected });
  const lineReading = readCycle({
    screens,
    read: shownStatusLine,
    from: line ?? label,
    presses,
    expected,
  });
  const endLabel = shownLabel(rig.view());
  const endLine = shownStatusLine(rig.view());
  const agree = effortsAgree(rig.view());
  return [
    { held: cycleHeld(labelReading), text: describeCycle(`${what}, label`, labelReading) },
    { held: cycleHeld(lineReading), text: describeCycle(`${what}, status line`, lineReading) },
    {
      held: agree,
      text: `${what}, at rest: label ${showText(endLabel)}, status line ${showText(endLine)}${agree ? '' : ', different efforts'}`,
    },
  ];
}

export async function tabEffort({ rig }: TabContext): Promise<Check[]> {
  const once = await tabbed(rig, 1, 'one Tab');
  const twice = await tabbed(rig, 2, 'two Tabs');
  return [...once, ...twice];
}

export async function tabPaint({ rig }: TabContext): Promise<Check[]> {
  await waitFor(rig, { read: shownLabel, timeoutMs: PICKER_MS, what: 'the footer label' });
  return await tabbed(rig, 1, 'Tab at paint');
}
