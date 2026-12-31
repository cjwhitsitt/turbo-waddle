// SPDX-License-Identifier: Apache-2.0
import { ensureFixtures } from './manifest.ts';

/** Global setup for Vitest and Playwright. */
export default async function setup(): Promise<void> {
  await ensureFixtures();
}
