import { expect, test } from 'bun:test';

import { blankDiagPatches, StackMode } from '../blank-diag-patches.ts';
import { applies, rebasePatch } from '../rebase.ts';
import { patchNamed, payloadFunction } from './payload.test-support.ts';

function patchedFixture(name: string, source: string): string {
  const patch = rebasePatch(patchNamed(blankDiagPatches, name), [source]);
  expect(applies(patch)).toBe(true);
  return source.replace(patch.find, patch.replace);
}

interface CompactionEnd {
  phase: 'end';
  path: 'agent';
  outcome: 'succeeded' | 'failed';
}

test.each(['succeeded', 'failed'] as const)(
  'agent compaction preserves cleanup when it %s',
  (outcome) => {
    const succeeded = outcome === 'succeeded';
    const source =
      'return {compactionAbortRef:{},run(a,b,e){let q=!1;try{if(e)throw e;return q=!0,42}' +
      'finally{if(this.compactionAbortRef=null,a.clearCompactionReason(),c(b.sessionId),q)d("streaming_assistant_message")}}}';
    const calls: string[] = [];
    const globals = {
      __odBlank: (event: string, detail: CompactionEnd, mode: number) => {
        expect(event).toBe('compaction');
        expect(detail).toEqual({
          phase: 'end',
          path: 'agent',
          outcome,
        });
        expect(mode).toBe(StackMode.None);
        calls.push('log');
      },
    };
    const agent = payloadFunction<
      [typeof globals, (id: string) => void, (state: string) => void],
      {
        compactionAbortRef: unknown;
        run: (
          reason: { clearCompactionReason: () => void },
          session: { sessionId: string },
          error?: Error,
        ) => number;
      }
    >(['globalThis', 'c', 'd'], patchedFixture('blank-diag-compaction-agent-end', source))(
      globals,
      (id) => {
        calls.push(id);
      },
      (state) => {
        calls.push(state);
      },
    );
    const runCompaction = (error?: Error) =>
      agent.run(
        {
          clearCompactionReason: () => {
            calls.push('clear-reason');
          },
        },
        { sessionId: 'clear-session' },
        error,
      );

    if (succeeded) {
      expect(runCompaction()).toBe(42);
    } else {
      const failure = new Error('compaction failed');
      expect(() => runCompaction(failure)).toThrow(failure);
    }
    expect(agent.compactionAbortRef).toBeNull();
    expect(calls).toEqual([
      'log',
      'clear-reason',
      'clear-session',
      ...(succeeded ? ['streaming_assistant_message'] : []),
    ]);
  },
);
