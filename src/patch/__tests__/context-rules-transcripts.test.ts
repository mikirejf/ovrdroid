import { afterEach, describe, expect, test } from 'bun:test';
import path from 'node:path';

import {
  contextRulesPatches,
  TRANSCRIPTS_GLOBAL,
  TRANSCRIPTS_LINE,
} from '../context-rules-patches.ts';
import { patchNamed, payloadFunction } from './payload.test-support.ts';

const LOOKUP = patchNamed(contextRulesPatches, 'transcripts-folder-lookup');

type Lookup = (cwd: string) => string;

function workspaceLines(cwd: string | undefined, shell: string): string {
  return payloadFunction<[string | undefined, () => string], string>(
    ['l', 'f4t'],
    `return [l?f4t(l):"",${TRANSCRIPTS_LINE}].filter(Boolean).join("\\n")`,
  )(cwd, () => shell);
}

function install(lookup: Lookup): void {
  Reflect.set(globalThis, TRANSCRIPTS_GLOBAL, lookup);
}

describe('the transcripts line in the system info', () => {
  afterEach(() => {
    Reflect.deleteProperty(globalThis, TRANSCRIPTS_GLOBAL);
  });

  test('adds nothing when the session store fails', () => {
    install(() => {
      throw new Error('no store');
    });
    expect(workspaceLines('/p', 'Workspace: p')).toBe('Workspace: p');
  });
});

describe('the session store hands out its transcripts folder', () => {
  afterEach(() => {
    Reflect.deleteProperty(globalThis, TRANSCRIPTS_GLOBAL);
  });

  test('the lookup asks the store that owns the sessions folder', () => {
    const body =
      `${LOOKUP.replace}this.ready=!0}` +
      `getSessionsDirectory(c){return sn.join(this.sessionsDir,"-"+c.replaceAll("/","-"))}` +
      `ensureSessionsDirectory(){}` +
      `ask(c){return globalThis.${TRANSCRIPTS_GLOBAL}(c)}`;
    const Store = payloadFunction<
      [typeof path, () => string, () => string],
      new () => { ready: boolean; ask: (cwd: string) => string }
    >(['sn', 'L', 'w'], `return class{${body}}`)(
      path,
      () => '/home/me',
      () => '.factory',
    );
    const store = new Store();
    expect(store.ready).toBe(true);
    expect(store.ask('/work/repo')).toBe('/home/me/.factory/sessions/--work-repo');
  });
});
