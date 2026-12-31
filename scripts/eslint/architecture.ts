// SPDX-License-Identifier: Apache-2.0
import path from 'node:path';
import type { Rule } from 'eslint';

/**
 * Which folders may import which. Anything not listed here is denied, a file in `src/` outside
 * every folder included. Importing within one folder is always allowed.
 */
const MAY_IMPORT: Record<string, readonly string[]> = {
  'src/contracts': [],
  'src/rules-data': ['src/contracts'],
  'src/probe/image': ['src/contracts'],
  'src/probe/video': ['src/contracts'],
  'src/engine': ['src/contracts'],
  'src/worker': ['src/contracts', 'src/probe/image', 'src/probe/video'],
  'src/ui': ['src/contracts', 'src/engine', 'src/rules-data', 'src/worker'],
};

const UI = 'src/ui';
const TEST_FILE = /(\.test\.tsx?|\.fuzz\.ts)$/;

function isInside(file: string, folder: string): boolean {
  return file === folder || file.startsWith(`${folder}/`);
}

function zoneOf(file: string): string | null {
  const zones = Object.keys(MAY_IMPORT).filter((zone) => isInside(file, zone));
  return zones.sort((a, b) => b.length - a.length)[0] ?? null;
}

/**
 * The problem with an import, or null if it is allowed.
 * `file` is relative to the project root and uses `/`.
 */
export function importProblem(file: string, specifier: string): string | null {
  const zone = zoneOf(file);
  if (!zone) return `${file} is in no folder of the architecture table, so it may not import anything.`;
  const isTest = TEST_FILE.test(file);

  if (!/^\.\.?(\/|$)/.test(specifier)) {
    if (isTest && (specifier === 'vitest' || specifier.startsWith('node:'))) return null;
    if (zone === UI && (specifier === 'preact' || specifier.startsWith('preact/'))) return null;
    return `${zone} may not import '${specifier}'.`;
  }

  const target = path.posix.join(path.posix.dirname(file), specifier);
  if (isTest && isInside(target, 'fixtures')) return null;
  const targetZone = zoneOf(target);
  if (targetZone === zone) return null;
  if (targetZone && MAY_IMPORT[zone]?.includes(targetZone)) return null;
  return `${zone} may not import ${targetZone ?? target}.`;
}

export const architecture: Rule.RuleModule = {
  meta: { type: 'problem', schema: [] },
  create(context) {
    const file = path.relative(context.cwd, context.filename).split(path.sep).join('/');

    /** `source` is the node that names the imported module. */
    function check(source: unknown): void {
      const node = source as Rule.Node | null;
      if (!node) return; // `export { a }` has no source
      let specifier: string | null = null;
      if (node.type === 'Literal' && typeof node.value === 'string') specifier = node.value;
      if (node.type === 'TemplateLiteral' && node.expressions.length === 0) {
        specifier = node.quasis[0]?.value.cooked ?? null;
      }
      const message =
        specifier === null
          ? 'Write the imported path as a plain string, so that it can be checked.'
          : importProblem(file, specifier);
      if (message) context.report({ node, message });
    }

    return {
      Program(node) {
        if (!zoneOf(file)) {
          context.report({ node, message: `${file} is in no folder of the architecture table.` });
        }
      },
      ImportDeclaration: (node) => check(node.source),
      ExportNamedDeclaration: (node) => check(node.source),
      ExportAllDeclaration: (node) => check(node.source),
      ImportExpression: (node) => check(node.source),
      TSImportType: (node: { source: unknown }) => check(node.source),
      // `new URL('./file.ts', import.meta.url)` is how a worker file is named.
      "NewExpression[callee.name='URL'][arguments.1.object.type='MetaProperty']": (
        node: Rule.Node,
      ) => {
        if (node.type === 'NewExpression') check(node.arguments[0]);
      },
      "MemberExpression[object.type='MetaProperty'][property.name='glob']": (node: Rule.Node) => {
        context.report({ node, message: 'import.meta.glob hides which files are imported.' });
      },
    };
  },
};
