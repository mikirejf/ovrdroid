import { describe, expect, test } from 'bun:test';

import { DROID_TOOLS_METHOD, MCP_ENTRY_PARSER } from '../subagent-launch-patches.ts';
import { payloadFunction } from './payload.test-support.ts';

interface Tool {
  id: string;
  llmId?: string;
  isMcpTool?: boolean;
  toolkit?: string;
  mcpIdentity?: { serverName: string; toolName: string };
  deferred?: boolean;
}

interface McpRef {
  serverName: string;
  toolName?: string;
}

interface Normalized {
  resolved: string[];
  errors: string[];
  warnings?: string[];
}

type Tools = string[] | string | undefined;

interface Droid {
  metadata: { name: string; tools: Tools; mcpServers?: string[] };
}

interface DroidTools {
  $ODdroidTools: (droid: Droid, model: string) => Normalized;
}

const BUILT_IN = ['Read', 'Grep', 'Execute', 'ToolSearch', 'TodoWrite', 'Edit'];
const HIDDEN = 'TodoWrite';

function builtIn(llmId: string): Tool {
  return { id: `${llmId.toLowerCase()}-cli`, llmId };
}

function mcpTool(serverName: string, toolName: string): Tool {
  return {
    id: `${serverName}___${toolName}`,
    isMcpTool: true,
    toolkit: `mcp:${serverName}`,
    mcpIdentity: { serverName, toolName },
    deferred: true,
  };
}

const CHROME = ['click', 'navigate_page'].map((name) => mcpTool('chrome-devtools', name));
const REGISTRY: Tool[] = [...BUILT_IN.map((llmId) => builtIn(llmId)), ...CHROME];

const STOCK_SERVER_MATCH =
  'function Dj(e){return e.toLowerCase()}' +
  'function _5e(e,t){let n=t.trim();return e.has(n)?(o)=>o===n:(o)=>Dj(o)===Dj(n)}' +
  'function g5e(e,t,{foldCase:n=!1}={}){let o=new Set(e.flatMap((c)=>c.mcpIdentity?.serverName??[])),s=new Set;' +
  'for(let c of t){let u=_5e(n?new Set:o,c.serverName);' +
  'for(let l of e){let d=l.mcpIdentity;if(d&&u(d.serverName)&&(c.toolName===void 0||d.toolName===c.toolName))s.add(l)}}' +
  'return e.filter((c)=>s.has(c))}';

const STOCK_MCP_ENTRY_PARSER =
  'function LR(e){let[t,...n]=e.trim().slice(k7e.length).split("/"),o=n[0];if(!t||n.length>1||o==="")return;' +
  'try{let s=decodeURIComponent(t);if(!s.trim()||!s.isWellFormed())return;if(o===void 0)return{serverName:s};' +
  'let c=decodeURIComponent(o);return c&&c.isWellFormed()?{serverName:s,toolName:c}:void 0}catch{return}}';

const serverMatch = payloadFunction<[], (tools: Tool[], refs: McpRef[]) => Tool[]>(
  [],
  `${STOCK_SERVER_MATCH}return g5e`,
)();

function idOf(tool: Tool): string {
  if (tool.mcpIdentity !== undefined) {
    return `mcp:${encodeURIComponent(tool.mcpIdentity.serverName)}/${encodeURIComponent(tool.mcpIdentity.toolName)}`;
  }
  return tool.llmId ?? tool.id;
}

function normalizerFor(registry: readonly Tool[]): (list: string[]) => Normalized {
  const known = new Map(
    registry.flatMap((tool) => [
      [tool.llmId ?? tool.id, idOf(tool)],
      [idOf(tool), idOf(tool)],
    ]),
  );
  return (list) => {
    const invalid = list.filter((name) => !known.has(name));
    const valid = list.filter((name) => known.has(name));
    return {
      resolved: [...new Set([...valid.map((name) => known.get(name)), HIDDEN])].filter(
        (name): name is string => name !== undefined,
      ),
      errors:
        invalid.length > 0
          ? [
              `Invalid tools: ${invalid.join(', ')}. Available tools: ${[...known.keys()].join(', ')}`,
            ]
          : [],
    };
  };
}

const build = payloadFunction<
  [
    () => { getAllTools: () => Tool[] },
    typeof serverMatch,
    (servers: string[]) => string[],
    (list: string[]) => Normalized,
    typeof idOf,
  ],
  DroidTools
>(
  ['Ye', 'J4', 'rn', '$ODnormalize', 'mt'],
  `return class{${DROID_TOOLS_METHOD}` +
    'static expandTools($ODo){return{resolved:["stock:"+String($ODo.tools)],errors:[]}}' +
    'static normalizeTools($ODl){return $ODnormalize($ODl)}}',
);

function toolsFor(
  registry: readonly Tool[] = REGISTRY,
  normalize = normalizerFor(registry),
): DroidTools {
  const all = [...registry];
  return build(
    () => ({ getAllTools: () => all }),
    serverMatch,
    (servers) =>
      serverMatch(
        all,
        servers.map((serverName) => ({ serverName })),
      ).map((tool) => idOf(tool)),
    normalize,
    idOf,
  );
}

function droid(tools: Tools, mcpServers?: string[]): Droid {
  return {
    metadata:
      mcpServers === undefined ? { name: 'probe', tools } : { name: 'probe', tools, mcpServers },
  };
}

function resolve(tools: Tools, mcpServers?: string[], registry?: readonly Tool[]): string[] {
  return toolsFor(registry).$ODdroidTools(droid(tools, mcpServers), 'inherit').resolved;
}

function missingFrom(tools: readonly string[], wanted: readonly string[]): string[] {
  return wanted.filter((id) => !tools.includes(id));
}

const CHROME_IDS = CHROME.map((tool) => idOf(tool));

describe('a tools list gains the MCP tools the droid names', () => {
  test('mcpServers adds every tool of that server on top of the list', () => {
    expect(resolve(['Read', 'ToolSearch'], ['chrome-devtools']).toSorted()).toEqual(
      ['Read', 'ToolSearch', HIDDEN, ...CHROME_IDS].toSorted(),
    );
  });

  test('an MCP:<server>/<tool> entry adds that one tool', () => {
    const tools = resolve(['Read', 'MCP:chrome-devtools/click'], []);
    expect(tools).toContain('mcp:chrome-devtools/click');
    expect(tools).not.toContain('mcp:chrome-devtools/navigate_page');
  });

  test('server and tool names use stock percent-encoded canonical IDs', () => {
    const tool = mcpTool('my/server', 'tool x');
    expect(resolve(['MCP:my%2Fserver/tool%20x'], [], [tool])).toContain('mcp:my%2Fserver/tool%20x');
  });

  test('an exact-case server entry selects only that server, not its case-folded neighbour', () => {
    const registry = [...REGISTRY, mcpTool('Chrome-DevTools', 'other')];
    expect(resolve(['MCP:chrome-devtools'], [], registry)).not.toContain(
      'mcp:Chrome-DevTools/other',
    );
  });
});

test('the MCP additions preserve stock normalization errors and warnings for the launch', () => {
  const selection = toolsFor(REGISTRY, () => ({
    resolved: ['Read'],
    errors: ['Tool Task cannot be enabled.'],
    warnings: ['A saved tool was deprecated.'],
  })).$ODdroidTools(droid(['Read'], ['chrome-devtools']), 'inherit');
  expect(selection.errors).toEqual(['Tool Task cannot be enabled.']);
  expect(selection.warnings).toEqual(['A saved tool was deprecated.']);
  expect(missingFrom(selection.resolved, ['Read', 'ToolSearch', ...CHROME_IDS])).toEqual([]);
});

describe('ToolSearch follows the deferred tools', () => {
  test('a deferred MCP tool brings ToolSearch even when the list leaves it out', () => {
    expect(resolve(['Read'], ['chrome-devtools'])).toContain('ToolSearch');
  });
});

describe('a tools list with no mcpServers field keeps every MCP tool', () => {
  test('every MCP tool and ToolSearch join the list', () => {
    expect(resolve(['Read', 'ToolSearch']).toSorted()).toEqual(
      ['Read', 'ToolSearch', HIDDEN, ...CHROME_IDS].toSorted(),
    );
  });

  test('an empty mcpServers list keeps every MCP tool out', () => {
    expect(resolve(['Read', 'ToolSearch'], []).toSorted()).toEqual(
      ['Read', 'ToolSearch', HIDDEN].toSorted(),
    );
  });
});

describe('a server that is not there is skipped quietly', () => {
  test.each([
    ['mcpServers', ['Read'], ['no-such-server']],
    ['an MCP:<server> entry', ['Read', 'MCP:no-such-server'], []],
    ['an MCP:<server>/<tool> entry', ['Read', 'MCP:no-such-server/click'], []],
    ['an <server>___<tool> name', ['Read', 'no-such-server___click'], []],
  ] as const)('via %s', (_label, tools, servers) => {
    expect(resolve([...tools], [...servers])).toEqual(['Read', HIDDEN]);
  });
});

describe('a droid without a tools list keeps the stock expansion', () => {
  test.each([
    ['no tools field', undefined],
    ['the read-only category', 'read-only'],
  ] as const)('%s', (_label, tools) => {
    expect(resolve(tools, ['chrome-devtools'])).toEqual([`stock:${String(tools)}`]);
  });
});

type Parser = (entry: string) => McpRef | undefined;

const stockParser = payloadFunction<[], Parser>(
  [],
  `let k7e="mcp:";return ${STOCK_MCP_ENTRY_PARSER.replace('function LR', 'function')}`,
)();
const copiedParser = payloadFunction<[], Parser>([], `return ${MCP_ENTRY_PARSER}`)();

function outcome(parse: Parser, entry: string): McpRef | string | undefined {
  try {
    return parse(entry);
  } catch (error) {
    return error instanceof Error ? error.name : 'thrown';
  }
}

describe('the payload reads MCP: entries exactly as stock lr does', () => {
  test.each([
    'MCP:chrome-devtools',
    ' mcp:chrome-devtools/click ',
    'MCP:',
    'MCP:/click',
    'MCP:a/b/c',
    'MCP:a/',
    'MCP:%20',
    'MCP:my%2Fserver/tool%20x',
    'MCP:%E0%A4%A',
  ])('%s', (entry) => {
    expect(outcome(copiedParser, entry)).toEqual(outcome(stockParser, entry));
  });
});
