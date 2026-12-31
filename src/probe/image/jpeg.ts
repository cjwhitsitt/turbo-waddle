// SPDX-License-Identifier: Apache-2.0
import type { ImageFacts } from '../../contracts/index.ts';
import { readOrientation } from './exif.ts';
import { corrupt, textAt, truncated, type WindowReader } from './reader.ts';

const APP1 = 0xe1;
const EXIF = 'Exif\0\0';

const isStartOfFrame = (marker: number): boolean =>
  // 0xc4, 0xc8 and 0xcc lie in the same range but mean something else.
  marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
/** TEM and the restart markers have no length and no data. */
const standsAlone = (marker: number): boolean => marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7);
/** Start of image, end of image and start of scan can't come between the start and the frame. */
const isMisplaced = (marker: number): boolean => marker >= 0xd8 && marker <= 0xda;

/**
 * Reads the segments up to the first start-of-frame. The file must start with a start-of-image
 * marker. Thumbnails lie inside other segments, which are skipped whole.
 */
export async function readJpeg(reader: WindowReader): Promise<ImageFacts> {
  let hasExif = false;
  let exifOrientation: number | null = null;
  let offset = 2;
  for (;;) {
    reader.countPart();
    const { marker, end: segment } = await readMarker(reader, offset);
    if (standsAlone(marker)) {
      offset = segment;
      continue;
    }
    if (marker === 0 || isMisplaced(marker)) {
      throw corrupt('The JPEG is damaged: the parts before its image data are not valid.');
    }

    const length = (await reader.view(segment, 2)).getUint16(0); // counts its own 2 bytes
    if (length < 2) throw corrupt('The JPEG is damaged: the parts before its image data are not valid.');
    const data = segment + 2;
    const next = segment + length;
    if (next > reader.size) throw truncated();

    if (isStartOfFrame(marker)) return { ...(await readFrame(reader, data, next)), exifOrientation };
    if (marker === APP1 && !hasExif && data + EXIF.length <= next) {
      hasExif = textAt(await reader.view(data, EXIF.length), 0, EXIF.length) === EXIF;
      if (hasExif) exifOrientation = await readOrientation(reader, data + EXIF.length, next);
    }
    offset = next;
  }
}

/** The marker at `offset`: one or more 0xff bytes and a code. `end` is where the code ends. */
async function readMarker(reader: WindowReader, offset: number): Promise<{ marker: number; end: number }> {
  if ((await reader.view(offset, 1)).getUint8(0) !== 0xff) {
    throw corrupt('The JPEG is damaged: the parts before its image data are not valid.');
  }
  let end = offset + 1;
  // Any number of 0xff bytes may come first, so search a whole window at a time.
  for (;;) {
    const view = await reader.view(end, 1);
    for (let i = 0; i < view.byteLength; i++) {
      const byte = view.getUint8(i);
      if (byte !== 0xff) return { marker: byte, end: end + i + 1 };
    }
    end += view.byteLength;
  }
}

async function readFrame(reader: WindowReader, data: number, end: number): Promise<ImageFacts> {
  // Precision, height, width, component count, then 3 bytes for each component
  const frame = end - data >= 6 ? await reader.view(data, 6) : null;
  const components = frame?.getUint8(5) ?? 0;
  if (!frame || components === 0 || end - data !== 6 + 3 * components) {
    throw corrupt('The JPEG is damaged: its header is not valid.');
  }
  const height = frame.getUint16(1);
  const width = frame.getUint16(3);
  if (width === 0 || height === 0) {
    throw corrupt(`The JPEG is damaged: its header gives an impossible size of ${width} × ${height} pixels.`);
  }
  return {
    kind: 'image',
    container: 'jpeg',
    size: { width, height },
    hasAlpha: false,
    exifOrientation: null,
    colorModel: colorModelOf(components),
    animated: false,
  };
}

/**
 * The component count is enough. An Adobe segment (APP14) only tells RGB from YCbCr, and CMYK
 * from YCCK, and `colorModel` doesn't separate those. Without one, 4 components mean CMYK.
 */
function colorModelOf(components: number): ImageFacts['colorModel'] {
  if (components === 1) return 'gray';
  if (components === 3) return 'rgb';
  return components === 4 ? 'cmyk' : 'unknown';
}
