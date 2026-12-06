import { describe, expect, test } from 'bun:test';

import { describeFirstSend, readFirstSend } from '../first-send.ts';
import { frame, stockBox } from './screens.test-support.ts';

const TEXT = 'Reply with ok';

describe('readFirstSend', () => {
  test('stock: the message waits for the session, then the reply arrives', () => {
    const reading = readFirstSend(
      [
        frame(10, stockBox(TEXT)),
        frame(40, stockBox('')),
        frame(6200, `> ${TEXT}\n Thinking...  (Press ESC to stop)\n${stockBox('')}`),
        frame(8100, `> ${TEXT}\n⛬  ok\n${stockBox('')}`),
      ],
      TEXT,
    );

    expect(reading).toEqual({ echoMs: 6200, spinnerMs: 6200, replyMs: 8100, queued: false });
    expect(describeFirstSend(reading)).toContain('the turn ran');
  });

  test('a queued notice is flagged', () => {
    const reading = readFirstSend(
      [frame(10, `> ${TEXT}\n1 message queued\n${stockBox('')}`)],
      TEXT,
    );

    expect(reading.queued).toBe(true);
    expect(describeFirstSend(reading)).toContain('waited behind a busy session');
  });
});
