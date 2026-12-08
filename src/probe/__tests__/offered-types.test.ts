import { describe, expect, test } from 'bun:test';

import { parseDroidName } from '../offered-types.ts';

describe('parseDroidName', () => {
  test('a name is read from the front matter', () => {
    expect(parseDroidName('---\nname: grunt\ndescription: x\n---\n# Grunt')).toBe('grunt');
  });

  test('a name below the front matter does not count', () => {
    expect(parseDroidName('---\ndescription: x\n---\nname: grunt')).toBeUndefined();
  });
});
