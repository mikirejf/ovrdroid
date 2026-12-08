import type { Usage } from '../anthropic.ts';

interface Counts {
  input?: number;
  read?: number;
  write?: number;
  write5m?: number;
  write1h?: number;
}

export function usage(counts: Counts): Usage {
  return {
    inputTokens: counts.input ?? 2,
    cacheRead: counts.read ?? 0,
    cacheWrite: counts.write ?? 0,
    write5m: counts.write5m ?? 0,
    write1h: counts.write1h ?? 0,
    outputTokens: 4,
  };
}
