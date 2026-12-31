// SPDX-License-Identifier: Apache-2.0
import type { ProbeResult } from '../../contracts/index.ts';

const WINDOW_BYTES = 64 * 1024;
const MAX_READ_BYTES = 64 * 1024 * 1024;
const MAX_PARTS = 10_000;

type Reason = Extract<ProbeResult, { ok: false }>['reason'];

/** Ends the parsing of a file. `probeImage` turns it into a result, so it never leaves this folder. */
export class ProbeFailure extends Error {
  readonly reason: Reason;

  /** `detail` is shown to the user: one plain sentence, without the file name. */
  constructor(reason: Reason, detail: string) {
    super(detail);
    this.reason = reason;
  }
}

export const corrupt = (detail: string): ProbeFailure => new ProbeFailure('corrupt', detail);
export const truncated = (): ProbeFailure =>
  new ProbeFailure('truncated', 'The file is incomplete: it ends before the image data starts.');
const tooLarge = (): ProbeFailure =>
  corrupt('The file is damaged: it has far more data before the image than a real image needs.');

/** Reads a file one window at a time, and limits the work that a hostile file can cause. */
export class WindowReader {
  readonly size: number;
  private readonly file: Blob;
  private start = 0;
  private window = new ArrayBuffer(0);
  private bytesRead = 0;
  private parts = 0;

  constructor(file: Blob) {
    this.file = file;
    this.size = file.size;
  }

  /**
   * The bytes from `offset` to the end of the window that holds them: at least `minimum`, which
   * must fit in a window, and usually more. Fails as truncated if the file has fewer.
   */
  async view(offset: number, minimum: number): Promise<DataView> {
    const end = this.start + this.window.byteLength;
    if (offset < this.start || offset >= end || offset + minimum > end) await this.load(offset);
    const view = new DataView(this.window, offset - this.start);
    if (view.byteLength < minimum) throw truncated();
    return view;
  }

  /** Call once for each chunk or segment. */
  countPart(): void {
    if (++this.parts > MAX_PARTS) throw tooLarge();
  }

  private async load(offset: number): Promise<void> {
    if (this.bytesRead + WINDOW_BYTES > MAX_READ_BYTES) throw tooLarge();
    try {
      this.window = await this.file.slice(offset, offset + WINDOW_BYTES).arrayBuffer();
    } catch {
      throw corrupt('The file could not be read. It may have been moved, changed or deleted.');
    }
    this.start = offset;
    this.bytesRead += this.window.byteLength;
  }
}

/** The `length` bytes at `offset` as text, one character for each byte. */
export function textAt(view: DataView, offset: number, length: number): string {
  return String.fromCharCode(...new Uint8Array(view.buffer, view.byteOffset + offset, length));
}
