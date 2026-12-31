// SPDX-License-Identifier: Apache-2.0
import { expect } from '@playwright/test';
import { fixtureSet } from '../fixtures/manifest.ts';
import { done, fileRow, locale, open, select, test } from './helpers.ts';

// Only Chromium lets a test drag something real into the page. The other browsers get stand-ins
// for the folder's entries in flow.spec.ts.
test('real folders can be dropped', async ({ page }) => {
  await open(page);
  await select(page, 'iPhone');
  const box = (await page.locator('.drop-zone').boundingBox())!;
  const session = await page.context().newCDPSession(page);
  for (const type of ['dragEnter', 'dragOver', 'drop'] as const) {
    await session.send('Input.dispatchDragEvent', {
      type,
      x: box.x + box.width / 2,
      y: box.y + 10,
      data: { items: [], files: [fixtureSet('one-folder-120'), fixtureSet('shots-at-limit')], dragOperationsMask: 1 },
    });
  }
  await done(page, 140);
  await expect(locale(page, 'default').locator('.file')).toHaveCount(120);
  await expect(locale(page, 'ja').locator('.file')).toHaveCount(10);
  await page.getByText('120 files without findings').click();
  await expect(fileRow(page, 'one-folder-120/120.png')).toBeVisible();
});
