// SPDX-License-Identifier: Apache-2.0
import type { WindowReader } from './reader.ts';

const LITTLE_ENDIAN = 0x4949; // 'II'
const BIG_ENDIAN = 0x4d4d; // 'MM'
const ENTRY_BYTES = 12;
const ORIENTATION = 0x0112;
const SHORT = 3;

/**
 * The orientation in the EXIF data from `start` to `end`, which must lie within the file. The
 * number is returned as stored, even if EXIF gives it no meaning.
 *
 * Damaged EXIF data gives null, not a failure, because the image itself is still readable.
 */
export async function readOrientation(
  reader: WindowReader,
  start: number,
  end: number,
): Promise<number | null> {
  if (start + 8 > end) return null;
  const header = await reader.view(start, 8);
  const byteOrder = header.getUint16(0);
  if (byteOrder !== LITTLE_ENDIAN && byteOrder !== BIG_ENDIAN) return null;
  const little = byteOrder === LITTLE_ENDIAN;
  if (header.getUint16(2, little) !== 42) return null;

  const directory = start + header.getUint32(4, little);
  if (directory + 2 > end) return null;
  const count = (await reader.view(directory, 2)).getUint16(0, little);
  for (let i = 0; i < count; i++) {
    const offset = directory + 2 + i * ENTRY_BYTES;
    if (offset + ENTRY_BYTES > end) return null;
    const entry = await reader.view(offset, ENTRY_BYTES);
    if (entry.getUint16(0, little) !== ORIENTATION) continue;
    const isOneShort = entry.getUint16(2, little) === SHORT && entry.getUint32(4, little) === 1;
    return isOneShort ? entry.getUint16(8, little) : null;
  }
  return null;
}
