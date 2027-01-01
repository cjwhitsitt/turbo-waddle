// SPDX-License-Identifier: Apache-2.0
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, type Page } from '@playwright/test';
import { png } from '../fixtures/encode.ts';
import { fixtureSet } from '../fixtures/manifest.ts';
import { appStoreRules } from '../src/rules-data/index.ts';
import { addFiles, choose, done, fileRow, findings, inMemory, open, select, severities } from './helpers.ts';
import { applyEdits, test } from './rules-variant.ts';

// Each test changes only the rules file, as a maintainer would, and builds the site again. The
// test for the date of a requirement needs no build and is in acceptance.spec.ts.

test('a new platform with one display group appears, and files match it', async ({ page, variants }) => {
  const url = await variants.serve(
    [/^ {2}platforms: \[\n/m, "$&    { id: 'pocket', label: 'Pocket Display' },\n"],
    [
      /^ {2}groups: \[\n/m,
      `$&    {
      id: 'pocket-small',
      platform: 'pocket',
      label: 'Pocket Display (small)',
      screenshotSizes: ['123x457'],
      previewSizes: [],
      fallbackGroupId: null,
      sameSizeAcrossLocales: false,
    },
`,
    ],
  );
  await open(page, url);
  await select(page, 'Pocket Display');
  await addFiles(page, [inMemory('pocket.png', png({ size: { width: 123, height: 457 } }).bytes)]);
  await done(page, 1);
  await expect(page.getByRole('heading', { name: 'Pocket Display (small) (1 file)' })).toBeVisible();
  await expect(fileRow(page, 'pocket.png')).toContainText('123×457');
  expect(await findings(page)).toEqual([]);
});

test('a new screenshot limit changes when the count is reported, and the message', async ({ page, variants }) => {
  const url = await variants.serve([/^( {2}screenshots: \{[^}]*?maxPerGroup: )\d+/m, '$112']);
  const shots = async (count: number) => {
    const bytes = readFileSync(join(fixtureSet('one-folder-120'), '001.png'));
    await addFiles(page, Array.from({ length: count }, (_, index) => inMemory(`${index}.png`, bytes)));
    await done(page, count);
    return (await findings(page)).filter(({ ruleId }) => ruleId === 'set.shot-count');
  };
  await open(page, url);
  await select(page, 'iPhone');
  expect(await shots(12)).toEqual([]);
  expect(await shots(13)).toEqual([
    expect.objectContaining({ severity: 'error', message: expect.stringMatching(/\b13\b.*\blimit is 12\b/) }),
  ]);
});

const IPAD_REQUIREMENT = /^ {4}\{\n {6}ruleId: 'set\.ipad-required',[^]*?^ {4}\},\n/m;

async function checkWithoutIpadScreenshot(page: Page, url: string): Promise<void> {
  await open(page, url);
  await select(page, 'iPhone', 'iPad');
  await choose(page, 'Choose a folder', fixtureSet('iphone-large-only'));
  await done(page, 1);
  // The other requirements still work.
  expect(await severities(page, 'set.iphone-required')).toEqual(['warning']);
}

test('a requirement that is removed is no longer reported', async ({ page, variants }) => {
  await checkWithoutIpadScreenshot(page, await variants.serve([IPAD_REQUIREMENT, '']));
  expect(await severities(page, 'set.ipad-required')).toEqual([]);
});

test('a requirement with another severity is reported with it', async ({ page, variants }) => {
  const url = await variants.serve([/(ruleId: 'set\.ipad-required',[^}]*?severity: )'\w+'/, "$1'warning'"]);
  await checkWithoutIpadScreenshot(page, url);
  expect(await severities(page, 'set.ipad-required')).toEqual(['warning']);
});

test('a fallback that names an unknown group fails the build', async ({ variants }) => {
  const { dir, exitCode, output } = await variants.build([
    /(^ {2}groups: \[\n {4}\{\n {6}id: [^}]*?fallbackGroupId: )(?:'[^']*'|null)/m,
    "$1'no-such-group'",
  ]);
  expect(exitCode).not.toBe(0);
  expect(output).toContain('no-such-group');
  expect(output).toContain(appStoreRules.groups[0]!.id);
  expect(existsSync(join(dir, 'dist'))).toBe(false);
});

test('an edit must match exactly once', () => {
  expect(applyEdits('a: 1, b: 2', [[/a: \d/, 'a: 3']])).toBe('a: 3, b: 2');
  expect(() => applyEdits('a: 1', [[/b: \d/, '']])).toThrow('matches 0 times');
  expect(() => applyEdits('a: 1, a: 2', [[/a: \d/, '']])).toThrow('matches 2 times');
});
