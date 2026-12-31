// SPDX-License-Identifier: Apache-2.0
import { expect, it } from 'vitest';
import { appStoreRules } from '../src/rules-data/index.ts';
import { assertRules } from './assert-rules.ts';

it('accepts the real rules file', () => {
  expect(() => assertRules()).not.toThrow();
});

it('throws one error that lists every problem', () => {
  const rules = structuredClone(appStoreRules);
  const [group] = rules.groups;
  if (!group) throw new Error('The rules file has no groups.');
  group.fallbackGroupId = 'no-such-group';
  rules.retrieved = 'today';

  expect(() => assertRules(rules)).toThrow(/'today'[^]*no-such-group/);
  expect(() => assertRules(rules)).toThrow(group.id);
});
