import { setTimeout as delay } from 'node:timers/promises';

import type { Check } from './model-switch-pick.ts';
import {
  ENTER,
  ESC,
  filterPicker,
  KEY_GAP_MS,
  openPicker,
  pick,
  pickAndCheck,
  PICKER_MS,
  prefixed,
  reopened,
  runTurn,
  settle,
  switchChecks,
} from './model-switch-pick.ts';
import {
  fromFirstShown,
  describePresence,
  presenceHeld,
  readPresence,
} from './model-switch-presence.ts';
import type { Screen } from './model-switch-read.ts';
import {
  cycleChoice,
  describePicker,
  describeSteady,
  pickerHeld,
  pickerOpen,
  pickerRows,
  readSteady,
  shownLabel,
  shownStatusLine,
  showTrail,
  steadyHeld,
  trail,
} from './model-switch-read.ts';
import { tabEffort, tabPaint } from './model-switch-tab.ts';
import type { ReplyPace, Rig, SettingsChurn, StubServer, World } from './model-switch-world.ts';
import {
  churnSettings,
  makeWorld,
  openRig,
  OTHER_SESSION_MODEL,
  removeWorld,
  SETTINGS_CHURN,
  startStub,
  waitFor,
} from './model-switch-world.ts';
import { STUB_END } from './stub-model.ts';

const CHURN_WAIT_MS = 3000;
const CLEARED_TEXT = 'New session created';
const CYCLE_KEY = '\u000E';
const TARGET = 'Anthropic 3';
const SHORT_REPLY: ReplyPace = { chars: 400, chunk: 40, gapMs: 10 };
const LONG_REPLY: ReplyPace = { chars: 16_000, chunk: 40, gapMs: 60 };

export const SCENARIO_NAMES = [
  'fresh',
  'cycle',
  'startup',
  'after-turn',
  'streaming',
  'after-clear',
  'clear-idle',
  'picker-esc',
  'providers',
  'settings',
  'settings-picker',
  'history-provider',
  'tab-effort',
  'tab-paint',
] as const;

export type Scenario = (typeof SCENARIO_NAMES)[number];

export const SCENARIOS: Record<Scenario, string> = {
  fresh: 'A: fresh start, no message sent: /model, pick another model',
  cycle: 'A: fresh start: Ctrl+N, the model cycle key, pick the next model',
  startup: 'B: type /model the moment the input box paints, pick another model',
  'after-turn': 'C: after one finished stub turn, pick another model',
  streaming: 'D: while a stub reply still streams, pick another model',
  'after-clear': 'E: right after /clear, pick another model',
  'clear-idle':
    'E: /clear and no further input: do the label and status line stay in every frame after Enter until the screen is quiet',
  'picker-esc':
    'E: /model, Enter, then Esc with no pick: from the frame the label is back, is the status line shown in every frame',
  providers: 'F: Anthropic to a Chat Completions model without reasoning, then to an OpenAI model',
  settings: 'G: idle, settings.json rewritten three ways as other Droids do, then a turn',
  'settings-picker': 'G: picker open with a filter typed, settings.json rewritten three ways',
  'history-provider': 'H: after a turn, switch to a Chat Completions model and run a turn on it',
  'tab-effort':
    'I: fresh start, settled: Tab once, then Tab twice: do the label and status line move forward only, never back to an earlier effort',
  'tab-paint':
    'I: fresh start, Tab the moment the footer label paints: do the label and status line move forward only',
};

const UNSETTLED: ReadonlySet<Scenario> = new Set(['startup', 'tab-paint']);

export function isScenario(name: string): name is Scenario {
  return SCENARIO_NAMES.some((known) => known === name);
}

export type { Check } from './model-switch-pick.ts';

export interface Outcome {
  scenario: Scenario;
  binary: string;
  checks: Check[];
}

interface Context {
  rig: Rig;
  world: World;
  stub: StubServer;
}

async function fresh({ rig }: Context): Promise<Check[]> {
  return await pickAndCheck(rig, TARGET);
}

async function cycle({ rig }: Context): Promise<Check[]> {
  const from = shownLabel(rig.view());
  const fromLine = shownStatusLine(rig.view());
  await rig.session.type(CYCLE_KEY);
  const first = await waitFor(rig, {
    read: cycleChoice,
    timeoutMs: PICKER_MS,
    what: 'the Ctrl+N model list',
  });
  await rig.session.type(CYCLE_KEY);
  const choice = await waitFor(rig, {
    read: (rows) => {
      const now = cycleChoice(rows);
      return now === first ? undefined : now;
    },
    timeoutMs: PICKER_MS,
    what: 'the Ctrl+N list moving',
  });
  rig.mark();
  rig.session.press(ENTER);
  await settle(rig);
  const screens = [...rig.screens()];
  const effort = shownLabel(rig.view())?.effort ?? null;
  const to = { model: choice, effort };
  return [
    ...prefixed(`to ${choice}, `, switchChecks({ from, fromLine, to, screens })),
    await reopened(rig, choice),
  ];
}

async function startup({ rig }: Context): Promise<Check[]> {
  const picked = await pick(rig, TARGET);
  const seen = trail(picked.before, shownLabel);
  const steady = seen.length <= 1;
  return [
    {
      held: steady,
      text: steady
        ? `startup label: steady while the app started, before the picker opened (${showTrail(seen) || 'not drawn yet'})`
        : `startup label: changed ${seen.length - 1} times while the app started, before the picker opened: ${showTrail(seen)}`,
    },
    ...switchChecks(picked),
    await reopened(rig, TARGET),
  ];
}

async function afterTurn({ rig }: Context): Promise<Check[]> {
  await runTurn(rig, 'end');
  return await pickAndCheck(rig, TARGET);
}

async function streaming({ rig }: Context): Promise<Check[]> {
  await runTurn(rig, 'start');
  const atKey = { streaming: false };
  const checks = await pickAndCheck(rig, TARGET, () => {
    atKey.streaming = !rig.view().some((row) => row.includes(STUB_END));
  });
  return [
    {
      held: atKey.streaming,
      text: atKey.streaming
        ? 'the reply was still streaming at the select key'
        : 'the reply had finished before the select key: this run did not test streaming',
    },
    ...checks,
  ];
}

function cleared(rows: readonly string[]): boolean {
  return rows.some((row) => row.includes(CLEARED_TEXT));
}

async function clear(rig: Rig): Promise<void> {
  await rig.session.type('/clear');
  await delay(KEY_GAP_MS);
  rig.mark();
  rig.session.press(ENTER);
  await waitFor(rig, {
    read: (rows) => (cleared(rows) ? true : undefined),
    timeoutMs: PICKER_MS,
    what: 'the new session after /clear',
  });
}

async function afterClear({ rig }: Context): Promise<Check[]> {
  await clear(rig);
  return await pickAndCheck(rig, TARGET);
}

async function clearIdle({ rig }: Context): Promise<Check[]> {
  const label = shownLabel(rig.view());
  const line = shownStatusLine(rig.view());
  await clear(rig);
  await settle(rig);
  const screens = [...rig.screens()];
  const endMs = rig.sinceMs();
  const noticeMs = screens.find((screen) => cleared(screen.rows))?.atMs;
  const labelReading = readPresence({ screens, read: shownLabel, expected: label, endMs });
  const lineReading = readPresence({ screens, read: shownStatusLine, expected: line, endMs });
  return [
    {
      held: true,
      text: `"${CLEARED_TEXT}" drawn ${noticeMs === undefined ? 'never' : `${Math.round(noticeMs)}ms after Enter`}; judged from the first frame after Enter on the typed /clear`,
    },
    {
      held: presenceHeld(labelReading),
      text: describePresence('after /clear, label', labelReading),
    },
    {
      held: presenceHeld(lineReading),
      text: describePresence('after /clear, status line', lineReading),
    },
  ];
}

async function pickerEsc({ rig }: Context): Promise<Check[]> {
  const label = shownLabel(rig.view());
  const line = shownStatusLine(rig.view());
  await openPicker(rig);
  rig.mark();
  rig.session.press(ESC);
  await settle(rig);
  const screens = fromFirstShown([...rig.screens()], shownLabel);
  const endMs = rig.sinceMs();
  const labelReading = readPresence({ screens, read: shownLabel, expected: label, endMs });
  const lineReading = readPresence({ screens, read: shownStatusLine, expected: line, endMs });
  return [
    {
      held: presenceHeld(labelReading),
      text: describePresence('after Esc, label', labelReading),
    },
    {
      held: presenceHeld(lineReading),
      text: describePresence(
        'after Esc, from the frame the label is back, status line',
        lineReading,
      ),
    },
  ];
}

async function providers({ rig }: Context): Promise<Check[]> {
  const toChat = await pickAndCheck(rig, 'Chat 1');
  const toOpenAi = await pickAndCheck(rig, 'OpenAI 2');
  return [...prefixed('to Chat 1, ', toChat), ...prefixed('to OpenAI 2, ', toOpenAi)];
}

async function churned(context: Context, churn: SettingsChurn): Promise<Screen[]> {
  context.rig.mark();
  churnSettings(context.world, churn);
  await delay(CHURN_WAIT_MS);
  await settle(context.rig);
  return [...context.rig.screens()];
}

async function turnWentTo(context: Context): Promise<Set<string>> {
  const since = context.stub.requests().length;
  await runTurn(context.rig, 'end');
  return new Set(context.stub.requests().slice(since));
}

function wentText(went: ReadonlySet<string>): string {
  return went.size === 0 ? 'nowhere' : [...went].join(' and ');
}

async function settings(context: Context): Promise<Check[]> {
  const { rig } = context;
  const label = shownLabel(rig.view());
  const line = shownStatusLine(rig.view());
  const checks: Check[] = [];
  for (const churn of SETTINGS_CHURN) {
    const screens = await churned(context, churn);
    const labelReading = readSteady(screens, shownLabel, label);
    const lineReading = readSteady(screens, shownStatusLine, line);
    checks.push(
      { held: steadyHeld(labelReading), text: describeSteady(`${churn}, label`, labelReading) },
      { held: steadyHeld(lineReading), text: describeSteady(`${churn}, status line`, lineReading) },
    );
  }
  const went = await turnWentTo(context);
  checks.push({
    held: went.has('anthropic') && !went.has('chat'),
    text: `the next turn went to ${wentText(went)}; this session's model is ${label?.model ?? 'unknown'} (Anthropic), the rewritten default is ${OTHER_SESSION_MODEL} (chat)`,
  });
  return checks;
}

async function settingsPicker(context: Context): Promise<Check[]> {
  const { rig } = context;
  await openPicker(rig);
  await filterPicker(rig, 'Anthropic');
  const checks: Check[] = [];
  for (const churn of SETTINGS_CHURN) {
    const before = pickerRows(rig.view());
    const screens = await churned(context, churn);
    const kept = {
      before,
      after: pickerRows(rig.view()),
      open: pickerOpen(rig.view()),
      frames: screens.length,
    };
    checks.push({ held: pickerHeld(kept), text: `${churn}, ${describePicker(kept)}` });
  }
  rig.session.press(ESC);
  await settle(rig);
  return checks;
}

async function historyProvider(context: Context): Promise<Check[]> {
  await runTurn(context.rig, 'end');
  const checks = await pickAndCheck(context.rig, 'Chat 2');
  const went = await turnWentTo(context);
  return [
    ...checks,
    {
      held: went.has('chat') && !went.has('anthropic'),
      text: `the next turn went to ${wentText(went)}; the picked model Chat 2 speaks chat`,
    },
  ];
}

const DRIVERS: Record<Scenario, (context: Context) => Promise<Check[]>> = {
  fresh,
  cycle,
  startup,
  'after-turn': afterTurn,
  streaming,
  'after-clear': afterClear,
  'clear-idle': clearIdle,
  'picker-esc': pickerEsc,
  providers,
  settings,
  'settings-picker': settingsPicker,
  'history-provider': historyProvider,
  'tab-effort': tabEffort,
  'tab-paint': tabPaint,
};

export async function runScenario(binary: string, scenario: Scenario): Promise<Outcome> {
  const stub = startStub(scenario === 'streaming' ? LONG_REPLY : SHORT_REPLY);
  const world = makeWorld(stub.url);
  try {
    const rig = await openRig(binary, world);
    try {
      if (!UNSETTLED.has(scenario)) {
        await settle(rig);
      }
      return { scenario, binary, checks: await DRIVERS[scenario]({ rig, world, stub }) };
    } finally {
      await rig.session.close();
    }
  } finally {
    await stub.stop();
    await removeWorld(world, binary);
  }
}
