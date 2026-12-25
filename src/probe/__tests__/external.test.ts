import { describe, expect, test } from 'bun:test';

import { readExternal, summariseExternal } from '../external.ts';

const FILE = '/repo/src/app.ts';

function line(role: string, ...content: unknown[]): string {
  return JSON.stringify({ type: 'message', timestamp: 't', message: { role, content } });
}

function use(
  id: string,
  name: string,
  input: { file_path?: string; command?: string; prompt?: string },
): string {
  return line('assistant', { type: 'tool_use', id, name, input });
}

function done(id: string, content = 'ok', isError = false): string {
  return line('user', { type: 'tool_result', tool_use_id: id, is_error: isError, content });
}

function read(id: string, file = FILE): string[] {
  return [use(id, 'Read', { file_path: file }), done(id)];
}

function shell(id: string, command: string): string[] {
  return [use(id, 'Execute', { command }), done(id)];
}

function reminder(...files: string[]): string {
  const listed = files.map((file) => `  - ${file}\n`).join('');
  return line('user', {
    type: 'text',
    text: `<system-reminder>\nThese files were modified externally since you last accessed them:\n${listed}</system-reminder>`,
  });
}

const NOW = 'since you last read or edited it';
const BEFORE_1_30 = 'since it was last read';

function refusedEdit(id: string, file = FILE, since = NOW): string[] {
  return [
    use(id, 'Edit', { file_path: file }),
    done(
      id,
      `Error: File "${file}" has been modified externally ${since}. Please use the Read tool`,
      true,
    ),
  ];
}

function causesOf(lines: string[]): string[] {
  return readExternal(lines).findings.map((finding) => finding.cause);
}

describe('readExternal causes', () => {
  test('a shell command that names the file and writes is the cause', () => {
    expect(
      causesOf([...read('r'), ...shell('s', "sed -i 's/a/b/' src/app.ts"), reminder(FILE)]),
    ).toEqual(['shell-edit']);
  });

  test('no agent action leaves the cause as nothing', () => {
    expect(causesOf([...read('r'), reminder(FILE)])).toEqual(['nothing']);
  });
});

describe('readExternal events', () => {
  test.each([NOW, BEFORE_1_30])('an Edit refused as changed %s is a refusal', (since) => {
    const reading = readExternal([
      ...read('r'),
      ...shell('s', `cp /tmp/x ${FILE}`),
      ...refusedEdit('e', FILE, since),
    ]);

    expect(reading.findings).toEqual([{ kind: 'refusal', file: FILE, cause: 'shell-edit' }]);
  });

  test('a repeated warning counts once as a finding and again as repeated', () => {
    const reading = readExternal([...read('r'), reminder(FILE), reminder(FILE)]);

    expect(reading.findings).toHaveLength(1);
    expect(reading.repeated).toBe(1);
  });
});

describe('summariseExternal', () => {
  const readings = [
    {
      session: '517d1ce2-2d3c-44c0',
      reading: readExternal([
        ...read('r'),
        ...shell('s', `tee ${FILE}`),
        ...refusedEdit('e'),
        reminder(FILE),
        reminder(FILE),
      ]),
    },
    { session: 'aaaaaaaa-1111', reading: readExternal([reminder('/b/other.ts')]) },
  ];

  test('counts events, sessions and repeats, and keeps short examples', () => {
    const summary = summariseExternal(readings);

    expect(summary.refusals).toEqual({
      total: 1,
      sessions: 1,
      causes: [
        { cause: 'shell-edit', count: 1, examples: [{ session: '517d1ce2', file: 'app.ts' }] },
      ],
    });
    expect(summary.reminders.total).toBe(2);
    expect(summary.reminders.sessions).toBe(2);
    expect(summary.repeated).toBe(1);
  });
});
