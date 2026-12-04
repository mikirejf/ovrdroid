import { InvalidArgumentError } from 'commander';

export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function reportFailure(message: string): void {
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
}

export function hasErrorCode(error: unknown, code: string): boolean {
  return error instanceof Error && 'code' in error && error.code === code;
}

let stdoutFailed = false;

export function muteBrokenStdout(): void {
  process.stdout.on('error', (error: unknown) => {
    if (stdoutFailed) {
      return;
    }
    stdoutFailed = true;
    if (!hasErrorCode(error, 'EPIPE')) {
      reportFailure(messageOf(error));
    }
  });
}

export function say(message: string): void {
  process.stdout.write(`${message}\n`);
}

export const MS_PER_SECOND = 1000;
export const MS_PER_DAY = 86_400_000;
export const NS_PER_SECOND = 1_000_000_000;
export const KIB = 1024;

export function seconds(ms: number): string {
  return `${(ms / MS_PER_SECOND).toFixed(2)}s`;
}

export function kilobytes(bytes: number): string {
  return bytes >= KIB ? `${(bytes / KIB).toFixed(1)} KB` : `${bytes} bytes`;
}

export function mebibytes(kib: number): number {
  return kib / KIB;
}

export function megabytes(kib: number): string {
  return `${mebibytes(kib).toFixed(1)} MB`;
}

const ISO_DATE_CHARS = 10;

export function whole(value: number): string {
  return value.toLocaleString('en-US');
}

export function isoDate(stamp: string | number): string {
  const text = typeof stamp === 'string' ? stamp : new Date(stamp).toISOString();
  return text.slice(0, ISO_DATE_CHARS);
}

export interface RunOptions {
  runs: number;
}

export function count(raw: string): number {
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 1) {
    throw new InvalidArgumentError('expected a whole number of at least 1');
  }
  return Math.floor(parsed);
}

export function countOrZero(raw: string): number {
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new InvalidArgumentError('expected a whole number of at least 0');
  }
  return Math.floor(parsed);
}

export function choice<T extends string>(allowed: readonly T[]) {
  return (raw: string): T => {
    const found = allowed.find((value) => value === raw);
    if (found === undefined) {
      throw new InvalidArgumentError(`expected one of: ${allowed.join(', ')}`);
    }
    return found;
  };
}

export function guard<T extends unknown[]>(action: (...args: T) => void | Promise<void>) {
  return async (...args: T): Promise<void> => {
    try {
      await action(...args);
    } catch (error) {
      reportFailure(messageOf(error));
    }
  };
}
