// SPDX-License-Identifier: Apache-2.0
import { defineConfig, devices } from '@playwright/test';

const url = 'http://localhost:4173/';

// The content security policy exists only in the production build, so tests always run against one.
export default defineConfig({
  testDir: 'e2e',
  globalSetup: './fixtures/setup.ts',
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list', // with the time that each test took
  use: { baseURL: url },
  projects: [
    // `*.chromium.ts` is for what only that browser can show.
    { name: 'chromium', use: devices['Desktop Chrome'], testMatch: ['**/*.spec.ts', '**/*.chromium.ts'] },
    { name: 'firefox', use: devices['Desktop Firefox'] },
    { name: 'webkit', use: devices['Desktop Safari'] },
  ],
  webServer: {
    command: 'npm run build && npx vite preview --port 4173 --strictPort',
    url,
  },
});
