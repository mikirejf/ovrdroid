import { spyOn } from 'bun:test';

import type { Measure } from '../regressions.ts';
import { failOnRegressions } from '../regressions.ts';

export interface Verdict {
  failed: boolean;
  reports: string[];
  regressions: string[];
}

const REGRESSION = 'REGRESSION ';

function regressionLabel(report: string): string {
  return report.slice(REGRESSION.length, report.indexOf(': '));
}

export function verdictOf(measures: readonly Measure[]): Verdict {
  const previous = process.exitCode;
  const reports: string[] = [];
  const write = spyOn(process.stderr, 'write').mockImplementation((chunk: string | Uint8Array) => {
    reports.push(String(chunk).trimEnd());
    return true;
  });
  process.exitCode = 0;
  try {
    failOnRegressions(measures);
    return {
      failed: process.exitCode === 1,
      reports,
      regressions: reports
        .filter((report) => report.startsWith(REGRESSION))
        .map((report) => regressionLabel(report)),
    };
  } finally {
    write.mockRestore();
    process.exitCode = previous ?? 0;
  }
}
