import { describe, expect, test } from 'bun:test';

import { COPY_PROMPT, COPY_REPLY_HEADING } from '../code-copy-reply.ts';
import {
  countLiveCommandRedraws,
  describeRedraw,
  readCodeCopy,
  readRedraw,
  readWideCommand,
  screensOf,
} from '../code-copy-report.ts';

const COMMAND =
  'curl -fsSL "https://example.com/releases/tool.tar.gz" -o /tmp/tool.tgz --wildcards';
const ESC = '\u001B';

describe('readCodeCopy', () => {
  test('reads a command that keeps only colour codes inside it as unbroken', () => {
    const colored = `${ESC}[38;2;1;2;3mcurl${ESC}[39m -fsSL "https://example.com/releases/tool.tar.gz" -o /tmp/tool.tgz --wildcards`;
    const reading = readCodeCopy(`   ${colored}\r\n   tool --version\r\n`, COMMAND);
    expect(reading).toEqual({ printed: true, intactCopies: 1, lastIntact: true });
  });

  test('shows the newline and indent Droid wrote where the command breaks', () => {
    const raw = `     curl -fsSL "https://example.com/releases/tool.tar.gz" -o\r\n     /tmp/tool.tgz --wildcards\r\n`;
    const reading = readCodeCopy(raw, COMMAND);
    expect(reading.lastIntact).toBe(false);
    expect(reading.brokenAfter).toBe(COMMAND.indexOf(' /tmp'));
    expect(reading.gap).toBe(String.raw`\r\n    `);
  });
});

const LIVE_FOOTER = ' Auto (High) · allow all commands';
const FRAME = `${ESC}[?2026h`;

describe('readWideCommand', () => {
  test('counts the lines that hold the whole command and the rows the terminal gives it', () => {
    const lines = ['intro', `   ${COMMAND}`, 'outro'];
    expect(readWideCommand(lines, COMMAND, 40)).toEqual({ lines: 1, rows: 3 });
  });

  test('finds no line when Droid broke the command', () => {
    const lines = [COMMAND.slice(0, 40), COMMAND.slice(40)];
    expect(readWideCommand(lines, COMMAND, 80)).toEqual({ lines: 0, rows: 0 });
  });
});

describe('readRedraw', () => {
  const heading = `⛬  ${COPY_REPLY_HEADING}`;
  const prompt = `   ${COPY_PROMPT}`;
  const repainted = [heading, 'one', 'two', LIVE_FOOTER, 'box'];

  test('reads a screen that matches the repaint as clean, whatever the live area shows', () => {
    const live = ['history', prompt, '', heading, 'one', 'two', LIVE_FOOTER, 'a different box'];
    expect(readRedraw(live, repainted)).toEqual({ rows: 3, same: true });
    expect(readRedraw(live, ['', ...repainted])).toEqual({ rows: 3, same: true });
    expect(readRedraw(live, ['different history', prompt, '', ...repainted])).toEqual({
      rows: 4,
      same: true,
    });
  });

  test('names the first line where a redraw left garbage', () => {
    const live = [prompt, '', heading, 'one', 'one', 'two', LIVE_FOOTER];
    const reading = readRedraw(live, repainted);
    expect(reading).toEqual({
      rows: 3,
      same: false,
      differsAt: 2,
      shown: 'one',
      repainted: 'two',
    });
    expect(describeRedraw(reading, 'after the reply')).toBe(
      'after the reply: the reply differs from a viewport repaint at row 2 (screen "one", repaint "two"), so a redraw left garbage',
    );
  });
});

function erase(rows: number): string {
  return `${ESC}[G${ESC}[K${`${ESC}[1A${ESC}[K`.repeat(rows)}`;
}

describe('countLiveCommandRedraws', () => {
  const cols = 40;
  const clipped = COMMAND.slice(0, cols - 3);
  const spinner = ' Streaming... (Esc twice to stop)';

  test('counts a clipped command only when the next frame erases its row', () => {
    const reply = [
      `${FRAME}   ${ESC}[1m${clipped}${ESC}[22m\r\n${spinner}\r\n`,
      `${FRAME}${erase(2)}nothing about it\r\n`,
    ].join('');
    expect(countLiveCommandRedraws(reply, COMMAND, cols)).toBe(1);
  });

  test('does not count a full repaint or a finished command', () => {
    const repaint = `${FRAME}   ${COMMAND}\r\n${spinner}\r\n${FRAME}${ESC}[2J${ESC}[Hnext`;
    const finished = `${FRAME}   ${COMMAND}\r\n${LIVE_FOOTER}\r\n${FRAME}${erase(4)}next`;
    expect(countLiveCommandRedraws(repaint, COMMAND, cols)).toBe(0);
    expect(countLiveCommandRedraws(finished, COMMAND, cols)).toBe(0);
  });
});

describe('screensOf', () => {
  const size = { cols: 10, rows: 4, resizeTo: 20 };

  test('replays the launch, the reply, the repaint and the resize on one screen', () => {
    const screens = screensOf(
      {
        launch: 'banner\r\n',
        reply: `${COMMAND.slice(0, 25)}\r\n`,
        repaint: `${ESC}[2J${ESC}[3J${ESC}[Hbanner\r\n${COMMAND.slice(0, 25)}`,
        resize: `${ESC}[2J${ESC}[3J${ESC}[Hbanner\r\n${COMMAND.slice(0, 25)}\r\n`,
      },
      size,
    );
    expect(screens.live).toEqual(['banner', COMMAND.slice(0, 25)]);
    const physical = ['banner', COMMAND.slice(0, 10), COMMAND.slice(10, 20), COMMAND.slice(20, 25)];
    expect(screens.liveRows).toEqual([...physical, '']);
    expect(screens.repaintedRows).toEqual(physical);
    expect(screens.resized).toEqual(screens.live);
  });

  const replaySize = { cols: 40, rows: 6, resizeTo: 60 };
  const heading = `⛬  ${COPY_REPLY_HEADING}`;
  const liveCommand = `   ${COMMAND}`;
  const hardWrapped = [
    liveCommand.slice(0, replaySize.cols),
    liveCommand.slice(replaySize.cols, replaySize.cols * 2),
    liveCommand.slice(replaySize.cols * 2),
  ].join('\r\n');
  const footer = ' Auto (High) · allow all commands';
  const prompt = `history\r\n   ${COPY_PROMPT}\r\n\r\n`;
  const repaint = `${ESC}[6;1H${ESC}[K${`${ESC}[1A${ESC}[K`.repeat(5)}${ESC}[?7l${heading}\r\n${hardWrapped}\r\n${footer}\r\n${ESC}[?7h`;

  const replay = (reply: string, canonical = repaint) => {
    const screens = screensOf(
      { launch: prompt, reply, repaint: canonical, resize: '' },
      replaySize,
    );
    return readRedraw(screens.liveRows, screens.repaintedRows);
  };

  test('matches soft-wrapped reply in scrollback to hard-wrapped viewport repaint', () => {
    expect(replay(`${heading}\r\n${liveCommand}\r\n${footer}\r\n\r\n`)).toEqual({
      rows: 4,
      same: true,
    });
  });
});
