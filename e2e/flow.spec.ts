// SPDX-License-Identifier: Apache-2.0
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from '@playwright/test';
import { fixture, fixtureSet } from '../fixtures/manifest.ts';
import { appStoreRules } from '../src/rules-data/index.ts';
import {
  addFiles,
  choose,
  crashWorker,
  done,
  dropFolder,
  fileRow,
  holdWorker,
  inMemory,
  locale,
  open,
  recordErrors,
  release,
  requiredMessage,
  save,
  select,
  summary,
  test,
  wholeSet,
} from './helpers.ts';

test('asks for what is missing before it shows results', async ({ page }) => {
  await open(page);
  await expect(summary(page)).toContainText('Select at least one platform.');
  await expect(summary(page)).toContainText('Add screenshots.');

  await choose(page, 'Choose files', fixture('png-wrong-size').path);
  await expect(summary(page)).toContainText('1 file added.');
  await expect(summary(page)).not.toContainText('Add screenshots.');
  await expect(page.getByRole('heading', { name: 'Results' })).toHaveCount(0);

  await select(page, 'iPhone');
  await done(page, 1);
  await expect(page.getByRole('heading', { name: 'Results' })).toBeVisible();
});

test('shows the problems of chosen files', async ({ page }) => {
  await open(page);
  await select(page, 'iPhone');
  await choose(page, 'Choose files', [
    fixture('png-wrong-size').path,
    fixture('jpeg-named-png').path,
    fixture('webp').path,
    fixture('ds-store').path,
  ]);
  await done(page, 4);

  const wrongSize = fileRow(page, 'wrong-size.png');
  await expect(wrongSize).toContainText('Error');
  await expect(wrongSize).toContainText('1319×2868');
  await expect(wrongSize).toContainText('Fix: Export it at 1320×2868');
  await expect(wrongSize.getByRole('link')).toHaveAttribute('href', /^https:\/\/developer\.apple\.com\//);

  const renamed = fileRow(page, 'jpeg-named.png');
  await expect(renamed).toContainText('Warning');
  await expect(renamed).toContainText('Not an Apple rule');
  await expect(fileRow(page, 'webp.webp')).toContainText('Error');
  await expect(fileRow(page, '.DS_Store')).toContainText('Info');
  await expect(wholeSet(page)).toContainText('Concerns the whole set');
});

test('a chosen folder sets the locales', async ({ page }) => {
  await open(page);
  await select(page, 'iPhone');
  await choose(page, 'Choose a folder', fixtureSet('two-locales'));
  await done(page, 6);
  await expect(locale(page, 'en-US').locator('.file')).toHaveCount(3);
  await expect(locale(page, 'ja').locator('.file')).toHaveCount(3);
  const requirement = appStoreRules.requirements.find(({ ruleId }) => ruleId === 'set.iphone-required');
  const group = appStoreRules.groups.find(({ id }) => requirement?.groupIds.includes(id));
  await expect(locale(page, 'ja').getByRole('heading')).toHaveText([
    'Locale: ja',
    `${group?.label} (3 files)`,
  ]);
  await expect(page.getByText('two-locales/ja/001.png', { exact: true })).toBeVisible();
  await expect(wholeSet(page)).not.toContainText('the limit is');
});

test('a folder with more than 100 files gives the same paths when it is dropped and chosen', async ({ page }) => {
  await open(page);
  await select(page, 'iPhone');
  await dropFolder(page, fixtureSet('one-folder-120'));
  await done(page, 120);
  await expect(locale(page, 'default').locator('.file')).toHaveCount(120);
  await page.getByText('120 files without findings').click();
  await expect(fileRow(page, 'one-folder-120/120.png')).toBeVisible();
  await expect(wholeSet(page)).toContainText('120 screenshots');

  await page.getByRole('button', { name: 'Clear all' }).click();
  await choose(page, 'Choose a folder', fixtureSet('one-folder-120'));
  await done(page, 120);
  await page.getByText('120 files without findings').click();
  await expect(fileRow(page, 'one-folder-120/120.png')).toBeVisible();
});

test('checks thousands of files, and shows them in parts', async ({ page }, testInfo) => {
  const folder = testInfo.outputPath('big');
  for (const [name, count] of [['a', 1200], ['ja', 800]] as const) {
    mkdirSync(join(folder, name), { recursive: true });
    for (let index = 1; index <= count; index += 1) writeFileSync(join(folder, name, `${index}.txt`), 'x');
  }
  const errors = recordErrors(page);
  await open(page);
  await select(page, 'iPhone');
  await dropFolder(page, folder);
  await expect(summary(page)).toContainText('Checked 2000 files.', { timeout: 20_000 });

  const files = locale(page, 'default').locator('.file');
  const more = locale(page, 'default').getByRole('button', { name: /^Show/ });
  await expect(files).toHaveCount(500);

  // It moves to the end, which the list doesn't show yet, but it is still in use.
  const control = page.getByLabel('Locale of big/ja/1.txt');
  await control.selectOption('default');
  await expect(files).toHaveCount(501);
  await expect(control).toBeFocused();
  await control.selectOption('ja');
  await expect(files).toHaveCount(500);

  await more.click();
  await expect(files).toHaveCount(1000);
  await expect(files.nth(500)).toBeFocused();
  await expect(more).toHaveText('Show 200 more files');
  await more.click();
  await expect(files).toHaveCount(1200);
  await expect(more).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('the browser does not open files that are dropped beside the drop zone', async ({ page }) => {
  await open(page);
  const prevented = await page.evaluate(() =>
    ['dragover', 'drop'].map((type) => {
      const dataTransfer = new DataTransfer();
      dataTransfer.items.add(new File(['x'], 'a.png'));
      return !document.body.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer }));
    }),
  );
  expect(prevented).toEqual([true, true]);
  await expect(summary(page)).toContainText('Add screenshots.');
});

test('each file shows its result as it finishes, and the set after the last', async ({ page }) => {
  await holdWorker(page);
  await open(page);
  await select(page, 'iPhone', 'iPad');
  await choose(page, 'Choose a folder', fixtureSet('two-locales'));
  await expect(summary(page)).toContainText('Checked 0 of 6 files');

  await release(page);
  await expect(page.locator('.file')).toHaveCount(1);
  const control = page.locator('.file select').first();
  await control.focus();
  for (let count = 2; count < 6; count += 1) {
    await release(page);
    await expect(page.locator('.file')).toHaveCount(count);
    await expect(wholeSet(page)).toHaveCount(0);
  }
  await release(page);
  await done(page, 6);
  await expect(wholeSet(page)).toContainText(requiredMessage('ipad'));
  await expect(control).toBeFocused();
});

test('says what was not checked when the worker crashes', async ({ page }) => {
  await holdWorker(page);
  await open(page);
  await select(page, 'iPhone', 'iPad');
  await choose(page, 'Choose a folder', fixtureSet('two-locales'));
  await release(page);
  await expect(page.locator('.file')).toHaveCount(1);
  await crashWorker(page);

  await expect(summary(page)).toContainText('Checking stopped');
  await expect(summary(page)).toContainText('could not finish reading two-locales/en-US/002.png');
  await expect(summary(page)).toContainText('5 files not checked:');
  await expect(summary(page).getByRole('listitem').filter({ hasText: 'ja/003.png' })).toBeVisible();
  await expect(page.locator('.file')).toHaveCount(1);
  await expect(wholeSet(page)).toHaveCount(0);
});

test('the same path replaces the earlier file, and a cleared file can be chosen again', async ({ page }) => {
  await open(page);
  await select(page, 'iPhone');
  const { path } = fixture('png-opaque-alpha');
  await choose(page, 'Choose files', path);
  await done(page, 1);
  await expect(fileRow(page, 'opaque-alpha.png')).toContainText('alpha channel');

  const corrected = readFileSync(fixture('png-wrong-size').path);
  await addFiles(page, [inMemory('opaque-alpha.png', corrected)]);
  await expect(fileRow(page, 'opaque-alpha.png')).not.toContainText('alpha channel');
  await done(page, 1);

  await page.getByRole('button', { name: 'Clear all' }).click();
  await expect(page.locator('.file')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Choose files' })).toBeFocused();
  await choose(page, 'Choose files', path);
  await done(page, 1);
});

test('a long list in a finding grows by keyboard, and the reports name every file', async ({ page }, testInfo) => {
  const folder = testInfo.outputPath('many');
  mkdirSync(folder, { recursive: true });
  const shot = readFileSync(join(fixtureSet('two-locales'), 'ja', '001.png'));
  const count = Math.max(520, appStoreRules.screenshots.maxPerGroup + 1);
  for (let index = 1; index <= count; index += 1) writeFileSync(join(folder, `${index}.png`), shot);
  await open(page);
  await select(page, 'iPhone');
  await dropFolder(page, folder);
  await expect(summary(page)).toContainText(`Checked ${count} files.`, { timeout: 20_000 });

  await wholeSet(page).locator('summary').filter({ hasText: `${count} files` }).click();
  const listed = wholeSet(page).locator('.paths li');
  await expect(listed).toHaveCount(500);
  const more = wholeSet(page).getByRole('button', { name: /^Show/ });
  await more.focus();
  await more.press('Enter');
  await expect(listed.nth(500)).toBeFocused();

  // The lists of files on the page still show only a part. The reports don't.
  for (const format of ['JSON', 'Markdown'] as const) {
    const { text } = await save(page, format);
    const named = new Set(text.match(/many\/\d+\.png/g));
    expect(named.size, format).toBe(count);
  }
});
