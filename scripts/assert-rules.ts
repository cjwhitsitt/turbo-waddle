// SPDX-License-Identifier: Apache-2.0
import type { RulesData } from '../src/contracts/index.ts';
import { RULE_IDS } from '../src/engine/rule-ids.ts';
import { appStoreRules, checkRules } from '../src/rules-data/index.ts';

/** Throws one error that lists every problem in the rules file. */
export function assertRules(rules: RulesData = appStoreRules): void {
  const problems = checkRules(rules, RULE_IDS);
  if (problems.length === 0) return;
  const lines = problems.map((problem) => `  ${problem}`);
  throw new Error(['Rules: src/rules-data/app-store-rules.ts has problems:', ...lines].join('\n'));
}
