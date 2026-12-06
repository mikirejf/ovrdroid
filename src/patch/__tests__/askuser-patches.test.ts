import { describe, expect, test } from 'bun:test';

import { askUserPatches } from '../askuser-patches.ts';
import { describeStrayNames, patchNamed, payloadFunction } from './payload.test-support.ts';

const PATCH = patchNamed(askUserPatches, 'ask-user-tool-never-enabled');

describeStrayNames(askUserPatches);

interface ToolContext {
  cliDroidMode: string;
  askUserToolEnabled: boolean;
}

type EnabledCheck = boolean | ((context: ToolContext) => boolean);

function enabledCheckOf(payload: string): (context: ToolContext) => boolean {
  const property = payload.slice(payload.indexOf('isToolEnabled:'));
  const check = payloadFunction<[], { isToolEnabled: EnabledCheck }>([], `return{${property}}`)()
    .isToolEnabled;
  return typeof check === 'boolean' ? () => check : check;
}

const TERMINAL_UI: ToolContext = { cliDroidMode: 'terminal-ui', askUserToolEnabled: true };

const SURFACES = [
  ['the terminal UI', TERMINAL_UI],
  ['the interactive CLI', { cliDroidMode: 'interactive-cli', askUserToolEnabled: true }],
  ['droid exec', { cliDroidMode: 'exec', askUserToolEnabled: true }],
  ['ACP mode', { cliDroidMode: 'terminal-ui', askUserToolEnabled: false }],
] as const;

describe('the AskUser tool is off on every surface', () => {
  test.each(SURFACES)('the patched check says no in %s', (_surface, context) => {
    expect(enabledCheckOf(PATCH.replace)(context)).toBe(false);
  });
});
