// SPDX-License-Identifier: Apache-2.0
import type { ImageFacts } from '../../contracts/index.ts';
import { readOrientation } from './exif.ts';
import { corrupt, textAt, truncated, type WindowReader } from './reader.ts';

const SIGNATURE = '\x89PNG\r\n\x1a\n';
const HEADER_BYTES = 13;
/** The largest length or dimension that PNG allows. */
const MAX_VALUE = 2 ** 31 - 1;

/** By the color type number in the file. */
const COLOR_TYPES: Record<number, { depths: number[]; model: ImageFacts['colorModel']; alpha: boolean }> = {
  0: { depths: [1, 2, 4, 8, 16], model: 'gray', alpha: false },
  2: { depths: [8, 16], model: 'rgb', alpha: false },
  3: { depths: [1, 2, 4, 8], model: 'indexed', alpha: false },
  4: { depths: [8, 16], model: 'gray', alpha: true },
  6: { depths: [8, 16], model: 'rgb', alpha: true },
};

/** Reads the chunks up to the first IDAT. The file must start with the first 4 signature bytes. */
export async function readPng(reader: WindowReader): Promise<ImageFacts> {
  // The signature holds line breaks so that this kind of damage shows.
  if (textAt(await reader.view(0, SIGNATURE.length), 0, SIGNATURE.length) !== SIGNATURE) {
    throw corrupt('The PNG is damaged: its first bytes were changed, for example by a text conversion.');
  }

  const facts = await readHeader(reader, SIGNATURE.length);
  let hasExif = false;
  let offset = SIGNATURE.length + HEADER_BYTES + 12;
  for (;;) {
    reader.countPart();
    // A chunk is its length, its type, the data, and a 4-byte checksum.
    const chunk = await reader.view(offset, 8);
    const length = chunk.getUint32(0);
    const type = textAt(chunk, 4, 4);
    if (length > MAX_VALUE || !/^[A-Za-z]{4}$/.test(type)) {
      throw corrupt('The PNG is damaged: the parts before its image data are not valid.');
    }
    if (type === 'IDAT') return facts;
    if (type === 'IEND') throw corrupt('The PNG is damaged: it has no image data.');

    const data = offset + 8;
    const next = data + length + 4;
    if (next > reader.size) throw truncated();
    if (type === 'tRNS') facts.hasAlpha = true;
    if (type === 'acTL') facts.animated = true;
    if (type === 'eXIf' && !hasExif) {
      hasExif = true;
      facts.exifOrientation = await readOrientation(reader, data, data + length);
    }
    offset = next;
  }
}

async function readHeader(reader: WindowReader, offset: number): Promise<ImageFacts> {
  const chunk = await reader.view(offset, 8);
  if (chunk.getUint32(0) !== HEADER_BYTES || textAt(chunk, 4, 4) !== 'IHDR') {
    throw corrupt('The PNG is damaged: it does not start with a valid header.');
  }

  const header = await reader.view(offset + 8, HEADER_BYTES);
  const width = header.getUint32(0);
  const height = header.getUint32(4);
  if (width === 0 || height === 0 || width > MAX_VALUE || height > MAX_VALUE) {
    throw corrupt(`The PNG is damaged: its header gives an impossible size of ${width} × ${height} pixels.`);
  }
  const color = COLOR_TYPES[header.getUint8(9)];
  if (!color?.depths.includes(header.getUint8(8))) {
    throw corrupt('The PNG is damaged: its header gives an impossible color format.');
  }
  // Compression, filter and interlace methods
  if (header.getUint8(10) !== 0 || header.getUint8(11) !== 0 || header.getUint8(12) > 1) {
    throw corrupt('The PNG is damaged: its header names an encoding that PNG does not have.');
  }
  return {
    kind: 'image',
    container: 'png',
    size: { width, height },
    hasAlpha: color.alpha,
    exifOrientation: null,
    colorModel: color.model,
    animated: false,
  };
}
