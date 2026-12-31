// SPDX-License-Identifier: Apache-2.0
import { expect, it } from 'vitest';
import { announcement } from './announcement.ts';
import { type AppState, type FileEntry, INITIAL_STATE } from './state.ts';
import type { View } from './view.ts';

const say = (view: Partial<View>, state: Partial<AppState> = {}) =>
  announcement(
    { ...INITIAL_STATE, checker: 'ready', ...state },
    { total: 0, notChecked: [], counts: { error: 0, warning: 0, info: 0 }, ...view } as View,
  );

it('says what is missing', () => {
  expect(say({ phase: 'needs-input' })).toBe('Select at least one platform. Add screenshots.');
  const entries = [{} as FileEntry];
  expect(say({ phase: 'needs-input', total: 1 }, { entries })).toBe('1 file added. Select at least one platform.');
});

it('does not change with every checked file', () => {
  const at = (checked: number) => say({ phase: 'checking', total: 9, checked });
  expect(at(1)).toBe('Checking 9 files.');
  expect(at(2)).toBe(at(1));
});

it('gives the counts at the end', () => {
  expect(say({ phase: 'done', total: 3, counts: { error: 2, warning: 1, info: 0 } })).toBe(
    'Checked 3 files. 2 errors, 1 warning, 0 info.',
  );
  expect(say({ phase: 'done', total: 1, counts: { error: 0, warning: 1, info: 0 } })).toBe(
    'Checked 1 file. No problems found by these checks. 0 errors, 1 warning, 0 info.',
  );
});

it('says that checking stopped', () => {
  expect(say({ phase: 'stopped', notChecked: ['a', 'b'] }, { checker: 'stopped' })).toBe(
    'Checking stopped. 2 files not checked.',
  );
});
