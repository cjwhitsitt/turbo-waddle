// SPDX-License-Identifier: Apache-2.0

/** Long enough for every browser to have started the download. */
const KEEP_URL_MS = 60_000;

/** Saves text as a file. It never leaves the browser. */
export function download(name: string, type: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), KEEP_URL_MS);
}
