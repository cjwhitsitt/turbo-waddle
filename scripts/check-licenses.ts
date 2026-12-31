// SPDX-License-Identifier: Apache-2.0
import { readFileSync } from 'node:fs';
import { licenseProblems, productionPackages, type Lockfile } from './licenses.ts';

const lock = JSON.parse(readFileSync('package-lock.json', 'utf8')) as Lockfile;
const problems = licenseProblems(lock);

if (problems.length > 0) {
  console.error('Licences: runtime dependencies have problems:');
  for (const problem of problems) console.error(`  ${problem}`);
  process.exitCode = 1;
} else {
  console.log(`Licences: ${productionPackages(lock).length} runtime package(s), all allowed.`);
}
