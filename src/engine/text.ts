// SPDX-License-Identifier: Apache-2.0
import type { Size } from '../contracts/index.ts';

/** For example 1200×1600. */
export function formatSize(size: Size): string {
  return `${size.width}×${size.height}`;
}

/** For example "a, b or c". */
export function formatList(words: string[], conjunction: 'and' | 'or'): string {
  const last = words.at(-1) ?? '';
  return words.length < 2 ? last : `${words.slice(0, -1).join(', ')} ${conjunction} ${last}`;
}

/** For example "1 file" or "2 files". */
export function formatCount(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}
