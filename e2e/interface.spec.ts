// SPDX-License-Identifier: Apache-2.0
import { readFileSync } from 'node:fs';
import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { fixture, fixtureSet } from '../fixtures/manifest.ts';

const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa'];

async function open(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-ready');
}

/** Keeps the worker from ever answering about a file, so that the page stays at "checking". */
async function holdWorker(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const { postMessage } = Worker.prototype;
    Worker.prototype.postMessage = function (this: Worker, message: { type: string }) {
      if (message.type !== 'probe') postMessage.call(this, message);
    } as typeof postMessage;
  });
}

async function select(page: Page, ...platforms: string[]): Promise<void> {
  for (const name of platforms) await page.getByRole('checkbox', { name, exact: true }).check();
}

const addFiles = (page: Page, ...names: string[]) =>
  page
    .locator('input[type=file]')
    .first()
    .setInputFiles(names.map((name) => fixture(name).path));
const addFolder = (page: Page, set: string) =>
  page.locator('input[type=file]').nth(1).setInputFiles(fixtureSet(set));

const summary = (page: Page) => page.getByRole('region', { name: 'Summary' });
const status = (page: Page) => page.getByRole('status');

async function save(page: Page, format: 'JSON' | 'Markdown'): Promise<{ name: string; text: string }> {
  const waiting = page.waitForEvent('download');
  await page.getByRole('button', { name: `Download ${format} report` }).click();
  const download = await waiting;
  return { name: download.suggestedFilename(), text: readFileSync(await download.path(), 'utf8') };
}

const violations = async (page: Page) =>
  (await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations.map(({ id, nodes }) => ({
    id,
    targets: nodes.map(({ target }) => target),
  }));

test('says that no problems were found, and still lists the rest', async ({ page }) => {
  await open(page);
  await select(page, 'iPhone', 'iPad', 'Mac', 'Apple TV', 'Apple Vision Pro', 'Apple Watch');
  await addFolder(page, 'valid-all');
  await expect(summary(page)).toContainText('No problems found by these checks');
  await expect(summary(page)).toContainText('These checks cover only screenshots.');
  await expect(status(page)).toContainText('No problems found by these checks. 0 errors');

  await addFiles(page, 'jpeg-named-png');
  await expect(summary(page)).toContainText('1 warning');
  await expect(summary(page)).toContainText('No problems found by these checks');
  await expect(page.locator('.file').filter({ hasText: 'jpeg-named.png' })).toContainText('Warning');

  await addFiles(page, 'png-wrong-size');
  await expect(summary(page)).toContainText('1 error');
  await expect(summary(page)).not.toContainText('No problems found');
});

test('exports both reports without breaking the policy', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await open(page);
  await select(page, 'iPad', 'iPhone');
  await addFiles(page, 'png-wrong-size', 'jpeg-named-png');
  await expect(summary(page)).toContainText('Checked 2 files.');

  const json = await save(page, 'JSON');
  expect(json.name).toBe('media-validator-report.json');
  const report = JSON.parse(json.text);
  expect(report).toMatchObject({
    complete: true,
    rulesRetrieved: expect.stringMatching(/^\d{4}-\d\d-\d\d$/),
    platforms: [
      { id: 'iphone', label: 'iPhone' },
      { id: 'ipad', label: 'iPad' },
    ],
    notChecked: [],
  });
  expect(report.findings).toContainEqual({
    ruleId: 'shot.size',
    severity: 'error',
    files: [{ path: 'wrong-size.png', locale: 'default' }],
    message: expect.stringContaining('1319×2868'),
    fix: expect.stringContaining('1320×2868'),
    sourceUrl: expect.stringMatching(/^https:\/\/developer\.apple\.com\//),
  });

  const markdown = await save(page, 'Markdown');
  expect(markdown.name).toBe('media-validator-report.md');
  expect(markdown.text).toContain('- **Error:** The screenshot is 1319×2868 pixels');
  expect(markdown.text).toContain('`wrong-size.png`');
  expect(markdown.text).toContain('Not an Apple rule');
  expect(errors).toEqual([]);
});

test('stores nothing', async ({ page, context }) => {
  await open(page);
  await select(page, 'iPhone');
  await addFiles(page, 'png-wrong-size');
  await expect(summary(page)).toContainText('Checked 1 file.');
  await save(page, 'JSON');
  expect(await context.cookies()).toEqual([]);
  const stored = await page.evaluate(async () => [
    localStorage.length,
    sessionStorage.length,
    (await indexedDB.databases()).length,
    (await caches.keys()).length,
  ]);
  expect(stored).toEqual([0, 0, 0, 0]);
  await page.reload();
  await expect(summary(page)).toContainText('Add screenshots.');
  await expect(page.locator('.file')).toHaveCount(0);
});

test('shows when the rules were checked, and when they may be out of date', async ({ page }) => {
  const notice = page.getByText('These rules may be out of date.');
  await page.clock.setFixedTime(new Date(2027, 2, 31, 23, 59));
  await open(page);
  await expect(page.getByText('Rules last checked on December 31, 2026')).toBeVisible();
  await expect(page.getByText('not affiliated with Apple')).toBeVisible();
  await expect(notice).toHaveCount(0);

  await page.clock.setFixedTime(new Date(2027, 3, 1, 0, 1));
  await page.reload();
  await expect(notice).toBeVisible();
});

test('starts with clean files closed when there are many', async ({ page }) => {
  await open(page);
  await select(page, 'iPhone');
  await addFolder(page, 'hundred');
  await expect(summary(page)).toContainText('Checked 100 files.');
  // The second is for a display group that no other locale has.
  await addFiles(page, 'png-wrong-size', 'jpeg-named-png');
  await expect(page.getByText('wrong-size.png', { exact: true })).toBeVisible();
  const wholeSet = page.getByRole('region', { name: 'Whole set' });
  const note = wholeSet.getByText('The ja locale has no screenshot');
  await expect(note).toBeHidden();
  await wholeSet.getByText('info findings').click();
  await expect(note).toBeVisible();

  const german = page.getByRole('region', { name: 'Locale: de-DE' });
  const file = german.getByText('hundred/de-DE/001.png', { exact: true });
  await expect(file).toBeHidden();
  await german.getByText('10 files without findings').click();
  await expect(file).toBeVisible();

  // The new section is closed, but not while it holds the control that is being used.
  const control = page.getByLabel('Locale of hundred/de-DE/001.png');
  await control.selectOption('ja');
  await expect(control).toBeFocused();
});

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`accessibility scan, ${colorScheme}`, () => {
    test.use({ colorScheme });

    test('empty and with results', async ({ page }) => {
      await page.clock.setFixedTime(new Date(2030, 0, 1));
      await open(page);
      await expect(page.locator('body')).toHaveCSS(
        'color',
        colorScheme === 'dark' ? 'rgb(232, 234, 238)' : 'rgb(28, 31, 36)',
      );
      expect(await violations(page)).toEqual([]);

      await select(page, 'iPhone', 'iPad', 'Apple TV', 'Apple Vision Pro');
      await addFiles(page, 'png-wrong-size', 'jpeg-named-png', 'ds-store', 'png-3840x2160');
      await expect(summary(page)).toContainText('Checked 4 files.');
      await page.getByLabel('Locale of wrong-size.png').selectOption('Another locale…');
      await page.getByRole('button', { name: 'Set locale' }).click();
      await expect(page.getByRole('alert')).toBeVisible();
      expect(await violations(page)).toEqual([]);
    });

    test('while checking and after it stopped', async ({ page }) => {
      await holdWorker(page);
      await page.clock.install();
      await open(page);
      await select(page, 'iPhone');
      await addFiles(page, 'png-wrong-size', 'jpeg-named-png');
      await expect(page.getByRole('progressbar')).toBeVisible();
      await expect(status(page)).toHaveText('Checking 2 files.');
      expect(await violations(page)).toEqual([]);

      await page.evaluate(() => {
        // The worker answers the ping, so make it look as if it crashed.
        const { postMessage } = Worker.prototype;
        Worker.prototype.postMessage = function (this: Worker, message) {
          if ((message as { type: string }).type === 'ping') this.dispatchEvent(new Event('error'));
          else postMessage.call(this, message);
        } as typeof postMessage;
      });
      await page.clock.runFor(16_000);
      await expect(status(page)).toHaveText('Checking stopped. 2 files not checked.');
      expect(await violations(page)).toEqual([]);
    });
  });
}

test('works with the keyboard alone', async ({ page }) => {
  // Listening early, because the browser needs a moment before it leaves the dialog to the test.
  const chooser = page.waitForEvent('filechooser');
  await open(page);
  const pressTabUntil = async (name: string) => {
    const control = page.getByLabel(name, { exact: true }).or(page.getByRole('button', { name }));
    for (let count = 0; count < 40; count += 1) {
      await page.keyboard.press('Tab');
      const focused = page.locator(':focus');
      const outline = await focused.evaluate((element) => getComputedStyle(element).outlineStyle);
      expect(outline).toBe('solid');
      if (await control.evaluate((element) => element === document.activeElement)) return;
    }
    throw new Error(`Tab never reached ${name}`);
  };
  await pressTabUntil('Apple TV');
  await page.keyboard.press('Space');
  await pressTabUntil('Apple Vision Pro');
  await page.keyboard.press('Space');
  await pressTabUntil('Choose files');
  await page.keyboard.press('Enter');
  await (await chooser).setFiles(fixture('png-3840x2160').path);
  await expect(status(page)).toHaveText('Checked 1 file. No problems found by these checks. 0 errors, 0 warnings, 0 info.');

  await pressTabUntil('Download Markdown report');
  const download = page.waitForEvent('download');
  await page.keyboard.press('Enter');
  await download;
  await pressTabUntil('Display group of tv-or-vision.png');
  await page.keyboard.press('ArrowDown');
  await expect(status(page)).toHaveText('Checked 1 file. 1 error, 0 warnings, 0 info.');
  await expect(page.getByLabel('Display group of tv-or-vision.png')).toBeFocused();
});

test('announces a choice even if the counts stay the same', async ({ page }) => {
  await open(page);
  await select(page, 'Apple TV', 'Apple Vision Pro');
  await addFiles(page, 'png-3840x2160');
  const group = page.getByLabel('Display group of tv-or-vision.png');
  await group.selectOption('Apple TV');
  await expect(status(page)).toContainText('1 error');
  const before = await status(page).locator('p').elementHandle();
  await group.selectOption('Apple Vision Pro');
  await expect(status(page)).toContainText('1 error');
  expect(await before?.evaluate((element) => element.isConnected)).toBe(false);
});

test('fits narrow windows and large text', async ({ page }) => {
  await open(page);
  await select(page, 'iPhone', 'iPad', 'Apple TV', 'Apple Vision Pro');
  await addFiles(page, 'png-wrong-size', 'jpeg-named-png', 'png-3840x2160');
  const long = `${'a_very_long_file_name'.repeat(10)}.png`;
  const buffer = readFileSync(fixture('png-wrong-size').path);
  await page.locator('input[type=file]').first().setInputFiles({ name: long, mimeType: 'image/png', buffer });
  await expect(summary(page)).toContainText('Checked 4 files.');
  await page.getByLabel('Locale of wrong-size.png').selectOption('Another locale…');

  for (const [width, fontSize] of [[360, 100], [320, 100], [640, 200], [320, 200]] as const) {
    await page.setViewportSize({ width, height: 800 });
    await page.evaluate((size) => {
      document.documentElement.style.fontSize = `${size}%`;
    }, fontSize);
    const wide = await page.evaluate(() => {
      const limit = document.documentElement.clientWidth;
      return [...document.querySelectorAll('body *:not(.visually-hidden, .visually-hidden *)')]
        .filter((element) => element.getBoundingClientRect().right > limit + 0.5)
        .map((element) => `${element.tagName} ${element.className}`);
    });
    expect(wide, `${width} px at ${fontSize}%`).toEqual([]);
  }
});

test('keeps the focus when a worse file is sorted before the one in use', async ({ page }) => {
  await open(page);
  await select(page, 'iPhone');
  await addFiles(page, 'jpeg-named-png');
  const control = page.getByLabel('Locale of jpeg-named.png');
  await control.focus();
  await addFiles(page, 'png-opaque-alpha');
  await expect(page.locator('.file').first()).toContainText('opaque-alpha.png');
  await expect(control).toBeFocused();
});
