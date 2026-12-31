// SPDX-License-Identifier: Apache-2.0
import { defineConfig, globalIgnores } from 'eslint/config';
import tseslint from 'typescript-eslint';
import { architecture } from './scripts/eslint/architecture.ts';

export default defineConfig(
  globalIgnores(['dist/', 'coverage/', 'fixtures/out/', 'test-results/', 'playwright-report/']),
  tseslint.configs.recommended,
  {
    files: ['src/**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}'],
    plugins: { local: { rules: { architecture } } },
    rules: { 'local/architecture': 'error' },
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
