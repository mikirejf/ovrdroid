import { describe, expect, test } from 'bun:test';

import { resumeFixture } from '../resume-fixture.ts';

const ID = '11111111-2222-4333-8444-555555555555';
const CWD = '/work/project';
const TURNS = 4;

interface Message {
  role: string;
  content: { type: string; text?: string; id?: string; tool_use_id?: string; name?: string }[];
}

interface FixtureRecord {
  type: string;
  id?: string;
  parentId?: string;
  seq?: number;
  owner?: string;
  cwd?: string;
  turnId?: string;
  message?: Message;
}

function isRecord(value: unknown): value is FixtureRecord {
  return typeof value === 'object' && value !== null && 'type' in value;
}

function parseRecord(line: string): FixtureRecord[] {
  const value: unknown = JSON.parse(line);
  return isRecord(value) ? [value] : [];
}

function recordsOf(turns: number): FixtureRecord[] {
  const { transcript } = resumeFixture({ id: ID, cwd: CWD, owner: 'tester', turns });
  return transcript
    .trimEnd()
    .split('\n')
    .flatMap((line) => parseRecord(line));
}

function messagesOf(records: readonly FixtureRecord[]): FixtureRecord[] {
  return records.filter((record) => record.type === 'message');
}

describe('resumeFixture writes a transcript Droid accepts', () => {
  test('the first line is the session_start Droid validates, with the owner it requires', () => {
    const [start] = recordsOf(TURNS);
    expect(start).toMatchObject({ type: 'session_start', id: ID, owner: 'tester', cwd: CWD });
  });

  test('every tool call is answered by a result carrying its id', () => {
    const blocks = messagesOf(recordsOf(TURNS)).flatMap((record) => record.message?.content ?? []);
    const calls = blocks.filter((block) => block.type === 'tool_use').map((block) => block.id);
    const results = blocks
      .filter((block) => block.type === 'tool_result')
      .map((block) => block.tool_use_id);
    expect(calls).toHaveLength(TURNS);
    expect(results).toEqual(calls);
  });
});
