import { describe, expect, test } from 'bun:test';

import type { MarkerResult, PaintFrames } from '../paint-markers.ts';
import {
  COMPACT_ROWS,
  describeResult,
  hasBlock,
  missingMarkers,
  paintMarkers,
  readPaint,
  unescapeJs,
  WORDMARK_ROWS,
} from '../paint-markers.ts';

const FIXTURE = { updateVersion: '9.9.9-test', additions: 2, deletions: 1 };
const MARKERS = paintMarkers(FIXTURE);

function centered(rows: readonly string[]): string[] {
  return rows.map((row) => `      ${row}`.trimEnd());
}

const LAUNCH = [
  '',
  ...centered(WORDMARK_ROWS),
  '                         v0.245.0',
  '        ↓ v9.9.9-test available · run ovrdroid update',
  '│ >                         │',
  '? for help                              +2 -1 | IDE ◌',
];

const TURN = ['⛬  ok', '[context: <1%, ↑<1m ↓<1m, cache 44m] ? for help      +2 -1 | IDE ◌'];

const KEEP_WARM_ON = [
  '●  Keep warm on for this session',
  '[⏱ 1s, ↑<1m ↓<1m, cache 44m, 🔥, context: <1%] ? for help      +2 -1 | IDE ◌',
];

const KEEP_WARM_COMPACTED = [
  '●  Keep warm on for this session',
  '[⏱ 1s, ↑<1m ↓<1m, cache 44m, 🔥, context: <1%] ? for help      +2 -1 | IDE ◌',
];

const KEEP_WARM_OFF = [
  '●  Keep warm on for this session',
  '●  Keep warm off for this session',
  '[⏱ 1s, ↑<1m ↓<1m, cache 44m, context: <1%] ? for help      +2 -1 | IDE ◌',
];

const NARROW = ['', ...centered(COMPACT_ROWS), '            v0.245.0'];

const PATCHED: PaintFrames = {
  launch: LAUNCH,
  turn: TURN,
  keepWarmOn: KEEP_WARM_ON,
  keepWarmCompacted: KEEP_WARM_COMPACTED,
  keepWarmOff: KEEP_WARM_OFF,
  narrow: NARROW,
};

function resultFor(frames: PaintFrames, frame: string): MarkerResult {
  const result = readPaint(frames, MARKERS).find((candidate) => candidate.marker.frame === frame);
  if (result === undefined) {
    throw new Error(`no marker reads the ${frame} frame`);
  }
  return result;
}

describe('the markers come from the patch sources', () => {
  test('JavaScript escapes decode', () => {
    expect(unescapeJs(String.raw`\u2193 v \xB7`)).toBe('↓ v ·');
  });
});

describe('missingMarkers', () => {
  test('a patched screen misses nothing', () => {
    expect(missingMarkers(PATCHED, MARKERS)).toEqual([]);
  });

  test('a stock screen misses every marker', () => {
    const stock: PaintFrames = {
      launch: ['  █████████    █████████', '1 config issue — /diagnostics      IDE ◌'],
      turn: ['⛬  ok', '[context: <1%] 1 config issue — /diagnostics'],
      keepWarmOn: ['●  Keep warm on for this session', '[context: <1%] ? for help'],
      keepWarmCompacted: ['●  Keep warm on for this session', '[context: <1%] ? for help'],
      keepWarmOff: ['●  Keep warm off for this session', '[context: <1%] ? for help'],
      narrow: ['  █████████    █████████'],
    };
    const missing = missingMarkers(stock, MARKERS).map((result) => result.marker);
    expect(missing).toEqual(MARKERS.filter((marker) => marker.gone !== true));
  });
});

describe('the keep-warm segment', () => {
  test('the segment in the footer reads as in the footer after /keep-warm on', () => {
    const result = resultFor(PATCHED, 'keepWarmOn');
    expect(result.state).toBe('shown');
    expect(describeResult(result)).toBe(
      'ok    the keep-warm segment (turn-clock-parts) is in the footer after /keep-warm on',
    );
  });

  test('the segment still in the footer after /compress reads as shown', () => {
    const result = resultFor(PATCHED, 'keepWarmCompacted');
    expect(result.state).toBe('shown');
    expect(describeResult(result)).toBe(
      'ok    the keep-warm segment (cache-warm-close) is in the footer after /compress with keep warm on',
    );
  });

  test('a footer that lost the segment in the compaction fails', () => {
    const keepWarmCompacted = ['●  Keep warm on for this session', ...KEEP_WARM_OFF.slice(2)];
    const result = resultFor({ ...PATCHED, keepWarmCompacted }, 'keepWarmCompacted');
    expect(result.state).toBe('missing');
    expect(describeResult(result)).toContain('is missing from the footer after /compress');
  });

  test('a footer that still has the segment after off fails', () => {
    const keepWarmOff = ['●  Keep warm off for this session', ...KEEP_WARM_ON.slice(1)];
    const result = resultFor({ ...PATCHED, keepWarmOff }, 'keepWarmOff');
    expect(result.state).toBe('missing');
    expect(describeResult(result)).toContain('still in the footer');
  });
});

describe('hasBlock', () => {
  test('rows must be on consecutive lines', () => {
    expect(hasBlock(['a1', 'x', 'b2'], ['a', 'b'])).toBe(false);
    expect(hasBlock(['x', 'a1', 'b2'], ['a', 'b'])).toBe(true);
  });
});
