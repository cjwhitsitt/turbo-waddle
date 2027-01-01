// SPDX-License-Identifier: Apache-2.0
import { mkdirSync, readFileSync } from 'node:fs';
import { AxeBuilder } from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';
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
  localTime,
  open,
  recordErrors,
  RETRIEVED_TEXT,
  release,
  runFullFlow,
  save,
  select,
  severities,
  summary,
  test,
  wholeSet,
} from './helpers.ts';

const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa'];

const status = (page: Page) => page.getByRole('status');
const addFixtures = (page: Page, ...names: string[]) =>
  addFiles(page, names.map((name) => fixture(name).path));

const violations = async (page: Page) =>
  (await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations.map(({ id, nodes }) => ({
    id,
    targets: nodes.map(({ target }) => target),
  }));

test('says that no problems were found, and still lists the rest', async ({ page }) => {
  await open(page);
  await select(page, 'iPhone');
  await addFixtures(page, 'jpeg-named-png');
  await done(page, 1);
  await expect(summary(page)).toContainText('No problems found by these checks');
  await expect(summary(page)).toContainText('These checks cover only screenshots.');
  await expect(status(page)).toContainText('No problems found by these checks. 0 errors');
  await expect(fileRow(page, 'jpeg-named.png')).toContainText('Warning');
  await expect(wholeSet(page)).toContainText('Warning');

  // A locale without a screenshot that another one has is a note on any date.
  await select(page, 'Apple TV');
  await addFixtures(page, 'png-3840x2160');
  await page.getByLabel('Locale of tv-or-vision.png').selectOption('Another locale…');
  await page.getByLabel('Locale code').fill('ja');
  await page.getByLabel('Locale code').press('Enter');
  await expect(wholeSet(page)).toContainText('Info The ja locale has no screenshot');
  await expect(wholeSet(page)).toContainText('Warning');
  await expect(summary(page)).toContainText('No problems found by these checks');

  await addFixtures(page, 'png-wrong-size');
  await expect(summary(page)).toContainText('1 error');
  await expect(summary(page)).not.toContainText('No problems found');
});

test('exports both reports without breaking the policy', async ({ page }) => {
  const errors = recordErrors(page);
  await open(page);
  await select(page, 'iPad', 'iPhone');
  await addFixtures(page, 'png-wrong-size', 'jpeg-named-png');
  await expect(summary(page)).toContainText('Checked 2 files.');

  const json = await save(page, 'JSON');
  expect(json.name).toBe('media-validator-report.json');
  const report = JSON.parse(json.text);
  expect(report).toMatchObject({
    complete: true,
    rulesRetrieved: appStoreRules.retrieved,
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
  expect(markdown.text).toContain('- Platforms: iPhone, iPad\n');
  expect(markdown.text).toContain(`Rules last checked on ${RETRIEVED_TEXT}\n`);
  // Both reports have everything that the page counts.
  expect(report.findings.length).toBeGreaterThan(3);
  for (const { ruleId } of report.findings) expect(markdown.text).toContain(`Rule: \`${ruleId}\``);
  const total = (await summary(page).locator('.counts li').allTextContents())
    .map((text) => Number.parseInt(text, 10))
    .reduce((sum, count) => sum + count, 0);
  expect(report.findings).toHaveLength(total);
  expect(errors).toEqual([]);
});

test('stores nothing', async ({ page, context }) => {
  await open(page);
  await runFullFlow(page, fixtureSet('watch-two-sizes'), fixture('png-3840x2160').path);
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
  const { staleAfterDays } = appStoreRules;
  await page.clock.setFixedTime(localTime(staleAfterDays, 23, 59));
  await open(page);
  await expect(page.getByText(`Rules last checked on ${RETRIEVED_TEXT}`)).toBeVisible();
  await expect(page.getByText('not affiliated with Apple')).toBeVisible();
  await expect(notice).toHaveCount(0);

  await page.clock.setFixedTime(localTime(staleAfterDays + 1, 0, 1));
  await page.reload();
  await expect(notice).toBeVisible();
});

test('starts with clean files closed when there are many', async ({ page }) => {
  await open(page);
  await select(page, 'iPhone');
  await choose(page, 'Choose a folder', fixtureSet('hundred'));
  await expect(summary(page)).toContainText('Checked 100 files.');
  // The second is for a display group that no other locale has.
  await addFixtures(page, 'png-wrong-size', 'jpeg-named-png');
  await expect(page.getByText('wrong-size.png', { exact: true })).toBeVisible();
  const note = wholeSet(page).getByText('The ja locale has no screenshot');
  await expect(note).toBeHidden();
  await wholeSet(page).getByText('info findings').click();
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
      await addFixtures(page, 'png-wrong-size', 'jpeg-named-png', 'ds-store', 'png-3840x2160');
      await expect(summary(page)).toContainText('Checked 4 files.');
      await page.getByLabel('Locale of wrong-size.png').selectOption('Another locale…');
      await page.getByRole('button', { name: 'Set locale' }).click();
      await expect(page.getByRole('alert')).toBeVisible();
      expect(await violations(page)).toEqual([]);
    });

    test('while checking and after it stopped', async ({ page }) => {
      await holdWorker(page);
      await open(page);
      await select(page, 'iPhone');
      await addFixtures(page, 'png-wrong-size', 'jpeg-named-png');
      await expect(page.getByRole('progressbar')).toBeVisible();
      await expect(status(page)).toHaveText('Checking 2 files.');
      expect(await violations(page)).toEqual([]);

      await crashWorker(page);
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

test('announces the end and the counts after a folder without files', async ({ page }, testInfo) => {
  const folder = testInfo.outputPath('empty');
  mkdirSync(folder, { recursive: true });
  await holdWorker(page);
  await open(page);
  await select(page, 'iPhone');
  await addFixtures(page, 'png-wrong-size');
  await dropFolder(page, folder);
  await expect(status(page)).toContainText('There were no files in what you added.');
  await release(page);
  await done(page, 1);
  await expect(status(page)).toContainText(/Checked 1 file\. \d+ errors?,/);
});

test('shows a hidden character in a message instead of obeying it', async ({ page }) => {
  await open(page);
  await select(page, 'iPhone');
  await addFiles(page, [inMemory('shot.x\u202egnp', readFileSync(fixture('png-opaque-alpha').path))]);
  await done(page, 1);
  const messages = page.locator('.file .finding');
  await expect(messages.filter({ hasText: 'The file name ends in' })).toContainText('ends in .x\\u202egnp, but');
  for (const text of await messages.allTextContents()) expect(text).not.toContain('\u202e');
});

test('takes only real scripts and regions as a locale', async ({ page }) => {
  await open(page);
  await select(page, 'iPhone');
  await addFixtures(page, 'jpeg-named-png');
  const control = page.getByLabel('Locale of jpeg-named.png');
  for (const [typed, expected] of [['my-apps', null], ['is-ok', null], ['en-uk', 'en-UK'], ['zh-hant-tw', 'zh-Hant-TW']] as const) {
    await control.selectOption('Another locale…');
    await page.getByLabel('Locale code').fill(typed);
    await page.getByLabel('Locale code').press('Enter');
    if (expected === null) await expect(page.getByRole('alert')).toBeVisible();
    else await expect(control).toHaveValue(expected);
  }
});

test('announces a choice even if the counts stay the same', async ({ page }) => {
  await open(page);
  await select(page, 'Apple TV', 'Apple Vision Pro');
  await addFixtures(page, 'png-3840x2160');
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
  await addFixtures(page, 'png-wrong-size', 'jpeg-named-png', 'png-3840x2160');
  const long = `${'a_very_long_file_name'.repeat(10)}.png`;
  const buffer = readFileSync(fixture('png-wrong-size').path);
  await addFiles(page, [inMemory(long, buffer)]);
  await expect(summary(page)).toContainText('Checked 4 files.');
  await page.getByLabel('Locale of wrong-size.png').selectOption('Another locale…');

  // Fonts differ between systems. This makes any of them wider than the widest one in use.
  const setLetterSpacing = (value: string) =>
    page.evaluate((spacing) => {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(`* { letter-spacing: ${spacing} !important; }`);
      document.adoptedStyleSheets = [sheet];
    }, value);

  for (const spacing of ['normal', '0.15em']) {
    await setLetterSpacing(spacing);
    for (const [width, fontSize] of [[360, 100], [320, 100], [640, 200], [320, 200]] as const) {
      await page.setViewportSize({ width, height: 800 });
      await page.evaluate((size) => {
        document.documentElement.style.fontSize = `${size}%`;
      }, fontSize);
      const wide = await page.evaluate(() => {
        const limit = document.documentElement.clientWidth;
        const outside = [...document.querySelectorAll('body *:not(.visually-hidden, .visually-hidden *)')]
          .filter((element) => {
            const { left, right } = element.getBoundingClientRect();
            return left < -0.5 || right > limit + 0.5;
          })
          .map((element) => `${element.tagName} ${element.className}`);
        return document.documentElement.scrollWidth > limit ? [...outside, 'The page scrolls sideways.'] : outside;
      });
      expect(wide, `${width} px at ${fontSize}%, letter spacing ${spacing}`).toEqual([]);
    }
  }
});

test('keeps the focus when a worse file is sorted before the one in use', async ({ page }) => {
  await open(page);
  await select(page, 'iPhone');
  await addFixtures(page, 'jpeg-named-png');
  const control = page.getByLabel('Locale of jpeg-named.png');
  await control.focus();
  await addFixtures(page, 'png-opaque-alpha');
  await expect(page.locator('.file').first()).toContainText('opaque-alpha.png');
  await expect(control).toBeFocused();
});

// The dates in the rules are those of the user's calendar. In UTC, where CI runs, a page that
// took the date in UTC would look right, so these browsers are far from it.
for (const { timezoneId, time, daysAhead } of [
  // Already the next day there
  { timezoneId: 'Asia/Tokyo', time: 'T15:30:00Z', daysAhead: 1 },
  // Still the day before there
  { timezoneId: 'America/Los_Angeles', time: 'T05:00:00Z', daysAhead: -1 },
]) {
  test.describe(`in ${timezoneId}`, () => {
    test.use({ timezoneId });

    /** The instant at which it is this day there, and another day in UTC. */
    const instantOn = (day: string, daysLater = 0) => {
      const date = new Date(`${day}${time}`);
      date.setUTCDate(date.getUTCDate() + daysLater - daysAhead);
      return date;
    };

    test('the local date decides what applies', async ({ page }) => {
      const isAhead = daysAhead > 0;
      const { retrieved, staleAfterDays } = appStoreRules;
      // The first day of the notice where it is later than in UTC, else the last day without it
      await page.clock.setFixedTime(instantOn(retrieved, staleAfterDays + (isAhead ? 1 : 0)));
      await open(page);
      await expect(page.getByText('These rules may be out of date.')).toHaveCount(isAhead ? 1 : 0);

      await page.clock.setFixedTime(instantOn(isAhead ? '2027-04-01' : '2027-03-31'));
      await page.reload();
      await select(page, 'iPhone');
      await addFixtures(page, 'png-wrong-size');
      await done(page, 1);
      expect(await severities(page, 'set.duo-upcoming')).toEqual([isAhead ? 'warning' : 'info']);
    });
  });
}
