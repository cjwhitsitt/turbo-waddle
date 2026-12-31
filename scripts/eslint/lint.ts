// SPDX-License-Identifier: Apache-2.0
import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';
import { expect } from 'vitest';

// Runs the project's own configuration, so tests also prove that a rule is switched on.
const eslint = new ESLint({ cwd: fileURLToPath(new URL('../../', import.meta.url)) });

/** For tests: what one rule reports when `code` stands in `file`. */
export async function problems(ruleId: string, file: string, code: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath: file });
  const messages = result?.messages ?? [];
  expect(messages.filter((message) => message.fatal)).toEqual([]);
  return messages.filter((message) => message.ruleId === ruleId).map((message) => message.message);
}
