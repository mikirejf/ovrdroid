import { describe, expect, test } from 'bun:test';

import { patchSource } from '../../binary/apply.ts';
import { patches } from '../patches.ts';
import { rebaseAll } from '../rebase.ts';
import { blockEnd } from '../tokens.ts';
import {
  arrowBefore,
  evaluate,
  FakeManager,
  groups,
  patchedSites,
  renamed,
  sendWorld,
} from './first-message-harness.test-support.ts';
import { joinApp, patchNamed, payloadFunction, rebasedNamed } from './payload.test-support.ts';
import type { Stand } from './session-mention-scope.test-support.ts';
import { requireStock, stockDroid } from './stock-scanner.test-support.ts';

const NAMES = [
  'shutdown-flush-deadline',
  'web-fetch-always-loaded',
  'web-search-always-loaded',
  'new-session-loads-in-background',
  'first-message-shows-at-once',
  'escape-stop-hint-says-twice',
] as const;

function site(name: (typeof NAMES)[number]) {
  const app = requireStock();
  const list = [patchNamed(patches, name)];
  return {
    rebase: rebasedNamed(
      rebaseAll(
        list,
        app.map((module) => module.text),
      ),
      name,
    ),
    text: joinApp(patchSource(app, list)),
  };
}

interface HintState {
  isRewindProcessing?: boolean;
  isInterruptPending?: boolean;
  isStartingNewSession?: boolean;
  isEscClaimed?: boolean;
}

interface NewSessionOptions {
  startCause: { source: string };
  sessionId?: string;
}

describe.skipIf(stockDroid === undefined)('core patches on stock source', () => {
  test('shutdown retains cleanup budgets but caps telemetry flushing at ten milliseconds', () => {
    const { rebase } = site('shutdown-flush-deadline');
    const named = renamed(rebase);
    const values = payloadFunction<[], number[]>(
      [],
      `${rebase.replace};return [${['H', 'M', 'R', 'A'].map((name) => named(name)).join(',')}]`,
    )();
    expect(values).toEqual([2000, 10_000, 10, 250]);
  });

  test('only Web Fetch stops deferring when its patch is applied', () => {
    const { rebase, text } = site('web-fetch-always-loaded');
    expect(rebase.find).toContain('id:"fetch_url"');
    expect(rebase.replace).toBe(rebase.find.replace('deferred:!0', 'deferred:!1'));
    expect(text).toContain(rebase.replace);
    expect(text).toMatch(/id:"web_search"[^}]+\},toolkit:"Web Search",deferred:!0/u);
  });

  test('only Web Search stops deferring when its patch is applied', () => {
    const { rebase, text } = site('web-search-always-loaded');
    expect(rebase.replace).toBe(rebase.find.replace('deferred:!0', 'deferred:!1'));
    expect(text).toMatch(/id:"web_search"[^}]+\},toolkit:"Web Search",deferred:!1/u);
    expect(text).toMatch(/id:"fetch_url"[^}]+\},toolkit:"Web Search",deferred:!0/u);
  });

  test.each([[false], [true]])(
    'new local session waits for daemon load only for a workstream (workstream=%s)',
    async (missionV2) => {
      const { rebase, text } = site('new-session-loads-in-background');
      const named = renamed(rebase);
      const source = arrowBefore(text, rebase);
      const stock = groups(
        source,
        /let [\w$]+=[\w$]+\.missionV2\?void 0:(?<remote>[\w$]+)\.current;.*?let [\w$]+=[\w$]+\.missionV2\?await (?<mission>[\w$]+)\(\):void 0,[\w$]+=await (?<create>[\w$]+)\(/u,
        'new session callback',
      );
      const loaded = Promise.withResolvers<boolean>();
      const loadStarted = Promise.withResolvers<string>();
      const loadIds: string[] = [];
      const options: NewSessionOptions[] = [];
      const startCause = { source: 'startup' };
      const missionOptions = { sessionId: 'workstream' };
      const create = evaluate<
        (input: {
          skipScheduledTaskLeaveWarning: boolean;
          missionV2: boolean;
          startCause: NewSessionOptions['startCause'];
        }) => Promise<string>
      >(
        source,
        new Map<string, Stand>([
          [stock('remote'), { current: null }],
          [stock('mission'), () => missionOptions],
          [
            stock('create'),
            (input: NewSessionOptions) => {
              options.push(input);
              return 's1';
            },
          ],
          [
            named('Si'),
            async (id: string) => {
              loadIds.push(id);
              loadStarted.resolve(id);
              return await loaded.promise;
            },
          ],
        ]),
      );
      const result = create({ skipScheduledTaskLeaveWarning: true, missionV2, startCause });
      expect(await loadStarted.promise).toBe('s1');
      expect(options).toEqual([missionV2 ? { startCause, ...missionOptions } : { startCause }]);
      expect(loadIds).toEqual(['s1']);
      expect(await Promise.race([result, Promise.resolve('pending')])).toBe(
        missionV2 ? 'pending' : 's1',
      );

      loaded.resolve(true);
      expect(await result).toBe('s1');
    },
  );

  test('the stop hint still respects waiting and Esc ownership', () => {
    const { rebase, text } = site('escape-stop-hint-says-twice');
    const at = text.indexOf(rebase.replace);
    const start = text.lastIndexOf('function ', at);
    const open = text.indexOf('{', start);
    const hint = evaluate<(state: HintState) => string>(
      text.slice(start, blockEnd(text, open) + 1),
      new Map(),
    );
    expect(hint({})).toBe('(Esc twice to stop)');
    expect(hint({ isEscClaimed: true })).toBe('');
    expect(hint({ isRewindProcessing: true })).toBe('(Please wait)');
    expect(hint({ isInterruptPending: true })).toBe('(Please wait)');
    expect(hint({ isStartingNewSession: true, isEscClaimed: true })).toBe('(Please wait)');
  });

  test('an early optimistic message preserves attached documents', async () => {
    const manager = new FakeManager();
    const world = sendWorld(patchedSites(requireStock()), new Map([['s1', manager]]));
    const files = [{ type: 'base64', mediaType: 'application/pdf', data: 'cGRm' }];
    world.currentId = 's1';
    const result = world.send('read this', undefined, files);
    await manager.firstAdded.promise;
    expect([...manager.optimistic.values()].map((message) => message.content.files)).toEqual([
      files,
    ]);
    world.createSession('s1');
    expect(await result).toBe('accepted');
    expect(manager.added).toBe(1);
  });
});
