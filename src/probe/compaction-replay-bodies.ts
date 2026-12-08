import { NO_MENTION_LINE, SUMMARIZE_LINE } from '../patch/compaction-patches.ts';
import { isList, isRecord } from './bodies.ts';
import type { Json, JsonObject } from './bodies.ts';
import { fieldsOf, worded } from './fields.ts';

export type CompactionKind = 'reuse' | 'stock';
export type BodyFormat = 'messages' | 'responses';

interface Layout {
  list: string;
  text: string;
}

const LAYOUTS: Record<BodyFormat, Layout> = {
  messages: { list: 'messages', text: 'text' },
  responses: { list: 'input', text: 'input_text' },
};

export const STOCK_SYSTEM_MARK = 'You excel at creating and maintaining summaries';
export const ADAPTIVE_SYSTEM_MARK =
  'Summarize this conversation or agent trajectory so the assistant can continue effectively after compaction.';

const STOCK_SYSTEM_MARKS = [STOCK_SYSTEM_MARK, ADAPTIVE_SYSTEM_MARK];
const ASK_LINES = [SUMMARIZE_LINE, NO_MENTION_LINE];
function asList(value: Json | undefined): readonly Json[] {
  return isList(value) ? value : [];
}

export function bodyFormat(body: JsonObject): BodyFormat | undefined {
  if (Array.isArray(body['input'])) {
    return 'responses';
  }
  return Array.isArray(body['messages']) ? 'messages' : undefined;
}

function layoutOf(body: JsonObject): Layout {
  return LAYOUTS[bodyFormat(body) ?? 'messages'];
}

function lastMessage(body: JsonObject): JsonObject | undefined {
  const last = asList(body[layoutOf(body).list]).at(-1);
  return isRecord(last) ? last : undefined;
}

function lastTextIndex(body: JsonObject, message: JsonObject): number {
  const { text } = layoutOf(body);
  return asList(message['content']).findLastIndex(
    (block) => worded(fieldsOf(block), 'type') === text,
  );
}

function lastText(body: JsonObject): string | undefined {
  const message = lastMessage(body);
  if (message?.['role'] !== 'user') {
    return undefined;
  }
  const { content } = message;
  if (typeof content === 'string') {
    return content;
  }
  const at = lastTextIndex(body, message);
  return at === -1 ? undefined : worded(fieldsOf(asList(content)[at]), 'text');
}

function asksForReuse(body: JsonObject): boolean {
  const text = lastText(body);
  return text !== undefined && ASK_LINES.some((line) => text.includes(`\n\n${line}`));
}

export function compactionKind(body: JsonObject): CompactionKind | undefined {
  if (asksForReuse(body)) {
    return 'reuse';
  }
  if (bodyFormat(body) === 'responses') {
    return undefined;
  }
  const system = JSON.stringify(body['system'] ?? null);
  return STOCK_SYSTEM_MARKS.some((mark) => system.includes(mark)) ? 'stock' : undefined;
}
