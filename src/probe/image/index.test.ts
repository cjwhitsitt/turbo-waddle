// SPDX-License-Identifier: Apache-2.0
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { jpeg, png } from '../../../fixtures/encode.ts';
import { fixture, fixtureNames } from '../../../fixtures/manifest.ts';
import type { ImageFacts, ProbeResult } from '../../contracts/index.ts';
import { probeImage } from './index.ts';

const WINDOW = 64 * 1024;
const MEGABYTE = 1024 * 1024;
const SIZE = { width: 60, height: 44 };

type Bytes = Uint8Array | number[];
const join = (...parts: Bytes[]): Buffer => Buffer.concat(parts.map((part) => Buffer.from(part)));
const latin1 = (text: string): Buffer => Buffer.from(text, 'latin1');
const u16 = (value: number): number[] => [value >> 8, value & 0xff];
const u32 = (value: number): number[] => [...u16(value >>> 16), ...u16(value & 0xffff)];

const probe = (...parts: Bytes[]): Promise<ProbeResult> => probeImage(new Blob([new Uint8Array(join(...parts))]), 'x');

async function factsOf(...parts: Bytes[]): Promise<ImageFacts> {
  const result = await probe(...parts);
  if (!result.ok || result.facts.kind !== 'image') throw new Error(JSON.stringify(result));
  return result.facts;
}

async function reasonOf(...parts: Bytes[]): Promise<string> {
  const result = await probe(...parts);
  return result.ok ? 'ok' : result.reason;
}

/** A file of `size` zeros with `parts` placed in it, which counts what is read from it. */
function sparseFile(size: number, parts: { at: number; bytes: Bytes }[]) {
  const reads: { start: number; length: number }[] = [];
  const slice = (start: number, end: number) => ({
    arrayBuffer: async () => {
      const window = new Uint8Array(Math.max(0, Math.min(end, size) - start));
      for (const { at, bytes } of parts) {
        for (let i = Math.max(0, start - at); i < bytes.length && at + i < start + window.length; i++) {
          window[at + i - start] = bytes[i]!;
        }
      }
      reads.push({ start, length: window.length });
      return window.buffer;
    },
  });
  return {
    file: { size, slice } as unknown as Blob,
    reads,
    total: () => reads.reduce((sum, { length }) => sum + length, 0),
  };
}

// PNG parts. The probe doesn't check checksums, so they are zero.
const SIGNATURE = latin1('\x89PNG\r\n\x1a\n');
const chunkStart = (type: string, length: number): Buffer => join(u32(length), latin1(type));
const chunk = (type: string, ...data: Bytes[]): Buffer => {
  const body = join(...data);
  return join(chunkStart(type, body.length), body, u32(0));
};
const header = ({ width = 60, height = 44, depth = 8, color = 2, rest = [0, 0, 0] } = {}): Buffer =>
  chunk('IHDR', u32(width), u32(height), [depth, color, ...rest]);
const PNG_START = join(SIGNATURE, header());
const IDAT = chunkStart('IDAT', 1000);

// JPEG parts
const SOI = [0xff, 0xd8];
const segment = (marker: number, ...data: Bytes[]): Buffer => {
  const body = join(...data);
  return join([0xff, marker], u16(body.length + 2), body);
};
const frame = (components = 3, marker = 0xc0, { width, height } = SIZE): Buffer =>
  segment(marker, [8], u16(height), u16(width), [components], new Uint8Array(3 * components));

type Order = 'II' | 'MM';
/** EXIF data (a TIFF header and one directory) in which each entry is a tag, type, count and value. */
function tiff(
  order: Order,
  entries: number[][],
  options: { directory?: number; padding?: number; count?: number; magic?: number } = {},
): Buffer {
  const { directory = 8, padding = directory - 8, count = entries.length, magic = 42 } = options;
  const put = (bytes: number[]): number[] => (order === 'II' ? bytes.reverse() : bytes);
  return join(
    latin1(order), put(u16(magic)), put(u32(directory)),
    new Uint8Array(padding),
    put(u16(count)),
    ...entries.map(([tag = 0, type = 0, n = 0, value = 0]) =>
      join(put(u16(tag)), put(u16(type)), put(u32(n)), put(u16(value)), [0, 0])),
  );
}
const EXIF = latin1('Exif\0\0');
const orientation = (value: number): number[] => [0x0112, 3, 1, value];
const OTHER_ENTRY = [0x010f, 2, 1, 0];

describe('fixtures', () => {
  test.each(fixtureNames('image'))('%s gives the facts it was made with', async (name) => {
    const { path, expected } = fixture(name);
    if (expected.kind !== 'image') throw new Error(name);
    expect(await probe(readFileSync(path))).toEqual({ ok: true, facts: expected.facts });
  });

  test.each(fixtureNames('fail'))('%s fails for the right reason', async (name) => {
    const { path, expected } = fixture(name);
    if (expected.kind !== 'fail') throw new Error(name);
    expect(await probe(readFileSync(path))).toMatchObject({ ok: false, reason: expected.reason });
  });
});

describe('any file', () => {
  test.each([
    ['PNG', png({ size: SIZE, color: 'indexed', transparency: true }).bytes, latin1('IDAT'), 4],
    ['JPEG', jpeg({ size: SIZE, exif: { orientation: 6, byteOrder: 'II' } }).bytes, Buffer.from([0xff, 0xc0]), 2],
  ] as const)('a %s cut at any byte before its image data is truncated', async (_, bytes, last, identified) => {
    // The IDAT header is enough, but the whole start-of-frame is needed.
    const complete = bytes.indexOf(last) + (last.length === 4 ? 4 : 19);
    for (let length = 0; length <= complete; length++) {
      const expected = length < identified ? 'unsupported' : length < complete ? 'truncated' : 'ok';
      expect(await reasonOf(bytes.subarray(0, length)), `${length} bytes`).toBe(expected);
    }
  });

  test('one that the browser can no longer read is corrupt, on the first read or later', async () => {
    const failing = (goodReads: number): Blob => {
      const { file } = sparseFile(MEGABYTE, [
        { at: 0, bytes: join(PNG_START, chunkStart('iCCP', 100_000)) },
      ]);
      let reads = 0;
      const slice = (start: number, end: number) =>
        reads++ < goodReads
          ? file.slice(start, end)
          : { arrayBuffer: () => Promise.reject(new DOMException('gone', 'NotReadableError')) };
      return { size: file.size, slice } as unknown as Blob;
    };
    const expected = {
      ok: false,
      reason: 'corrupt',
      detail: 'The file could not be read. It may have been moved, changed or deleted.',
    };
    expect(await probeImage(failing(0), 'x.png')).toEqual(expected);
    expect(await probeImage(failing(1), 'x.png')).toEqual(expected);
  });

  test('one that shrank after it was picked is truncated', async () => {
    const short = new Blob([new Uint8Array(PNG_START)]);
    const file = { size: 5000, slice: short.slice.bind(short) } as unknown as Blob;
    expect(await probeImage(file, 'x.png')).toMatchObject({ reason: 'truncated' });
  });

  test('an unexpected error still gives a result', async () => {
    const file = {
      get size(): number {
        throw new Error('unexpected');
      },
    } as unknown as Blob;
    expect(await probeImage(file, 'x.png')).toEqual({
      ok: false,
      reason: 'corrupt',
      detail: 'The file could not be checked.',
    });
  });

  test('every failure is explained in one sentence without the file name', async () => {
    const files = [
      [], SIGNATURE, SOI, latin1('\x89PNG\n\x1a\n and more'), join(SIGNATURE, chunk('IDAT')),
      join(SIGNATURE, header({ width: 0 })), join(SIGNATURE, header({ color: 1 })),
      join(SIGNATURE, header({ rest: [1, 0, 0] })), join(PNG_START, chunk('IEND')),
      join(PNG_START, [0xff, 0, 0, 0], latin1('tEXt')), join(SOI, [0]), join(SOI, segment(0xc0)),
      join(SOI, frame(3, 0xc0, { width: 0, height: 9 })),
    ];
    for (const bytes of files) {
      const result = await probeImage(new File([new Uint8Array(join(bytes))], 'my-shot.png'), 'my-shot.png');
      if (result.ok) throw new Error('This file should fail.');
      expect(result.detail).toMatch(/^[A-Z][^.]+\.$/);
      expect(result.detail).not.toContain('my-shot');
    }
  });
});

describe('PNG', () => {
  test.each([
    ['zero width', { width: 0 }],
    ['zero height', { height: 0 }],
    ['a width above the limit', { width: 2 ** 31 }],
    ['a height above the limit', { height: 2 ** 32 - 1 }],
    ['an unknown color type', { color: 1 }],
    ['a color type far out of range', { color: 255 }],
    ['depth 0', { depth: 0 }],
    ['depth 4 for RGB', { depth: 4 }],
    ['depth 16 for a palette', { depth: 16, color: 3 }],
    ['depth 2 for gray with alpha', { depth: 2, color: 4 }],
    ['an unknown compression method', { rest: [1, 0, 0] }],
    ['an unknown filter method', { rest: [0, 1, 0] }],
    ['an unknown interlace method', { rest: [0, 0, 2] }],
  ])('%s in the header is corrupt', async (_, options) => {
    expect(await reasonOf(SIGNATURE, header(options), IDAT)).toBe('corrupt');
  });

  test('the largest size, other depths and interlacing are accepted', async () => {
    const max = 2 ** 31 - 1;
    const facts = await factsOf(SIGNATURE, header({ width: max, height: max, depth: 16, rest: [0, 0, 1] }), IDAT);
    expect(facts.size).toEqual({ width: max, height: max });
    expect(await factsOf(SIGNATURE, header({ depth: 1, color: 0 }), IDAT)).toMatchObject({ colorModel: 'gray' });
    expect(await factsOf(SIGNATURE, header({ depth: 2, color: 3 }), IDAT)).toMatchObject({ colorModel: 'indexed' });
  });

  test.each([
    ['a signature changed by a text conversion', [latin1('\x89PNG\n\x1a\n'), header(), IDAT]],
    ['another chunk before the header', [SIGNATURE, chunk('tEXt', [1]), header(), IDAT]],
    ['a header of the wrong length', [SIGNATURE, chunk('IHDR', new Uint8Array(14)), IDAT]],
    ['no image data', [PNG_START, chunk('IEND')]],
    ['a chunk type that is not four letters', [PNG_START, chunk('tE1t'), IDAT]],
    ['a chunk length above the limit', [PNG_START, u32(2 ** 31), latin1('tEXt'), IDAT]],
  ])('%s is corrupt', async (_, parts) => {
    expect(await reasonOf(...parts)).toBe('corrupt');
  });

  test('a chunk that claims to be longer than the file is truncated', async () => {
    expect(await reasonOf(PNG_START, chunkStart('tEXt', 2 ** 31 - 1), new Uint8Array(100))).toBe('truncated');
  });

  test('tRNS and acTL count only before the image data', async () => {
    const plain = { hasAlpha: false, animated: false };
    expect(await factsOf(PNG_START, IDAT, new Uint8Array(1004), chunk('tRNS'), chunk('acTL'))).toMatchObject(plain);
    expect(await factsOf(PNG_START, chunk('tEXt', latin1('tRNSacTL')), IDAT)).toMatchObject(plain);
    expect(await factsOf(PNG_START, chunk('acTL', new Uint8Array(8)), chunk('tRNS', [0, 0]), IDAT)).toMatchObject({
      hasAlpha: true,
      animated: true,
    });
  });

  test('the orientation comes from the first eXIf chunk', async () => {
    const exif = (value: number): Buffer => chunk('eXIf', tiff('MM', [orientation(value)]));
    expect(await factsOf(PNG_START, exif(8), exif(3), IDAT)).toMatchObject({ exifOrientation: 8 });
    expect(await factsOf(PNG_START, IDAT, new Uint8Array(1004), exif(8))).toMatchObject({ exifOrientation: null });
  });

  test('EXIF data larger than a window is read where it is needed', async () => {
    const far = tiff('II', [OTHER_ENTRY, orientation(5)], { directory: WINDOW + 5000 });
    expect(await factsOf(PNG_START, chunk('eXIf', far), IDAT)).toMatchObject({ exifOrientation: 5 });
    // The directory itself crosses the end of a window.
    const long = tiff('MM', [...Array<number[]>(6000).fill(OTHER_ENTRY), orientation(7)]);
    expect(await factsOf(PNG_START, chunk('eXIf', long), IDAT)).toMatchObject({ exifOrientation: 7 });
  });
});

describe('JPEG', () => {
  test.each([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf])(
    'marker %i starts a frame',
    async (marker) => {
      expect(await factsOf(SOI, frame(3, marker))).toMatchObject({ size: SIZE, colorModel: 'rgb' });
    },
  );

  test.each([0xc4, 0xc8, 0xcc])('marker %i does not start a frame', async (marker) => {
    const decoy = frame(1, marker, { width: 1, height: 1 });
    expect(await factsOf(SOI, decoy, frame())).toMatchObject({ size: SIZE, colorModel: 'rgb' });
  });

  test('thumbnails inside other segments are not the image', async () => {
    const thumbnail = join(SOI, frame(1, 0xc0, { width: 16, height: 12 }), [0xff, 0xd9]);
    const exif = segment(0xe1, EXIF, tiff('II', [orientation(6)]), thumbnail);
    const jfif = segment(0xe0, latin1('JFXX\0\x10'), thumbnail);
    const multiPicture = segment(0xe2, latin1('MPF\0'), tiff('MM', [orientation(3)]), thumbnail);
    expect(await factsOf(SOI, jfif, exif, multiPicture, frame())).toMatchObject({
      size: SIZE,
      colorModel: 'rgb',
      exifOrientation: 6,
    });
  });

  test('only the first frame counts', async () => {
    expect(await factsOf(SOI, frame(), frame(1, 0xc0, { width: 1, height: 1 }))).toMatchObject({ size: SIZE });
  });

  test.each([
    [1, 'gray'],
    [2, 'unknown'],
    [3, 'rgb'],
    [4, 'cmyk'],
    [5, 'unknown'],
  ])('%i components are %s, with any Adobe segment or none', async (components, colorModel) => {
    expect(await factsOf(SOI, frame(components))).toMatchObject({ colorModel });
    for (const transform of [0, 1, 2]) {
      const adobe = segment(0xee, latin1('Adobe'), [0, 100, 0, 0, 0, 0, transform]);
      expect(await factsOf(SOI, adobe, frame(components))).toMatchObject({ colorModel });
    }
  });

  test('fill bytes and markers without data are passed over', async () => {
    const fill = (length: number): Uint8Array => new Uint8Array(length).fill(0xff);
    expect(await factsOf(SOI, fill(3), segment(0xfe, [1]), [0xff, 0x01, 0xff, 0xd0, 0xff, 0xd7], fill(9), frame()))
      .toMatchObject({ size: SIZE });
    expect(await factsOf(SOI, fill(3 * WINDOW), frame())).toMatchObject({ size: SIZE });
    expect(await reasonOf(SOI, fill(3 * WINDOW))).toBe('truncated');
  });

  test.each([
    ['a byte that is not a marker', [SOI, [0x00], frame()]],
    ['stray bytes between segments', [SOI, segment(0xfe, [1]), [0x12], frame()]],
    ['a marker code of 0', [SOI, [0xff, 0x00], frame()]],
    ['a segment length of 0', [SOI, [0xff, 0xe0, 0, 0], frame()]],
    ['a segment length of 1', [SOI, [0xff, 0xe0, 0, 1], frame()]],
    ['a second start of image', [SOI, SOI, frame()]],
    ['the end of the image before a frame', [SOI, [0xff, 0xd9], frame()]],
    ['a scan before a frame', [SOI, segment(0xda, [1, 1, 0, 0, 63, 0]), frame()]],
    ['a zero width', [SOI, frame(3, 0xc0, { width: 0, height: 44 })]],
    ['a zero height', [SOI, frame(3, 0xc0, { width: 60, height: 0 })]],
    ['a frame without components', [SOI, frame(0)]],
    ['a frame too short for its fields', [SOI, segment(0xc0, [8, 0, 44, 0, 60]), new Uint8Array(100)]],
    ['a frame whose length and component count disagree', [SOI, segment(0xc0, [8, 0, 44, 0, 60, 3], [1, 0x11, 0])]],
  ])('%s is corrupt', async (_, parts) => {
    expect(await reasonOf(...parts)).toBe('corrupt');
  });

  test('metadata split over many full segments is passed over', async () => {
    const full = (marker: number, id: string): Buffer => {
      // Filled with start-of-frame markers, to show if a position is wrong
      return segment(marker, latin1(id), Buffer.alloc(65_533 - id.length, Buffer.from([0xff, 0xc0])));
    };
    const profile = Array<Buffer>(40).fill(full(0xe2, 'ICC_PROFILE\0'));
    const xmp = Array<Buffer>(40).fill(full(0xe1, 'http://ns.adobe.com/xmp/extension/\0'));
    const exif = segment(0xe1, EXIF, tiff('MM', [orientation(6)]));
    expect(await factsOf(SOI, ...xmp, exif, ...profile, frame())).toMatchObject({ size: SIZE, exifOrientation: 6 });
  });

  test('EXIF data that fills the largest segment is read to its end', async () => {
    const entry = tiff('II', [orientation(6)], { directory: 65_533 - EXIF.length - 14 });
    expect(await factsOf(SOI, segment(0xe1, EXIF, entry), frame())).toMatchObject({ exifOrientation: 6 });
  });
});

describe('EXIF orientation', () => {
  const read = async (...data: Bytes[]): Promise<number | null> => {
    const facts = await factsOf(SOI, segment(0xe1, EXIF, ...data), frame());
    expect(facts.size).toEqual(SIZE); // Damaged EXIF data never makes the image unreadable.
    return facts.exifOrientation;
  };

  describe.each(['II', 'MM'] as const)('in byte order %s', (order) => {
    test('is found among other entries and returned as stored', async () => {
      for (const value of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 0x0600]) {
        expect(await read(tiff(order, [OTHER_ENTRY, orientation(value), OTHER_ENTRY]))).toBe(value);
      }
    });

    test.each([
      ['no entries', tiff(order, [])],
      ['no orientation', tiff(order, [OTHER_ENTRY])],
      ['an orientation of another type', tiff(order, [[0x0112, 4, 1, 6]])],
      ['several values', tiff(order, [[0x0112, 3, 2, 6]])],
      ['the wrong magic number', tiff(order, [orientation(6)], { magic: 43 })],
      ['more entries than there is room for', tiff(order, [OTHER_ENTRY], { count: 0xffff })],
      ['an entry that is cut off', tiff(order, [orientation(6)]).subarray(0, -1)],
      ['a header that is cut off', tiff(order, []).subarray(0, 7)],
      ['no room for the directory', tiff(order, []).subarray(0, 9)],
      ['a directory far outside', tiff(order, [orientation(6)], { directory: 0xffffffff, padding: 0 })],
    ])('is null with %s', async (_, data) => {
      expect(await read(data)).toBeNull();
    });
  });

  test('is null with an unknown byte order', async () => {
    const data = tiff('MM', [orientation(6)]);
    data.write('XX', 'latin1');
    expect(await read(data)).toBeNull();
  });

  test('is not taken from beyond the end of the segment', async () => {
    // The offset skips the 4-byte start of the next segment, which holds a valid directory.
    const inside = tiff('MM', [], { directory: 8 + 4, padding: 0 }).subarray(0, 8);
    const directory = tiff('MM', [orientation(6)]).subarray(8);
    expect(await read(inside, u32(0), directory)).toBe(6);
    expect(await factsOf(SOI, segment(0xe1, EXIF, inside), segment(0xfe, directory), frame())).toMatchObject({
      exifOrientation: null,
    });
  });

  test('comes from the first EXIF segment, not from other APP1 data', async () => {
    const exif = (value: number): Buffer => segment(0xe1, EXIF, tiff('II', [orientation(value)]));
    const xmp = segment(0xe1, latin1('http://ns.adobe.com/xap/1.0/\0'), tiff('II', [orientation(2)]));
    const short = segment(0xe1, latin1('Exif'));
    expect(await factsOf(SOI, short, xmp, exif(6), exif(3), frame())).toMatchObject({ exifOrientation: 6 });
  });
});

describe('reading', () => {
  test('a large chunk is skipped without being read', async () => {
    const length = 500 * MEGABYTE;
    const next = PNG_START.length + 12 + length;
    const { file, reads, total } = sparseFile(next + 200 * MEGABYTE, [
      { at: 0, bytes: join(PNG_START, chunkStart('iCCP', length)) },
      { at: next, bytes: join(chunk('tRNS', [0, 0, 0, 0, 0, 0]), IDAT) },
    ]);
    expect(await probeImage(file, 'x.png')).toMatchObject({ ok: true, facts: { hasAlpha: true } });
    expect(reads).toEqual([
      { start: 0, length: WINDOW },
      { start: next, length: WINDOW },
    ]);
    expect(total()).toBe(2 * WINDOW);
  });

  test('image data is not read, and an ordinary file takes one read', async () => {
    const start = join(SOI, segment(0xe1, EXIF, tiff('II', [orientation(1)])), frame());
    const { file, reads } = sparseFile(300 * MEGABYTE, [{ at: 0, bytes: start }]);
    expect(await probeImage(file, 'x.jpg')).toMatchObject({ ok: true });
    expect(reads).toEqual([{ start: 0, length: WINDOW }]);
  });

  test('a header may lie anywhere around the end of a window', async () => {
    for (let shift = -40; shift <= 4; shift++) {
      // `end` is where the padding ends and the next header starts.
      const end = WINDOW + shift;
      const pngPadding = chunk('tEXt', new Uint8Array(end - PNG_START.length - 12));
      expect(await factsOf(PNG_START, pngPadding, chunk('tRNS', [0, 0]), IDAT), `PNG ${shift}`).toMatchObject({
        hasAlpha: true,
      });
      const jpegPadding = join(segment(0xfe, new Uint8Array(1000)), segment(0xfe, new Uint8Array(end - 1010)));
      const exif = segment(0xe1, EXIF, tiff('MM', [orientation(6)]));
      expect(await factsOf(SOI, jpegPadding, exif, frame()), `JPEG ${shift}`).toMatchObject({
        size: SIZE,
        exifOrientation: 6,
      });
    }
  });

  test('a file may end exactly where a window or a chunk does', async () => {
    const padding = chunk('tEXt', new Uint8Array(WINDOW - PNG_START.length - 12));
    expect(await reasonOf(PNG_START, padding)).toBe('truncated');
    expect(await reasonOf(PNG_START, padding, IDAT)).toBe('ok');
    expect(await reasonOf(PNG_START, padding.subarray(0, -1))).toBe('truncated');
  });

  test('10,000 chunks or segments are read, and one more is corrupt', async () => {
    // The last one is the IDAT or the frame.
    const chunks = (count: number): Buffer => Buffer.concat(Array<Buffer>(count - 1).fill(chunk('tEXt')));
    expect(await reasonOf(PNG_START, chunks(10_000), IDAT)).toBe('ok');
    expect(await reasonOf(PNG_START, chunks(10_001), IDAT)).toBe('corrupt');
    const segments = (count: number): Buffer => Buffer.concat(Array<Buffer>(count - 1).fill(segment(0xfe)));
    expect(await reasonOf(SOI, segments(10_000), frame())).toBe('ok');
    expect(await reasonOf(SOI, segments(10_001), frame())).toBe('corrupt');
  });

  test('reading stops as corrupt at 64 MB', async () => {
    const fill = new Uint8Array(WINDOW).fill(0xff);
    let read = 0;
    const file = {
      size: 1024 * MEGABYTE,
      slice: (start: number, end: number) => ({
        arrayBuffer: async () => {
          read += end - start;
          const window = fill.slice();
          if (start === 0) window.set(SOI);
          return window.buffer;
        },
      }),
    } as unknown as Blob;
    expect(await probeImage(file, 'x.jpg')).toMatchObject({ ok: false, reason: 'corrupt' });
    expect(read).toBe(64 * MEGABYTE);
  });
});
