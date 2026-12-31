// SPDX-License-Identifier: Apache-2.0
import { expect } from '@playwright/test';
import { fixture, fixtureSet } from '../fixtures/manifest.ts';
import { open, recordErrors, recordViolations, runFullFlow, test, tryFetch } from './helpers.ts';

const POLICY =
  "default-src 'none'; script-src 'self'; worker-src 'self'; style-src 'self'; img-src 'self' blob:; media-src blob:; connect-src 'none'; form-action 'none'; base-uri 'none'";

test('the page and its worker start without a policy violation', async ({ page }) => {
  const errors = recordErrors(page);
  const violations = await recordViolations(page);
  await open(page);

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
  await expect(page.locator('meta[http-equiv]')).toHaveCount(1);
});

test('the policy blocks a request from the page', async ({ page, otherOrigin }) => {
  const violations = await recordViolations(page);
  await open(page);
  expect(await page.evaluate(tryFetch, otherOrigin.url)).toBe('blocked');
  await expect.poll(() => violations).toEqual(['connect-src']);
  expect(otherOrigin.hits).toEqual([]);
});

test('nothing that a user does breaks the policy', async ({ page }) => {
  const errors = recordErrors(page);
  const violations = await recordViolations(page);
  await open(page);
  await runFullFlow(page, fixtureSet('watch-two-sizes'), fixture('png-3840x2160').path);
  expect(violations).toEqual([]);
  expect(errors).toEqual([]);
});
