// SPDX-License-Identifier: Apache-2.0
import type {
  DisplayGroup,
  Finding,
  MediaItem,
  Platform,
  Requirement,
  RulesData,
  Size,
} from '../contracts/index.ts';
import { possibleGroups } from './matching.ts';
import { soften, type Report } from './report.ts';
import { formatCount, formatList, formatSize } from './text.ts';

/** A readable image, whatever else is wrong with it. */
interface Shot {
  id: string;
  locale: string;
  size: Size;
  /** Shown and counted under the first. More than one means that the user hasn't chosen yet. */
  groups: DisplayGroup[];
}

const isShownIn = (shot: Shot, group: DisplayGroup): boolean => shot.groups[0]?.id === group.id;
const isAmbiguous = (shot: Shot): boolean => shot.groups.length > 1;
const fitsAny = (shots: Shot[], groupIds: string[]): boolean =>
  shots.some((shot) => shot.groups.some((group) => groupIds.includes(group.id)));
const idsOf = (shots: Shot[]): string[] => shots.map((shot) => shot.id);

export function readShots(items: MediaItem[], platforms: Platform[], rules: RulesData): Shot[] {
  return items.flatMap((item) => {
    if (!item.probe.ok || item.probe.facts.kind !== 'image') return [];
    const groups = possibleGroups(item, platforms, rules);
    return [{ id: item.id, locale: item.locale, size: item.probe.facts.size, groups }];
  });
}

/** Reports groups and combinations of screenshots that break a rule. */
export function checkGroups(shots: Shot[], rules: RulesData, report: Report): void {
  const locales = [...new Set(shots.map((shot) => shot.locale))];
  for (const group of rules.groups) {
    const shown = shots.filter((shot) => isShownIn(shot, group));
    if (shown.length === 0) continue;
    for (const locale of locales) {
      checkCount(shown.filter((shot) => shot.locale === locale), group, locale, rules, report);
    }
    if (group.sameSizeAcrossLocales) checkSameSize(shown, group, report);
    checkLocaleGaps(shots, shown, locales, group, rules, report);
  }
}

/** `shown` holds the files of one group and locale. */
function checkCount(
  shown: Shot[],
  group: DisplayGroup,
  locale: string,
  rules: RulesData,
  report: Report,
): void {
  const limit = rules.screenshots.maxPerGroup;
  if (shown.length <= limit) return;
  const message = `${group.label} has ${formatCount(shown.length, 'screenshot')} in the ${locale} locale, but the limit is ${limit}.`;
  const problem = { platform: group.platform, itemIds: idsOf(shown) };

  const ambiguous = shown.filter(isAmbiguous);
  if (shown.length - ambiguous.length > limit) {
    const extra = formatCount(shown.length - limit, 'screenshot');
    report('set.shot-count', { ...problem, message, fix: `Remove ${extra} from this group and locale.` });
  } else {
    report('set.shot-count', {
      ...problem,
      softened: true,
      message: `${message} ${describeAmbiguous(ambiguous, group)}`,
      fix: `Choose a display group for each file that fits more than one, so that no more than ${limit} stay in ${group.label}. Remove any that are left over.`,
    });
  }
}

/** `shown` holds the files of one group in every locale. */
function checkSameSize(shown: Shot[], group: DisplayGroup, report: Report): void {
  const counts = new Map<string, number>();
  for (const shot of shown) {
    const size = formatSize(shot.size);
    counts.set(size, (counts.get(size) ?? 0) + 1);
  }
  if (counts.size < 2) return;
  const sizes = [...counts].map(([size, count]) => `${size} (${formatCount(count, 'file')})`);
  const message = `${group.label} screenshots have ${counts.size} different sizes: ${formatList(sizes, 'and')}.`;
  const fix = `Use one size for all ${group.label} screenshots, in every locale.`;
  const problem = { platform: group.platform, itemIds: idsOf(shown) };

  const ambiguous = shown.filter(isAmbiguous);
  const certain = shown.filter((shot) => !isAmbiguous(shot));
  if (new Set(certain.map((shot) => formatSize(shot.size))).size > 1) {
    report('set.watch-consistent', { ...problem, message, fix });
  } else {
    report('set.watch-consistent', {
      ...problem,
      softened: true,
      message: `${message} ${describeAmbiguous(ambiguous, group)}`,
      fix: `Choose a display group for each file that fits more than one. ${fix}`,
    });
  }
}

function describeAmbiguous(ambiguous: Shot[], group: DisplayGroup): string {
  const others = ambiguous.flatMap((shot) => shot.groups).filter((other) => other.id !== group.id);
  const labels = [...new Set(others.map((other) => other.label))];
  return `${ambiguous.length} of them could also be for ${formatList(labels, 'or')}.`;
}

/** `shown` holds the files of one group in every locale. */
function checkLocaleGaps(
  shots: Shot[],
  shown: Shot[],
  locales: string[],
  group: DisplayGroup,
  rules: RulesData,
  report: Report,
): void {
  const present = [...new Set(shown.map((shot) => shot.locale))];
  const where = present.length === 1 ? `the ${present[0]} locale does` : `${present.length} other locales do`;
  const fallback = rules.groups.find((other) => other.id === group.fallbackGroupId);
  const otherwise = fallback
    ? ` Without one, Apple may use scaled screenshots for ${fallback.label} instead.`
    : '';
  for (const locale of locales) {
    // A file that could also be for another group still fills the gap.
    if (fitsAny(shots.filter((shot) => shot.locale === locale), [group.id])) continue;
    report('set.locale-gap', {
      platform: group.platform,
      itemIds: [],
      message: `The ${locale} locale has no screenshot for ${group.label}, but ${where}.`,
      fix: `Add one if the ${locale} locale should have its own.${otherwise}`,
    });
  }
}

/** The findings for required screenshots that no locale has. */
export function checkRequirements(
  shots: Shot[],
  platforms: Platform[],
  rules: RulesData,
  today: string,
): Finding[] {
  return rules.requirements
    .filter(({ platform, groupIds }) => platforms.includes(platform) && !fitsAny(shots, groupIds))
    .map((requirement) => {
      const { ruleId, message, sourceUrl, changesOn } = requirement;
      // Dates written as YYYY-MM-DD sort as text.
      const current = changesOn && today >= changesOn.date ? changesOn.severity : requirement.severity;
      const substitutes = rules.groups.filter(
        ({ id }) => requirement.softenedBy.includes(id) && fitsAny(shots, [id]),
      );
      return {
        ruleId,
        severity: substitutes.length > 0 ? soften(current) : current,
        itemIds: [],
        message,
        fix: requirementFix(requirement, substitutes, rules),
        sourceUrl,
      };
    });
}

function requirementFix(requirement: Requirement, substitutes: DisplayGroup[], rules: RulesData): string {
  const wanted = rules.groups
    .filter(({ id }) => requirement.groupIds.includes(id))
    .map(({ label, screenshotSizes }) => {
      const sizes = screenshotSizes.map((size) => size.replace('x', '×'));
      return `for ${label} at ${formatList(sizes, 'or')}`;
    });
  const fix = `Add a screenshot ${wanted.join(', or ')}.`;
  if (substitutes.length === 0) return fix;
  const labels = substitutes.map(({ label }) => label);
  return `${fix} There are screenshots for ${formatList(labels, 'and')}, which may be enough.`;
}
