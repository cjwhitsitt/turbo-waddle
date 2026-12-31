// SPDX-License-Identifier: Apache-2.0
// Temporary: finds out why two tests fail in WebKit. To be removed.
import { readFileSync } from 'node:fs';
import { fixture } from '../fixtures/manifest.ts';
import { addFiles, done, findings, inMemory, open, select, summary, test } from './helpers.ts';

for (const mode of ['online', 'offline', 'aborted'] as const) {
  test(`diagnose reading: ${mode}`, async ({ page, context }) => {
    await open(page);
    await select(page, 'iPhone');
    if (mode === 'offline') await context.setOffline(true);
    if (mode === 'aborted') await context.route('**', (route) => route.abort());
    const path = fixture('png-wrong-size').path;
    const read = await page.evaluate(async () => {
      const attempt = async (blob: Blob) => {
        try {
          return (await blob.arrayBuffer()).byteLength;
        } catch (error) {
          return String(error);
        }
      };
      const url = URL.createObjectURL(new Blob(['abc']));
      return {
        blob: await attempt(new Blob(['abc'])),
        slice: await attempt(new File(['abcdef'], 'a').slice(0, 3)),
        big: await attempt(new Blob([new Uint8Array(3_000_000)])),
        url: url.slice(0, 5),
      };
    });
    console.log(`DIAG ${mode} page`, JSON.stringify(read));
    await addFiles(page, path);
    await done(page, 1);
    console.log(`DIAG ${mode} disk`, (await summary(page).textContent()), await page.locator('.file').allTextContents());
    await addFiles(page, [inMemory('memory.png', readFileSync(path))]);
    await done(page, 2);
    console.log(`DIAG ${mode} both`, JSON.stringify(await page.locator('.file').allTextContents()));
    const saved = await Promise.race([
      findings(page).then((list) => JSON.stringify(list.map(({ ruleId }) => ruleId)), String),
      new Promise((resolve) => setTimeout(() => resolve('no download after 5 s'), 5000)),
    ]);
    console.log(`DIAG ${mode} export`, saved);
  });
}

test('diagnose width', async ({ page }) => {
  await open(page);
  await select(page, 'iPhone', 'iPad', 'Apple TV', 'Apple Vision Pro');
  const buffer = readFileSync(fixture('png-wrong-size').path);
  await addFiles(page, ['png-wrong-size', 'jpeg-named-png', 'png-3840x2160'].map((name) => fixture(name).path));
  await addFiles(page, [inMemory(`${'a_very_long_file_name'.repeat(10)}.png`, buffer)]);
  await done(page, 4);
  await page.getByLabel('Locale of wrong-size.png').selectOption('Another locale…');
  await page.setViewportSize({ width: 320, height: 800 });
  const result = await page.evaluate(() => {
    const root = document.documentElement;
    root.style.fontSize = '200%';
    const excess = () => root.scrollWidth - root.clientWidth;
    const name = (element: Element) =>
      `${element.tagName}.${element.className}#${element.id} "${(element.textContent ?? '').slice(0, 30)}"`;
    const culprits: unknown[] = [];
    const before = excess();
    for (const element of document.querySelectorAll<HTMLElement>('body *')) {
      const display = element.style.display;
      element.style.display = 'none';
      const without = excess();
      element.style.display = display;
      if (without < before) {
        const { left, right } = element.getBoundingClientRect();
        culprits.push([name(element), without, Math.round(left), Math.round(right), element.scrollWidth, element.clientWidth]);
      }
    }
    const hidden = [...document.querySelectorAll('.visually-hidden')].map((element) => {
      const { left, right } = element.getBoundingClientRect();
      return [Math.round(left), Math.round(right), element.scrollWidth];
    });
    return { client: root.clientWidth, scroll: root.scrollWidth, culprits, hidden };
  });
  console.log('DIAG width', JSON.stringify(result, null, 1));
});
