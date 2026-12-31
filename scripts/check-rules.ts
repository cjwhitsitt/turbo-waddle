// SPDX-License-Identifier: Apache-2.0
import { assertRules } from './assert-rules.ts';

try {
  assertRules();
  console.log('Rules: the rules file is valid.');
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
