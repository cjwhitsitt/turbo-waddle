// SPDX-License-Identifier: Apache-2.0
import type { ImageFacts, Probe } from '../../contracts/index.ts';
import { readJpeg } from './jpeg.ts';
import { readPng } from './png.ts';
import { ProbeFailure, textAt, WindowReader } from './reader.ts';

/** Reads the header of a PNG or JPEG, whatever the file is named. Always resolves. */
export const probeImage: Probe = async (file) => {
  try {
    return { ok: true, facts: await readImage(new WindowReader(file)) };
  } catch (error) {
    if (error instanceof ProbeFailure) return { ok: false, reason: error.reason, detail: error.message };
    // A defect in this folder. The mutation test fails if a file can cause it.
    return { ok: false, reason: 'corrupt', detail: 'The file could not be checked.' };
  }
};

async function readImage(reader: WindowReader): Promise<ImageFacts> {
  const head = await reader.view(0, 0);
  const start = textAt(head, 0, Math.min(head.byteLength, 4));
  if (start === '\x89PNG') return readPng(reader);
  if (start.startsWith('\xff\xd8')) return readJpeg(reader);
  throw new ProbeFailure('unsupported', 'The file is not a PNG or JPEG image.');
}
