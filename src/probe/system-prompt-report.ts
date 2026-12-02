import { createHash } from 'node:crypto';
import path from 'node:path';

import type { JsonObject } from './bodies.ts';
import { isList, isRecord } from './bodies.ts';

const COMMUNICATION_HEADING = '# Communication';
const NEXT_HEADING = '\n# ';
const OUTPUT_STYLE_HEADING = /^# Output style: .*$/mu;

export interface PromptReading {
  communication: string;
  outputStyle: string | undefined;
  phrases: readonly { phrase: string; present: boolean }[];
}

export function outputStyleId(factoryDir: string, file: string): string {
  const root = createHash('sha256').update(factoryDir).digest('hex');
  return `file:${root}/${encodeURIComponent(path.basename(file, path.extname(file)))}`;
}

export function systemTexts(body: JsonObject): string[] {
  const { system } = body;
  if (typeof system === 'string') {
    return [system];
  }
  if (!isList(system)) {
    return [];
  }
  return system.flatMap((block) =>
    isRecord(block) && typeof block['text'] === 'string' ? [block['text']] : [],
  );
}

export function promptRequest(requests: readonly JsonObject[]): JsonObject | undefined {
  return requests.find((body) =>
    systemTexts(body).some((text) => text.includes(COMMUNICATION_HEADING)),
  );
}

function communicationIn(text: string): string | undefined {
  const start = text.indexOf(COMMUNICATION_HEADING);
  if (start === -1) {
    return undefined;
  }
  const section = text.slice(start);
  const end = section.indexOf(NEXT_HEADING, COMMUNICATION_HEADING.length);
  return (end === -1 ? section : section.slice(0, end)).trimEnd();
}

export function readPrompt(body: JsonObject, phrases: readonly string[]): PromptReading {
  const texts = systemTexts(body);
  const communication = texts
    .map((text) => communicationIn(text))
    .find((found) => found !== undefined);
  if (communication === undefined) {
    throw new Error('the request carries no Communication section in its system prompt');
  }
  return {
    communication,
    outputStyle: texts
      .map((text) => OUTPUT_STYLE_HEADING.exec(text)?.[0])
      .find((found) => found !== undefined),
    phrases: phrases.map((phrase) => ({
      phrase,
      present: texts.some((text) => text.includes(phrase)),
    })),
  };
}

export function describePrompt(reading: PromptReading): string {
  const lines = reading.phrases.map(
    ({ phrase, present }) =>
      `system prompt ${present ? 'contains' : 'does not contain'}: ${phrase}`,
  );
  const style =
    reading.outputStyle === undefined
      ? 'system prompt carries no output style block'
      : `system prompt carries the output style block: ${reading.outputStyle}`;
  return [reading.communication, '', style, ...lines].join('\n');
}
