// SPDX-License-Identifier: Apache-2.0
import type { Finding, Validate } from '../contracts/index.ts';
import { checkFile } from './file-rules.ts';
import { createReport } from './report.ts';
import { checkGroups, checkRequirements, readShots } from './set-rules.ts';

export { assignedGroup, matchingGroups } from './matching.ts';
export { RULE_IDS } from './rule-ids.ts';
export { formatSize } from './text.ts';

/** Findings for each file in the given order, then required screenshots, then the other set rules. */
export const validate: Validate = (items, platforms, rules, today) => {
  const findings: Finding[] = [];
  const report = createReport(rules, findings);
  for (const item of items) checkFile(item, platforms, rules, report);

  const shots = readShots(items, platforms, rules);
  findings.push(...checkRequirements(shots, platforms, rules, today));
  checkGroups(shots, rules, report);
  return findings;
};
