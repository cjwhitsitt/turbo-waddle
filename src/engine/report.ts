// SPDX-License-Identifier: Apache-2.0
import type { Finding, Platform, RulesData, Severity } from '../contracts/index.ts';

export interface Problem {
  /** The platform of the group concerned, or null if there is none. */
  platform: Platform | null;
  itemIds: string[];
  message: string;
  fix: string;
  /** Report it as a warning at most. */
  softened?: boolean;
}
export type Report = (ruleId: string, problem: Problem) => void;

/** Lowers an error to a warning. Never raises a severity. */
export function soften(severity: Severity): Severity {
  return severity === 'error' ? 'warning' : severity;
}

/** Returns a function that adds a problem to `findings`, unless the rule is turned off. */
export function createReport(rules: RulesData, findings: Finding[]): Report {
  return (ruleId, { platform, itemIds, message, fix, softened = false }) => {
    const setting = rules.settings[ruleId];
    if (!setting?.enabled) return;
    const configured = (platform !== null && setting.platformSeverity?.[platform]) || setting.severity;
    const severity = softened ? soften(configured) : configured;
    findings.push({ ruleId, severity, itemIds, message, fix, sourceUrl: setting.sourceUrl });
  };
}
