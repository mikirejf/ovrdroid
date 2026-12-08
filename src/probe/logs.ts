import type { Fields } from './fields.ts';
import { counted, fieldsOf, isObject, worded } from './fields.ts';

const USAGE_MARK = 'INFO: [Agent] Streaming result | Context: ';
const BUST_MARK =
  'WARN: [Prompt-Caching] Outgoing request is not append-only; prompt cache may be broken | Context: ';

const NOT_FOUND = -1;

export const LIVE_LOG = 'droid-log-single.log';

export interface UsageLine {
  kind: 'usage';
  at: string;
  sessionId: string;
  modelId: string;
  subagent: boolean;
  reason: string;
  inputTokens: number;
  cacheReadInputTokens: number;
  cachedTokensWritten: number;
}

export interface BustLine {
  kind: 'bust';
  at: string;
  sessionId: string;
  modelId: string;
  reason: string;
  firstMismatchIndex: number;
  mismatchRegion: string;
  mismatchKind: string;
}

export interface LogRecords {
  usage: UsageLine[];
  busts: BustLine[];
}

function stamp(line: string): string {
  const end = line.indexOf(']');
  return line.startsWith('[') && end > 0 ? line.slice(1, end) : '';
}

function contextAfter(line: string, mark: string): Fields | undefined {
  const at = line.indexOf(mark);
  if (at === NOT_FOUND) {
    return undefined;
  }
  try {
    const parsed: unknown = JSON.parse(line.slice(at + mark.length));
    return isObject(parsed) ? fieldsOf(parsed) : undefined;
  } catch {
    return undefined;
  }
}

function usageOf(line: string, context: Fields): UsageLine {
  const tags = fieldsOf(context.get('tags'));
  return {
    kind: 'usage',
    at: stamp(line),
    sessionId: worded(tags, 'sessionId'),
    modelId: worded(tags, 'modelId'),
    subagent: worded(tags, 'callingSessionIdPresent') === 'true',
    reason: worded(context, 'reason'),
    inputTokens: counted(context, 'inputTokens'),
    cacheReadInputTokens: counted(context, 'cacheReadInputTokens'),
    cachedTokensWritten: counted(context, 'cachedTokensWritten'),
  };
}

function bustOf(line: string, context: Fields): BustLine {
  const value = fieldsOf(context.get('value'));
  return {
    kind: 'bust',
    at: stamp(line),
    sessionId: worded(context, 'sessionId'),
    modelId: worded(context, 'modelId'),
    reason: worded(value, 'reason'),
    firstMismatchIndex: counted(value, 'firstMismatchIndex'),
    mismatchRegion: worded(value, 'mismatchRegion'),
    mismatchKind: worded(value, 'mismatchKind'),
  };
}

export function parseLogLine(line: string): UsageLine | BustLine | undefined {
  const usage = contextAfter(line, USAGE_MARK);
  if (usage !== undefined) {
    return usageOf(line, usage);
  }
  const bust = contextAfter(line, BUST_MARK);
  return bust === undefined ? undefined : bustOf(line, bust);
}

export function parseLog(body: string): LogRecords {
  const records: LogRecords = { usage: [], busts: [] };
  for (const line of body.split('\n')) {
    const record = parseLogLine(line);
    if (record?.kind === 'usage') {
      records.usage.push(record);
    } else if (record?.kind === 'bust') {
      records.busts.push(record);
    }
  }
  return records;
}
