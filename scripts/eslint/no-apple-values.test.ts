// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import { problems } from './lint.ts';

const RULE = 'local/no-apple-values';

describe('Apple values outside the rules data', () => {
  it.each([
    ['a group ID', "export const a = 'iphone-duo';", 'iphone-duo'],
    ['a platform ID', "export const a = 'iphone';", 'iphone'],
    ['a group ID as a key', "export const a = { 'iphone-duo': 1 };", 'iphone-duo'],
    ['a group ID as a type', "export type A = 'watch';", 'watch'],
    ['a group ID in a template', 'export const a = `iphone-duo`;', 'iphone-duo'],
    ['a group ID in JSX text', 'export const a = <p>\n  iphone-duo\n</p>;', 'iphone-duo'],
    ['a group ID in a JSX attribute', 'export const a = <p id="mac" />;', 'mac'],
    ['a size with x', "export const a = '1320x2868';", '1320x2868'],
    ['a size with ×', "export const a = '1320×2868';", '1320x2868'],
    ['a preview size', "export const a = '886x1920';", '886x1920'],
    ['a size inside a sentence', "export const a = 'Use 1320 × 2868 pixels.';", '1320x2868'],
    ['a size in a longer template', 'export const a = (b: string) => `${b}: 1320x2868`;', '1320x2868'],
    ['a size in JSX text', 'export const a = <p>Use 1320×2868</p>;', '1320x2868'],
    ['a size as an object', 'export const a = { width: 1320, height: 2868 };', '1320x2868'],
    ['a size as an object, height first', 'export const a = { height: 800, width: 1280 };', '1280x800'],
    ['a size as an array', 'export const a = [1320, 2868];', '1320x2868'],
    ['a size as arguments', 'export const a = (b: (...c: number[]) => void) => b(1320, 2868);', '1320x2868'],
    ['a size as constructor arguments', 'export const a = new DOMRect(0, 0, 1320, 2868);', '1320x2868'],
  ])('rejects %s', async (_name, code, value) => {
    const found = await problems(RULE, 'src/ui/a.tsx', code);
    expect(found).toHaveLength(1);
    expect(found[0]).toContain(value);
  });

  it.each(['src/contracts/a.ts', 'src/engine/a.ts', 'src/probe/image/a.ts', 'src/worker/a.ts'])(
    'covers %s',
    async (file) => {
      expect(await problems(RULE, file, "export const a = 'iphone-duo';")).toHaveLength(1);
    },
  );
});

describe('other values', () => {
  it.each([
    ['an identifier', 'export const mac = 1; export const a = { watch: mac };'],
    ['a comment', '// iphone-duo is 1398x2034\nexport const a = 1;'],
    ['an ID inside a sentence', "export const a = 'Drop your watch screenshots here';"],
    ['part of a template', 'export const a = (b: string) => `${b}watch`;'],
    ['a size that Apple does not list', "export const a = '1319x2868';"],
    ['a longer number', "export const a = '11320x28680';"],
    ['the numbers of a size apart', 'export const a = 1320; export const b = 2868;'],
    ['numbers that form no size', 'export const a = [1320, 2869];'],
  ])('accepts %s', async (_name, code) => {
    expect(await problems(RULE, 'src/ui/a.tsx', code)).toEqual([]);
  });

  it.each(['src/rules-data/a.ts', 'src/engine/a.test.ts', 'src/ui/a.test.tsx', 'src/probe/image/a.fuzz.ts'])(
    'leaves out %s',
    async (file) => {
      const code = "export const a = ['iphone-duo', '1320x2868'];";
      expect(await problems(RULE, file, code)).toEqual([]);
    },
  );
});
