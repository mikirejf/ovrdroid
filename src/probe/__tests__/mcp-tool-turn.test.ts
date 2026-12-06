import { describe, expect, test } from 'bun:test';

import { FIXTURE_TOOL_NAME } from '../mcp-fixture.ts';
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
describe('offerOf says how the model can reach the tool', () => {
  test('a name in the tools array is offered as a tool', () => {
    expect(offerOf(SEARCHED, FIXTURE_TOOL_NAME)).toBe('tool');
  });

  test('a body that lists other tools only offers nothing', () => {
    expect(offerOf(WITHOUT_TOOL, FIXTURE_TOOL_NAME)).toBeUndefined();
  });
});

describe('nextModelCall calls the tool the way the request makes it callable', () => {
  test('a deferred tool is first loaded with ToolSearch select:<exact name>', () => {
    expect(nextModelCall(FIRST, FIXTURE_TOOL_NAME)).toMatchObject({
      name: 'ToolSearch',
      input: { query: `select:${FIXTURE_TOOL_NAME}` },
    });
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
});
