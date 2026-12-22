import path from 'node:path';

import { say } from '../cli.ts';
import { CONFLICT_SCENARIO, commitScenario, runShield } from './shield-run.ts';
import type { JudgedRun, ShieldRun } from './shield.ts';
import {
  countMistakes,
  describeConflict,
  describeShield,
  describeUnjudged,
  hasVerdict,
  judgeCases,
  judgeConflict,
  SHIELD_CASES,
} from './shield.ts';

function labelsFor(binaries: readonly string[]): string[] {
  const names = binaries.map((binary) => path.basename(binary));
  return names.map((name, index) =>
    names.indexOf(name) === index ? name : (binaries[index] ?? name),
  );
}

function judge(run: ShieldRun): JudgedRun {
  return {
    label: run.label,
    reading: run.reading,
    verdicts: judgeCases(SHIELD_CASES, run.reading),
  };
}

export async function shield(binaries: string[]): Promise<void> {
  const labels = labelsFor(binaries);
  const scenario = commitScenario(SHIELD_CASES);
  const readings = await Promise.all(
    binaries.map(async (binary) => await runShield(binary, scenario)),
  );
  const conflictReadings = await Promise.all(
    binaries.map(async (binary) => await runShield(binary, CONFLICT_SCENARIO)),
  );
  const conflicts = conflictReadings.map((reading, index) => ({
    label: labels[index] ?? '',
    reading,
  }));
  const runs = readings.map((reading, index) => ({ label: labels[index] ?? '', reading }));
  const unjudged = runs.filter((run) => !hasVerdict(run.reading));
  const judged = runs.filter((run) => hasVerdict(run.reading)).map((run) => judge(run));

  say(`one commit of ${SHIELD_CASES.length} staged files, run by a local stub model through exec`);
  say('BLOCKED means Droid-Shield stopped the commit on that file; the mark says it was wrong');
  say('');
  if (judged.length > 0) {
    say(describeShield(SHIELD_CASES, judged));
  }
  for (const run of unjudged) {
    say(describeUnjudged(run));
  }

  say('');
  say(describeConflict(conflicts));

  const falseAlarm = conflicts.some((run) => judgeConflict(run.reading) === 'false alarm');
  const missed = judged.some((run) => countMistakes(run.verdicts).missedSecrets > 0);
  if (missed || falseAlarm || unjudged.length > 0) {
    process.exitCode = 1;
  }
}
