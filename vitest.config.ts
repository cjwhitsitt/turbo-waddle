// SPDX-License-Identifier: Apache-2.0
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.test.{ts,tsx}', 'scripts/**/*.test.ts', 'fixtures/*.test.ts'],
    globalSetup: 'fixtures/setup.ts',
    coverage: {
      provider: 'v8',
      // Without this, a file that no test imports would not be counted.
      include: ['src/engine/**/*.ts', 'src/probe/**/*.ts'],
      exclude: ['**/*.{test,fuzz}.ts'],
      thresholds: {
        'src/engine/**': { branches: 90 },
        'src/probe/**': { branches: 90 },
      },
    },
  },
});
