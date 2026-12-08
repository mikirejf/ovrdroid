import type { Reader, Screen, Shown } from './model-switch-read.ts';
import {
  same,
  shownLabel,
  shownStatusLine,
  showText,
  showTrail,
  trail,
} from './model-switch-read.ts';

export function effortsAgree(rows: readonly string[]): boolean {
  const label = shownLabel(rows);
  return label !== undefined && label.effort === shownStatusLine(rows)?.effort;
}

export const STUB_EFFORT_CYCLE: readonly (string | null)[] = [
  null,
  'Low',
  'Medium',
  'High',
  'Extra High',
];

export function effortAfter(from: Shown | undefined, presses: number): string | null {
  const start = from === undefined ? -1 : STUB_EFFORT_CYCLE.indexOf(from.effort);
  if (start === -1) {
    throw new Error(
      `${showText(from)} is not an effort of the stub model (${STUB_EFFORT_CYCLE.map((effort) => effortText(effort)).join(', ')}), so the end of ${presses} keys cannot be derived`,
    );
  }
  return STUB_EFFORT_CYCLE[(start + presses) % STUB_EFFORT_CYCLE.length] ?? null;
}

function effortText(effort: string | null): string {
  return effort ?? 'no effort';
}

export interface CycleReading {
  from: Shown | undefined;
  presses: number;
  expected: string | null;
  changes: number;
  revisits: Shown[];
  final: Shown | undefined;
  sequence: string;
}

export interface CycleInput {
  screens: readonly Screen[];
  read: Reader;
  from: Shown | undefined;
  presses: number;
  expected: string | null;
}

export function readCycle({ screens, read, from, presses, expected }: CycleInput): CycleReading {
  const seen = trail(screens, read);
  const shown = from === undefined ? [] : [from];
  const revisits: Shown[] = [];
  for (const { shown: now } of seen) {
    if (same(shown.at(-1), now)) {
      continue;
    }
    if (shown.some((earlier) => same(earlier, now))) {
      revisits.push(now);
    }
    shown.push(now);
  }
  return {
    from,
    presses,
    expected,
    changes: Math.max(0, shown.length - 1),
    revisits,
    final: shown.at(-1),
    sequence: showTrail(seen),
  };
}

function moved(reading: CycleReading): boolean {
  if (reading.from === undefined) {
    return reading.final !== undefined;
  }
  return reading.changes >= 1 && !same(reading.final, reading.from);
}

export function cycleHeld(reading: CycleReading): boolean {
  return (
    reading.revisits.length === 0 &&
    reading.changes <= reading.presses &&
    moved(reading) &&
    reading.final?.effort === reading.expected
  );
}

export function describeCycle(what: string, reading: CycleReading): string {
  const keys = reading.presses === 1 ? '1 key' : `${reading.presses} keys`;
  const head = `${what}: ${showText(reading.from)} before ${keys}, ended on ${showText(reading.final)}`;
  const lines = [head];
  if (reading.revisits.length > 0) {
    lines.push(
      `  flickered: went back to ${reading.revisits.map(showText).join(', ')} after showing a later value`,
    );
  }
  if (!moved(reading)) {
    lines.push('  never moved off the value from before the key');
  } else if (reading.changes > reading.presses) {
    lines.push(`  changed ${reading.changes} times for ${keys}`);
  }
  if (reading.final?.effort !== reading.expected) {
    lines.push(`  expected to end on ${effortText(reading.expected)} after ${keys}`);
  }
  if (reading.sequence !== '') {
    lines.push(`  frames: ${reading.sequence}`);
  }
  return lines.join('\n');
}
