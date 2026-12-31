// SPDX-License-Identifier: Apache-2.0
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, test as base, type Page } from '@playwright/test';

const POLICY =
  "default-src 'none'; script-src 'self'; worker-src 'self'; style-src 'self'; img-src 'self' blob:; media-src blob:; connect-src 'none'; form-action 'none'; base-uri 'none'";

interface OtherOrigin {
  url: string;
  hits: string[];
}

const test = base.extend<{ otherOrigin: OtherOrigin }>({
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

/** Opens the page, waits until it is ready, and returns the violations seen so far and later. */
async function open(page: Page): Promise<string[]> {
  const violations: string[] = [];
  await page.exposeFunction('reportViolation', (directive: string) => violations.push(directive));
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (event) => {
      const { reportViolation } = window as unknown as { reportViolation(name: string): void };
      reportViolation(event.effectiveDirective);
    });
  });
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-ready');
  return violations;
}

/** Runs in the page or in the worker. */
const tryFetch = (url: string): Promise<string> =>
  fetch(url).then(
    () => 'allowed',
    () => 'blocked',
  );

test('the page and its worker start without a policy violation', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });

  const violations = await open(page);

  await expect(page.getByRole('heading', { name: 'Media Validator' })).toBeVisible();
  expect(page.workers()).toHaveLength(1);
  expect(violations).toEqual([]);
  expect(errors).toEqual([]);
});

test('the policy is the first element of the head', async ({ page }) => {
  await open(page);
  const first = page.locator('head > :first-child');
  await expect(first).toHaveAttribute('http-equiv', 'Content-Security-Policy');
  await expect(first).toHaveAttribute('content', POLICY);
});

test('the policy blocks a request from the page', async ({ page, otherOrigin }) => {
  const violations = await open(page);
  expect(await page.evaluate(tryFetch, otherOrigin.url)).toBe('blocked');
  await expect.poll(() => violations).toEqual(['connect-src']);
  expect(otherOrigin.hits).toEqual([]);
});

// The meta tag does not cover the worker, so tests that expect zero requests must be able to see
// one that the worker makes.
test('a request from the worker is counted', async ({ page, otherOrigin }) => {
  await open(page);
  const requests: string[] = [];
  page.on('request', (request) => requests.push(request.url()));

  const url = `${otherOrigin.url}/from-worker`;
  expect(await page.workers()[0]?.evaluate(tryFetch, url)).toBe('allowed');
  await expect.poll(() => requests).toEqual([url]);
});

test('the skeleton worker answers unsupported for every file', async ({ page }) => {
  await page.addInitScript(() => {
    const Original = window.Worker;
    window.Worker = class extends Original {
      constructor(...args: ConstructorParameters<typeof Worker>) {
        super(...args);
        (window as unknown as { probeWorker: Worker }).probeWorker = this;
      }
    };
  });
  await open(page);

  const answer = await page.evaluate(
    () =>
      new Promise((resolve) => {
        const { probeWorker } = window as unknown as { probeWorker: Worker };
        probeWorker.addEventListener('message', (event) => resolve(event.data));
        probeWorker.postMessage({ type: 'probe', id: 'a', file: new Blob(['x']), name: 'a.png' });
      }),
  );
  expect(answer).toMatchObject({ type: 'result', id: 'a', probe: { ok: false, reason: 'unsupported' } });
});
