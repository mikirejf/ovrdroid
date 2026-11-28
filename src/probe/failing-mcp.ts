import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import type { McpConfig } from '../doctor/checks.ts';

export const FAILING_MCP_NAME = 'ovrdroid-failing';

export const FAILING_MCP_SETTINGS = { blockOnStartupLoad: true };

const MISSING_COMMAND = '/nonexistent/ovrdroid-failing-mcp';

export function failingMcpConfig(): McpConfig {
  return { mcpServers: { [FAILING_MCP_NAME]: { command: MISSING_COMMAND, args: [] } } };
}

export function writeFailingMcp(cwd: string): void {
  const folder = path.join(cwd, '.factory');
  mkdirSync(folder, { recursive: true });
  writeFileSync(path.join(folder, 'mcp.json'), JSON.stringify(failingMcpConfig(), null, 2));
}
