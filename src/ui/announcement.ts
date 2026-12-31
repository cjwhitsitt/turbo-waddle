// SPDX-License-Identifier: Apache-2.0
import type { AppState } from './state.ts';
import { formatCount, formatCounts, NO_PROBLEMS } from './text.ts';
import type { View } from './view.ts';

/** What the user still has to do before there can be results. */
export function missingInput({ platforms, entries }: AppState): string[] {
  return [
    ...(platforms.length === 0 ? ['Select at least one platform.'] : []),
    ...(entries.length === 0 ? ['Add screenshots.'] : []),
  ];
}

/**
 * What a screen reader says when it changes. It stays the same while files are being checked,
 * because hearing every step would be tiring.
 */
export function announcement(state: AppState, view: View): string {
  if (state.checker === 'stopped') {
    return `Checking stopped. ${formatCount(view.notChecked.length, 'file')} not checked.`;
  }
  switch (view.phase) {
    case 'done': {
      const verdict = view.counts.error === 0 ? ` ${NO_PROBLEMS}.` : '';
      return `Checked ${formatCount(view.total, 'file')}.${verdict} ${formatCounts(view.counts)}.`;
    }
    case 'checking':
      return `Checking ${formatCount(view.total, 'file')}.`;
    default: {
      const added = view.total > 0 ? [`${formatCount(view.total, 'file')} added.`] : [];
      return [...added, ...missingInput(state)].join(' ');
    }
  }
}
