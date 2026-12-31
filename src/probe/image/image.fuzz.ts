// SPDX-License-Identifier: Apache-2.0
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { fixture, fixtureNames } from '../../../fixtures/manifest.ts';
import { mutations } from '../../../fixtures/mutate.ts';
import type { ImageFacts, ProbeResult } from '../../contracts/index.ts';
import { probeImage } from './index.ts';

const COUNT = 10_000;
const MAX_MS = 1000;
/** Small files, so that most changes hit the header. */
const MAX_SEED_BYTES = 4096;

const seed = Number(process.env.FUZZ_SEED);

function seedFiles(container: ImageFacts['container']): Uint8Array[] {
  return fixtureNames('image')
    .map(fixture)
    .filter(({ expected }) => expected.kind === 'image' && expected.facts.container === container)
    .map(({ path }) => readFileSync(path))
    .filter((bytes) => bytes.length <= MAX_SEED_BYTES);
}

/** What is wrong with a result, or null. */
function problemWith(result: ProbeResult): string | null {
  if (!result.ok) {
    if (!['unsupported', 'corrupt', 'truncated'].includes(result.reason)) return 'unknown reason';
    if (!/^[A-Z][^.]+\.$/.test(result.detail)) return 'the detail is not one sentence';
    // This hides an error that the probe didn't expect.
    return result.detail === 'The file could not be checked.' ? 'an unexpected error' : null;
  }
  const { facts } = result;
  if (facts.kind !== 'image') return 'not image facts';
  const { container, size, hasAlpha, exifOrientation, colorModel, animated } = facts;
  if (!['png', 'jpeg'].includes(container)) return 'unknown container';
  const isDimension = (value: number): boolean => Number.isInteger(value) && value > 0 && value < 2 ** 31;
  if (!isDimension(size.width) || !isDimension(size.height)) return 'impossible size';
  if (typeof hasAlpha !== 'boolean' || typeof animated !== 'boolean') return 'a flag is not a boolean';
  if (exifOrientation !== null && !Number.isInteger(exifOrientation)) return 'orientation is not a number';
  return ['gray', 'rgb', 'indexed', 'cmyk', 'unknown'].includes(colorModel) ? null : 'unknown color model';
}

test.each(['png', 'jpeg'] as const)(`${COUNT} damaged %s files each give a result`, async (container) => {
  const seeds = seedFiles(container);
  expect(seeds.length).toBeGreaterThan(5);

  const outcomes: Record<string, number> = {};
  let index = 0;
  for (const bytes of mutations(seeds, COUNT, seed)) {
    const where = `FUZZ_SEED=${seed}, ${container} file ${index++}`;
    const start = performance.now();
    const result = await probeImage(new Blob([bytes as Uint8Array<ArrayBuffer>]), 'x').catch((error: unknown) => {
      throw new Error(`${where}: rejected`, { cause: error });
    });
    const elapsed = performance.now() - start;
    const problem = elapsed > MAX_MS ? `took ${Math.round(elapsed)} ms` : problemWith(result);
    if (problem) throw new Error(`${where}: ${problem}: ${JSON.stringify(result)}`);
    const outcome = result.ok ? 'ok' : result.reason;
    outcomes[outcome] = (outcomes[outcome] ?? 0) + 1;
  }

  // Shows that the files got past the first bytes and were damaged in different ways.
  expect(index).toBe(COUNT);
  for (const outcome of ['ok', 'corrupt', 'truncated']) expect(outcomes[outcome], outcome).toBeGreaterThan(100);
});
