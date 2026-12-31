// SPDX-License-Identifier: Apache-2.0
// Temporary: finds what makes the page scroll sideways in WebKit. To be removed.
import { readFileSync } from 'node:fs';
import { fixture } from '../fixtures/manifest.ts';
import { addFiles, done, inMemory, open, select, test } from './helpers.ts';

for (const sequence of [true, false]) {
  test(`diagnose width, sequence ${sequence}`, async ({ page }) => {
    await open(page);
    await select(page, 'iPhone', 'iPad', 'Apple TV', 'Apple Vision Pro');
    const buffer = readFileSync(fixture('png-wrong-size').path);
    await addFiles(page, ['png-wrong-size', 'jpeg-named-png', 'png-3840x2160'].map((name) => fixture(name).path));
    await addFiles(page, [inMemory(`${'a_very_long_file_name'.repeat(10)}.png`, buffer)]);
    await done(page, 4);
    await page.getByLabel('Locale of wrong-size.png').selectOption('Another locale…');
    const steps = [[360, 100], [320, 100], [640, 200], [320, 200]] as const;
    for (const [width, size] of sequence ? steps : steps.slice(3)) {
      await page.setViewportSize({ width, height: 800 });
      await page.evaluate((value) => {
        document.documentElement.style.fontSize = `${value}%`;
      }, size);
    }
    const result = await page.evaluate(() => {
      const root = document.documentElement;
      const excess = () => root.scrollWidth - root.clientWidth;
      const before = excess();
      const culprits: unknown[] = [];
      for (const element of document.querySelectorAll<HTMLElement>('body *')) {
        const display = element.style.display;
        element.style.display = 'none';
        const without = excess();
        element.style.display = display;
        const after = excess();
        if (without < before || after !== before) {
          const { left, right, height } = element.getBoundingClientRect();
          culprits.push([`${element.tagName}.${element.className}#${element.id}`, without, after, left, right, height]);
        }
      }
      const tries: Record<string, number> = {};
      const sheet = new CSSStyleSheet();
      document.adoptedStyleSheets = [sheet];
      for (const css of [
        'select { overflow: hidden }',
        'select { overflow: clip }',
        'select { width: 100% }',
        'select { min-width: 0; flex: 0 1 auto }',
        'select { appearance: none }',
        'select { text-overflow: ellipsis }',
        '.control { display: block }',
        '.controls { display: block }',
        '.file { display: block }',
        '.controls { overflow: clip }',
        '.control { overflow: clip }',
        '.visually-hidden { left: 0 }',
        '.visually-hidden { display: none }',
        'option { display: none }',
        '.path { overflow-wrap: anywhere }',
      ]) {
        sheet.replaceSync(css);
        tries[css] = excess();
      }
      sheet.replaceSync('');
      return { before, end: excess(), culprits, tries };
    });
    console.log(`DIAG ${sequence}`, JSON.stringify(result));
  });
}
