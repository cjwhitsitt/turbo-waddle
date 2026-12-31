// SPDX-License-Identifier: Apache-2.0
import type { DisplayGroup, MediaItem, Platform, RulesData, Size } from '../contracts/index.ts';

/**
 * Every group on the platforms that accepts this item's size and kind, in rules order. Empty if
 * the probe failed, and for videos, because app previews are not checked yet.
 */
export function matchingGroups(item: MediaItem, platforms: Platform[], rules: RulesData): DisplayGroup[] {
  if (!item.probe.ok || item.probe.facts.kind !== 'image') return [];
  const { width, height } = item.probe.facts.size;
  return rules.groups.filter(
    (group) =>
      platforms.includes(group.platform) && group.screenshotSizes.includes(`${width}x${height}`),
  );
}

/**
 * The groups an item can stand for: only the one the user chose, or every match until then. A
 * choice that doesn't fit the selected platforms or the size is ignored.
 */
export function possibleGroups(item: MediaItem, platforms: Platform[], rules: RulesData): DisplayGroup[] {
  const matches = matchingGroups(item, platforms, rules);
  const chosen = matches.find((group) => group.id === item.groupOverride);
  return chosen ? [chosen] : matches;
}

/** The group an item is shown and counted under, or null. */
export function assignedGroup(
  item: MediaItem,
  platforms: Platform[],
  rules: RulesData,
): DisplayGroup | null {
  return possibleGroups(item, platforms, rules)[0] ?? null;
}

/** The accepted screenshot size nearest to `size`, or null if the platforms accept none. */
export function closestSize(
  size: Size,
  platforms: Platform[],
  rules: RulesData,
): { size: Size; group: DisplayGroup } | null {
  let closest: { size: Size; group: DisplayGroup } | null = null;
  let smallest = Infinity;
  for (const group of rules.groups) {
    if (!platforms.includes(group.platform)) continue;
    for (const text of group.screenshotSizes) {
      const [width, height] = text.split('x').map(Number) as [number, number];
      const difference = Math.abs(width - size.width) + Math.abs(height - size.height);
      // On a tie, the first in rules order stays.
      if (difference < smallest) {
        smallest = difference;
        closest = { size: { width, height }, group };
      }
    }
  }
  return closest;
}
