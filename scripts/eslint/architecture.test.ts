// SPDX-License-Identifier: Apache-2.0
import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

// Runs the project's own configuration, so this also proves that the rule is switched on.
const eslint = new ESLint({ cwd: fileURLToPath(new URL('../../', import.meta.url)) });

async function problems(file: string, code: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath: file });
  const messages = result?.messages ?? [];
  expect(messages.filter((message) => message.fatal)).toEqual([]);
  return messages
    .filter((message) => message.ruleId === 'local/architecture')
    .map((message) => message.message);
}

describe('denied imports', () => {
  it.each([
    ['engine importing rules-data', 'src/engine/a.ts', '../rules-data/index.ts'],
    ['ui importing probe', 'src/ui/a.tsx', '../probe/image/index.ts'],
    ['probe/image importing probe/video', 'src/probe/image/a.ts', '../video/index.ts'],
    ['rules-data importing engine', 'src/rules-data/a.ts', '../engine/rule-ids.ts'],
    ['contracts importing engine', 'src/contracts/index.ts', '../engine/index.ts'],
    ['contracts importing a package', 'src/contracts/index.ts', 'preact'],
    ['worker importing ui', 'src/worker/a.ts', '../ui/state.ts'],
    ['engine importing a package', 'src/engine/a.ts', 'preact'],
    ['engine importing a Node module', 'src/engine/a.ts', 'node:fs'],
    ['ui importing an unlisted package', 'src/ui/a.tsx', 'react'],
    ['a detour through the parent folder', 'src/engine/a.ts', './../../src/rules-data/index.ts'],
    ['a path from the server root', 'src/engine/a.ts', '/src/rules-data/index.ts'],
    ['a folder outside src', 'src/engine/a.ts', '../../scripts/check-spdx.ts'],
    ['fixtures outside a test', 'src/engine/a.ts', '../../fixtures/manifest.ts'],
    ['a folder whose name only starts the same', 'src/ui/a.ts', '../engine-extra/index.ts'],
    ['a test ignoring the table', 'src/engine/a.test.ts', '../rules-data/index.ts'],
  ])('%s', async (_name, file, specifier) => {
    expect(await problems(file, `import { a } from '${specifier}'; a();`)).toHaveLength(1);
  });

  it.each([
    ['import type', "import type { A } from '../rules-data/index.ts'; export type B = A;"],
    ['side-effect import', "import '../rules-data/index.ts';"],
    ['export from', "export { a } from '../rules-data/index.ts';"],
    ['export all', "export * from '../rules-data/index.ts';"],
    ['import()', "void import('../rules-data/index.ts');"],
    ['import() with a template', 'void import(`../rules-data/index.ts`);'],
    ['import() of a computed path', "const a = '../rules-data/index.ts'; void import(a);"],
    ['import type expression', "export type A = import('../rules-data/index.ts').A;"],
    ['new URL', "new URL('../rules-data/index.ts', import.meta.url);"],
    ['import.meta.glob', "import.meta.glob('../rules-data/*.ts');"],
  ])('written as %s', async (_name, code) => {
    expect(await problems('src/engine/a.ts', code)).toHaveLength(1);
  });

  it('reports a file outside every known folder', async () => {
    expect(await problems('src/helpers.ts', 'export const a = 1;')).toHaveLength(1);
  });
});

describe('allowed imports', () => {
  it.each([
    ['ui importing engine', 'src/ui/a.tsx', '../engine/index.ts'],
    ['ui importing rules-data', 'src/ui/a.tsx', '../rules-data/index.ts'],
    ['ui importing worker', 'src/ui/a.tsx', '../worker/client.ts'],
    ['ui importing preact', 'src/ui/a.tsx', 'preact'],
    ['ui importing preact/hooks', 'src/ui/a.tsx', 'preact/hooks'],
    ['worker importing a probe', 'src/worker/a.ts', '../probe/image/index.ts'],
    ['engine importing contracts', 'src/engine/a.ts', '../contracts/index.ts'],
    ['a file in the same folder', 'src/engine/a.ts', './b.ts'],
    ['a test importing vitest', 'src/engine/a.test.ts', 'vitest'],
    ['a test importing a Node module', 'src/engine/a.test.ts', 'node:fs'],
    ['a test importing fixtures', 'src/probe/image/a.fuzz.ts', '../../../fixtures/mutate.ts'],
  ])('%s', async (_name, file, specifier) => {
    expect(await problems(file, `import { a } from '${specifier}'; a();`)).toEqual([]);
  });
});

describe('markup that is not allowed in the interface', () => {
  it.each(['style="color: red"', "style={{ color: 'red' }}", "dangerouslySetInnerHTML={{ __html: '' }}"])(
    'rejects %s',
    async (attribute) => {
      const [result] = await eslint.lintText(`export const a = <p ${attribute} />;`, {
        filePath: 'src/ui/a.tsx',
      });
      expect(result?.messages.map((message) => message.ruleId)).toEqual(['no-restricted-syntax']);
    },
  );
});
