import { describe, expect, test } from 'bun:test';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { makeTempDir } from '../../temp.ts';
import { findInProject, projectPackages, workspaceDirs } from '../project.ts';

function writeJson(file: string, value: unknown): void {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

interface FakePackage {
  dir: string;
  name: string;
  version: string;
  bin: string;
}

function addPackage(pkg: FakePackage): string {
  const dir = path.join(pkg.dir, 'node_modules', pkg.name);
  writeJson(path.join(dir, 'package.json'), {
    name: pkg.name,
    version: pkg.version,
    bin: pkg.bin,
  });
  const bin = path.join(dir, pkg.bin);
  mkdirSync(path.dirname(bin), { recursive: true });
  writeFileSync(bin, '#!/usr/bin/env node\n');
  return dir;
}

describe('workspace discovery', () => {
  test('package.json workspaces, array or object form', () => {
    const root = makeTempDir('project');
    mkdirSync(path.join(root, 'packages', 'b'), { recursive: true });
    mkdirSync(path.join(root, 'packages', 'a'), { recursive: true });
    writeFileSync(path.join(root, 'packages', 'not-a-dir'), '');
    writeJson(path.join(root, 'package.json'), { workspaces: ['packages/*'] });
    expect(workspaceDirs(root)).toEqual([
      path.join(root, 'packages', 'a'),
      path.join(root, 'packages', 'b'),
    ]);
    writeJson(path.join(root, 'package.json'), { workspaces: { packages: ['packages/a'] } });
    expect(workspaceDirs(root)).toEqual([path.join(root, 'packages', 'a')]);
  });

  test('pnpm-workspace.yaml packages', () => {
    const root = makeTempDir('project');
    mkdirSync(path.join(root, 'apps', 'jobs'), { recursive: true });
    writeFileSync(path.join(root, 'pnpm-workspace.yaml'), "packages:\n  - 'apps/*'\n");
    expect(workspaceDirs(root)).toEqual([path.join(root, 'apps', 'jobs')]);
  });

  test('a negated pattern removes the directories it matches', () => {
    const root = makeTempDir('project');
    mkdirSync(path.join(root, 'packages', 'keep'), { recursive: true });
    mkdirSync(path.join(root, 'packages', 'excluded'), { recursive: true });
    writeFileSync(
      path.join(root, 'pnpm-workspace.yaml'),
      "packages:\n  - 'packages/*'\n  - '!packages/excluded/'\n",
    );
    expect(workspaceDirs(root)).toEqual([path.join(root, 'packages', 'keep')]);
  });
});

describe('findInProject', () => {
  test('the root copy wins, a pinned version picks its match', () => {
    const root = makeTempDir('project');
    mkdirSync(path.join(root, 'apps', 'jobs'), { recursive: true });
    writeJson(path.join(root, 'package.json'), { workspaces: ['apps/*'] });
    const top = addPackage({ dir: root, name: 'srv', version: '1.0.0', bin: 'bin.js' });
    const nested = addPackage({
      dir: path.join(root, 'apps', 'jobs'),
      name: 'srv',
      version: '2.0.0',
      bin: 'bin.js',
    });
    const packages = projectPackages(root);
    expect(findInProject(packages, { name: 'srv', version: '' }).dir).toBe(top);
    expect(findInProject(packages, { name: 'srv', version: 'latest' }).dir).toBe(top);
    expect(findInProject(packages, { name: 'srv', version: '2.0.0' }).dir).toBe(nested);
    expect(() => findInProject(packages, { name: 'srv', version: '3.0.0' })).toThrow(
      'srv@3.0.0 is not installed',
    );
  });
});
