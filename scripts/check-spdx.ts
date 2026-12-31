// SPDX-License-Identifier: Apache-2.0
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { hasHeader, needsHeader } from './spdx.ts';

// Tracked and new files, without anything git ignores.
const files = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], {
  encoding: 'utf8',
})
  .split('\0')
  .filter((file) => needsHeader(file) && existsSync(file));

const missing = files.filter((file) => !hasHeader(file, readFileSync(file, 'utf8')));

if (files.length === 0) {
  console.error('SPDX: found no source files. Run this from the project root.');
  process.exitCode = 1;
} else if (missing.length > 0) {
  console.error('SPDX: these files do not start with "SPDX-License-Identifier: Apache-2.0":');
  for (const file of missing) console.error(`  ${file}`);
  process.exitCode = 1;
} else {
  console.log(`SPDX: ${files.length} source files have the header.`);
}
