import { describe, expect, test } from 'bun:test';

import {
  LONG_FILLER,
  LONG_START,
  NEW_LINE,
  OLD_LINE,
  readMidRun,
  readMidThinking,
  readStacked,
  readTranscript,
  SCROLL_HEADER,
  TAIL_TALLY,
  TALLY,
  THINKING_DELTAS,
  THINKING_ROW,
  TURN_REQUESTS,
} from '../stacked-report.ts';

const EDIT = ['  Edit /tmp/work/a.txt', '   ↳ +1 -1', `    1 - ${OLD_LINE}`, `    1 + ${NEW_LINE}`];

const FILLERS = Array.from({ length: 18 }, () => LONG_FILLER).join(' ');
const LONG_ROWS = [`   Thinking: ${LONG_START} ${FILLERS}`, `   ${FILLERS}`, `   ${FILLERS}`];

interface Overrides {
  head?: string[];
  tail?: string[];
  thinking?: string[];
  long?: string[];
}

function turn(overrides: Overrides = {}): string[] {
  return [
    '> Go through the files.',
    ...(overrides.thinking ?? [`   ${THINKING_ROW}`]),
    ...(overrides.head ?? [`  ${TALLY}`]),
    ...EDIT,
    ...(overrides.long ?? LONG_ROWS),
    ...(overrides.tail ?? [`  ${TAIL_TALLY}`]),
    '  ⛬ done',
  ];
}

const MID_RUN = ['> Go through the files.', `  ${TALLY}`, '   ↳ false', ' ⠙ Working...'];

const STREAMING = ['> Go through the files.', `  ${THINKING_ROW}`, ' ⠙ Thinking...'];
const TRANSCRIPT = ['Thinking:', ...THINKING_DELTAS.join('').replaceAll('**', '').split('\n')];

const SCROLL_VIEW = [`  ${SCROLL_HEADER} · page 1`, `  ${TALLY}`];

function capture(screen: string[], midRun: string[] | undefined = MID_RUN) {
  return {
    served: TURN_REQUESTS,
    screen,
    scrollView: SCROLL_VIEW,
    afterScroll: [`  ${TALLY}`],
    midRun,
    transcript: TRANSCRIPT,
    midThinking: STREAMING,
  };
}

function failures(screen: string[], midRun?: string[]): string[] {
  return readStacked(capture(screen, midRun))
    .filter((finding) => !finding.pass)
    .map((finding) => finding.says);
}

describe('readStacked', () => {
  test('passes a capture with one tally line, an inline edit and one tail line', () => {
    const findings = readStacked(capture(turn()));
    expect(findings.filter((finding) => !finding.pass)).toEqual([]);
    expect(findings.map((finding) => finding.says)).toContain(
      'the reads, the grep, both skill names and both commands share one line, in the order they ran',
    );
  });

  test('names a stale partial copy left in scrollback', () => {
    const [says] = failures(turn({ head: ['  Read 1 file', `  ${TALLY}`] }));
    expect(says).toBe("scrollback holds a stale partial copy of the line: 'Read 1 file'");
  });
});

describe('readMidThinking', () => {
  test('passes a frame with one summary row and no streamed body', () => {
    expect(readMidThinking(STREAMING).every((finding) => finding.pass)).toBe(true);
  });

  test('fails on a continuation row and the streamed body, as a cut thinking block leaves', () => {
    const [rows, body] = readMidThinking([...STREAMING, '  Thinking: I will read']);
    expect(rows?.says).toContain("holds 1 such row and 2 'Thinking:' labels");
    expect(body?.pass).toBe(false);
  });
});

describe('readTranscript', () => {
  test('passes a frame with the title and the body', () => {
    expect(readTranscript(TRANSCRIPT).pass).toBe(true);
  });

  test('fails when only the title shows, as a summary row would leave it', () => {
    const finding = readTranscript([THINKING_ROW]);
    expect(finding.pass).toBe(false);
    expect(finding.says).toContain('only the title');
  });
});

describe('readMidRun', () => {
  test('passes a frame with the counts so far and the latest call under them', () => {
    expect(readMidRun(MID_RUN).every((finding) => finding.pass)).toBe(true);
  });

  test('fails when the tally shows fewer counts than the calls made', () => {
    const partial = 'Read 1 file › Grep 1 search › Read 1 file › Execute 1 command';
    const [says] = readMidRun([`  ${partial}`, '   ↳ true']);
    expect(says?.says).toContain(`'${partial}'`);
  });
});
