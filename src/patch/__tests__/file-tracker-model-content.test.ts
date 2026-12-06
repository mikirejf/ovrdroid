import { describe, expect, test } from 'bun:test';

import {
  creditNoteOf,
  NO_HOOKS,
  outcomeOf,
  trackedFile,
  useScratchFolder,
  writeResultWith,
  writing,
} from './file-tracker-harness.test-support.ts';

useScratchFolder();

const TRANSFORMED = 'File created.';

describe('the notes in the text the model reads when the tool has an output transform', () => {
  test('a call that changed tracked files reaches the model text and the result', async () => {
    const { path, tracker } = trackedFile('model-credit.ts');

    const { result, modelContent } = await outcomeOf({
      tracker,
      id: 'call-31',
      hooks: NO_HOOKS,
      name: 'Edit',
      modelContent: TRANSFORMED,
      tool: writing({ [path]: 'x\n' }),
    });

    const note = creditNoteOf('Edit', [path]);
    expect(modelContent).toBe(`${TRANSFORMED}\n\n${note}`);
    expect(result).toBe(writeResultWith(note));
  });

  test('a model text that is a JSON object carries the note in its system reminder', async () => {
    const { path, tracker } = trackedFile('model-json.ts');

    const { modelContent } = await outcomeOf({
      tracker,
      id: 'call-32',
      hooks: NO_HOOKS,
      modelContent: JSON.stringify({ applied: true }),
      tool: writing({ [path]: 'x\n' }),
    });

    expect(modelContent).toBe(
      JSON.stringify({ applied: true, systemReminder: creditNoteOf('Execute', [path]) }),
    );
  });
});
