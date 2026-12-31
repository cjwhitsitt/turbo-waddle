// SPDX-License-Identifier: Apache-2.0
import { crc32, deflateSync } from 'node:zlib';
import type { ImageFacts, Size } from '../src/contracts/index.ts';

// Small encoders for images of one solid colour. They write complete files that any viewer opens,
// and return the facts they were asked for, so no test has to trust a parser for them.

export interface Encoded {
  bytes: Buffer;
  facts: ImageFacts;
}

const u16 = (value: number): Buffer => Buffer.from([value >> 8, value & 0xff]);
const u32 = (value: number): Buffer => {
  const bytes = Buffer.alloc(4);
  bytes.writeUInt32BE(value);
  return bytes;
};

// PNG

/** 8 bits per sample. `trns` names a colour other than `pixel`, except where it is per entry. */
const PNG_COLORS = {
  gray: { type: 0, pixel: [0x90], trns: [0, 0], model: 'gray', alpha: false },
  rgb: { type: 2, pixel: [0x2f, 0x6f, 0xb5], trns: [0, 0, 0, 0, 0, 0], model: 'rgb', alpha: false },
  indexed: { type: 3, pixel: [1], trns: [0xff, 0x80], model: 'indexed', alpha: false },
  'gray-alpha': { type: 4, pixel: [0x90, 0xff], trns: null, model: 'gray', alpha: true },
  rgba: { type: 6, pixel: [0x2f, 0x6f, 0xb5, 0xff], trns: null, model: 'rgb', alpha: true },
} as const;

const PALETTE = [0xff, 0xff, 0xff, 0x2f, 0x6f, 0xb5];

export interface PngOptions {
  size: Size;
  color?: keyof typeof PNG_COLORS;
  /** Adds a tRNS chunk. PNG forbids it for the colours that have an alpha channel. */
  transparency?: boolean;
  animated?: boolean;
}

function chunk(type: string, ...data: (Uint8Array | number[])[]): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), ...data.map((part) => Buffer.from(part))]);
  return Buffer.concat([u32(body.length - 4), body, u32(crc32(body))]);
}

export function png({ size, color = 'rgb', transparency = false, animated = false }: PngOptions): Encoded {
  const { type, pixel, trns, model, alpha } = PNG_COLORS[color];
  if (transparency && !trns) throw new Error(`A ${color} PNG can't have a tRNS chunk.`);
  const { width, height } = size;

  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(width * pixel.length, Buffer.from(pixel))]);
  const pixels = deflateSync(Buffer.alloc(row.length * height, row));
  const frame = (sequence: number): Buffer =>
    // Full size at 0,0, shown for 1/2 s
    chunk('fcTL', u32(sequence), u32(width), u32(height), u32(0), u32(0), u16(1), u16(2), [0, 0]);

  const bytes = Buffer.concat([
    Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'),
    chunk('IHDR', u32(width), u32(height), [8, type, 0, 0, 0]),
    ...(animated ? [chunk('acTL', u32(2), u32(0))] : []),
    ...(color === 'indexed' ? [chunk('PLTE', PALETTE)] : []),
    ...(transparency && trns ? [chunk('tRNS', [...trns])] : []),
    ...(animated ? [frame(0)] : []),
    chunk('IDAT', pixels),
    ...(animated ? [frame(1), chunk('fdAT', u32(2), pixels)] : []),
    chunk('IEND'),
  ]);
  return {
    bytes,
    facts: {
      kind: 'image',
      container: 'png',
      size,
      hasAlpha: alpha || transparency,
      exifOrientation: null,
      colorModel: model,
      animated,
    },
  };
}

// JPEG

/** One sample value for each component. The CMYK values are inverted, as Adobe stores them. */
const JPEG_COLORS = {
  gray: { samples: [0x90], model: 'gray' },
  ycbcr: { samples: [0x63, 0xad, 0x5a], model: 'rgb' },
  cmyk: { samples: [0x40, 0x90, 0xd0, 0xf0], model: 'cmyk' },
} as const;

export interface JpegOptions {
  size: Size;
  color?: keyof typeof JPEG_COLORS;
  progressive?: boolean;
  exif?: { orientation: number; byteOrder: 'II' | 'MM' };
}

const segment = (marker: number, ...data: (Uint8Array | number[])[]): Buffer => {
  const body = Buffer.concat(data.map((part) => Buffer.from(part)));
  return Buffer.concat([Buffer.from([0xff, marker]), u16(body.length + 2), body]);
};

/** A TIFF header and one directory whose only entry is the orientation. */
function exifSegment({ orientation, byteOrder }: NonNullable<JpegOptions['exif']>): Buffer {
  const order = (bytes: Buffer): Buffer => (byteOrder === 'II' ? bytes.reverse() : bytes);
  return segment(
    0xe1,
    Buffer.from(`Exif\0\0${byteOrder}`, 'latin1'),
    order(u16(42)),
    order(u32(8)), // offset of the directory
    order(u16(1)), // entries
    order(u16(0x0112)), order(u16(3)), order(u32(1)), order(u16(orientation)), [0, 0],
    order(u32(0)), // no further directory
  );
}

/** Huffman-coded data: whole bytes, a zero after every 0xff, and ones to fill the last byte. */
class BitWriter {
  private readonly bytes: number[] = [];
  private pending = 0;
  private count = 0;

  write(value: number, length: number): void {
    for (let bit = length - 1; bit >= 0; bit--) {
      this.pending = (this.pending << 1) | ((value >> bit) & 1);
      if (++this.count < 8) continue;
      this.bytes.push(this.pending);
      if (this.pending === 0xff) this.bytes.push(0);
      this.pending = this.count = 0;
    }
  }

  finish(): Buffer {
    while (this.count > 0) this.write(1, 1);
    return Buffer.from(this.bytes);
  }
}

// A solid colour needs only the first (DC) coefficient of each 8x8 block. Its code is its bit
// length as a 4-bit number; "no more coefficients" is the single bit 0.
const DC_CODES = segment(0xc4, [0x00], [0, 0, 0, 12, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
const AC_CODES = segment(0xc4, [0x10], [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], [0]);

function writeDc(bits: BitWriter, difference: number): void {
  const length = 32 - Math.clz32(Math.abs(difference));
  bits.write(length, 4);
  bits.write(difference < 0 ? difference + 2 ** length - 1 : difference, length);
}

export function jpeg({ size, color = 'ycbcr', progressive = false, exif }: JpegOptions): Encoded {
  const { samples, model } = JPEG_COLORS[color];
  const { width, height } = size;
  const blocks = Math.ceil(width / 8) * Math.ceil(height / 8);
  const ids = samples.map((_, index) => index + 1);
  const startOfScan = (scanIds: number[], from: number, to: number): Buffer =>
    segment(0xda, [scanIds.length], scanIds.flatMap((id) => [id, 0x00]), [from, to, 0]);

  // Dividing by 8 makes the DC coefficient the sample's distance from 128.
  const main = new BitWriter();
  for (let block = 0; block < blocks; block++) {
    for (const sample of samples) {
      writeDc(main, block === 0 ? sample - 128 : 0);
      if (!progressive) main.write(0, 1);
    }
  }
  const scans = [startOfScan(ids, 0, progressive ? 0 : 63), main.finish()];
  if (progressive) {
    const rest = new BitWriter();
    for (let block = 0; block < blocks; block++) rest.write(0, 1);
    const data = rest.finish();
    for (const id of ids) scans.push(startOfScan([id], 1, 63), data);
  }

  const bytes = Buffer.concat([
    Buffer.from([0xff, 0xd8]),
    ...(exif ? [exifSegment(exif)] : []),
    color === 'cmyk'
      ? segment(0xee, Buffer.from('Adobe', 'latin1'), [0, 100, 0, 0, 0, 0, 0])
      : segment(0xe0, Buffer.from('JFIF\0', 'latin1'), [1, 1, 0, 0, 1, 0, 1, 0, 0]),
    segment(0xdb, [0], Buffer.alloc(64, 8)),
    segment(progressive ? 0xc2 : 0xc0, [8], u16(height), u16(width), [ids.length], ids.flatMap((id) => [id, 0x11, 0])),
    DC_CODES,
    AC_CODES,
    ...scans,
    Buffer.from([0xff, 0xd9]),
  ]);
  return {
    bytes,
    facts: {
      kind: 'image',
      container: 'jpeg',
      size,
      hasAlpha: false,
      exifOrientation: exif?.orientation ?? null,
      colorModel: model,
      animated: false,
    },
  };
}
