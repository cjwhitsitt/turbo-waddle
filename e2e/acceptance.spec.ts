// SPDX-License-Identifier: Apache-2.0
import { readFileSync } from 'node:fs';
import { expect } from '@playwright/test';
import { fixture, fixtureSet } from '../fixtures/manifest.ts';
import {
  addFiles,
  ALL_PLATFORMS,
  choose,
  done,
  fileRow,
  findings,
  inMemory,
  LIMIT,
  locale,
  open,
  readsOf,
  recordRequests,
  requiredMessage,
  runFullFlow,
  select,
  severities,
  summary,
  test,
  tryFetch,
  validShot,
  wholeSet,
} from './helpers.ts';

// The sizes are those of the acceptance tests that the product was specified with. The limit was 10
// there. Tests 8 to 10 are about app previews, which are not checked yet.

test('acceptance 1: a valid set for every platform gives no errors', async ({ page }) => {
  await open(page);
  await select(page, ...ALL_PLATFORMS);
  await choose(page, 'Choose a folder', fixtureSet('valid-all'));
  await expect(summary(page)).toContainText('No problems found by these checks');
  await expect(summary(page)).toContainText('0 errors');
  expect((await findings(page)).filter(({ severity }) => severity === 'error')).toEqual([]);
});

test('acceptance 2: an opaque alpha channel is the only error of a file', async ({ page }) => {
  await open(page);
  await select(page, 'iPhone');
  await choose(page, 'Choose files', fixture('png-opaque-alpha').path);
  await done(page, 1);
  await expect(fileRow(page, 'opaque-alpha.png')).toContainText('1320×2868');
  const errors = (await findings(page)).filter(({ severity, files }) => severity === 'error' && files.length > 0);
  expect(errors.map(({ ruleId }) => ruleId)).toEqual(['shot.alpha']);
});

test('acceptance 3: the fix for a wrong size names the closest size', async ({ page }) => {
  await open(page);
  await select(page, 'iPhone');
  await choose(page, 'Choose files', fixture('png-wrong-size').path);
  await done(page, 1);
  expect(await findings(page)).toContainEqual(
    expect.objectContaining({
      ruleId: 'shot.size',
      severity: 'error',
      message: expect.stringContaining('1319×2868'),
      fix: expect.stringContaining('1320×2868'),
    }),
  );
});

test('acceptance 4: a JPEG named .png gives a warning, and other files are still checked', async ({ page }) => {
  await open(page);
  await select(page, 'iPhone');
  await choose(page, 'Choose files', [fixture('jpeg-named-png').path, fixture('png-opaque-alpha').path]);
  await done(page, 2);
  const byFile = (await findings(page)).filter(({ files }) => files.length > 0);
  expect(byFile.map(({ ruleId, severity, files }) => [files[0]?.path, ruleId, severity])).toEqual([
    ['opaque-alpha.png', 'shot.alpha', 'error'],
    ['jpeg-named.png', 'shot.extension-mismatch', 'warning'],
  ]);
});

test('acceptance 5: only large iPhone screenshots give a warning, and none give an error', async ({ page }) => {
  await open(page);
  await select(page, 'iPhone');
  await choose(page, 'Choose a folder', fixtureSet('iphone-large-only'));
  await done(page, 1);
  expect(await severities(page, 'set.iphone-required')).toEqual(['warning']);

  await page.getByRole('button', { name: 'Clear all' }).click();
  await select(page, 'iPad');
  await choose(page, 'Choose files', validShot('ipad'));
  await done(page, 1);
  expect(await severities(page, 'set.iphone-required')).toEqual(['error']);
});

test('acceptance 6: one more screenshot than the limit is too many, but the limit in each of two locales is not', async ({ page }) => {
  await open(page);
  await select(page, 'iPhone');
  await choose(page, 'Choose a folder', fixtureSet('shots-over-limit'));
  await done(page, LIMIT + 1);
  expect(await severities(page, 'set.shot-count')).toEqual(['error']);

  await page.getByRole('button', { name: 'Clear all' }).click();
  await choose(page, 'Choose a folder', fixtureSet('shots-at-limit'));
  await done(page, 2 * LIMIT);
  await expect(locale(page, 'en-US').locator('.file')).toHaveCount(LIMIT);
  await expect(locale(page, 'ja').locator('.file')).toHaveCount(LIMIT);
  expect(await severities(page, 'set.shot-count')).toEqual([]);
});

test('acceptance 7: Watch screenshots of two sizes in two locales are inconsistent', async ({ page }) => {
  await open(page);
  await select(page, 'Apple Watch');
  await choose(page, 'Choose a folder', fixtureSet('watch-two-sizes'));
  await done(page, 2);
  expect(await severities(page, 'set.watch-consistent')).toEqual(['error']);
});

test('acceptance 11: changing a platform, group or locale updates the results without reading a file', async ({ page }) => {
  await open(page);
  await select(page, 'Apple TV', 'Apple Vision Pro');
  await choose(page, 'Choose files', fixture('png-3840x2160').path);
  await done(page, 1);
  const before = await readsOf(page);
  expect(before.probes).toBe(1);
  await expect(wholeSet(page)).toHaveCount(0);
  expect(await severities(page, 'set.platform-required')).toEqual([]);

  const group = page.getByLabel('Display group of tv-or-vision.png');
  await group.selectOption('Apple TV');
  await expect(wholeSet(page)).toContainText(requiredMessage('visionpro'));
  await expect(group).toBeFocused();
  expect(await severities(page, 'set.platform-required')).toEqual(['error']);
  await group.selectOption('Apple Vision Pro');
  await expect(wholeSet(page)).toContainText(requiredMessage('appletv'));
  // The file is in another section now, but the keyboard user is still at the same control.
  await expect(group).toBeFocused();
  await group.selectOption({ index: 0 });
  await expect(wholeSet(page)).toHaveCount(0);

  const localeControl = page.getByLabel('Locale of tv-or-vision.png');
  await localeControl.selectOption('Another locale…');
  await page.getByLabel('Locale code').fill('french');
  await page.getByRole('button', { name: 'Set locale' }).click();
  await expect(page.getByText('Enter a locale code such as')).toBeVisible();
  await page.getByLabel('Locale code').fill('FR_ca');
  await page.getByLabel('Locale code').press('Enter');
  await expect(locale(page, 'fr-CA').locator('.file')).toHaveCount(1);
  await expect(localeControl).toBeFocused();
  await localeControl.selectOption('default');
  await expect(locale(page, 'default').locator('.file')).toHaveCount(1);

  await page.getByRole('checkbox', { name: 'Apple TV' }).uncheck();
  await expect(group).toHaveCount(0);
  await expect(page.getByRole('heading', { name: /^Apple Vision Pro/ })).toBeVisible();
  await page.getByRole('checkbox', { name: 'Apple Vision Pro' }).uncheck();
  await select(page, 'Mac');
  await expect(fileRow(page, 'tv-or-vision.png')).toContainText('not an accepted size for Mac');
  expect(await readsOf(page)).toEqual(before);
});

test('acceptance 12: everything works offline, without a single request', async ({ page, context, browserName, otherOrigin }) => {
  await open(page);
  const requests = recordRequests(page);
  // The policy doesn't cover the worker, so first show that a request from it would be counted.
  const url = `${otherOrigin.url}/from-worker`;
  expect(await page.workers()[0]?.evaluate(tryFetch, url)).toBe('allowed');
  await expect.poll(() => requests).toEqual([url]);
  requests.length = 0;

  if (browserName === 'webkit') {
    // Playwright's offline mode also stops WebKit from reading a Blob that is only in memory, so
    // no page could read a file. Refusing every request takes the network away without that.
    await context.route(/^https?:/, (route) => route.abort());
    await context.routeWebSocket(/./, (socket) => socket.close());
    expect(await page.evaluate(tryFetch, '/')).toBe('blocked');
    requests.length = 0;
  } else {
    await context.setOffline(true);
    expect(await page.evaluate(() => navigator.onLine)).toBe(false);
  }
  await runFullFlow(page, fixtureSet('watch-two-sizes'), fixture('png-3840x2160').path);
  expect(requests).toEqual([]);
});

test('acceptance 13: a file name that contains HTML is shown as text', async ({ page }) => {
  // Not a fixture, because Windows doesn't allow this name.
  const name = '<img src=x onerror=alert(1)>.png';
  let dialogs = 0;
  page.on('dialog', (dialog) => {
    dialogs += 1;
    void dialog.dismiss();
  });
  await open(page);
  await select(page, 'iPhone');
  const buffer = readFileSync(fixture('png-wrong-size').path);
  await addFiles(page, [inMemory(name, buffer)]);
  await done(page, 1);
  await expect(page.getByText(name, { exact: true })).toBeVisible();
  await expect(page.locator('img')).toHaveCount(0);
  expect(dialogs).toBe(0);
});

// This one needs no build of its own, unlike the tests in rules-file.rules.ts.
test('rules file: the iPhone Duo notice becomes a warning on its date', async ({ page }) => {
  for (const [today, severity] of [
    [new Date(2027, 2, 31, 23, 59), 'info'],
    [new Date(2027, 3, 1, 0, 1), 'warning'],
  ] as const) {
    await page.clock.setFixedTime(today);
    await open(page);
    await select(page, 'iPhone');
    await choose(page, 'Choose a folder', fixtureSet('iphone-large-only'));
    await done(page, 1);
    expect(await severities(page, 'set.duo-upcoming')).toEqual([severity]);
  }
});
