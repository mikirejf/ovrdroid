import { describe, expect, test } from 'bun:test';

import { subagentInputVerdicts } from '../subagent-input-report.ts';
import type { SubagentInputEvidence } from '../subagent-input-report.ts';

const WIDTH = 118;
const MAGENTA = '\u001B[35m';

const labelTop = `━━━ SUBAGENT ${'━'.repeat(WIDTH - 13)}`;
const heavyBody = '  > Enter to steer · Ctrl+Enter to queue';
const heavyBottom = '━'.repeat(WIDTH);
const lightTop = '─'.repeat(WIDTH);
const lightBody = '  >';
const lightBottom = '─'.repeat(WIDTH);

function chat(box: string[], above: string[]): string[] {
  return [
    ...above,
    ' Auto (High) · allow all commands                                  Stub Stream',
    ...box,
    ' 1 droid working   ↓ to view',
    '[⏱ 20s, cache 43m] ? for help | ← for droids                       +2 -0 | IDE ◌',
    'Stub Stream | ovrdroid | main',
  ];
}

const SUBAGENT_BOX = [labelTop, heavyBody, heavyBottom];
const MAIN_BOX = [lightTop, lightBody, lightBottom];
const SUBAGENT_ABOVE = [' ⡄ Thinking...  (Esc twice to stop)'];
const MAIN_ABOVE = ['   LAUNCH kept', '', '⛬  ok'];
const MAGENTA_BYTES = `\u001B[38;2;238;238;238mStub Stream\u001B[39m\r\n${MAGENTA}${labelTop}\r\n`;

const PASSING: SubagentInputEvidence = {
  subagent: chat(SUBAGENT_BOX, SUBAGENT_ABOVE),
  main: chat(MAIN_BOX, MAIN_ABOVE),
  bytesAfterSwitch: MAGENTA_BYTES,
};

function failures(evidence: SubagentInputEvidence): string[] {
  return subagentInputVerdicts(evidence)
    .filter((entry) => !entry.pass)
    .map((entry) => entry.text);
}

describe('the subagent input box verdicts', () => {
  test('a heavy subagent box with no label fails on the label alone', () => {
    const found = failures({
      ...PASSING,
      subagent: chat([heavyBottom, heavyBody, heavyBottom], []),
    });
    expect(found).toHaveLength(1);
    expect(found[0]).toContain('top edge is not "━━━ SUBAGENT ━…"');
  });
});
