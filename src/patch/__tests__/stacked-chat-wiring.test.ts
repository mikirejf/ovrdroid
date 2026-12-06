import { describe, expect, test } from 'bun:test';

import { REPRINT } from '../stacked-view-patches.ts';
import { payloadFunction } from './payload.test-support.ts';

interface LayoutState {
  baseStaticKey: number | string;
  epoch: number;
  committedUnits: string[];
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
    let resets = 0;
    const effect = payloadFunction<
      [
        typeof ref,
        (run: () => void, deps: unknown[]) => void,
        LayoutState,
        LayoutCommit['cuts'],
        (reason: string) => void,
        (units: LayoutState['committedUnits'], cuts: LayoutCommit['cuts']) => void,
        number,
        string,
        boolean,
      ],
      undefined
    >(['Pe', 'ln', 'E1', 's1', 'oe', 'ie', 'O', 'Fe', '$ODstacked'], REPRINT);
    const render = (
      mode: string,
      epoch = 0,
      { staticKey = 1, drawnSessionId = 'initial' } = {},
    ) => {
      const stacked = mode === 'stacked';
      const state = {
        baseStaticKey: stacked ? `${staticKey}:stacked` : staticKey,
        epoch,
        committedUnits: ['unit'],
      };
      const cuts = new Map([['thought', [4]]]);
      let committed = false;
      const reset = (reason: string) => {
        expect(reason).toBe('base-key');
        expect(committed).toBe(false);
        expect(ref.current?.state).toBe(state);
        resets += 1;
      };
      const onCommit = (units: LayoutState['committedUnits'], streamingCuts: typeof cuts) => {
        expect(units).toBe(state.committedUnits);
        expect(streamingCuts).toBe(cuts);
        expect(ref.current?.state).toBe(state);
        committed = true;
      };
      effect(
        ref,
        (run, deps) => {
          expect(deps).toEqual([state, cuts, reset, onCommit, staticKey, drawnSessionId, stacked]);
          run();
        },
        state,
        cuts,
        reset,
        onCommit,
        staticKey,
        drawnSessionId,
        stacked,
      );
      expect(committed).toBe(true);
      expect(ref.current).toEqual({ state, cuts, staticKey, drawnSessionId, $ODstacked: stacked });
      return resets;
    };
    expect(render('stacked')).toBe(0);
    expect(render('stacked')).toBe(0);
    expect(render('expanded')).toBe(1);
    expect(render('compact')).toBe(1);
    expect(render('stacked')).toBe(2);
    expect(render('stacked', 1)).toBe(3);
    expect(render('stacked', 0, { staticKey: 2, drawnSessionId: 'next-session' })).toBe(3);
  });
});
