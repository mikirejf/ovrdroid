import type { Session } from './session-mention-picker.test-support.ts';

export function session(id: string, title: string, minutesAgo: number): Session {
  return {
    id,
    title,
    messageCount: 4,
    modifiedTime: new Date(Date.UTC(2026, 0, 1) - minutesAgo * 60_000),
    cwd: '/work',
  };
}

interface MessageExtra {
  visibility?: string;
  pad?: string;
}

export function userLine(text: string, extra: MessageExtra = {}): string {
  return JSON.stringify({
    type: 'message',
    id: 'm1',
    message: { role: 'user', content: [{ type: 'text', text }], ...extra },
  });
}

const START = JSON.stringify({ type: 'session_start', id: 's', title: 'T' });
const HOOK = JSON.stringify({
  type: 'message',
  id: 'h1',
  message: { role: 'user', content: [], visibility: 'user_only', hookEventName: 'SessionStart' },
});
export function contextLine(text: string, id = 'context-m1'): string {
  return JSON.stringify({
    type: 'message',
    id,
    message: { role: 'user', content: [{ type: 'text', text }], visibility: 'llm_only' },
  });
}

export function transcriptWith(context: string, ...lines: string[]): string {
  return `${[START, HOOK, context, ...lines].join('\n')}\n`;
}

export function transcript(...lines: string[]): string {
  return transcriptWith(contextLine('tool list\n</system-reminder>'), ...lines);
}
