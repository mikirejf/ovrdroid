import { describe, expect, test } from 'bun:test';

import { REPRINT } from '../stacked-view-patches.ts';
import { payloadFunction } from './payload.test-support.ts';

interface LayoutState {
  baseStaticKey: number | string;
  epoch: number;
  resetReason: string | undefined;
}

interface LayoutCommit {
  state: LayoutState;
  cuts: Map<string, number[]>;
  staticKey: number;
  drawnSessionId: string;
  $ODstacked: boolean;
}

interface LayoutRef {
  current: LayoutCommit | undefined;
}

describe('switching display modes', () => {
  test('a switch into or out of stacked clears and reprints, expanded to compact does not', () => {
    const ref: LayoutRef = { current: undefined };
    const resets: string[] = [];
    const effect = payloadFunction<
      [
        typeof ref,
        (run: () => void, deps: unknown[]) => void,
        LayoutState,
        LayoutCommit['cuts'],
        undefined,
        undefined,
        (reason: string) => void,
        number,
        string,
        boolean,
      ],
      undefined
    >(['rt', 'Mt', 'kt', 'lt', 'p', 're', 'le', 'D', 'Ke', '$ODstacked'], REPRINT);
    const render = (
      mode: string,
      epoch = 0,
      opts: { staticKey?: number; drawnSessionId?: string; resetReason?: string } = {},
    ) => {
      const { staticKey = 1, drawnSessionId = 'initial', resetReason } = opts;
      const stacked = mode === 'stacked';
      const state = {
        baseStaticKey: stacked ? `${staticKey}:stacked` : staticKey,
        epoch,
        resetReason,
      };
      const cuts = new Map([['thought', [4]]]);
      const reset = (reason: string) => {
        expect(ref.current?.state).toBe(state);
        resets.push(reason);
      };
      effect(
        ref,
        (run, deps) => {
          expect(deps).toEqual([
            state,
            cuts,
            undefined,
            undefined,
            reset,
            staticKey,
            drawnSessionId,
            stacked,
          ]);
          run();
        },
        state,
        cuts,
        undefined,
        undefined,
        reset,
        staticKey,
        drawnSessionId,
        stacked,
      );
      expect(ref.current).toEqual({ state, cuts, staticKey, drawnSessionId, $ODstacked: stacked });
      return resets.length;
    };
    expect(render('stacked')).toBe(0);
    expect(render('stacked')).toBe(0);
    expect(render('expanded')).toBe(1);
    expect(render('compact')).toBe(1);
    expect(render('stacked')).toBe(2);
    expect(render('stacked', 1, { resetReason: 'grown-group' })).toBe(3);
    expect(render('stacked', 0, { staticKey: 2, drawnSessionId: 'next-session' })).toBe(3);
    expect(resets).toEqual(['base-key', 'base-key', 'grown-group']);
  });
});
