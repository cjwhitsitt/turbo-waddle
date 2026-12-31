// SPDX-License-Identifier: Apache-2.0
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { appStoreRules } from '../src/rules-data/index.ts';
import { distProblems, MAX_SCRIPT_BYTES, scriptSize } from './dist.ts';

const DIST = 'dist';

const paths = existsSync(DIST)
  ? readdirSync(DIST, { recursive: true, encoding: 'utf8' }).filter((path) => statSync(join(DIST, path)).isFile())
  : [];
const files = Object.fromEntries(paths.map((path) => [path, readFileSync(join(DIST, path))]));

const { sources, requirements, settings } = appStoreRules;
const links = [
  ...sources,
  ...[...requirements, ...Object.values(settings)].flatMap(({ sourceUrl }) => sourceUrl ?? []),
];
const problems = distProblems(files, links);

if (problems.length > 0) {
  console.error('Built site: there are problems in dist/:');
  for (const problem of problems) console.error(`  ${problem}`);
  process.exitCode = 1;
} else {
  console.log(
    `Built site: ${paths.length} files are fine. JavaScript is ${scriptSize(files)} of ${MAX_SCRIPT_BYTES} bytes compressed.`,
  );
}
