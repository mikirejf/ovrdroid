export interface Screen {
  atMs: number;
  rows: readonly string[];
}

export interface Shown {
  model: string;
  effort: string | null;
}

const BOX_TOP = /^[╭─]─{20}/u;
const GAP = /\s{2,}/u;
const STATUS_MARK = '·';
const STATUS_LINE_START = 'SL ';
const MARKED_START = '│ ● ';
const CURSOR_START = '│ > ';
const CURRENT = ' (current)';
const BORDER = '│';
const ROW_START = '│ ';
const NOT_SEARCH_START = /^[\s◉○●]/u;
const FILTER_PLACEHOLDER = 'Filter models...';
const PICKER_TITLE = 'Select Model For This Session';
const EFFORT_TITLE = 'Select Reasoning Effort';
const EFFORT_WORDS = new Map<string, string>([
  ['dynamic', 'Dynamic'],
  ['minimal', 'Minimal'],
  ['low', 'Low'],
  ['medium', 'Medium'],
  ['high', 'High'],
  ['xhigh', 'Extra High'],
  ['max', 'Max'],
]);
export const LAG_LIMIT_MS = 1000;
const FRAME_END = '\u001B[?2026l';

export interface Chunk {
  parts: string[];
  held: string;
}

export function cutChunk(held: string, text: string): Chunk {
  const parts = (held + text).split(FRAME_END);
  const tail = parts.pop() ?? '';
  let keep = Math.min(FRAME_END.length - 1, tail.length);
  while (keep > 0 && !tail.endsWith(FRAME_END.slice(0, keep))) {
    keep -= 1;
  }
  parts.push(tail.slice(0, tail.length - keep));
  return { parts, held: tail.slice(tail.length - keep) };
}

export function splitLabel(label: string): Shown {
  const open = label.lastIndexOf(' (');
  if (!label.endsWith(')') || open === -1) {
    return { model: label, effort: null };
  }
  return { model: label.slice(0, open), effort: label.slice(open + 2, -1) };
}

function lastPart(row: string): string | undefined {
  const parts = row.trim().split(GAP);
  return parts.length < 2 ? undefined : parts.at(-1);
}

export function shownLabel(rows: readonly string[]): Shown | undefined {
  for (const [index, row] of rows.entries()) {
    const below = rows[index + 1] ?? '';
    if (BOX_TOP.test(below) && row.includes(STATUS_MARK)) {
      const label = lastPart(row);
      return label === undefined ? undefined : splitLabel(label);
    }
  }
  return undefined;
}

export function shownStatusLine(rows: readonly string[]): Shown | undefined {
  for (const row of rows) {
    const line = row.trim();
    const open = line.lastIndexOf(' [');
    if (line.startsWith(STATUS_LINE_START) && line.endsWith(']') && open !== -1) {
      const id = line.slice(open + 2, -1);
      return {
        model: line.slice(STATUS_LINE_START.length, open),
        effort: EFFORT_WORDS.get(id) ?? null,
      };
    }
  }
  return undefined;
}

export function pickerOpen(rows: readonly string[]): boolean {
  return rows.some((row) => row.includes(PICKER_TITLE));
}

export function effortStepOpen(rows: readonly string[]): boolean {
  return rows.some((row) => row.includes(EFFORT_TITLE));
}

function boxed(row: string, start: string): string | undefined {
  if (!row.startsWith(start)) {
    return undefined;
  }
  const inner = row.slice(start.length).trimEnd();
  return (inner.endsWith(BORDER) ? inner.slice(0, -BORDER.length) : inner).trim();
}

export function effortCursor(rows: readonly string[]): string | undefined {
  if (!effortStepOpen(rows)) {
    return undefined;
  }
  for (const row of rows) {
    const effort = boxed(row, CURSOR_START);
    if (effort !== undefined) {
      return effort.endsWith(CURRENT) ? effort.slice(0, -CURRENT.length) : effort;
    }
  }
  return undefined;
}

export function markedModel(rows: readonly string[]): string | undefined {
  if (!pickerOpen(rows)) {
    return undefined;
  }
  for (const row of rows) {
    const inner = boxed(row, MARKED_START);
    const label = inner?.split(GAP)[0];
    if (label !== undefined) {
      return splitLabel(label).model;
    }
  }
  return undefined;
}

export function same(left: Shown | undefined, right: Shown | undefined): boolean {
  return left?.model === right?.model && left?.effort === right?.effort;
}

export function showText(shown: Shown | undefined): string {
  if (shown === undefined) {
    return 'nothing';
  }
  return shown.effort === null ? `"${shown.model}"` : `"${shown.model} (${shown.effort})"`;
}

export type Reader = (rows: readonly string[]) => Shown | undefined;

export interface Seen {
  atMs: number;
  shown: Shown;
}

export function trail(screens: readonly Screen[], read: Reader): Seen[] {
  const seen: Seen[] = [];
  for (const screen of screens) {
    const shown = read(screen.rows);
    if (shown !== undefined && !same(seen.at(-1)?.shown, shown)) {
      seen.push({ atMs: screen.atMs, shown });
    }
  }
  return seen;
}

export function showTrail(seen: readonly Seen[]): string {
  return seen.map(({ atMs, shown }) => `${Math.round(atMs)}ms ${showText(shown)}`).join(' → ');
}

export interface SwitchInput {
  screens: readonly Screen[];
  read: Reader;
  from: Shown | undefined;
  to: Shown;
}

export interface SwitchReading {
  from: Shown | undefined;
  to: Shown;
  firstNewMs: number | undefined;
  flips: number;
  strays: Shown[];
  final: Shown | undefined;
  sequence: string;
}

export function readSwitch({ screens, read, from, to }: SwitchInput): SwitchReading {
  const seen = trail(screens, read);
  let flips = 0;
  let previous = from;
  const strays: Shown[] = [];
  for (const { shown } of seen) {
    if (!same(shown, to) && !same(shown, from)) {
      strays.push(shown);
    }
    if (!same(previous, shown)) {
      flips += 1;
    }
    previous = shown;
  }
  return {
    from,
    to,
    firstNewMs: seen.find(({ shown }) => same(shown, to))?.atMs,
    flips,
    strays,
    final: seen.at(-1)?.shown ?? from,
    sequence: showTrail(seen),
  };
}

function dueChanges(reading: SwitchReading): number {
  return same(reading.from, reading.to) ? 0 : 1;
}

export function switchHeld(reading: SwitchReading, limitMs = LAG_LIMIT_MS): boolean {
  const due = dueChanges(reading);
  return (
    same(reading.final, reading.to) &&
    reading.strays.length === 0 &&
    reading.flips === due &&
    (due === 0 || (reading.firstNewMs !== undefined && reading.firstNewMs <= limitMs))
  );
}

function lagText(reading: SwitchReading, limitMs: number): string {
  if (reading.firstNewMs === undefined) {
    return `never showed ${showText(reading.to)}`;
  }
  const ms = Math.round(reading.firstNewMs);
  return ms <= limitMs
    ? `showed it ${ms}ms after the key`
    : `showed it only ${ms}ms after the key, over the ${limitMs}ms limit`;
}

export function describeSwitch(
  what: string,
  reading: SwitchReading,
  limitMs = LAG_LIMIT_MS,
): string {
  const lines = [
    `${what}: ${showText(reading.from)} before the key, ${showText(reading.to)} expected`,
    `  ${lagText(reading, limitMs)}`,
  ];
  const due = dueChanges(reading);
  if (reading.flips > due) {
    lines.push(`  flickered: changed ${reading.flips} times where ${due} change was due`);
  }
  if (reading.strays.length > 0) {
    lines.push(`  showed values that were neither: ${reading.strays.map(showText).join(', ')}`);
  }
  if (!same(reading.final, reading.to)) {
    lines.push(`  ended on ${showText(reading.final)}: the change was lost`);
  }
  if (reading.sequence !== '') {
    lines.push(`  frames: ${reading.sequence}`);
  }
  return lines.join('\n');
}

export interface SteadyReading {
  expected: Shown | undefined;
  frames: number;
  others: Shown[];
  final: Shown | undefined;
}

export function readSteady(
  screens: readonly Screen[],
  read: Reader,
  expected: Shown | undefined,
): SteadyReading {
  const others: Shown[] = [];
  let final = expected;
  for (const screen of screens) {
    const shown = read(screen.rows);
    if (shown !== undefined) {
      final = shown;
      if (!same(shown, expected) && !others.some((other) => same(other, shown))) {
        others.push(shown);
      }
    }
  }
  return { expected, frames: screens.length, others, final };
}

export function steadyHeld(reading: SteadyReading): boolean {
  return reading.others.length === 0 && same(reading.final, reading.expected);
}

export function describeSteady(what: string, reading: SteadyReading): string {
  if (steadyHeld(reading)) {
    return `${what}: stayed ${showText(reading.expected)} (${reading.frames} frames drawn)`;
  }
  return `${what}: was ${showText(reading.expected)}, then showed ${reading.others.map(showText).join(', ')} and ended on ${showText(reading.final)} (${reading.frames} frames drawn)`;
}

export interface PickerKept {
  before: readonly string[];
  after: readonly string[];
  open: boolean;
  frames: number;
}

export function pickerRows(rows: readonly string[]): string[] {
  const start = rows.findIndex((row) => row.includes(PICKER_TITLE));
  if (start === -1) {
    return [];
  }
  const end = rows.findIndex((row, index) => index > start && row.startsWith('╰'));
  return rows.slice(start, end === -1 ? undefined : end + 1);
}

export function searchRow(rows: readonly string[]): string | undefined {
  const title = rows.findIndex((row) => row.includes(PICKER_TITLE));
  if (title === -1) {
    return undefined;
  }
  const row = rows
    .slice(title + 1)
    .find(
      (candidate) =>
        candidate.startsWith(ROW_START) &&
        !NOT_SEARCH_START.test(candidate.slice(ROW_START.length)),
    );
  return row === undefined ? undefined : boxed(row, ROW_START);
}

export function pickerHeld(kept: PickerKept): boolean {
  const filter = searchRow(kept.before);
  return (
    kept.open &&
    filter !== undefined &&
    searchRow(kept.after) === filter &&
    markedModel(kept.after) === markedModel(kept.before)
  );
}

function changedRows(kept: PickerKept): string[] {
  return kept.after.filter((row, index) => row !== kept.before[index]).map((row) => row.trim());
}

export function describePicker(kept: PickerKept): string {
  const frames = `${kept.frames} frames drawn`;
  if (!kept.open) {
    return `picker: closed on its own (${frames})`;
  }
  const filterBefore = searchRow(kept.before) ?? 'nothing';
  const filterAfter = searchRow(kept.after) ?? 'nothing';
  if (filterBefore !== filterAfter) {
    const verb = filterAfter === FILTER_PLACEHOLDER ? 'was reset:' : 'changed:';
    return `picker: the typed filter ${verb} "${filterBefore}" became "${filterAfter}" (${frames})`;
  }
  const before = markedModel(kept.before) ?? 'nothing';
  const after = markedModel(kept.after) ?? 'nothing';
  if (before !== after) {
    return `picker: the current-model mark moved from "${before}" to "${after}" (${frames})`;
  }
  const changed = changedRows(kept);
  return changed.length === 0
    ? `picker: stayed open with the same rows, "${after}" marked as current (${frames})`
    : `picker: kept "${after}" marked as current; rows redrawn: ${changed.join(' / ')} (${frames})`;
}

export function cycleChoice(rows: readonly string[]): string | undefined {
  const top = rows.findIndex((row) => BOX_TOP.test(row));
  if (top < 3) {
    return undefined;
  }
  const window = rows.slice(top - 3, top).map((row) => row.trim());
  return window.every((row) => row !== '' && !row.includes(STATUS_MARK) && !GAP.test(row))
    ? window[1]
    : undefined;
}
