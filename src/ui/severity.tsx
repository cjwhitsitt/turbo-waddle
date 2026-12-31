// SPDX-License-Identifier: Apache-2.0
import type { Severity } from '../contracts/index.ts';
import { formatSeverityCount } from './text.ts';

/** A different outline for each, so that they differ without color. */
const SHAPES: Record<Severity, string> = {
  error: 'M5.1 1h5.8L15 5.1v5.8L10.9 15H5.1L1 10.9V5.1z M5.5 5.5l5 5 M10.5 5.5l-5 5',
  warning: 'M8 1.5L15 14.5H1z M8 6v4 M8 12v.5',
  info: 'M8 1a7 7 0 1 0 0 14A7 7 0 1 0 8 1z M8 7v4.5 M8 4.25v.5',
};

/** Always beside a text that says the same. */
export function SeverityIcon({ severity }: { severity: Severity }) {
  return (
    <svg class="severity-icon" viewBox="0 0 16 16" aria-hidden="true">
      <path d={SHAPES[severity]} />
    </svg>
  );
}

interface CountsProps {
  counts: Record<Severity, number>;
  /** Leaves out what there is none of. */
  hideZero?: boolean;
}

export function Counts({ counts, hideZero = false }: CountsProps) {
  const shown = (['error', 'warning', 'info'] as const).filter((severity) => !hideZero || counts[severity] > 0);
  if (shown.length === 0) return null;
  return (
    <ul class="counts">
      {shown.map((severity) => (
        <li key={severity} class={counts[severity] > 0 ? `severity ${severity}` : 'muted'}>
          <SeverityIcon severity={severity} /> {formatSeverityCount(severity, counts[severity])}
        </li>
      ))}
    </ul>
  );
}
