// SPDX-License-Identifier: Apache-2.0
import type { Severity } from '../contracts/index.ts';

export const SEVERITY_LABELS: Record<Severity, string> = {
  error: 'Error',
  warning: 'Warning',
  info: 'Info',
};

/** Shown when there are no errors. It must not promise more than the checks can know. */
export const NO_PROBLEMS = 'No problems found by these checks';
export const SCOPE =
  'These checks cover only screenshots. App previews (videos) are not checked yet. Apple may still refuse something that is not covered here.';

/** For example "1 file" or "2 files". */
export function formatCount(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

/** For example "2 errors", "1 warning" and "0 info". */
export function formatSeverityCount(severity: Severity, count: number): string {
  return severity === 'info' ? `${count} info` : formatCount(count, severity);
}

/** For example "2 errors, 1 warning, 0 info". */
export function formatCounts(counts: Record<Severity, number>): string {
  return (['error', 'warning', 'info'] as const)
    .map((severity) => formatSeverityCount(severity, counts[severity]))
    .join(', ');
}

/** For example "December 31, 2026" for 2026-12-31. */
export function formatLongDate(date: string): string {
  return new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(date));
}
