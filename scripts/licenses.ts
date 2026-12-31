// SPDX-License-Identifier: Apache-2.0

/** Approved runtime dependencies. Adding one needs the owner's approval. */
const RUNTIME_DEPENDENCIES = ['preact'];

const ALLOWED_LICENSES = ['MIT', 'BSD-2-Clause', 'BSD-3-Clause', 'ISC', 'Apache-2.0'];

interface Package {
  dev?: boolean;
  license?: string;
  dependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
}

export interface Lockfile {
  packages: Record<string, Package>; // the project itself is under ''
}

/** Every package that is installed for production, as a path in the lockfile. */
export function productionPackages(lock: Lockfile): string[] {
  return Object.keys(lock.packages).filter((name) => name !== '' && !lock.packages[name]?.dev);
}

export function licenseProblems(lock: Lockfile): string[] {
  const project = lock.packages[''];
  if (!project) return ['package-lock.json does not describe the project.'];

  const declared = Object.keys({
    ...project.dependencies,
    ...project.optionalDependencies,
    ...project.peerDependencies,
  });
  const unapproved = declared
    .filter((name) => !RUNTIME_DEPENDENCIES.includes(name))
    .map((name) => `${name} is not an approved runtime dependency.`);

  const unlicensed = productionPackages(lock).flatMap((name) => {
    const license = lock.packages[name]?.license ?? 'no licence';
    return ALLOWED_LICENSES.includes(license)
      ? []
      : [`${name} has ${license}; allowed are ${ALLOWED_LICENSES.join(', ')}.`];
  });
  return [...unapproved, ...unlicensed];
}
