import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { FACTORY_DROIDS } from '../paths.ts';

export function parseDroidName(markdown: string): string | undefined {
  const header = /^---\n(?<body>[\s\S]*?)\n---/u.exec(markdown)?.groups?.['body'];
  return /^name:\s*(?<name>\S+)\s*$/mu.exec(header ?? '')?.groups?.['name'];
}

function droidNamesIn(dir: string): string[] {
  const names: string[] = [];
  if (!existsSync(dir)) {
    return names;
  }
  for (const file of new Bun.Glob('*.md').scanSync({ cwd: dir, onlyFiles: true })) {
    const name = parseDroidName(readFileSync(path.join(dir, file), 'utf-8'));
    if (name !== undefined) {
      names.push(name);
    }
  }
  return names;
}

export function offeredTypes(cwd: string): string[] {
  return [...droidNamesIn(FACTORY_DROIDS), ...droidNamesIn(path.join(cwd, '.factory', 'droids'))];
}
