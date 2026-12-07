import type { Reader, Screen, Shown } from './model-switch-read.ts';
import { same, showText } from './model-switch-read.ts';

export interface Gap {
  fromMs: number;
  toMs: number | undefined;
}

export interface PresenceReading {
  expected: Shown | undefined;
  frames: number;
  endMs: number;
  gaps: Gap[];
  others: Shown[];
  final: Shown | undefined;
}

export interface PresenceInput {
  screens: readonly Screen[];
  read: Reader;
  expected: Shown | undefined;
  endMs: number;
}

export function readPresence({ screens, read, expected, endMs }: PresenceInput): PresenceReading {
  const gaps: Gap[] = [];
  const others: Shown[] = [];
  let final = expected;
  for (const screen of screens) {
    const shown = read(screen.rows);
    const open = gaps.at(-1);
    final = shown;
    if (shown === undefined) {
      if (open === undefined || open.toMs !== undefined) {
        gaps.push({ fromMs: screen.atMs, toMs: undefined });
      }
      continue;
    }
    if (open !== undefined && open.toMs === undefined) {
      open.toMs = screen.atMs;
    }
    if (!same(shown, expected) && !others.some((other) => same(other, shown))) {
      others.push(shown);
    }
  }
  return { expected, frames: screens.length, endMs, gaps, others, final };
}

export function fromFirstShown(screens: readonly Screen[], read: Reader): Screen[] {
  const first = screens.findIndex((screen) => read(screen.rows) !== undefined);
  return first === -1 ? [] : screens.slice(first);
}

export function presenceHeld(reading: PresenceReading): boolean {
  return (
    reading.expected !== undefined &&
    reading.frames > 0 &&
    reading.gaps.length === 0 &&
    reading.others.length === 0 &&
    same(reading.final, reading.expected)
  );
}

function gapText(gap: Gap, endMs: number): string {
  const from = `gone from ${Math.round(gap.fromMs)}ms after the key`;
  if (gap.toMs === undefined) {
    return `${from} and still gone when the screen went quiet, ${Math.round(endMs)}ms after the key`;
  }
  return `${from}, back at ${Math.round(gap.toMs)}ms (${Math.round(gap.toMs - gap.fromMs)}ms gone)`;
}

export function describePresence(what: string, reading: PresenceReading): string {
  const frames = `${reading.frames} frames drawn`;
  if (reading.expected === undefined) {
    return `${what}: not shown before the key, nothing to keep (${frames})`;
  }
  if (presenceHeld(reading)) {
    return `${what}: stayed ${showText(reading.expected)} (${frames})`;
  }
  const lines = [`${what}: was ${showText(reading.expected)} before the key (${frames})`];
  for (const gap of reading.gaps) {
    lines.push(`  ${gapText(gap, reading.endMs)}`);
  }
  if (reading.others.length > 0) {
    lines.push(`  showed other values: ${reading.others.map(showText).join(', ')}`);
  }
  if (reading.final !== undefined && !same(reading.final, reading.expected)) {
    lines.push(`  ended on ${showText(reading.final)}`);
  }
  return lines.join('\n');
}
