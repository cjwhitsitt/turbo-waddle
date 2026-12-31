// SPDX-License-Identifier: Apache-2.0
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { fixture, fixtureSet } from '../fixtures/manifest.ts';

interface TestWindow {
  /** Files sent to the worker, and reads of a file on the page itself. */
  reads: { probes: number; slices: number };
  /** Lets the worker have the next file. Only after `holdWorker`. */
  release(): void;
  crashWorker(): void;
}

async function open(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const reads = { probes: 0, slices: 0 };
    (window as unknown as TestWindow).reads = reads;
    const { postMessage } = Worker.prototype;
    Worker.prototype.postMessage = function (this: Worker, message: { type: string }) {
      if (message.type === 'probe') reads.probes += 1;
      postMessage.call(this, message);
    } as typeof postMessage;
    for (const name of ['slice', 'arrayBuffer', 'text', 'stream'] as const) {
      const original = Blob.prototype[name] as (...args: unknown[]) => unknown;
      Object.assign(Blob.prototype, {
        [name](this: Blob, ...args: unknown[]) {
          reads.slices += 1;
          return original.apply(this, args);
        },
      });
    }
  });
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-ready');
}

const readsOf = (page: Page) => page.evaluate(() => (window as unknown as TestWindow).reads);

/** Keeps files from the worker until the test releases them one by one. Call before `open`. */
async function holdWorker(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const held: (() => void)[] = [];
    let worker: Worker | undefined;
    const { postMessage } = Worker.prototype;
    Worker.prototype.postMessage = function (this: Worker, message: { type: string }) {
      worker = this; // eslint-disable-line @typescript-eslint/no-this-alias
      const send = () => postMessage.call(this, message);
      if (message.type === 'probe') held.push(send);
      else send();
    } as typeof postMessage;
    Object.assign(window, {
      release: () => held.shift()?.(),
      crashWorker: () => worker?.dispatchEvent(new Event('error')),
    });
  });
}

const release = (page: Page) => page.evaluate(() => (window as unknown as TestWindow).release());

async function select(page: Page, ...platforms: string[]): Promise<void> {
  for (const name of platforms) await page.getByRole('checkbox', { name, exact: true }).check();
}

async function choose(page: Page, button: 'Choose files' | 'Choose a folder', files: string | string[]) {
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: button }).click();
  await (await chooser).setFiles(files);
}

const summary = (page: Page) => page.getByRole('region', { name: 'Summary' });
const done = (page: Page, count: number) =>
  expect(summary(page)).toContainText(`Checked ${count} file${count === 1 ? '' : 's'}.`);
const wholeSet = (page: Page) => page.getByRole('region', { name: 'Whole set' });
const locale = (page: Page, name: string) =>
  page.getByRole('region', { name: `Locale: ${name}`, exact: true });
const fileRow = (page: Page, path: string) =>
  page.locator('.file').filter({ has: page.getByText(path, { exact: true }) });

/**
 * Drops a folder with stand-ins for the browser's entries, because no test tool can drop a real
 * folder in every browser. They list at most 100 entries at a time, as Chromium does.
 */
async function dropFolder(page: Page, folder: string, target = '.drop-zone'): Promise<void> {
  const files = readdirSync(folder, { recursive: true, encoding: 'utf8' })
    .filter((name) => statSync(join(folder, name)).isFile())
    .map((name) => ({
      path: `/${basename(folder)}/${name.replaceAll('\\', '/')}`,
      content: readFileSync(join(folder, name)).toString('base64'),
    }));
  await page.evaluate(
    ({ files, target }) => {
      type Entry = { fullPath: string; isDirectory: boolean; children: Map<string, Entry>; [key: string]: unknown };
      const createEntry = (fullPath: string, isDirectory: boolean): Entry => {
        const children = new Map<string, Entry>();
        const createReader = () => {
          const rest = [...children.values()];
          return { readEntries: (resolve: (list: Entry[]) => void) => resolve(rest.splice(0, 100)) };
        };
        return { fullPath, isDirectory, children, createReader };
      };
      const root = createEntry('', true);
      for (const { path, content } of files) {
        const names = path.split('/').slice(1);
        let parent = root;
        for (const [index, name] of names.entries()) {
          const isFile = index === names.length - 1;
          const entry = parent.children.get(name) ?? createEntry(`${parent.fullPath}/${name}`, !isFile);
          parent.children.set(name, entry);
          parent = entry;
        }
        const bytes = Uint8Array.from(atob(content), (character) => character.charCodeAt(0));
        parent.file = (resolve: (file: File) => void) => resolve(new File([bytes], names.at(-1)!));
      }
      const items = [...root.children.values()].map((entry) => ({
        kind: 'file',
        webkitGetAsEntry: () => entry,
        getAsFile: () => null,
      }));
      const event = new Event('drop', { bubbles: true, cancelable: true });
      Object.defineProperty(event, 'dataTransfer', { value: { items, types: ['Files'] } });
      document.querySelector(target)!.dispatchEvent(event);
    },
    { files, target },
  );
}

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
  await expect(page.getByText('shots-at-limit/ja/001.png', { exact: true })).toBeVisible();
  await expect(wholeSet(page)).not.toContainText('the limit is');
});

test('a dropped folder gives the same paths and is read to its end', async ({ page }) => {
  await open(page);
  await select(page, 'iPhone');
  await dropFolder(page, fixtureSet('one-folder-120'));
  await done(page, 120);
  await expect(locale(page, 'default').locator('.file')).toHaveCount(120);
  await page.getByText('120 files without findings').click();
  await expect(fileRow(page, 'one-folder-120/120.png')).toBeVisible();
  await expect(wholeSet(page)).toContainText('120 screenshots');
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

test('platform, group and locale changes update the results without reading a file', async ({ page }) => {
  await open(page);
  await select(page, 'Apple TV', 'Apple Vision Pro');
  await choose(page, 'Choose files', fixture('png-3840x2160').path);
  await done(page, 1);
  const before = await readsOf(page);
  expect(before.probes).toBe(1);
  await expect(wholeSet(page)).toHaveCount(0);

  const group = page.getByLabel('Display group of tv-or-vision.png');
  await group.selectOption('Apple TV');
  await expect(wholeSet(page)).toContainText('There is no Apple Vision Pro screenshot.');
  await expect(group).toBeFocused();
  await group.selectOption('Apple Vision Pro');
  await expect(wholeSet(page)).toContainText('There is no Apple TV screenshot.');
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
  await page.evaluate(() => (window as unknown as TestWindow).crashWorker());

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
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles({ name: 'opaque-alpha.png', mimeType: 'image/png', buffer: corrected });
  await expect(fileRow(page, 'opaque-alpha.png')).not.toContainText('alpha channel');
  await done(page, 1);

  await page.getByRole('button', { name: 'Clear all' }).click();
  await expect(page.locator('.file')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Choose files' })).toBeFocused();
  await choose(page, 'Choose files', path);
  await done(page, 1);
});

test('shows a file name that contains HTML as text', async ({ page }) => {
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
  await page.locator('input[type=file]').first().setInputFiles({ name, mimeType: 'image/png', buffer });
  await done(page, 1);
  await expect(page.getByText(name, { exact: true })).toBeVisible();
  await expect(page.locator('img')).toHaveCount(0);
  expect(dialogs).toBe(0);
});
