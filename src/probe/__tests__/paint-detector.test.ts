import { describe, expect, test } from 'bun:test';

import { SYNC_START } from '../input-box.ts';
import { paintDetector } from '../launch.ts';

const SYNC_END = '\u001B[?2026l';
const SHELL = 'logo\ntip\n╭────╮\n│ > │\n╰────╯';
function feed(...chunks: string[]): boolean[] {
  const isPainted = paintDetector();
  return chunks.map((chunk) => isPainted(chunk));
}

async function captured(name: string): Promise<string[]> {
  const file = Bun.file(`${import.meta.dir}/app-frame-${name}.fixture.json`);
  const parsed: unknown = await file.json();
  if (!Array.isArray(parsed) || !parsed.every((chunk) => typeof chunk === 'string')) {
    throw new Error(`${name} fixture is not a list of strings`);
  }
  return parsed;
}

function firstPaint(isPainted: (text: string) => boolean, chunks: readonly string[]): number {
  return chunks.findIndex((chunk) => isPainted(chunk));
}

describe('paintDetector', () => {
  test('never counts the early shell, which has a box but no synchronized output', () => {
    expect(feed(SHELL, SHELL, 'more')).toEqual([false, false, false]);
  });
});

describe('paintDetector on a launch captured from a real Droid 1.1.0 at 120x40', () => {
  test('patched: the shell chunks never count and the app frame counts in its first synchronized frame', async () => {
    const chunks = await captured('patched');
    const at = firstPaint(paintDetector(), chunks);
    expect(at).toBe(13);
    const syncAt = chunks.findIndex((chunk) => chunk.includes(SYNC_START));
    expect(syncAt).toBeLessThan(at);
    expect(chunks.slice(syncAt, at).some((chunk) => chunk.includes(SYNC_END))).toBe(false);
  });
});
