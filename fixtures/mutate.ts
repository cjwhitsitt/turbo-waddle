// SPDX-License-Identifier: Apache-2.0

/** The mulberry32 generator: the same seed always gives the same numbers, from 0 up to 1. */
function random(seed: number): () => number {
  let state = seed | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  };
}

/** Values at the edges of what a length, count or size field can hold. */
const EDGES = [0, 1, 2, 0x7f, 0x80, 0xff, 0x7fff, 0x8000, 0xffff, 0x7fffffff, 0x80000000, 0xffffffff];

/**
 * Damaged copies of `seeds`, which are left as they are. The same arguments give the same bytes,
 * and a smaller `count` gives the start of the same sequence.
 */
export function* mutations(seeds: Uint8Array[], count: number, seed: number): Generator<Uint8Array, void> {
  if (seeds.length === 0) throw new Error('mutations: there are no files to start from.');
  const next = random(seed);
  const below = (limit: number): number => Math.floor(next() * limit);
  const randomBytes = (length: number): Buffer => Buffer.from(Array.from({ length }, () => below(256)));

  const changes: ((bytes: Buffer) => Buffer)[] = [
    // Flip one bit
    (bytes) => {
      if (bytes.length > 0) bytes[below(bytes.length)]! ^= 1 << below(8);
      return bytes;
    },
    // Replace one byte
    (bytes) => {
      if (bytes.length > 0) bytes[below(bytes.length)] = below(256);
      return bytes;
    },
    // Write an edge value over 1, 2 or 4 bytes, in either byte order
    (bytes) => {
      const width = [1, 2, 4][below(3)]!;
      if (bytes.length < width) return bytes;
      const value = EDGES[below(EDGES.length)]! % 2 ** (width * 8);
      const at = below(bytes.length - width + 1);
      if (below(2) === 0) bytes.writeUIntBE(value, at, width);
      else bytes.writeUIntLE(value, at, width);
      return bytes;
    },
    // Cut the end off
    (bytes) => bytes.subarray(0, below(bytes.length + 1)),
    // Remove a part
    (bytes) => {
      const at = below(bytes.length + 1);
      return Buffer.concat([bytes.subarray(0, at), bytes.subarray(at + 1 + below(32))]);
    },
    // Insert random bytes
    (bytes) => {
      const at = below(bytes.length + 1);
      return Buffer.concat([bytes.subarray(0, at), randomBytes(1 + below(16)), bytes.subarray(at)]);
    },
    // Repeat a part
    (bytes) => {
      const at = below(bytes.length + 1);
      const end = at + 1 + below(64);
      return Buffer.concat([bytes.subarray(0, end), bytes.subarray(at)]);
    },
  ];

  for (let i = 0; i < count; i++) {
    let bytes: Buffer = Buffer.from(seeds[below(seeds.length)]!);
    for (let left = 1 + below(4); left > 0; left--) bytes = changes[below(changes.length)]!(bytes);
    // A plain copy, so that callers don't share memory with Node's buffer pool
    yield new Uint8Array(bytes);
  }
}
