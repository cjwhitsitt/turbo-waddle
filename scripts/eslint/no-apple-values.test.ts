// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import { appStoreRules } from '../../src/rules-data/index.ts';
import { problems } from './lint.ts';

const RULE = 'local/no-apple-values';

// Any will do, so that these tests don't depend on what the rules file holds today.
const { groups, platforms } = appStoreRules;
const GROUP = groups[0]!.id;
const PLATFORM = platforms[0]!.id;
const screenshotSizes = groups.flatMap((group) => group.screenshotSizes);
/** Not square, and the other way round it is no size. So the message can name only this one. */
const SIZE = screenshotSizes.find((size) => !screenshotSizes.includes(turned(size)))!;
const [WIDTH, HEIGHT] = SIZE.split('x');
const PREVIEW_SIZE = groups.flatMap((group) => group.previewSizes).find((size) => !screenshotSizes.includes(size))!;

function turned(size: `${number}x${number}`): `${number}x${number}` {
  const [width, height] = size.split('x').map(Number);
  return `${height!}x${width!}`;
}

describe('Apple values outside the rules data', () => {
  it.each([
    ['a group ID', `export const a = '${GROUP}';`, GROUP],
    ['a platform ID', `export const a = '${PLATFORM}';`, PLATFORM],
    ['a group ID as a key', `export const a = { '${GROUP}': 1 };`, GROUP],
    ['a group ID as a type', `export type A = '${GROUP}';`, GROUP],
    ['a group ID in a template', `export const a = \`${GROUP}\`;`, GROUP],
    ['a group ID in JSX text', `export const a = <p>\n  ${GROUP}\n</p>;`, GROUP],
    ['a group ID in a JSX attribute', `export const a = <p id="${GROUP}" />;`, GROUP],
    ['a size with x', `export const a = '${SIZE}';`, SIZE],
    ['a size with ×', `export const a = '${WIDTH}×${HEIGHT}';`, SIZE],
    ['a preview size', `export const a = '${PREVIEW_SIZE}';`, PREVIEW_SIZE],
    ['a size inside a sentence', `export const a = 'Use ${WIDTH} × ${HEIGHT} pixels.';`, SIZE],
    ['a size in a longer template', `export const a = (b: string) => \`\${b}: ${SIZE}\`;`, SIZE],
    ['a size in JSX text', `export const a = <p>Use ${WIDTH}×${HEIGHT}</p>;`, SIZE],
    ['a size as an object', `export const a = { width: ${WIDTH}, height: ${HEIGHT} };`, SIZE],
    ['a size as an object, height first', `export const a = { height: ${HEIGHT}, width: ${WIDTH} };`, SIZE],
    ['a size as an array', `export const a = [${WIDTH}, ${HEIGHT}];`, SIZE],
    ['a size as arguments', `export const a = (b: (...c: number[]) => void) => b(${WIDTH}, ${HEIGHT});`, SIZE],
    ['a size as constructor arguments', `export const a = new DOMRect(0, 0, ${WIDTH}, ${HEIGHT});`, SIZE],
  ])('rejects %s', async (_name, code, value) => {
    const found = await problems(RULE, 'src/ui/a.tsx', code);
    expect(found).toHaveLength(1);
    expect(found[0]).toContain(value);
  });

  it.each(['src/contracts/a.ts', 'src/engine/a.ts', 'src/probe/image/a.ts', 'src/worker/a.ts'])(
    'covers %s',
    async (file) => {
      expect(await problems(RULE, file, `export const a = '${GROUP}';`)).toHaveLength(1);
    },
  );
});

describe('other values', () => {
  it.each([
    ['an identifier', 'export const mac = 1; export const a = { watch: mac };'],
    ['a comment', `// ${GROUP} is ${SIZE}\nexport const a = 1;`],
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
      const code = `export const a = ['${GROUP}', '${SIZE}'];`;
      expect(await problems(RULE, file, code)).toEqual([]);
    },
  );
});
