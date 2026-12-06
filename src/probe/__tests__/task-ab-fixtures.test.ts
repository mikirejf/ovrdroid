import { describe, expect, test } from 'bun:test';

import { buildTask } from '../task-ab-fixtures.ts';
import type { TaskName } from '../task-ab-fixtures.ts';

function taskOf(name: TaskName, seed = '1:1') {
  return buildTask(name, `${seed}:${name}`);
}

describe('chain', () => {
  test('is 31 files that lead from start.txt to a code', () => {
    const { files, grade } = taskOf('chain');
    expect(Object.keys(files)).toHaveLength(31);
    const visited = new Set<string>();
    let next: string | undefined = 'start.txt';
    let text = '';
    while (next !== undefined) {
      visited.add(next);
      text = files[next] ?? '';
      next = /^next: (?<file>.+)$/mu.exec(text)?.groups?.['file'];
    }
    const code = /^code: (?<code>\d{4})$/mu.exec(text)?.groups?.['code'] ?? '';
    expect(visited.size).toBe(31);
    expect(grade({ reply: `It is ${code}`, files: {}, testExit: undefined }).pass).toBe(true);
    expect(grade({ reply: 'It is 0000', files: {}, testExit: undefined }).pass).toBe(false);
  });
});

describe('callers', () => {
  const task = taskOf('callers');
  const target = /`(?<name>\w+)`/u.exec(task.prompt)?.groups?.['name'] ?? '';
  const calls = (text: string) => text.match(new RegExp(`${target}\\(`, 'gu'))?.length ?? 0;
  const entries = Object.entries(task.files);
  const definition = entries.find(([, text]) => text.includes(`function ${target}(`))?.[0] ?? '';
  const callers = entries.filter(([name, text]) => name !== definition && calls(text) > 0);

  test('grades a reply built from the real call counts as right, and a shifted one as wrong', () => {
    const reply = [
      `Defined in ${definition}.`,
      ...callers.map(([name, text]) => `- ${name}: ${calls(text)} calls`),
    ];
    expect(task.grade({ reply: reply.join('\n'), files: {}, testExit: undefined }).pass).toBe(true);
    const shifted = reply.map((line) =>
      line.replace(/\d(?= calls)/u, (count) => String(Number(count) + 1)),
    );
    expect(task.grade({ reply: shifted.join('\n'), files: {}, testExit: undefined }).pass).toBe(
      false,
    );
  });
});

describe('explore', () => {
  const task = taskOf('explore');

  const port = /DEFAULT_PORT = (?<port>\d+);/u.exec(Object.values(task.files).join('\n'))?.groups?.[
    'port'
  ];

  test('passes a reply naming the four files and the port, and fails one that stops early', () => {
    const named = `serve.ts, then config/load.ts, config/validate.ts and config/defaults.ts, default ${port}`;
    expect(task.grade({ reply: named, files: {}, testExit: undefined }).pass).toBe(true);
    const noPort = named.replace(String(port), 'unknown');
    expect(task.grade({ reply: noPort, files: {}, testExit: undefined }).pass).toBe(false);
    expect(task.grade({ reply: 'serve.ts, load.ts', files: {}, testExit: undefined }).pass).toBe(
      false,
    );
  });
});

describe('fix', () => {
  const task = taskOf('fix');

  test('grades on the watched file and the test exit', () => {
    const original = task.files['src/price.test.ts'];
    expect(
      task.grade({ reply: '', files: { 'src/price.test.ts': original }, testExit: 0 }).pass,
    ).toBe(true);
    expect(
      task.grade({ reply: '', files: { 'src/price.test.ts': original }, testExit: 1 }).pass,
    ).toBe(false);
  });
});
