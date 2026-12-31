// SPDX-License-Identifier: Apache-2.0
import type { RulesData } from '../contracts/index.ts';

const SIZE = /^[1-9]\d*x[1-9]\d*$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function isDate(text: string): boolean {
  if (!DATE.test(text)) return false;
  const date = new Date(`${text}T00:00:00Z`);
  // An impossible day such as February 30 is either invalid or moved to the next month.
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(text);
}

function duplicates(ids: string[]): string[] {
  return [...new Set(ids.filter((id, index) => ids.indexOf(id) !== index))];
}

/**
 * Finds mistakes that the types can't. Returns one sentence per problem, naming the entry;
 * an empty list means the rules are valid.
 */
export function checkRules(rules: RulesData, engineRuleIds: readonly string[]): string[] {
  const problems: string[] = [];
  const platformIds = rules.platforms.map((platform) => platform.id);
  const groupIds = rules.groups.map((group) => group.id);
  const settingIds = Object.keys(rules.settings);
  const requirementIds = [...new Set(rules.requirements.map((requirement) => requirement.ruleId))];

  function checkPlatform(entry: string, field: string, id: string): void {
    if (!platformIds.includes(id)) problems.push(`${entry}: ${field} names unknown platform '${id}'.`);
  }
  function checkGroup(entry: string, field: string, id: string): void {
    if (!groupIds.includes(id)) problems.push(`${entry}: ${field} names unknown group '${id}'.`);
  }
  function checkDate(entry: string, text: string): void {
    if (!isDate(text)) problems.push(`${entry}: '${text}' is not a date written as YYYY-MM-DD.`);
  }
  function checkOrder(entry: string, low: string, lowValue: number, high: string, highValue: number): void {
    if (lowValue > highValue) {
      problems.push(`${entry}: ${low} (${lowValue}) is above ${high} (${highValue}).`);
    }
  }

  checkDate('retrieved', rules.retrieved);

  for (const id of duplicates(platformIds)) problems.push(`Platform '${id}' is listed more than once.`);
  for (const id of duplicates(groupIds)) problems.push(`Group '${id}' is listed more than once.`);

  for (const group of rules.groups) {
    const entry = `Group '${group.id}'`;
    checkPlatform(entry, 'platform', group.platform);
    if (group.fallbackGroupId !== null) checkGroup(entry, 'fallbackGroupId', group.fallbackGroupId);
    for (const field of ['screenshotSizes', 'previewSizes'] as const) {
      for (const size of group[field]) {
        if (!SIZE.test(size)) {
          problems.push(`${entry}: '${size}' in ${field} is not a size written like 1200x1600.`);
        }
      }
    }
  }

  const { previews } = rules;
  checkOrder('previews', 'minSeconds', previews.minSeconds, 'maxSeconds', previews.maxSeconds);
  checkOrder('previews', 'warnBytes', previews.warnBytes, 'maxBytes', previews.maxBytes);
  checkOrder('previews.h264', 'minBitrate', previews.h264.minBitrate, 'maxBitrate', previews.h264.maxBitrate);

  for (const requirement of rules.requirements) {
    // Several requirements may share a rule ID, so name the platform too.
    const entry = `Requirement '${requirement.ruleId}' for '${requirement.platform}'`;
    checkPlatform(entry, 'platform', requirement.platform);
    for (const id of requirement.groupIds) checkGroup(entry, 'groupIds', id);
    for (const id of requirement.softenedBy) checkGroup(entry, 'softenedBy', id);
    if (requirement.changesOn) checkDate(`${entry}: changesOn`, requirement.changesOn.date);
  }
  for (const id of requirementIds) {
    if (!id.startsWith('set.')) problems.push(`Requirement '${id}': the rule ID must start with 'set.'.`);
  }

  for (const [id, setting] of Object.entries(rules.settings)) {
    const entry = `Setting '${id}'`;
    if (requirementIds.includes(id)) {
      problems.push(`${entry}: a requirement uses this rule ID, so it must not have a setting.`);
    } else if (!engineRuleIds.includes(id)) {
      problems.push(`${entry}: no check has this rule ID.`);
    }
    for (const platform of Object.keys(setting.platformSeverity ?? {})) {
      checkPlatform(entry, 'platformSeverity', platform);
    }
  }
  for (const id of engineRuleIds) {
    if (!settingIds.includes(id)) problems.push(`Rule '${id}' has no entry in settings.`);
  }

  return problems;
}
