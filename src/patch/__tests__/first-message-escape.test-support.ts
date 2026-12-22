import type { Sites } from './first-message-harness.test-support.ts';
import { arrowAt, evaluate, groups, renamed } from './first-message-harness.test-support.ts';
import type { Stand } from './session-mention-scope.test-support.ts';

type KeyEvent = Record<string, boolean>;

const ESCAPE_STAMP = '__odEscAt';
const ESCAPE_NOW_MS = Date.UTC(2026, 0, 1);
const escapeClock = { now: () => ESCAPE_NOW_MS };

export function inputEscape(sites: Sites): (counted: boolean) => boolean {
  const rebase = sites.rebase('escape-twice-reaches-stop');
  const named = renamed(rebase);
  const opener = `=${named('g')}(`;
  const source = rebase.replace.slice(
    rebase.replace.indexOf(opener) + opener.length,
    rebase.replace.lastIndexOf(',['),
  );
  const handler = evaluate<(count: () => boolean) => () => boolean>(
    `(${named('Hr')})=>${source}`,
    new Map<string, Stand>([
      [named('X'), false],
      ['Date', escapeClock],
    ]),
  );
  return (counted) => handler(() => counted)();
}

export interface EscapeWorld {
  readonly stops: number[];
  readonly dismissals: number[];
  press: (state: { working: string; pending: boolean; recap?: boolean }) => boolean;
  lastSwallowedAgo: (ms: number) => void;
  forget: () => void;
}

export function escapeWorld(sites: Sites): EscapeWorld {
  const rebase = sites.rebase('escape-twice-stops-turn');
  const named = renamed(rebase);
  const at = sites.text.indexOf(rebase.replace);
  const window = sites.text.slice(Math.max(0, at - 400), at + rebase.replace.length);
  const guard =
    /\((?<key>[\w$]+)\)=>\{if\(!(?<is>[\w$]+)\(\k<key>,"escape"\)\)return!1;if\((?<a>[\w$]+)\|\|(?<b>[\w$]+)\|\|(?<c>[\w$]+)\|\|(?<d>[\w$]+)\.current\|\|(?<e>[\w$]+)!==void 0\)return!1;if\((?<shell>[\w$]+)\(\)!==!1\)return!0;/u;
  const found = groups(window, guard, 'Esc handler guard');
  const start = window.search(guard);
  const source = arrowAt(window, start);
  const stops: number[] = [];
  const dismissals: number[] = [];
  const recap = { current: false };
  const stubs = new Map<string, Stand>([
    [found('is'), (_key: KeyEvent, name: string) => name === 'escape'],
    [found('a'), false],
    [found('b'), false],
    [found('c'), false],
    [found('d'), { current: false }],
    [found('e'), undefined],
    [found('shell'), () => false],
    [named('V3'), () => stops.push(1)],
    [named('Wv'), recap],
    [named('Wd'), { dismiss: () => dismissals.push(1) }],
    ['Date', escapeClock],
  ]);
  const handler = evaluate<(working: string, pending: boolean) => (key: KeyEvent) => boolean>(
    `(${named('Ss')},${named('JC')})=>${source}`,
    stubs,
  );
  return {
    stops,
    dismissals,
    press: ({ working, pending, recap: showing = false }) => {
      recap.current = showing;
      return handler(working, pending)({});
    },
    lastSwallowedAgo: (ms) => {
      Reflect.set(globalThis, ESCAPE_STAMP, ESCAPE_NOW_MS - ms);
    },
    forget: () => {
      Reflect.deleteProperty(globalThis, ESCAPE_STAMP);
    },
  };
}
