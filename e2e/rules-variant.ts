// SPDX-License-Identifier: Apache-2.0
import { spawn } from 'node:child_process';
import { cp, mkdtemp, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { preview } from 'vite';
import { test as base } from './helpers.ts';

const ROOT = join(import.meta.dirname, '..');
const RULES_FILE = 'src/rules-data/app-store-rules.ts';
/** What the build doesn't need, or has to make itself. */
const NOT_COPIED = ['.git', 'node_modules', 'dist', 'coverage', 'fixtures/out', 'test-results', 'playwright-report'];

/** The pattern should name a field, not its value, so that a new value from Apple doesn't break it. */
export type Edit = [pattern: RegExp, replacement: string];

export interface Build {
  dir: string;
  exitCode: number | null;
  output: string;
}

interface Variants {
  /** Builds a copy of the project in which only the rules file differs. */
  build(...edits: Edit[]): Promise<Build>;
  /** The same, but the build must succeed. Returns the address of the site. */
  serve(...edits: Edit[]): Promise<string>;
}

export const test = base.extend<{ variants: Variants }>({
  variants: async ({}, use) => {
    const cleanUp: (() => Promise<unknown>)[] = [];

    async function build(...edits: Edit[]): Promise<Build> {
      // The real path, because on macOS the temporary folder is behind a link.
      const dir = await realpath(await mkdtemp(join(tmpdir(), 'media-validator-')));
      // Removes the link to node_modules, not what it points to.
      cleanUp.push(() => rm(dir, { recursive: true, force: true }));
      await cp(ROOT, dir, {
        recursive: true,
        filter: (path) => !NOT_COPIED.includes(relative(ROOT, path).replaceAll('\\', '/')),
      });
      await symlink(join(ROOT, 'node_modules'), join(dir, 'node_modules'), 'junction');
      const rules = join(dir, RULES_FILE);
      await writeFile(rules, applyEdits(await readFile(rules, 'utf8'), edits));
      return { dir, ...(await runBuild(dir)) };
    }

    async function serve(...edits: Edit[]): Promise<string> {
      const { dir, exitCode, output } = await build(...edits);
      if (exitCode !== 0) throw new Error(`The build failed:\n${output}`);
      const server = await preview({
        root: dir,
        configFile: false,
        logLevel: 'silent',
        preview: { host: '127.0.0.1', port: 0 },
      });
      cleanUp.push(() => server.close());
      return server.resolvedUrls!.local[0]!;
    }

    await use({ build, serve });
    // Servers before the folders they serve
    for (const step of cleanUp.reverse()) await step();
  },
});

export function applyEdits(text: string, edits: Edit[]): string {
  return edits.reduce((before, [pattern, replacement]) => {
    const count = [...before.matchAll(new RegExp(pattern, `${pattern.flags}g`))].length;
    if (count !== 1) {
      throw new Error(`${pattern} matches ${count} times in ${RULES_FILE}, not once. Has the file a new layout?`);
    }
    return before.replace(pattern, replacement);
  }, text);
}

/** Runs the same command as `npm run build`, with the copy's own configuration. */
function runBuild(dir: string): Promise<Omit<Build, 'dir'>> {
  return new Promise((resolve, reject) => {
    const vite = join(dir, 'node_modules/vite/bin/vite.js');
    const child = spawn(process.execPath, [vite, 'build'], { cwd: dir, env: { ...process.env, NO_COLOR: '1' } });
    let output = '';
    for (const stream of [child.stdout, child.stderr]) {
      stream.setEncoding('utf8').on('data', (text: string) => (output += text));
    }
    child.on('error', reject);
    child.on('close', (exitCode) => resolve({ exitCode, output }));
  });
}
