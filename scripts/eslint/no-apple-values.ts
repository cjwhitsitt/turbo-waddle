// SPDX-License-Identifier: Apache-2.0
import type { Rule } from 'eslint';
import { appStoreRules } from '../../src/rules-data/app-store-rules.ts';

const { groups, platforms } = appStoreRules;
const ids = new Set([...groups, ...platforms].map((entry) => entry.id));
const sizes = new Set<string>(
  groups.flatMap((group) => [...group.screenshotSizes, ...group.previewSizes]),
);

/** The problem with a piece of text, or null. `isWhole` is false for part of a longer template. */
function textProblem(text: string, isWhole: boolean): string | null {
  const trimmed = text.trim();
  if (isWhole && ids.has(trimmed)) return `'${trimmed}' is a group or platform ID`;
  for (const [, width, height] of text.matchAll(/(?<!\d)(\d+)\s*[x×]\s*(\d+)(?!\d)/g)) {
    if (sizes.has(`${width}x${height}`)) return `${width}x${height} is an accepted size`;
  }
  return null;
}

/** The problem with values that stand side by side, or null. The order doesn't matter. */
function numbersProblem(nodes: readonly (object | null)[]): string | null {
  const numbers = nodes.flatMap((node) =>
    node && 'value' in node && typeof node.value === 'number' ? [node.value] : [],
  );
  for (const [index, first] of numbers.entries()) {
    for (const second of numbers.slice(index + 1)) {
      const found = [`${first}x${second}`, `${second}x${first}`].find((size) => sizes.has(size));
      if (found) return `${found} is an accepted size`;
    }
  }
  return null;
}

/** Keeps Apple's group IDs, platform IDs and sizes in the rules file. */
export const noAppleValues: Rule.RuleModule = {
  meta: { type: 'problem', schema: [] },
  create(context) {
    function report(node: Rule.Node, problem: string | null): void {
      if (problem) {
        context.report({ node, message: `${problem}. Take it from the rules data instead.` });
      }
    }

    return {
      Literal(node) {
        if (typeof node.value === 'string') report(node, textProblem(node.value, true));
      },
      JSXText(node: Rule.Node) {
        // ESLint's types don't know JSX.
        report(node, textProblem((node as unknown as { value: string }).value, true));
      },
      TemplateElement(node) {
        const { parent } = node;
        const isWhole = 'quasis' in parent && parent.quasis.length === 1;
        report(node, textProblem(node.value.cooked ?? '', isWhole));
      },
      ObjectExpression(node) {
        const values = node.properties.map((item) => (item.type === 'Property' ? item.value : null));
        report(node, numbersProblem(values));
      },
      ArrayExpression: (node) => report(node, numbersProblem(node.elements)),
      CallExpression: (node) => report(node, numbersProblem(node.arguments)),
      NewExpression: (node) => report(node, numbersProblem(node.arguments)),
    };
  },
};
