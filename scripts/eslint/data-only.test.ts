// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import { problems } from './lint.ts';

const FILE = 'src/rules-data/app-store-rules.ts';

function found(code: string): Promise<string[]> {
  return problems('no-restricted-syntax', FILE, code);
}

describe('the rules file', () => {
  it('may hold data and named constants', async () => {
    const code = `
      import type { RulesData } from '../contracts/index.ts';
      const LINK = 'https://example.com';
      export const rules: Partial<RulesData> = { staleAfterDays: 1_000, sources: [LINK], platforms: [] };
      export const more = { 'a.b': { on: true, link: null, share: 0.5 } };
    `;
    expect(await found(code)).toEqual([]);
  });

  it.each([
    ['an arrow function', 'export const a = () => 1;'],
    ['a function', 'export function a() {}'],
    ['a method', 'export const a = { b() {} };'],
    ['a getter', 'export const a = { get b() { return 1; } };'],
    ['a class', 'export class A {}'],
    ['a call', "export const a = String('1');"],
    ['a constructor call', "export const a = new Date('2027-01-01');"],
    ['a tagged template', 'export const a = String.raw`1`;'],
    ['a condition', 'const B = 1; export const a = B ? 1 : 2;'],
    ['a logical operator', 'const B = 1; export const a = B || 2;'],
    ['an if statement', 'if (true) {}'],
    ['a loop', 'for (;;) {}'],
    ['arithmetic', 'export const a = 500 * 1000;'],
    ['joined text', "const B = '1'; export const a = B + 'x2';"],
    ['a template', 'const B = 1; export const a = `${B}x2`;'],
    ['a spread', 'const B = [1]; export const a = [...B];'],
    ['a variable that can change', 'export let a = 1;'],
    ['an assignment', 'const b = { c: 1 }; b.c = 2;'],
    ['an import of a value', "import { a } from './other.ts'; export const b = a;"],
    ['a re-export', "export { a } from './other.ts';"],
  ])('may not hold %s', async (_name, code) => {
    expect(await found(code)).not.toEqual([]);
  });

  it('is the only file the rule covers', async () => {
    const code = 'export const a = () => 1;';
    expect(await problems('no-restricted-syntax', 'src/rules-data/check.ts', code)).toEqual([]);
  });
});
