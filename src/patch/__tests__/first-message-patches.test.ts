import { describe, expect, test } from 'bun:test';

import { escapeWorld, inputEscape } from './first-message-escape.test-support.ts';
import type { Sites, UnsentIds } from './first-message-harness.test-support.ts';
import { FakeManager, patchedSites, sendWorld } from './first-message-harness.test-support.ts';
import { stockDroid } from './stock-scanner.test-support.ts';

const sites: Sites | undefined = stockDroid === undefined ? undefined : patchedSites(stockDroid);

function shipped(): Sites {
  if (sites === undefined) {
    throw new Error('no stock Droid to patch');
  }
  return sites;
}

function newSession(...ids: string[]) {
  const managers = new Map(ids.map((id) => [id, new FakeManager()]));
  const world = sendWorld(shipped(), managers);
  world.currentId = ids[0] ?? null;
  const manager = (id: string): FakeManager => {
    const found = managers.get(id);
    if (found === undefined) {
      throw new Error(`no manager for ${id}`);
    }
    return found;
  };
  return { world, manager };
}

describe.skipIf(sites === undefined)('first-message-shows-at-once', () => {
  test('shows the message with its image and Thinking before the session exists', async () => {
    const { world, manager } = newSession('s1');
    const images = [{ base64Data: 'aW1hZ2U=', mimeType: 'image/png', textOffset: 2 }];
    const result = world.send('hello', { images });
    await world.sessionRequested();
    expect(manager('s1').shown()).toEqual(['hello']);
    expect(manager('s1').optimistic.get('id-1')?.content.images).toEqual(images);
    expect(manager('s1').state).toBe('thinking');
    expect([...manager('s1').optimistic.keys()]).toEqual(['id-1']);
    expect(world.sent).toEqual([]);

    world.createSession('s1');
    expect(await result).toBe('accepted');
    expect(world.sent.map((sent) => [sent.sessionId, sent.text])).toEqual([['s1', 'hello']]);
    const [first] = world.sent;
    expect([...manager('s1').optimistic.keys()]).toEqual([first?.requestId ?? 'nothing sent']);
    expect(manager('s1').added).toBe(1);
  });

  test('Esc before the session exists withdraws the message and sends nothing', async () => {
    const { world, manager } = newSession('s1');
    const result = world.send('hello');
    await world.sessionRequested();
    world.pressStop();
    expect(await result).toBe('rejected_with_notice');
    expect(manager('s1').shown()).toEqual([]);
    expect(manager('s1').state).toBe('idle');
    expect(world.sent).toEqual([]);
  });

  test('takes the message back when the send fails', async () => {
    const { world, manager } = newSession('s1');
    world.failSend = true;
    const result = world.send('hello');
    await world.sessionRequested();
    world.createSession('s1');
    expect(await result).toBe('rejected_with_notice');
    expect(manager('s1').shown()).toEqual([]);
    expect(manager('s1').state).toBe('idle');
    expect(world.notices).toEqual(['send failed']);
  });

  test.each([[true], [false]])(
    'shows the message while re-opening an archived session (success=%s)',
    async (succeeded) => {
      const { world, manager } = newSession('s1');
      const reopened = Promise.withResolvers<null>();
      const reopening = Promise.withResolvers<null>();
      const requested: string[] = [];
      world.unarchive = async (id) => {
        requested.push(id);
        reopening.resolve(null);
        return await reopened.promise;
      };

      const result = world.send('hello');
      world.createSession('s1');
      await reopening.promise;
      expect(requested).toEqual(['s1']);
      expect(manager('s1').shown()).toEqual(['hello']);
      expect(world.sent).toEqual([]);

      if (succeeded) {
        reopened.resolve(null);
        expect(await result).toBe('accepted');
        expect(world.sent.map((sent) => sent.sessionId)).toEqual(['s1']);
        expect(manager('s1').added).toBe(1);
      } else {
        reopened.reject(new Error('unarchive failed'));
        expect(await result).toBe('rejected_with_notice');
        expect(world.notices).toEqual(['unarchive failed']);
        expect(world.sent).toEqual([]);
        expect(manager('s1').shown()).toEqual([]);
        expect(manager('s1').state).toBe('idle');
      }
    },
  );
});

async function failedSend(world: ReturnType<typeof newSession>['world']) {
  let unsent: UnsentIds | undefined;
  const draft = {
    restore: (ids: UnsentIds): boolean => {
      unsent = ids;
      return true;
    },
  };
  world.failSend = true;
  const result = world.send('hello', { draft });
  await world.sessionRequested();
  world.createSession('s1');
  await result;
  world.failSend = false;
  if (unsent === undefined) {
    throw new Error('the failed send did not return to the input');
  }
  return { draft, unsentIds: unsent };
}

describe.skipIf(sites === undefined)('first-message-shows-at-once on a resend', () => {
  test('a resend with no session ready yet still sends', async () => {
    const { world, manager } = newSession('s1');
    const resend = await failedSend(world);
    const result = world.send('hello', resend);
    await world.sessionRequested();
    world.createSession('s1');
    expect(await result).toBe('accepted');
    expect(world.sent.map((sent) => [sent.requestId, sent.text])).toEqual([
      [resend.unsentIds.requestId, 'hello'],
    ]);
    expect(manager('s1').shown()).toEqual(['hello']);
  });

  test('a resend of a message that had arrived leaves no second copy and no Thinking', async () => {
    const { world, manager } = newSession('s1');
    const resend = await failedSend(world);
    const { messageId } = resend.unsentIds;
    manager('s1').messages.set(messageId, { id: messageId, content: { text: 'hello' } });
    const result = world.send('hello', resend);
    await world.sessionRequested();
    world.createSession('s1');
    expect(await result).toBe('handled_locally');
    expect(manager('s1').shown()).toEqual([]);
    expect(manager('s1').state).toBe('idle');
    expect(world.sent).toEqual([]);
  });
});

describe.skipIf(sites === undefined)('first-message-shows-at-once with an owner', () => {
  test('takes the message and Thinking back when the owner goes away while waiting', async () => {
    const { world, manager } = newSession('s1');
    let standing = true;
    const result = world.send('hello', { owner: { sessionId: 's1', stands: () => standing } });
    await world.sessionRequested();
    expect(manager('s1').shown()).toEqual(['hello']);
    expect(manager('s1').state).toBe('thinking');
    standing = false;
    world.createSession('s1');
    expect(await result).toBe('rejected_with_notice');
    expect(manager('s1').shown()).toEqual([]);
    expect(manager('s1').state).toBe('idle');
    expect(world.sent).toEqual([]);
  });
});

describe.skipIf(sites === undefined)('escape-twice-reaches-stop', () => {
  test('a repeated Esc within half a second of a swallowed one falls through to the stop', () => {
    const world = escapeWorld(shipped());
    const input = inputEscape(shipped());
    world.lastSwallowedAgo(250);
    expect(input(true)).toBe(false);
    world.lastSwallowedAgo(500);
    expect(input(true)).toBe(true);
  });
});

describe.skipIf(sites === undefined)('escape-twice-stops-turn', () => {
  const working = { working: 'streaming_assistant_message', pending: false };

  test('a second Esc within half a second stops the turn, and the third starts a new count', () => {
    const world = escapeWorld(shipped());
    world.forget();
    expect(world.press(working)).toBe(true);
    expect(world.press(working)).toBe(true);
    expect(world.stops).toEqual([1]);
    expect(world.press(working)).toBe(true);
    expect(world.stops).toEqual([1]);
  });

  test('one Esc while idle still hides the recap, and stops nothing', () => {
    const world = escapeWorld(shipped());
    world.forget();
    expect(world.press({ working: 'idle', pending: false, recap: true })).toBe(true);
    expect(world.dismissals).toEqual([1]);
    expect(world.stops).toEqual([]);
  });

  test('a running turn takes the Esc before the recap does', () => {
    const world = escapeWorld(shipped());
    world.forget();
    expect(world.press({ ...working, recap: true })).toBe(true);
    expect(world.dismissals).toEqual([]);
  });

  test('a second Esc after half a second only starts a new count', () => {
    const world = escapeWorld(shipped());
    world.lastSwallowedAgo(500);
    expect(world.press(working)).toBe(true);
    expect(world.stops).toEqual([]);
    world.lastSwallowedAgo(499);
    expect(world.press(working)).toBe(true);
    expect(world.stops).toEqual([1]);
  });
});
