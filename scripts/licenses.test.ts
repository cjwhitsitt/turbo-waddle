// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import { licenseProblems, type Lockfile } from './licenses.ts';

function lockfile(packages: Lockfile['packages']): Lockfile {
  return {
    packages: {
      '': { license: 'Apache-2.0', dependencies: { preact: '1.0.0' } },
      'node_modules/preact': { license: 'MIT' },
      ...packages,
    },
  };
}

describe('licenseProblems', () => {
  it('accepts an approved dependency with an allowed licence', () => {
    expect(licenseProblems(lockfile({}))).toEqual([]);
  });

  it('ignores the licences of development tools', () => {
    const lock = lockfile({ 'node_modules/tool': { license: 'MPL-2.0', dev: true } });
    expect(licenseProblems(lock)).toEqual([]);
  });

  it.each(['MPL-2.0', 'GPL-3.0', '(MIT OR GPL-2.0)', undefined])(
    'rejects a production package with licence %s',
    (license) => {
      const problems = licenseProblems(lockfile({ 'node_modules/preact/node_modules/a': { license } }));
      expect(problems).toHaveLength(1);
      expect(problems[0]).toContain('node_modules/preact/node_modules/a');
    },
  );

  it('rejects a runtime dependency that nobody approved', () => {
    const lock = lockfile({
      '': { dependencies: { preact: '1.0.0', other: '1.0.0' } },
      'node_modules/other': { license: 'MIT' },
    });
    expect(licenseProblems(lock)).toEqual(['other is not an approved runtime dependency.']);
  });
});
