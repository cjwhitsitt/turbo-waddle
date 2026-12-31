// SPDX-License-Identifier: Apache-2.0
import type { FromWorker, ToWorker } from './protocol.ts';

export interface CheckerEvents {
  /** The worker has loaded and answered, so nothing more needs the network. */
  onReady(): void;
}

// Vite only bundles the worker when it sees this exact form.
const createProbeWorker = (): Worker =>
  new Worker(new URL('./probe.worker.ts', import.meta.url), { type: 'module' });

export function startChecker(
  events: CheckerEvents,
  createWorker: () => Worker = createProbeWorker,
): void {
  const worker = createWorker();
  worker.onmessage = ({ data }: MessageEvent<FromWorker>) => {
    if (data.type === 'pong') events.onReady();
  };
  const ping: ToWorker = { type: 'ping' };
  worker.postMessage(ping);
}
