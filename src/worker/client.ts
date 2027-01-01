// SPDX-License-Identifier: Apache-2.0
import type { ProbeResult } from '../contracts/index.ts';
import type { FromWorker, ToWorker } from './protocol.ts';

/** How long one file may take before the worker has to show that it still answers. */
export const SLOW_MS = 15_000;
/** How long the worker then has to answer. */
export const PONG_MS = 5_000;

export interface CheckerEvents {
  /** The worker has loaded and answered, so nothing more needs the network. */
  onReady(): void;
  onStart(id: string): void;
  onResult(id: string, probe: ProbeResult): void;
  /** The worker crashed or is stuck. Called at most once, and nothing follows it. */
  onStopped(currentId: string | null): void;
}

export interface Checker {
  add(files: { id: string; file: File }[]): void;
  remove(ids: string[]): void;
  clear(): void;
}

// Vite only bundles the worker when it sees this exact form.
const createProbeWorker = (): Worker =>
  new Worker(new URL('./probe.worker.ts', import.meta.url), { type: 'module' });

/**
 * Starts the worker and gives it one file at a time. A worker that stops is not replaced, because
 * loading another would need the network.
 */
export function startChecker(
  events: CheckerEvents,
  createWorker: () => Worker = createProbeWorker,
): Checker {
  const worker = createWorker();
  let status: 'starting' | 'ready' | 'stopped' = 'starting';
  /** The next file is at the end, because taking the first of a long list moves all the others. */
  let queue: { id: string; file: File }[] = [];
  /** What the worker is reading. It can't be interrupted, so a removed file is only marked. */
  let current: { id: string; removed: boolean } | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const send = (message: ToWorker): void => worker.postMessage(message);

  function sendNext(): void {
    // Before the first pong a slow download would look like a stuck worker.
    if (status !== 'ready' || current) return;
    const next = queue.pop();
    if (!next) return;
    current = { id: next.id, removed: false };
    watch();
    send({ type: 'probe', id: next.id, file: next.file, name: next.file.name });
    events.onStart(next.id);
  }

  /** A worker that waits for a slow disk still answers a ping. One that is stuck does not. */
  function watch(): void {
    clearTimeout(timer);
    timer = setTimeout(() => {
      timer = setTimeout(stop, PONG_MS);
      send({ type: 'ping' });
    }, SLOW_MS);
  }

  function stop(): void {
    if (status === 'stopped') return;
    status = 'stopped';
    clearTimeout(timer);
    worker.terminate();
    queue = [];
    events.onStopped(current && !current.removed ? current.id : null);
  }

  worker.onmessage = ({ data }: MessageEvent<FromWorker>) => {
    if (status === 'stopped') return;
    if (data.type === 'pong') {
      if (status === 'starting') {
        status = 'ready';
        events.onReady();
        sendNext();
      } else if (current) {
        watch();
      }
    } else if (data.id === current?.id) {
      clearTimeout(timer);
      const { removed } = current;
      current = null;
      if (!removed) events.onResult(data.id, data.probe);
      sendNext();
    }
  };
  worker.onerror = stop;
  worker.onmessageerror = stop;
  send({ type: 'ping' });

  return {
    add(files) {
      if (status === 'stopped') return;
      // Not `push(...files)`: a call can't take 100,000 arguments.
      queue = [...files].reverse().concat(queue);
      sendNext();
    },
    remove(ids) {
      const removed = new Set(ids);
      queue = queue.filter(({ id }) => !removed.has(id));
      if (current && removed.has(current.id)) current.removed = true;
    },
    clear() {
      queue = [];
      if (current) current.removed = true;
    },
  };
}
