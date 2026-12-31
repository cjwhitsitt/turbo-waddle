// SPDX-License-Identifier: Apache-2.0
import { defineConfig } from 'vitest/config';

// Set FUZZ_SEED to repeat a run. It is printed here, before any test, because a test that hangs
// can't report it afterwards.
const seed = process.env.FUZZ_SEED ?? String(Date.now() % 2 ** 31);
if (!/^\d+$/.test(seed)) throw new Error(`FUZZ_SEED must be a whole number, not "${seed}".`);
console.log(`Mutation tests: FUZZ_SEED=${seed}`);

export default defineConfig({
  test: {
    include: ['src/**/*.fuzz.ts'],
    globalSetup: 'fixtures/setup.ts',
    env: { FUZZ_SEED: seed },
    testTimeout: 120_000,
  },
});
