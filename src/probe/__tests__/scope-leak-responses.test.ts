import { describe, expect, test } from 'bun:test';

import { waitLaunches, responsesWorkDone, RESPONSES_CHILD } from '../scope-leak-report.ts';
import {
  RESPONSES_MODEL,
  responsesSettings,
  responsesReleaseDelay,
} from '../scope-leak-responses.ts';

function user(content: string) {
  return { role: 'user', content };
}
describe('Responses child', () => {
  test('only the final quick launch uses a local OpenAI model', () => {
    const original = waitLaunches('run');
    const changed = waitLaunches('run', true);
    expect(changed[RESPONSES_CHILD]?.input['subagent_type']).toBe('ovrdroid-scope-wait-responses');
    expect(changed.filter((_, i) => i !== RESPONSES_CHILD)).toEqual(
      original.filter((_, i) => i !== RESPONSES_CHILD),
    );
    expect(responsesSettings('http://127.0.0.1:12345').customModels[0]).toMatchObject({
      model: RESPONSES_MODEL,
      provider: 'openai',
      baseUrl: 'http://127.0.0.1:12345/v1',
    });
  });
  test.each(['function_call', 'function_call_output'])('classifies Responses %s input', (type) => {
    expect(
      responsesWorkDone({ input: [{ type, call_id: 'call_work1', output: 'scope-leak' }] }),
    ).toBe(type === 'function_call_output');
    expect(responsesWorkDone({ input: [{ type, call_id: 'other' }] })).toBe(false);
    expect(responsesWorkDone({ messages: [user('function_call_output call_work1')] })).toBe(false);
  });
});
describe('Responses followup', () => {
  test.each([
    [0, 100, Infinity],
    [1000, 1000, 3000],
    [1000, 3999, 1],
    [1000, 4000, 0],
    [1000, 5000, 0],
  ])('release delay after end %i at %i is %i', (ended, now, expected) => {
    expect(responsesReleaseDelay(ended, now)).toBe(expected);
  });
});
