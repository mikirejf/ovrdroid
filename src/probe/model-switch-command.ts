import { accessSync, constants, realpathSync, statSync } from 'node:fs';

import type { Command } from 'commander';

import { count, guard, messageOf, say } from '../cli.ts';
import { interleaveWith } from './ab.ts';
import type { Outcome, Scenario } from './model-switch.ts';
import { isScenario, runScenario, SCENARIO_NAMES, SCENARIOS } from './model-switch.ts';

interface ModelSwitchOptions {
  runs: number;
  scenarios: string;
}

function chosen(list: string): Scenario[] {
  if (list === 'all') {
    return [...SCENARIO_NAMES];
  }
  return list.split(',').map((name) => {
    if (!isScenario(name)) {
      throw new Error(`unknown scenario ${name}; known: ${SCENARIO_NAMES.join(', ')}`);
    }
    return name;
  });
}

function runnable(binary: string): string {
  try {
    const real = realpathSync(binary);
    accessSync(real, constants.X_OK);
    if (!statSync(real).isFile()) {
      throw new Error('not a file');
    }
    return real;
  } catch {
    throw new Error(`${binary} is not a runnable file`);
  }
}

async function attempt(binary: string, scenario: Scenario): Promise<Outcome> {
  try {
    return await runScenario(binary, scenario);
  } catch (error) {
    return {
      scenario,
      binary,
      checks: [{ held: false, text: `${scenario} failed: ${messageOf(error)}` }],
    };
  }
}

function held(outcome: Outcome): boolean {
  return outcome.checks.every((check) => check.held);
}

function report(binary: string, outcomes: readonly Outcome[]): number {
  const good = outcomes.filter((outcome) => held(outcome)).length;
  say(`  ${binary}: held ${good}/${outcomes.length}`);
  for (const [index, outcome] of outcomes.entries()) {
    say(`    run ${index + 1}: ${held(outcome) ? 'held' : 'BROKEN'}`);
    for (const check of outcome.checks) {
      const mark = check.held ? 'ok ' : 'BAD';
      say(`      ${mark} ${check.text.replaceAll('\n', '\n          ')}`);
    }
  }
  return outcomes.length - good;
}

async function modelSwitch(given: string[], options: ModelSwitchOptions): Promise<void> {
  const scenarios = chosen(options.scenarios);
  const binaries = given.map((binary) => runnable(binary));
  let broken = 0;
  for (const scenario of scenarios) {
    say(SCENARIOS[scenario]);
    const results = await interleaveWith(
      binaries,
      {
        measure: async (binary) => await attempt(binary, scenario),
        warmUp: async () => {},
      },
      options.runs,
    );
    for (const [binary, outcomes] of results) {
      broken += report(binary, outcomes);
    }
  }
  if (broken > 0) {
    process.exitCode = 1;
  }
}

export function registerModelSwitchCommand(program: Command): void {
  program
    .command('model-switch')
    .description(
      'pick a model the ways a user does (picker, Ctrl+N, Tab for the effort, at startup, after a turn, mid-stream, after /clear, across providers, while other Droids rewrite settings.json): does the footer label and status line go straight to the new model without flicking back, and does the reopened picker mark it?',
    )
    .argument('<binaries...>')
    .option('-r, --runs <n>', 'runs per binary and scenario, interleaved', count, 1)
    .option('-s, --scenarios <list>', `comma list of ${SCENARIO_NAMES.join(', ')}, or all`, 'all')
    .action(guard(modelSwitch));
}
