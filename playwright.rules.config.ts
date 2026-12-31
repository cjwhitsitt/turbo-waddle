// SPDX-License-Identifier: Apache-2.0
import { defineConfig, devices } from '@playwright/test';

// Each of these tests edits a copy of the project, builds it and serves it, so there is no web
// server for all of them.
export default defineConfig({
  testDir: 'e2e',
  testMatch: '**/*.rules.ts',
  globalSetup: './fixtures/setup.ts',
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  projects: [{ name: 'chromium', use: devices['Desktop Chrome'] }],
});
