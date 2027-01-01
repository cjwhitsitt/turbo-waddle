// SPDX-License-Identifier: Apache-2.0
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { appStoreRules } from '../src/rules-data/index.ts';
import { fixture, fixtureNames, fixtureSet, generateOnce } from './manifest.ts';
import { mutations } from './mutate.ts';

const filesIn = (dir: string): string[] =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .sort();

describe('the manifest', () => {
  test('every fixture is a file with the start its container needs', () => {
    const starts = { png: '89504e470d0a1a0a', jpeg: 'ffd8ff' };
    for (const name of fixtureNames('image')) {
      const { path, expected } = fixture(name);
      if (expected.kind !== 'image') throw new Error(name);
      const start = starts[expected.facts.container];
      expect(readFileSync(path).toString('hex', 0, start.length / 2), name).toBe(start);
    }
    for (const name of fixtureNames('fail')) expect(statSync(fixture(name).path).isFile(), name).toBe(true);
  });

  test('an unknown name throws and says so', () => {
    expect(() => fixture('no-such-file')).toThrow('no fixture is named "no-such-file"');
    expect(() => fixture('toString')).toThrow('no fixture is named "toString"');
    expect(() => fixtureSet('no-such-set')).toThrow('no set is named "no-such-set"');
  });

  test('the sets hold as many files as their tests need', () => {
    const count = (path: string): number => filesIn(path).length;
    const limit = appStoreRules.screenshots.maxPerGroup;
    expect(count(fixtureSet('valid-all'))).toBe(
      appStoreRules.groups.filter(({ screenshotSizes }) => screenshotSizes.length > 0).length,
    );
    expect(count(fixtureSet('shots-over-limit'))).toBe(limit + 1);
    expect(count(join(fixtureSet('shots-at-limit'), 'en-US'))).toBe(limit);
    expect(count(join(fixtureSet('shots-at-limit'), 'ja'))).toBe(limit);
    expect(count(fixtureSet('two-locales'))).toBe(6);
    expect(count(fixtureSet('hundred'))).toBe(100);
    expect(readdirSync(fixtureSet('one-folder-120'))).toHaveLength(120);
  });
});

describe('generating', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'fixtures-'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  test('happens again only when a source changes, with the same bytes', async () => {
    const source = join(dir, 'source.ts');
    const out = join(dir, 'out');
    const contents = (folder: string): string[] =>
      filesIn(folder).map((path) => path.slice(folder.length) + readFileSync(path, 'base64'));

    writeFileSync(source, 'one');
    const first = await generateOnce([source], out);
    const before = contents(first);
    const marker = join(first, 'marker');
    writeFileSync(marker, '');
    expect(await generateOnce([source], out)).toBe(first);
    expect(statSync(marker).isFile()).toBe(true);

    writeFileSync(source, 'two');
    const second = await generateOnce([source], out);
    expect(readdirSync(out).map((name) => join(out, name))).toEqual([second]);
    expect(contents(second)).toEqual(before);
  });

  test('two at the same time both get complete output and leave nothing behind', async () => {
    const source = join(dir, 'source.ts');
    const out = join(dir, 'out');
    writeFileSync(source, 'one');
    const [a, b] = await Promise.all([generateOnce([source], out), generateOnce([source], out)]);
    expect(a).toBe(b);
    expect(statSync(join(a, 'manifest.json')).isFile()).toBe(true);
    expect(readdirSync(out)).toHaveLength(1);
  });
});

describe('mutations', () => {
  const seeds = [Uint8Array.from({ length: 200 }, (_, i) => i), new Uint8Array(50)];
  const run = (count: number, seed: number): Uint8Array[] => [...mutations(seeds, count, seed)];

  test('the seed decides the bytes, and a smaller count gives the same start', () => {
    expect(run(500, 7)).toEqual(run(500, 7));
    expect(run(20, 7)).toEqual(run(500, 7).slice(0, 20));
    expect(run(20, 8)).not.toEqual(run(20, 7));
  });

  test('the files are damaged copies, and the originals stay the same', () => {
    const originals = seeds.map((bytes) => bytes.slice());
    const results = run(1000, 1);
    expect(results).toHaveLength(1000);
    expect(seeds).toEqual(originals);
    const text = (bytes: Uint8Array): string => Buffer.from(bytes).toString('hex');
    const unchanged = results.filter((bytes) => seeds.some((original) => text(original) === text(bytes)));
    expect(unchanged.length).toBeLessThan(100);
  });

  test('empty input is handled', () => {
    expect([...mutations([new Uint8Array()], 100, 1)]).toHaveLength(100);
    expect(() => [...mutations([], 1, 1)]).toThrow('no files');
  });
});
