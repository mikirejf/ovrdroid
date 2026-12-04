import { describe, expect, test } from 'bun:test';

import { REPRINT, stackedViewPatches } from '../stacked-view-patches.ts';
import { patchNamed, payloadFunction } from './payload.test-support.ts';

describe('building the main chat units', () => {
  test.each([false, true])('forwards stock builder inputs with hooks shown: %s', (showHooks) => {
    const { replace } = patchNamed(stackedViewPatches, 'stacked-view-units');
    const messages = ['message'];
    const stockUnits = ['stock unit'];
    const foldedUnits = ['folded unit'];
    const images = Symbol('images');
    const imageVersion = Symbol('image version');
    const shellSearchDialect = Symbol('shell search dialect');
    const cuts = new Map([['thought', [4]]]);
    const pending = new Set(['x1']);
    const pinned = new Set<string>();
    const staticKey = 'session:stacked';
    const committedUnits = ['committed unit'];
    const previous = { current: { state: { baseStaticKey: staticKey, committedUnits } } };
    const options = {
      includeHeader: true,
      reskin: true,
      staticToolIds: pinned,
      view: { kind: 'chat', showThinking: true },
      images,
      streamingCuts: cuts,
      toolOutputMode: 'stacked',
      hookRowsShown: showHooks,
      shellSearchDialect,
    };
    const buildUnits = payloadFunction<
      [
        (compute: () => string[], deps: unknown[]) => string[],
        (
          input: string[],
          stockOptions: typeof options,
          committed: string[] | undefined,
        ) => string[],
        (
          units: string[],
          fold: { open: boolean; showThinking: boolean; awaiting: (id: string) => boolean },
        ) => string[],
        string[],
        Set<string>,
        boolean,
        symbol,
        symbol,
        boolean,
        typeof cuts,
        string,
        boolean,
        boolean,
        Set<string>,
        symbol,
        typeof previous,
        string,
      ],
      string[]
    >(
      [
        'k',
        'Qs',
        '$ODstack',
        'd1',
        'c1',
        'x1',
        '_1',
        'D1',
        'q',
        'T1',
        'L1',
        '$ODstacked',
        '$ODturn',
        'Z',
        'e1',
        'k1',
        'A1',
      ],
      `let ${replace}return P1`,
    );
    const build = (baseStaticKey: string) =>
      buildUnits(
        (compute, deps) => {
          expect(deps).toEqual([
            baseStaticKey,
            pinned,
            showHooks,
            images,
            imageVersion,
            messages,
            shellSearchDialect,
            true,
            cuts,
            'stacked',
            true,
            true,
            pending,
          ]);
          return compute();
        },
        (input, stockOptions, committed) => {
          expect(input).toBe(messages);
          expect(stockOptions).toEqual(options);
          expect(committed).toBe(baseStaticKey === staticKey ? committedUnits : undefined);
          return stockUnits;
        },
        (units, fold) => {
          expect(units).toBe(stockUnits);
          expect(fold.open).toBe(true);
          expect(fold.showThinking).toBe(true);
          expect(fold.awaiting('r1')).toBe(false);
          expect(fold.awaiting('x1')).toBe(true);
          return foldedUnits;
        },
        messages,
        pinned,
        showHooks,
        images,
        imageVersion,
        true,
        cuts,
        'stacked',
        true,
        true,
        pending,
        shellSearchDialect,
        previous,
        baseStaticKey,
      );
    expect(build(staticKey)).toBe(foldedUnits);
    expect(build('another-session:stacked')).toBe(foldedUnits);
  });
});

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
