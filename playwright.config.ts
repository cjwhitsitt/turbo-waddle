// SPDX-License-Identifier: Apache-2.0
import { defineConfig, devices } from '@playwright/test';

const url = 'http://localhost:4173/';

// The content security policy exists only in the production build, so tests always run against one.
export default defineConfig({
  testDir: 'e2e',
  globalSetup: './fixtures/setup.ts',
  forbidOnly: Boolean(process.env.CI),
  use: { baseURL: url },
  projects: [
    { name: 'chromium', use: devices['Desktop Chrome'] },
    { name: 'firefox', use: devices['Desktop Firefox'] },
    { name: 'webkit', use: devices['Desktop Safari'] },
  ],
  webServer: {
    command: 'npm run build && npx vite preview --port 4173 --strictPort',
    url,
  },
});
