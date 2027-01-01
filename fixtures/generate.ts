// SPDX-License-Identifier: Apache-2.0
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { DisplayGroup, Size } from '../src/contracts/index.ts';
import { appStoreRules } from '../src/rules-data/app-store-rules.ts';
import { type Encoded, jpeg, png } from './encode.ts';
import { ensureFixtures, type Expected, type Manifest, OUT } from './manifest.ts';

type Reason = Extract<Expected, { kind: 'fail' }>['reason'];

/** Not square and not a multiple of 8, so swapped or rounded sizes show. */
const SMALL: Size = { width: 60, height: 44 };

const LOCALES = ['en-US', 'ja', 'de-DE', 'es-ES', 'fr-FR', 'it', 'ko', 'nl-NL', 'pt-BR', 'zh-Hans'];

/** Sizes from the rules file, so that a change to Apple's sizes doesn't break the valid sets. */
function acceptedSizes(group: DisplayGroup | undefined): Size[] {
  return (group?.screenshotSizes ?? []).map((text) => {
    const [width, height] = text.split('x').map(Number);
    return { width: width!, height: height! };
  });
}

/**
 * The first group with one of these IDs. The IDs come from the rules file too, because a group can
 * be renamed or removed. Without any, another group will do: only tests of this one then fail.
 */
function firstGroup(ids: string[] = []): DisplayGroup {
  const groups = appStoreRules.groups.filter(({ screenshotSizes }) => screenshotSizes.length > 0);
  return groups.find(({ id }) => ids.includes(id)) ?? groups[0]!;
}

/** Writes every fixture and the manifest into an empty folder. */
export function generateFixtures(dir: string): void {
  const manifest: Manifest = { fixtures: {}, sets: {} };

  const write = (path: string, bytes: Uint8Array): void => {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), bytes);
  };
  const add = (name: string, file: string, bytes: Uint8Array, expected: Expected): void => {
    write(`files/${file}`, bytes);
    manifest.fixtures[name] = { path: `files/${file}`, expected };
  };
  const image = (name: string, file: string, { bytes, facts }: Encoded): void =>
    add(name, file, bytes, { kind: 'image', facts });
  const fail = (name: string, file: string, bytes: Uint8Array, reason: Reason): void =>
    add(name, file, bytes, { kind: 'fail', reason });
  const set = (name: string, files: [path: string, bytes: Uint8Array][]): void => {
    for (const [path, bytes] of files) write(`${name}/${path}`, bytes);
    manifest.sets[name] = name;
  };

  // One small file for each kind of image. These also seed the mutation tests.
  image('png-gray', 'png-gray.png', png({ size: SMALL, color: 'gray' }));
  image('png-rgb', 'png-rgb.png', png({ size: SMALL }));
  image('png-indexed', 'png-indexed.png', png({ size: SMALL, color: 'indexed' }));
  image('png-gray-alpha', 'png-gray-alpha.png', png({ size: SMALL, color: 'gray-alpha' }));
  image('png-rgba', 'png-rgba.png', png({ size: SMALL, color: 'rgba' }));
  image('png-trns-rgb', 'png-trns-rgb.png', png({ size: SMALL, transparency: true }));
  image('png-trns-indexed', 'png-trns-indexed.png', png({ size: SMALL, color: 'indexed', transparency: true }));
  image('png-animated', 'png-animated.png', png({ size: SMALL, animated: true }));
  image('jpeg-baseline', 'jpeg-baseline.jpg', jpeg({ size: SMALL }));
  image('jpeg-progressive', 'jpeg-progressive.jpg', jpeg({ size: SMALL, progressive: true }));
  image('jpeg-gray', 'jpeg-gray.jpg', jpeg({ size: SMALL, color: 'gray' }));
  image('jpeg-cmyk', 'jpeg-cmyk.jpg', jpeg({ size: SMALL, color: 'cmyk' }));
  for (const orientation of [1, 6]) {
    for (const byteOrder of ['II', 'MM'] as const) {
      const name = `jpeg-exif-${orientation}-${byteOrder.toLowerCase()}`;
      image(name, `${name}.jpg`, jpeg({ size: SMALL, exif: { orientation, byteOrder } }));
    }
  }

  // Files that can't be read
  const indexed = png({ size: SMALL, color: 'indexed' }).bytes;
  const baseline = jpeg({ size: SMALL }).bytes;
  fail('png-cut-in-ihdr', 'png-cut-in-ihdr.png', indexed.subarray(0, 20), 'truncated');
  fail('png-cut-in-plte', 'png-cut-in-plte.png', indexed.subarray(0, indexed.indexOf('PLTE') + 6), 'truncated');
  fail(
    'jpeg-cut-before-sof',
    'jpeg-cut-before-sof.jpg',
    baseline.subarray(0, baseline.indexOf(Buffer.from([0xff, 0xc0])) - 10),
    'truncated',
  );
  fail('png-zero-width', 'png-zero-width.png', png({ size: { width: 0, height: 44 } }).bytes, 'corrupt');
  fail('empty', 'empty.png', Buffer.alloc(0), 'unsupported');
  fail('text', 'text.txt', Buffer.from('Not an image.\n'), 'unsupported');
  // One pixel, lossless
  const webp = Buffer.from('UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==', 'base64');
  fail('webp', 'webp.webp', webp, 'unsupported');
  fail('webp-named-png', 'webp-named.png', webp, 'unsupported');

  // Files that the page ignores
  fail('ds-store', '.DS_Store', Buffer.from('\0\0\0\x01Bud1\0\0\x10\0', 'latin1'), 'unsupported');
  const movie = (brand: string): Buffer =>
    Buffer.from(`\0\0\0\x14ftyp${brand}\0\0\0\0${brand}\0\0\0\x08mdat`, 'latin1');
  fail('mov', 'preview.mov', movie('qt  '), 'unsupported');
  fail('mp4', 'preview.mp4', movie('isom'), 'unsupported');

  // Screenshots with one thing to notice each
  const large: Size = { width: 1320, height: 2868 };
  image('png-opaque-alpha', 'opaque-alpha.png', png({ size: large, color: 'rgba' }));
  image('png-wrong-size', 'wrong-size.png', png({ size: { width: 1319, height: 2868 } }));
  image('jpeg-named-png', 'jpeg-named.png', jpeg({ size: large }));
  image('png-3840x2160', 'tv-or-vision.png', png({ size: { width: 3840, height: 2160 } }));

  // Folders to drop. Where the content doesn't matter, every file is the same screenshot.
  const iphone = appStoreRules.requirements.find(({ ruleId }) => ruleId === 'set.iphone-required');
  const shot = png({ size: acceptedSizes(firstGroup(iphone?.groupIds))[0]! });
  const copies = (count: number, folder = ''): [string, Buffer][] =>
    Array.from({ length: count }, (_, i) => [`${folder}${String(i + 1).padStart(3, '0')}.png`, shot.bytes]);
  const limit = appStoreRules.screenshots.maxPerGroup;

  // One screenshot for every group, half of them JPEG
  set(
    'valid-all',
    appStoreRules.groups.flatMap((group, i): [string, Uint8Array][] => {
      const [size] = acceptedSizes(group);
      if (!size) return [];
      return [i % 2 === 0 ? [`${group.id}.png`, png({ size }).bytes] : [`${group.id}.jpg`, jpeg({ size }).bytes]];
    }),
  );
  set('iphone-large-only', [['large.png', png({ size: acceptedSizes(firstGroup(iphone?.softenedBy))[0]! }).bytes]]);
  set('shots-over-limit', copies(limit + 1));
  set('shots-at-limit', [...copies(limit, 'en-US/'), ...copies(limit, 'ja/')]);
  // Few enough to stay below any limit
  set('two-locales', [...copies(3, 'en-US/'), ...copies(3, 'ja/')]);
  const watchSizes = acceptedSizes(appStoreRules.groups.find((group) => group.sameSizeAcrossLocales));
  set(
    'watch-two-sizes',
    watchSizes.slice(0, 2).map((size, i) => [`${LOCALES[i]}/watch.png`, png({ size }).bytes]),
  );
  set('hundred', LOCALES.flatMap((locale) => copies(10, `${locale}/`)));
  // More than the 100 entries that a browser lists at a time, in one folder
  set('one-folder-120', copies(120));

  writeFileSync(join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2));
}

// `npm run fixtures` starts again from nothing. Don't run it while tests are running.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  rmSync(OUT, { recursive: true, force: true });
  await ensureFixtures();
  console.log(`Fixtures: written to ${OUT}`);
}
