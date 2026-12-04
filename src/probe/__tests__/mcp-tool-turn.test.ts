import { describe, expect, test } from 'bun:test';

import { FIXTURE_TOOL_NAME } from '../mcp-fixture.ts';
import { describeSpans } from '../mcp-tool-turn-spans.ts';
import type { Exchange } from '../mcp-tool-turn-spans.ts';
import { nextModelCall, offerOf, readCallSpans, readToolTurn, resultOf } from '../mcp-tool-turn.ts';

const BUILT_IN = [
  'Read',
  'LS',
  'Execute',
  'Edit',
  'Grep',
  'Glob',
  'Create',
  'TaskOutput',
  'TaskStop',
  'ToolSearch',
  'Skill',
  'Task',
];

function reminder(deferred: readonly string[]): string {
  return [
    '<system-reminder>',
    'Unified tool catalog:',
    'The tools listed below are available in this environment, but their schemas may be omitted from the current tool list to save context.',
    '',
    'Deferred tools:',
    ...deferred,
    '</system-reminder>',
  ].join('\n');
}

const OTHERS = ['WebSearch', 'FetchUrl', 'claude-artifacts-kit___authorize_upload'];

const SEARCH_USE = {
  role: 'assistant',
  content: [
    {
      type: 'tool_use',
      id: 'toolu_a',
      name: 'ToolSearch',
      input: { query: `select:${FIXTURE_TOOL_NAME}` },
    },
  ],
};

const SEARCH_RESULT = {
  role: 'user',
  content: [
    {
      type: 'tool_result',
      tool_use_id: 'toolu_a',
      content: `Loaded 1 tool(s): ${FIXTURE_TOOL_NAME}`,
      cache_control: { type: 'ephemeral' },
    },
  ],
};

const PING_USE = {
  role: 'assistant',
  content: [{ type: 'tool_use', id: 'toolu_b', name: FIXTURE_TOOL_NAME, input: {} }],
};

function pingResult(content: string, isError = false) {
  const block = { type: 'tool_result', tool_use_id: 'toolu_b', content };
  return { role: 'user', content: [isError ? { ...block, is_error: true } : block] };
}

function request(
  options: { tools?: readonly string[]; deferred: readonly string[] },
  ...rest: object[]
) {
  return {
    model: 'stub-mcp-tool',
    max_tokens: 8000,
    tools: (options.tools ?? BUILT_IN).map((name) => ({ name, description: 'x' })),
    messages: [
      {
        role: 'user',
        content: [
          { type: 'text', text: reminder(options.deferred) },
          { type: 'text', text: '<system-reminder>Current date: 2026-11-08.</system-reminder>' },
        ],
      },
      { role: 'user', content: [{ type: 'text', text: 'ping' }] },
      ...rest,
    ],
    stream: true,
  };
}

const DEFERRED = [...OTHERS.slice(0, 2), FIXTURE_TOOL_NAME, OTHERS[2] ?? ''];
const FIRST = request({ deferred: DEFERRED });
const SEARCHED = request(
  { deferred: DEFERRED, tools: [...BUILT_IN, FIXTURE_TOOL_NAME] },
  SEARCH_USE,
  SEARCH_RESULT,
);
const CALLED = request(
  { deferred: DEFERRED, tools: [...BUILT_IN, FIXTURE_TOOL_NAME] },
  SEARCH_USE,
  SEARCH_RESULT,
  PING_USE,
  pingResult('pong'),
);
const WITHOUT_TOOL = request({ deferred: OTHERS });
const TITLE = {
  model: 'stub-mcp-tool',
  messages: [{ role: 'user', content: [{ type: 'text', text: 'ping' }] }],
};

describe('offerOf says how the model can reach the tool', () => {
  test('a name in the deferred tools list is offered as deferred', () => {
    expect(offerOf(FIRST, FIXTURE_TOOL_NAME)).toBe('deferred');
  });

  test('a name in the tools array is offered as a tool', () => {
    expect(offerOf(SEARCHED, FIXTURE_TOOL_NAME)).toBe('tool');
  });

  test('a body that lists other tools only offers nothing', () => {
    expect(offerOf(WITHOUT_TOOL, FIXTURE_TOOL_NAME)).toBeUndefined();
  });

  test('a longer name that merely contains the tool name is not the tool', () => {
    const longer = request({ deferred: [`${FIXTURE_TOOL_NAME}_other`] });
    expect(offerOf(longer, FIXTURE_TOOL_NAME)).toBeUndefined();
  });

  test('the model saying the name in its own words does not count as an offer', () => {
    const talk = request(
      { deferred: OTHERS },
      { role: 'assistant', content: [{ type: 'text', text: FIXTURE_TOOL_NAME }] },
    );
    expect(offerOf(talk, FIXTURE_TOOL_NAME)).toBeUndefined();
  });
});

describe('nextModelCall calls the tool the way the request makes it callable', () => {
  test('a deferred tool is first loaded with ToolSearch select:<exact name>', () => {
    expect(nextModelCall(FIRST, FIXTURE_TOOL_NAME)).toMatchObject({
      name: 'ToolSearch',
      input: { query: `select:${FIXTURE_TOOL_NAME}` },
    });
  });

  test('once the tool is in the tools array it is called', () => {
    expect(nextModelCall(SEARCHED, FIXTURE_TOOL_NAME)).toMatchObject({
      name: FIXTURE_TOOL_NAME,
      input: {},
    });
  });

  test('a top-level tool is called at once', () => {
    const direct = request({ deferred: OTHERS, tools: [...BUILT_IN, FIXTURE_TOOL_NAME] });
    expect(nextModelCall(direct, FIXTURE_TOOL_NAME)?.name).toBe(FIXTURE_TOOL_NAME);
  });

  test('a search that did not load the tool is still followed by the call, so the failure shows', () => {
    const stuck = request({ deferred: DEFERRED }, SEARCH_USE, SEARCH_RESULT);
    expect(nextModelCall(stuck, FIXTURE_TOOL_NAME)?.name).toBe(FIXTURE_TOOL_NAME);
  });

  test('after the call the turn ends', () => {
    expect(nextModelCall(CALLED, FIXTURE_TOOL_NAME)).toBeUndefined();
  });

  test('a request that does not offer the tool ends the turn', () => {
    expect(nextModelCall(WITHOUT_TOOL, FIXTURE_TOOL_NAME)).toBeUndefined();
  });
});

describe('resultOf finds what the tool answered', () => {
  test('the result of the call, by its tool_use id', () => {
    expect(resultOf(CALLED, FIXTURE_TOOL_NAME)).toEqual({ text: 'pong', isError: false });
  });

  test('the ToolSearch result is not the tool result', () => {
    expect(resultOf(SEARCHED, FIXTURE_TOOL_NAME)).toBeUndefined();
  });
});

describe('readToolTurn reads what the model was offered and got back', () => {
  test('offered in the first request and ponged in a later one', () => {
    expect(readToolTurn([FIRST, SEARCHED, CALLED], FIXTURE_TOOL_NAME)).toEqual({
      requests: 3,
      offered: 'deferred',
      ponged: true,
    });
  });

  test('a body without the tool is not offered and cannot pong', () => {
    expect(readToolTurn([WITHOUT_TOOL], FIXTURE_TOOL_NAME)).toEqual({
      requests: 1,
      offered: undefined,
      ponged: false,
    });
  });

  test('a request with no tools, such as the title request, is not a turn', () => {
    expect(readToolTurn([TITLE, FIRST], FIXTURE_TOOL_NAME)).toMatchObject({
      requests: 1,
      offered: 'deferred',
    });
  });

  test('no requests at all reads as nothing asked', () => {
    expect(readToolTurn([], FIXTURE_TOOL_NAME)).toEqual({
      requests: 0,
      offered: undefined,
      ponged: false,
    });
  });

  test('an error result that mentions pong is not a pong', () => {
    const failed = request(
      { deferred: DEFERRED, tools: [...BUILT_IN, FIXTURE_TOOL_NAME] },
      PING_USE,
      pingResult('not pong: call failed', true),
    );
    expect(readToolTurn([FIRST, failed], FIXTURE_TOOL_NAME).ponged).toBe(false);
  });

  test('a call that came back with another answer is not a pong', () => {
    const wrong = request({ deferred: DEFERRED }, PING_USE, pingResult('Not found'));
    expect(readToolTurn([FIRST, wrong], FIXTURE_TOOL_NAME).ponged).toBe(false);
  });
});

describe('nextModelCall with a scope only counts what came after the latest prompt marker', () => {
  const scope = { marker: 'AGAIN', tag: 'wake' };
  const again = { role: 'user', content: [{ type: 'text', text: 'AGAIN please' }] };

  test('a ping answered before the marker does not end the new turn, and the new call has its own id', () => {
    const second = request({ deferred: DEFERRED }, PING_USE, pingResult('pong'), again);
    expect(nextModelCall(second, FIXTURE_TOOL_NAME)).toBeUndefined();
    expect(nextModelCall(second, FIXTURE_TOOL_NAME, scope)).toMatchObject({
      id: 'toolu_mcp_search_wake',
      name: 'ToolSearch',
    });
  });

  test('once the scoped call is in the history the turn ends', () => {
    const wakeUse = {
      role: 'assistant',
      content: [
        { type: 'tool_use', id: 'toolu_mcp_call_wake', name: FIXTURE_TOOL_NAME, input: {} },
      ],
    };
    const done = request({ deferred: DEFERRED }, PING_USE, pingResult('pong'), again, wakeUse);
    expect(nextModelCall(done, FIXTURE_TOOL_NAME, scope)).toBeUndefined();
  });

  test('a tool already in the tools array is called with the scoped id', () => {
    const direct = request({ deferred: OTHERS, tools: [...BUILT_IN, FIXTURE_TOOL_NAME] }, again);
    expect(nextModelCall(direct, FIXTURE_TOOL_NAME, scope)).toMatchObject({
      id: 'toolu_mcp_call_wake',
      name: FIXTURE_TOOL_NAME,
    });
  });
});

function scriptUse(id: string, script: string) {
  return {
    role: 'assistant',
    content: [{ type: 'tool_use', id, name: 'Script', input: { script } }],
  };
}

describe('the fixture on the Script-only surface', () => {
  const path = 'tools.mcp.ovrdroid_fixture.ping';
  const search = `text(await tools.ToolSearch({query:"select:${path}"}));`;
  const ping = `text(await ${path}({}));`;
  const catalog = { tools: ['Script', 'Task'], deferred: [path] };
  const withoutPath = { ...catalog, deferred: OTHERS };

  test('loads the listed path inside Script before calling it in a later Script', () => {
    const first = request(catalog);
    expect(offerOf(first, FIXTURE_TOOL_NAME)).toBe('script');
    expect(nextModelCall(first, FIXTURE_TOOL_NAME)).toMatchObject({
      name: 'Script',
      input: { script: search },
    });
    const searched = request(withoutPath, scriptUse('toolu_a', search), SEARCH_RESULT);
    expect(nextModelCall(searched, FIXTURE_TOOL_NAME)).toMatchObject({
      name: 'Script',
      input: { script: ping },
    });
  });

  test('only the exact fixture path counts as an offer', () => {
    expect(offerOf(request(withoutPath), FIXTURE_TOOL_NAME)).toBeUndefined();
    expect(
      offerOf(request({ ...catalog, deferred: [`${path}_other`] }), FIXTURE_TOOL_NAME),
    ).toBeUndefined();
  });

  test('only the fixture Script earns a pong, using the request’s actual tool id', () => {
    const first = request(catalog);
    const replied = request(catalog, scriptUse('toolu_b', ping), pingResult('pong'));
    expect(nextModelCall(replied, FIXTURE_TOOL_NAME)).toBeUndefined();
    expect(readToolTurn([first, replied], FIXTURE_TOOL_NAME)).toEqual({
      requests: 2,
      offered: 'script',
      ponged: true,
    });
    const unrelated = request(catalog, scriptUse('toolu_b', 'text("pong");'), pingResult('pong'));
    expect(readToolTurn([first, unrelated], FIXTURE_TOOL_NAME).ponged).toBe(false);
  });

  test('a previous Script pong does not prove a wake', () => {
    const scope = { marker: 'AGAIN', tag: 'wake' };
    const again = { role: 'user', content: [{ type: 'text', text: 'AGAIN please' }] };
    const after = request(catalog, scriptUse('toolu_b', ping), pingResult('pong'), again);
    expect(nextModelCall(after, FIXTURE_TOOL_NAME, scope)?.id).toBe('toolu_mcp_search_wake');
    expect(readToolTurn([after], FIXTURE_TOOL_NAME, scope).ponged).toBe(false);
    const woken = request(catalog, again, scriptUse('toolu_b', ping), pingResult('pong'));
    expect(readToolTurn([after, woken], FIXTURE_TOOL_NAME, scope).ponged).toBe(true);
  });
});

function exchange(
  heardAt: number,
  body: unknown,
  call?: { id: string; name: string; input: Record<string, string> },
): Exchange {
  return { heardAt, repliedAt: heardAt + 2, body, call };
}

const PING_CALL = { id: 'toolu_b', name: FIXTURE_TOOL_NAME, input: {} };
const SEARCH_CALL = { id: 'toolu_a', name: 'ToolSearch', input: { query: 'x' } };

function answered(at: number) {
  return { event: 'answered' as const, pid: 7, at };
}

describe('readCallSpans times one call from the fixture timeline', () => {
  const exchanges = [
    exchange(1000, FIRST, SEARCH_CALL),
    exchange(1100, SEARCHED, PING_CALL),
    exchange(1700, CALLED),
  ];

  test("from the stub's reply with the call to the server's answer, and from there to the result reaching the stub", () => {
    expect(readCallSpans(exchanges, [answered(1180)])).toEqual({
      path: 'tool',
      toAnswerMs: 78,
      toResultMs: 520,
    });
  });

  test('an answer from before the call or after the result belongs to another call', () => {
    expect(readCallSpans(exchanges, [answered(900), answered(1800)])).toBeUndefined();
  });

  test('a call whose result never came back is not timed', () => {
    expect(readCallSpans(exchanges.slice(0, 2), [answered(1180)])).toBeUndefined();
  });

  test('the Script path is named as such', () => {
    const ping = 'text(await tools.mcp.ovrdroid_fixture.ping({}));';
    const catalog = { tools: ['Script'], deferred: ['tools.mcp.ovrdroid_fixture.ping'] };
    const replied = request(catalog, scriptUse('toolu_b', ping), pingResult('pong'));
    const viaScript = [
      exchange(1100, request(catalog), { id: 'toolu_b', name: 'Script', input: { script: ping } }),
      exchange(1300, replied),
    ];
    expect(readCallSpans(viaScript, [answered(1150)])?.path).toBe('script');
  });

  test('says the spans in words', () => {
    expect(describeSpans({ path: 'script', toAnswerMs: 82, toResultMs: 571 })).toBe(
      "ping called inside a Script: the server answered 82ms after the model's call, and the model got the result 571ms after that",
    );
  });
});
