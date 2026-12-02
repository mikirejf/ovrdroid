import { COPY_PROMPT, COPY_REPLY_HEADING } from './code-copy-reply.ts';
import { STOP_HINTS } from './escape-report.ts';
import { TerminalScreen } from './terminal-screen.ts';

// oxlint-disable-next-line no-control-regex
const SGR = /\u001B\[[0-9;:]*m/gu;
// oxlint-disable-next-line no-control-regex
const OSC = /\u001B\][^\u0007\u001B]*(?:\u0007|\u001B\\)/gu;
// oxlint-disable-next-line no-control-regex
const CURSOR_SEQUENCE = /\u001B\[[0-9;?]*[A-Za-z]/gu;
// oxlint-disable-next-line no-control-regex
const FRAME_PREFIX = /^(?:\u001B\[[0-9;?]*[A-Za-z]|\r|\n)*/u;
// oxlint-disable-next-line no-control-regex
const CURSOR_UP = /\u001B\[(?<rows>\d*)A/gu;
const FRAME_START = '\u001B[?2026h';
const HEAD_CHARS = 16;
const RESUME_CHARS = 8;
const GAP_SHOWN = 40;
const LIVE_AREA_MARKER = 'allow all commands';

export interface CodeCopyReading {
  printed: boolean;
  intactCopies: number;
  lastIntact: boolean;
  brokenAfter?: number;
  gap?: string;
}

export function withoutStyles(raw: string): string {
  return raw.replaceAll(SGR, '').replaceAll(OSC, '');
}

function shown(text: string): string {
  return JSON.stringify(text.slice(0, GAP_SHOWN)).slice(1, -1).replaceAll('\u00A0', '\\u00a0');
}

function intactCopies(text: string, command: string): number {
  return text.split(command).length - 1;
}

function matchedLength(text: string, from: number, command: string): number {
  let length = 0;
  while (length < command.length && text[from + length] === command[length]) {
    length += 1;
  }
  return length;
}

export function readCodeCopy(raw: string, command: string): CodeCopyReading {
  const text = withoutStyles(raw);
  const copies = intactCopies(text, command);
  const last = text.lastIndexOf(command.slice(0, HEAD_CHARS));
  if (last === -1) {
    return { printed: false, intactCopies: copies, lastIntact: false };
  }
  const matched = matchedLength(text, last, command);
  if (matched === command.length) {
    return { printed: true, intactCopies: copies, lastIntact: true };
  }
  const breakAt = last + matched;
  const resume = text.indexOf(command.slice(matched, matched + RESUME_CHARS), breakAt);
  const gap = text.slice(breakAt, resume === -1 ? breakAt + GAP_SHOWN : resume);
  return {
    printed: true,
    intactCopies: copies,
    lastIntact: false,
    brokenAfter: matched,
    gap: shown(gap),
  };
}

export function describeCodeCopy(reading: CodeCopyReading, command: string, when: string): string {
  if (!reading.printed) {
    return `${when}: Droid never printed the command`;
  }
  if (reading.lastIntact) {
    return `${when}: the last copy of the ${command.length}-char command is one unbroken run of bytes, so the terminal wraps it and a copy joins the rows (${reading.intactCopies} unbroken copies in all)`;
  }
  return `${when}: the last copy breaks after ${reading.brokenAfter} of ${command.length} chars, where Droid wrote "${reading.gap}", so a copy carries that break into the shell`;
}

function erasedRows(frame: string): number {
  const prefix = FRAME_PREFIX.exec(withoutStyles(frame))?.[0] ?? '';
  if (prefix.includes('\u001B[2J') || prefix.includes('\u001B[H')) {
    return 0;
  }
  let rows = 0;
  for (const match of prefix.matchAll(CURSOR_UP)) {
    rows += Math.max(1, Number(match.groups?.['rows'] ?? ''));
  }
  return rows;
}

export function countLiveCommandRedraws(reply: string, command: string, cols: number): number {
  const head = command.slice(0, HEAD_CHARS);
  const frames = reply.split(FRAME_START);
  return frames.filter((frame, at) => {
    const text = withoutStyles(frame).replaceAll(CURSOR_SEQUENCE, '').replaceAll('\r', '');
    if (!STOP_HINTS.some((hint) => text.includes(hint))) {
      return false;
    }
    const lines = text.split('\n');
    const commandLine = lines.findIndex(
      (line) => line.includes(head) && (line.includes(command) || Bun.stringWidth(line) === cols),
    );
    if (commandLine === -1) {
      return false;
    }
    let rowsToCommand = 0;
    const tail = lines.slice(commandLine);
    for (const [index, line] of tail.entries()) {
      const wrapped = Math.ceil(Bun.stringWidth(line) / cols);
      rowsToCommand += index === tail.length - 1 ? Math.max(0, wrapped - 1) : Math.max(1, wrapped);
    }
    return rowsToCommand > 0 && erasedRows(frames[at + 1] ?? '') >= rowsToCommand;
  }).length;
}

export function describeLiveFrames(frames: number, command: string, cols: number): string {
  if (frames === 0) {
    return `no live redraw erased the ${command.length}-char command, so the redraw check proves nothing`;
  }
  return `${frames} live redraws erased the ${command.length}-char command and all its wrapped rows at ${cols} columns`;
}

export interface Session {
  launch: string;
  reply: string;
  repaint: string;
  resize: string;
}

export interface Size {
  cols: number;
  rows: number;
  resizeTo: number;
}

export interface Screens {
  live: string[];
  liveRows: string[];
  repaintedRows: string[];
  resized: string[];
}

export function screensOf(session: Session, size: Size): Screens {
  const screen = new TerminalScreen(size.cols, size.rows);
  screen.feed(session.launch);
  screen.feed(session.reply);
  const live = screen.lines();
  const liveRows = screen.physicalRows();
  const repaint = new TerminalScreen(size.cols, size.rows);
  repaint.feed(session.repaint);
  const repaintedRows = repaint.physicalRows('viewport');
  screen.feed(session.repaint);
  screen.resize(size.resizeTo, size.rows);
  screen.feed(session.resize);
  return { live, liveRows, repaintedRows, resized: screen.lines() };
}

export interface WideCommandReading {
  lines: number;
  rows: number;
}

export function readWideCommand(
  lines: string[],
  command: string,
  cols: number,
): WideCommandReading {
  const holding = lines.filter((line) => line.includes(command));
  const [first] = holding;
  return {
    lines: holding.length,
    rows: first === undefined ? 0 : Math.ceil(Bun.stringWidth(first) / cols),
  };
}

export function describeWideCommand(
  reading: WideCommandReading,
  command: string,
  when: string,
): string {
  if (reading.lines === 0) {
    return `${when}: no single line on screen holds the ${command.length}-char command, so a terminal copy carries a break`;
  }
  if (reading.lines > 1) {
    return `${when}: ${reading.lines} lines on screen hold the ${command.length}-char command, so a redraw left a copy behind`;
  }
  return `${when}: the ${command.length}-char command is one line that the terminal wraps over ${reading.rows} rows, so a terminal copy takes it whole`;
}

export function conversationAbove(lines: string[]): string[] {
  const live = lines.findLastIndex((line) => line.includes(LIVE_AREA_MARKER));
  const above = lines.slice(0, live === -1 ? lines.length : live);
  while (
    above.at(-1)?.trim() === '' ||
    STOP_HINTS.some((hint) => above.at(-1)?.includes(hint) === true)
  ) {
    above.pop();
  }
  return above;
}

export interface RedrawReading {
  rows: number;
  same: boolean;
  differsAt?: number;
  shown?: string;
  repainted?: string;
  missing?: string;
}

function withoutPromptSeparator(rows: string[]): string[] {
  return rows[0] === '' ? rows.slice(1) : rows;
}

export function readRedraw(live: string[], repainted: string[]): RedrawReading {
  const livePrompt = live.findIndex((row) => row.trim() === COPY_PROMPT);
  const repaintPrompt = repainted.findIndex((row) => row.trim() === COPY_PROMPT);
  const liveReply = conversationAbove(live.slice(livePrompt + 1));
  const repaintReply = conversationAbove(repainted.slice(repaintPrompt + 1));
  const above = repaintPrompt === -1 ? withoutPromptSeparator(liveReply) : liveReply;
  const canonical = repaintPrompt === -1 ? withoutPromptSeparator(repaintReply) : repaintReply;
  if (livePrompt === -1) {
    return {
      rows: canonical.length,
      same: false,
      missing: 'the live screen did not show the prompt',
    };
  }
  if (!canonical.some((row) => row.endsWith(COPY_REPLY_HEADING))) {
    return {
      rows: canonical.length,
      same: false,
      missing: 'the repaint did not show the start of the reply',
    };
  }
  const longest = Math.max(above.length, canonical.length);
  for (let at = 0; at < longest; at += 1) {
    if (above[at] !== canonical[at]) {
      return {
        rows: canonical.length,
        same: false,
        differsAt: at,
        shown: above[at] ?? '',
        repainted: canonical[at] ?? '',
      };
    }
  }
  return { rows: canonical.length, same: true };
}

export function describeRedraw(reading: RedrawReading, when: string): string {
  if (reading.same) {
    return `${when}: the ${reading.rows} physical rows of the reply match a viewport repaint at the same width, so the live redraws left no stray or doubled rows`;
  }
  if (reading.missing !== undefined) {
    return `${when}: could not compare the reply against a viewport repaint: ${reading.missing}`;
  }
  return `${when}: the reply differs from a viewport repaint at row ${reading.differsAt} (screen "${shown(reading.shown ?? '')}", repaint "${shown(reading.repainted ?? '')}"), so a redraw left garbage`;
}

export function describeInlineCode(
  reading: CodeCopyReading,
  command: string,
  when: string,
): string {
  if (!reading.printed) {
    return `${when}: Droid never printed the inline command`;
  }
  if (reading.lastIntact) {
    return `${when}: the ${command.length}-char inline command sits on one line with plain spaces, so a copy pastes into a shell whole`;
  }
  return `${when}: the inline command breaks after ${reading.brokenAfter} of ${command.length} chars, where Droid wrote "${reading.gap}" instead of a plain space, so a copy carries that into the shell`;
}
