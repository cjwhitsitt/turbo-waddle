// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import { hasHeader, needsHeader } from './spdx.ts';

const TAG = 'SPDX-License-Identifier: Apache-2.0';

describe('needsHeader', () => {
  it.each(['a.ts', 'a.tsx', 'a.js', 'a.mjs', 'a.css', 'a.html', '.github/workflows/ci.yml'])(
    'covers %s',
    (file) => expect(needsHeader(file)).toBe(true),
  );

  it.each(['package.json', 'LICENSE', 'README.md'])('leaves out %s', (file) =>
    expect(needsHeader(file)).toBe(false),
  );
});

describe('hasHeader', () => {
  it.each([
    ['a.ts', `// ${TAG}\nexport {};\n`],
    ['a.ts', `#!/usr/bin/env node\n// ${TAG}\n`],
    ['a.ts', `// Copyright someone\n// ${TAG}\n`],
    ['a.css', `/* ${TAG} */\n`],
    ['a.css', `/*\n * ${TAG}\n */\n`],
    ['a.html', `<!doctype html>\n<!-- ${TAG} -->\n`],
    ['a.yml', `# ${TAG}\nname: CI\n`],
  ])('accepts %s starting %j', (file, text) => expect(hasHeader(file, text)).toBe(true));

  it.each([
    ['a.ts', ''],
    ['a.ts', 'export {};\n'],
    ['a.ts', `export {};\n// ${TAG}\n`],
    ['a.ts', `const a = '${TAG}';\n`],
    ['a.ts', '// SPDX-License-Identifier: MIT\n'],
    ['a.ts', `// ${TAG} OR MIT\n`],
    ['a.css', `a {}\n/* ${TAG} */\n`],
    ['a.html', `<html>\n<!-- ${TAG} -->\n`],
    ['a.yml', `name: CI\n# ${TAG}\n`],
  ])('rejects %s starting %j', (file, text) => expect(hasHeader(file, text)).toBe(false));
});
