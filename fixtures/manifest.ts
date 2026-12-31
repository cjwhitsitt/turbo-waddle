// SPDX-License-Identifier: Apache-2.0
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import type { ImageFacts } from '../src/contracts/index.ts';
import { generateFixtures } from './generate.ts';

export type Expected =
  | { kind: 'image'; facts: ImageFacts }
  | { kind: 'fail'; reason: 'unsupported' | 'corrupt' | 'truncated' };

export interface Fixture {
  path: string; // absolute
  expected: Expected;
}

/** As stored in manifest.json, where paths are relative to it. */
export interface Manifest {
  fixtures: Record<string, Fixture>;
  sets: Record<string, string>;
}

const HERE = import.meta.dirname;
export const OUT = join(HERE, 'out');

/** Everything that decides what the fixtures contain. The rules file is included for its sizes. */
const SOURCES = [
  ...readdirSync(HERE)
    .filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts'))
    .sort()
    .map((name) => join(HERE, name)),
  join(HERE, '../src/rules-data/app-store-rules.ts'),
];

function hashOf(sources: string[]): string {
  const hash = createHash('sha256');
  for (const path of sources) hash.update(readFileSync(path)).update('\0');
  return hash.digest('hex').slice(0, 16);
}

/**
 * Writes the fixtures unless they exist for these sources, and returns their folder.
 *
 * The folder is named after the hash of the sources and appears by a rename when it is complete.
 * So several processes can call this at once, and none sees a folder that is half written.
 */
export async function generateOnce(sources: string[], out: string): Promise<string> {
  const hash = hashOf(sources);
  const target = join(out, hash);
  if (existsSync(target)) return target;

  await mkdir(out, { recursive: true });
  const temporary = await mkdtemp(join(out, '.tmp-'));
  try {
    generateFixtures(temporary);
    await rename(temporary, target);
  } catch (error) {
    await rm(temporary, { recursive: true, force: true });
    // Another process may have finished first. Its output is the same as ours.
    if (!existsSync(target)) throw error;
  }

  // Remove output from older sources, but not what another process is still writing.
  for (const name of await readdir(out)) {
    if (name !== hash && !name.startsWith('.tmp-')) {
      await rm(join(out, name), { recursive: true, force: true });
    }
  }
  return target;
}

/** Call once before any test reads a fixture. */
export async function ensureFixtures(): Promise<void> {
  await generateOnce(SOURCES, OUT);
}

let loaded: { dir: string; manifest: Manifest } | undefined;

function load(): { dir: string; manifest: Manifest } {
  if (loaded) return loaded;
  const dir = join(OUT, hashOf(SOURCES));
  if (!existsSync(dir)) throw new Error('Fixtures: not generated for the current sources. Run `npm run fixtures`.');
  loaded = { dir, manifest: JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')) as Manifest };
  return loaded;
}

function lookUp<T>(entries: Record<string, T>, name: string, what: string): T {
  const entry = Object.hasOwn(entries, name) ? entries[name] : undefined;
  if (entry === undefined) {
    throw new Error(`Fixtures: no ${what} is named "${name}". Known: ${Object.keys(entries).join(', ')}`);
  }
  return entry;
}

export function fixture(name: string): Fixture {
  const { dir, manifest } = load();
  const { path, expected } = lookUp(manifest.fixtures, name, 'fixture');
  return { path: join(dir, path), expected };
}

export function fixtureNames(kind: Expected['kind']): string[] {
  return Object.entries(load().manifest.fixtures)
    .filter(([, { expected }]) => expected.kind === kind)
    .map(([name]) => name);
}

/** The absolute path of a folder to drop. */
export function fixtureSet(name: string): string {
  const { dir, manifest } = load();
  return join(dir, lookUp(manifest.sets, name, 'set'));
}
