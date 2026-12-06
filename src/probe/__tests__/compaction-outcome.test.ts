import { describe, expect, test } from 'bun:test';

import { classifyText, readReply } from '../compaction-outcome.ts';
import { OWN_LAYOUT_REPLIES, STORED_REFUSALS } from './compaction-outcome-fixtures.test-support.ts';
import { SUMMARY } from './compaction-replay-harness.test-support.ts';

describe('classifyText on replies the model really sent', () => {
  test('every refusal stored in a session is a refusal', () => {
    expect(STORED_REFUSALS).toHaveLength(10);
    for (const text of STORED_REFUSALS) {
      expect({ text, outcome: classifyText(text, []) }).toEqual({ text, outcome: 'refusal' });
    }
  });

  test('a real summary in the model own layout is own-layout, not a refusal', () => {
    const untagged = OWN_LAYOUT_REPLIES.filter((text) => !text.includes('<summary>'));
    expect(untagged.length).toBeGreaterThan(15);
    for (const text of untagged) {
      expect({ text, outcome: classifyText(text, []) }).toEqual({ text, outcome: 'own-layout' });
    }
  });
});

describe('readReply joins the text blocks and names the tools', () => {
  test('thinking is ignored and tool_use names are listed', () => {
    const reading = readReply([
      { type: 'thinking', thinking: 'I should refuse.' },
      { type: 'text', text: 'I will keep going.' },
      { type: 'tool_use', name: 'Read', input: {} },
    ]);
    expect(reading).toEqual({ outcome: 'refusal', text: 'I will keep going.', tools: ['Read'] });
  });

  test('a stock summary in a text block is a summary', () => {
    expect(readReply([{ type: 'text', text: SUMMARY }]).outcome).toBe('summary');
  });
});
