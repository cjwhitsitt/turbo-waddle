// SPDX-License-Identifier: Apache-2.0
import { readFileSync } from 'node:fs';
import { expect } from '@playwright/test';
import { fixture, fixtureSet } from '../fixtures/manifest.ts';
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
  release,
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
  await choose(page, 'Choose a folder', fixtureSet('shots-at-limit'));
  await done(page, 20);
  await expect(locale(page, 'en-US').locator('.file')).toHaveCount(10);
  await expect(locale(page, 'ja').locator('.file')).toHaveCount(10);
  await expect(locale(page, 'ja').getByRole('heading')).toHaveText([
    'Locale: ja',
    'iPhone with Dynamic Island (medium display) (10 files)',
  ]);
  await expect(page.getByText('shots-at-limit/ja/001.png', { exact: true })).toBeVisible();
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
  await choose(page, 'Choose a folder', fixtureSet('shots-at-limit'));
  await expect(summary(page)).toContainText('Checked 0 of 20 files');

  await release(page);
  await expect(page.locator('.file')).toHaveCount(1);
  const control = page.locator('.file select').first();
  await control.focus();
  for (let count = 2; count < 20; count += 1) {
    await release(page);
    await expect(page.locator('.file')).toHaveCount(count);
    await expect(wholeSet(page)).toHaveCount(0);
  }
  await release(page);
  await done(page, 20);
  await expect(wholeSet(page)).toContainText('There is no screenshot for iPad');
  await expect(control).toBeFocused();
});

test('says what was not checked when the worker crashes', async ({ page }) => {
  await holdWorker(page);
  await open(page);
  await select(page, 'iPhone', 'iPad');
  await choose(page, 'Choose a folder', fixtureSet('shots-at-limit'));
  await release(page);
  await expect(page.locator('.file')).toHaveCount(1);
  await crashWorker(page);

  await expect(summary(page)).toContainText('Checking stopped');
  await expect(summary(page)).toContainText('could not finish reading shots-at-limit/en-US/002.png');
  await expect(summary(page)).toContainText('19 files not checked:');
  await expect(summary(page).getByRole('listitem').filter({ hasText: 'ja/010.png' })).toBeVisible();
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
