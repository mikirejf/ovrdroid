import { fieldsOfJson, numberAt, worded } from './fields.ts';

export interface CompactionRecord {
  sessionId: string;
  subagent: boolean;
  timestamp: string;
  text: string;
}

export interface CompactRow {
  at: number;
  sessionId: string;
  model: string;
  path: string;
  head: string;
}

const COMPACTION_MARKER = '"compaction_state"';
const COMPACT_MARKER = '"compact"';
const STORED_KIND = 'llm_summary';
export function parseCompactRow(line: string): CompactRow | undefined {
  if (!line.includes(COMPACT_MARKER)) {
    return undefined;
  }
  const fields = fieldsOfJson(line);
  const at = numberAt(fields, 't');
  const sessionId = worded(fields, 's');
  const model = worded(fields, 'm');
  const path = worded(fields, 'compact');
  if (at === undefined || sessionId === '' || model === '' || path === '') {
    return undefined;
  }
  return { at, sessionId, model, path, head: worded(fields, 'head') };
}

function compactionOf(
  line: string,
  owner: Pick<CompactionRecord, 'sessionId' | 'subagent'>,
  since: number,
): CompactionRecord | undefined {
  const fields = fieldsOfJson(line);
  const timestamp = worded(fields, 'timestamp');
  const at = Date.parse(timestamp);
  if (
    worded(fields, 'type') !== 'compaction_state' ||
    worded(fields, 'summaryKind') !== STORED_KIND ||
    Number.isNaN(at) ||
    at < since
  ) {
    return undefined;
  }
  return { ...owner, timestamp, text: worded(fields, 'summaryText') };
}

export function compactionsOf(
  sessionId: string,
  text: string,
  since = Number.NEGATIVE_INFINITY,
): CompactionRecord[] {
  if (!text.includes(COMPACTION_MARKER)) {
    return [];
  }
  const lines = text.split('\n');
  const header = fieldsOfJson(lines[0] ?? '');
  const owner = { sessionId, subagent: worded(header, 'callingSessionId') !== '' };
  return lines
    .filter((line) => line.includes(COMPACTION_MARKER))
    .map((line) => compactionOf(line, owner, since))
    .filter((record) => record !== undefined);
}
