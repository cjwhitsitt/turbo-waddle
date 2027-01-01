// SPDX-License-Identifier: Apache-2.0
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { basename, join } from 'node:path';
import { expect, test as base, type Page } from '@playwright/test';
import { fixtureSet } from '../fixtures/manifest.ts';
import type { Platform, Severity } from '../src/contracts/index.ts';
import { appStoreRules } from '../src/rules-data/index.ts';
import type { Report } from '../src/ui/report.ts';

interface TestWindow {
  /** Files sent to the worker, and reads of a file on the page itself. */
  reads: { probes: number; slices: number };
  /** Lets the worker have the next file. Only after `holdWorker`. */
  release(): void;
  crashWorker(): void;
}

interface OtherOrigin {
  url: string;
  hits: string[];
}

export const test = base.extend<{ otherOrigin: OtherOrigin }>({
  /** A server that would answer anyone, so only the browser can stop a request to it. */
  otherOrigin: async ({}, use) => {
    const hits: string[] = [];
    const server = createServer((request, response) => {
      hits.push(request.url ?? '');
      response.writeHead(200, { 'access-control-allow-origin': '*' }).end('ok');
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    await use({ url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, hits });
    server.closeAllConnections();
    server.close();
  },
});

/** Opens the page, counts how often it reads a file, and waits until it is ready. */
export async function open(page: Page, url = '/'): Promise<void> {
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
  await page.goto(url);
  await expect(page.locator('html')).toHaveAttribute('data-ready');
}

export const readsOf = (page: Page) => page.evaluate(() => (window as unknown as TestWindow).reads);

/** Keeps files from the worker until the test releases them one by one. Call before `open`. */
export async function holdWorker(page: Page): Promise<void> {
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

export const release = (page: Page) => page.evaluate(() => (window as unknown as TestWindow).release());

export const crashWorker = (page: Page) =>
  page.evaluate(() => (window as unknown as TestWindow).crashWorker());

/** Collects what breaks the content security policy. Call before `open`. */
export async function recordViolations(page: Page): Promise<string[]> {
  const violations: string[] = [];
  await page.exposeFunction('reportViolation', (directive: string) => violations.push(directive));
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (event) => {
      const { reportViolation } = window as unknown as { reportViolation(name: string): void };
      reportViolation(event.effectiveDirective);
    });
  });
  return violations;
}

/** Collects uncaught errors and what the browser logs as an error, such as a blocked resource. */
export function recordErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  return errors;
}

/** Collects what the page and its worker ask the network for. A `blob:` download stays inside. */
export function recordRequests(page: Page): string[] {
  const requests: string[] = [];
  page.on('request', (request) => {
    if (/^https?:/.test(request.url())) requests.push(request.url());
  });
  page.on('websocket', (socket) => requests.push(socket.url()));
  return requests;
}

/** Runs in the page or in the worker. */
export const tryFetch = (url: string): Promise<string> =>
  fetch(url).then(
    () => 'allowed',
    () => 'blocked',
  );

// What a maintainer can change in the rules file without a change to the tests. Only the data is
// used, never the code that is tested.

export const ALL_PLATFORMS = appStoreRules.platforms.map(({ label }) => label);

/** How many screenshots the sets `shots-at-limit` hold for each locale. */
export const LIMIT = appStoreRules.screenshots.maxPerGroup;

/** What the page says when a platform has no screenshot. */
export function requiredMessage(platform: Platform): string {
  const requirement = appStoreRules.requirements.find((each) => each.platform === platform);
  if (!requirement) throw new Error(`The rules file requires no screenshot for ${platform}.`);
  return requirement.message;
}

/** A valid screenshot for the first display group of a platform. */
export function validShot(platform: Platform): string {
  const group = appStoreRules.groups.find((each) => each.platform === platform);
  const name = readdirSync(fixtureSet('valid-all')).find((file) => file.startsWith(`${group?.id}.`));
  if (!name) throw new Error(`There is no valid screenshot for ${platform}.`);
  return join(fixtureSet('valid-all'), name);
}

/** The rules file's `retrieved` as the page writes it. */
export const RETRIEVED_TEXT = localTime(0, 12).toLocaleDateString('en-US', {
  month: 'long',
  day: 'numeric',
  year: 'numeric',
});

/** A local time some days after the rules were last checked. */
export function localTime(daysAfterRetrieved: number, hours: number, minutes = 0): Date {
  const [year, month, day] = appStoreRules.retrieved.split('-').map(Number);
  return new Date(year!, month! - 1, day! + daysAfterRetrieved, hours, minutes);
}

export async function select(page: Page, ...platforms: string[]): Promise<void> {
  for (const name of platforms) await page.getByRole('checkbox', { name, exact: true }).check();
}

export async function choose(page: Page, button: 'Choose files' | 'Choose a folder', files: string | string[]) {
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: button }).click();
  await (await chooser).setFiles(files);
}

export const summary = (page: Page) => page.getByRole('region', { name: 'Summary' });
export const done = (page: Page, count: number) =>
  expect(summary(page)).toContainText(`Checked ${count} file${count === 1 ? '' : 's'}.`);
export const wholeSet = (page: Page) => page.getByRole('region', { name: 'Whole set' });
export const locale = (page: Page, name: string) =>
  page.getByRole('region', { name: `Locale: ${name}`, exact: true });
export const fileRow = (page: Page, path: string) =>
  page.locator('.file').filter({ has: page.getByText(path, { exact: true }) });

/** A file for the file input that is only in memory. */
export const inMemory = (name: string, buffer: Buffer) => ({ name, mimeType: 'application/octet-stream', buffer });

/** Adds files without the browser's dialog. */
export const addFiles = (page: Page, files: string | string[] | ReturnType<typeof inMemory>[]) =>
  page.locator('input[type=file]').first().setInputFiles(files);

/**
 * Drops a folder with stand-ins for the browser's entries, because no test tool can drop a real
 * folder in every browser. They list at most 100 entries at a time, as Chromium does.
 *
 * `sizes` are used in turn: each file is filled up to that many bytes after the end of its image,
 * because the fixtures are much smaller than real screenshots. Marks `dropped` in the page's
 * performance timeline once the files are prepared.
 */
export async function dropFolder(page: Page, folder: string, sizes: number[] = []): Promise<void> {
  const files = readdirSync(folder, { recursive: true, encoding: 'utf8' })
    .filter((name) => statSync(join(folder, name)).isFile())
    .map((name) => ({
      path: `/${basename(folder)}/${name.replaceAll('\\', '/')}`,
      content: readFileSync(join(folder, name)).toString('base64'),
    }));
  await page.evaluate(
    ({ files, sizes }) => {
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
      const filler = new Uint8Array(Math.max(0, ...sizes)).fill(0x5a);
      for (const [index, { path, content }] of files.entries()) {
        const names = path.split('/').slice(1);
        let parent = root;
        for (const [depth, name] of names.entries()) {
          const isFile = depth === names.length - 1;
          const entry = parent.children.get(name) ?? createEntry(`${parent.fullPath}/${name}`, !isFile);
          parent.children.set(name, entry);
          parent = entry;
        }
        const bytes = Uint8Array.from(atob(content), (character) => character.charCodeAt(0));
        const size = sizes[index % sizes.length] ?? bytes.length;
        const file = new File([bytes, filler.subarray(0, Math.max(0, size - bytes.length))], names.at(-1)!);
        parent.file = (resolve: (file: File) => void) => resolve(file);
      }
      const items = [...root.children.values()].map((entry) => ({
        kind: 'file',
        webkitGetAsEntry: () => entry,
        getAsFile: () => null,
      }));
      const event = new Event('drop', { bubbles: true, cancelable: true });
      Object.defineProperty(event, 'dataTransfer', { value: { items, types: ['Files'] } });
      performance.mark('dropped');
      document.querySelector('.drop-zone')!.dispatchEvent(event);
    },
    { files, sizes },
  );
}

export async function save(page: Page, format: 'JSON' | 'Markdown'): Promise<{ name: string; text: string }> {
  const waiting = page.waitForEvent('download');
  await page.getByRole('button', { name: `Download ${format} report` }).click();
  const download = await waiting;
  return { name: download.suggestedFilename(), text: readFileSync(await download.path(), 'utf8') };
}

/** Everything that was found. The page shows no rule IDs, so this reads the exported report. */
export async function findings(page: Page): Promise<Report['findings']> {
  return (JSON.parse((await save(page, 'JSON')).text) as Report).findings;
}

/** How severe a rule's findings are: one entry for each finding, and none if it didn't fire. */
export async function severities(page: Page, ruleId: string): Promise<Severity[]> {
  return (await findings(page)).filter((finding) => finding.ruleId === ruleId).map(({ severity }) => severity);
}

/** Everything a user can do with a set, from the platforms to both reports. */
export async function runFullFlow(page: Page, folder: string, ambiguousFile: string): Promise<void> {
  await select(page, 'Apple TV', 'Apple Vision Pro', 'Apple Watch');
  await dropFolder(page, folder);
  await done(page, 2);
  await addFiles(page, ambiguousFile);
  await done(page, 3);
  await page.getByLabel(`Display group of ${basename(ambiguousFile)}`).selectOption('Apple TV');
  await page.getByLabel(`Locale of ${basename(ambiguousFile)}`).selectOption('ja');
  await expect(locale(page, 'ja').locator('.file')).toHaveCount(2);
  expect((await save(page, 'JSON')).text).toContain('set.watch-consistent');
  expect((await save(page, 'Markdown')).text).toContain('set.watch-consistent');
}
