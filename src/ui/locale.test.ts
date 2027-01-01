// SPDX-License-Identifier: Apache-2.0
import { expect, it } from 'vitest';
import { localeFromPath, normalizeLocale } from './locale.ts';

it.each([
  ['en-US/a.png', 'en-US'],
  ['screenshots/en-US/iphone/a.png', 'en-US'],
  ['ja/en-US/a.png', 'en-US'],
  ['en-US/ja/iphone/a.png', 'ja'],
  ['ja/a.png', 'ja'],
  ['zh-Hans/a.png', 'zh-Hans'],
  ['ZH_hans_cn/a.png', 'zh-Hans-CN'],
  ['pt_BR/a.png', 'pt-BR'],
  ['EN-us/a.png', 'en-US'],
  ['es-419/a.png', 'es-419'],
  ['sr-Cyrl/a.png', 'sr-Cyrl'],
  ['en-UK/a.png', 'en-UK'],
])('finds the locale in %s', (path, locale) => {
  expect(localeFromPath(path)).toBe(locale);
});

it.each([
  'a.png',
  'en-US', // a file, not a folder
  'shots/ja.png',
  'tv/a.png',
  'mac/a.png',
  'xx-US/a.png',
  'en-/a.png',
  'en-USA/a.png',
  'english/a.png',
  'en US/a.png',
  'my-apps/a.png',
  'id-card/a.png',
  'no-text/a.png',
  'my-apps-US/a.png',
  'is-ok/a.png',
])('finds no locale in %s', (path) => {
  expect(localeFromPath(path)).toBe('default');
});

it('normalizes a typed locale', () => {
  expect(normalizeLocale(' FR_ca ')).toBe('fr-CA');
  expect(normalizeLocale('French')).toBeNull();
  expect(normalizeLocale('')).toBeNull();
});

// The locales of App Store Connect, each of which a folder can be named after.
it.each(
  `ar-SA bn-BD ca cs da de-DE el en-AU en-CA en-GB en-US es-ES es-MX fi fr-CA fr-FR gu-IN he hi hr hu
  id it ja kn-IN ko ml-IN mr-IN ms nl-NL no or-IN pa-IN pl pt-BR pt-PT ro ru sk sl-SI sv ta-IN te-IN
  th tr uk ur-PK vi zh-Hans zh-Hant`.split(/\s+/),
)('knows the App Store locale %s in any spelling', (locale) => {
  for (const name of [locale, locale.toLowerCase(), locale.toUpperCase(), locale.replace('-', '_')]) {
    expect(localeFromPath(`${name}/a.png`)).toBe(locale);
  }
});
