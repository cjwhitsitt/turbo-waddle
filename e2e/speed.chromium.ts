// SPDX-License-Identifier: Apache-2.0
import { expect } from '@playwright/test';
import { fixtureSet } from '../fixtures/manifest.ts';
import { done, dropFolder, open, select, summary, test } from './helpers.ts';

const LIMIT_MS = 3000;
const MB = 1_000_000;

test('checks 100 screenshots within 3 seconds', async ({ page }) => {
  await open(page);
  await select(page, 'iPhone');
  await page.evaluate(() => {
    new MutationObserver((_, observer) => {
      if (!document.querySelector('.summary')?.textContent.includes('Checked 100 files.')) return;
      observer.disconnect();
      // After the results have been drawn
      requestAnimationFrame(() => setTimeout(() => performance.mark('finished')));
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
  });

  await dropFolder(page, fixtureSet('hundred'), [2 * MB, 3 * MB, 4 * MB, 5 * MB]);
  await done(page, 100);
  await expect(summary(page)).toContainText('No problems found by these checks');

  await page.waitForFunction(() => performance.getEntriesByName('finished').length > 0);
  const elapsed = await page.evaluate(() => performance.measure('check', 'dropped', 'finished').duration);
  console.log(`100 screenshots: ${Math.round(elapsed)} ms`);
  expect(elapsed).toBeLessThan(LIMIT_MS);
});
