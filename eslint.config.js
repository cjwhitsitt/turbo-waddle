// SPDX-License-Identifier: Apache-2.0
import { defineConfig, globalIgnores } from 'eslint/config';
import tseslint from 'typescript-eslint';
import { architecture } from './scripts/eslint/architecture.ts';
import { noAppleValues } from './scripts/eslint/no-apple-values.ts';

/** All that data needs. Listing what is allowed also rejects syntax that nobody thought of. */
const DATA_SYNTAX = [
  'Program',
  "ImportDeclaration[importKind='type']",
  'ImportSpecifier',
  'ExportNamedDeclaration[source=null]',
  "VariableDeclaration[kind='const']",
  'VariableDeclarator',
  'Identifier',
  'Literal',
  'ObjectExpression',
  'Property',
  'ArrayExpression',
  "[type=/^TS(TypeAnnotation|TypeReference|TypeParameterInstantiation)$/]",
].join(', ');

export default defineConfig(
  globalIgnores(['dist/', 'coverage/', 'fixtures/out/', 'test-results/', 'playwright-report/']),
  tseslint.configs.recommended,
  {
    files: ['src/**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}'],
    plugins: { local: { rules: { architecture, 'no-apple-values': noAppleValues } } },
    rules: { 'local/architecture': 'error' },
  },
  {
    files: ['src/**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}'],
    ignores: ['src/rules-data/**', '**/*.test.{ts,tsx}', '**/*.fuzz.ts'],
    rules: { 'local/no-apple-values': 'error' },
  },
  {
    files: ['src/rules-data/app-store-rules.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          // Only the outermost offending node, so that one mistake gives one message.
          selector: `:matches(${DATA_SYNTAX}) > :not(${DATA_SYNTAX})`,
          message: 'The rules file holds only data: no functions, conditions or calculations.',
        },
      ],
    },
  },
  {
    files: ['src/ui/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: "JSXAttribute[name.name='style']",
          message: 'The content security policy can block inline styles. Use a class.',
        },
        {
          selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']",
          message: 'File names are untrusted. Insert them as text.',
        },
      ],
    },
  },
);
