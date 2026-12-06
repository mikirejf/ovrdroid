import { describe, expect, test } from 'bun:test';

import { IS_SUBAGENT, subagentInputPatches } from '../subagent-input-patches.ts';
import { describeStrayNames, payloadFunction } from './payload.test-support.ts';

describeStrayNames(subagentInputPatches);

interface Tag {
  name: string;
}

const isSubagent = payloadFunction<[Tag[]?], boolean>(['gP'], `return ${IS_SUBAGENT}`);

describe('a session is a subagent when its tags say so', () => {
  test('a subagent tag', () => {
    expect(isSubagent([{ name: 'other' }, { name: 'subagent' }])).toBe(true);
  });

  test('other tags', () => {
    expect(isSubagent([{ name: 'mission' }])).toBe(false);
  });
});
