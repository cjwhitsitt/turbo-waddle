// SPDX-License-Identifier: Apache-2.0
import type { FromWorker, ToWorker } from './protocol.ts';

/** The DOM and WebWorker libraries conflict, so only what is used here is declared. */
interface WorkerScope {
  onmessage: ((event: MessageEvent<ToWorker>) => void) | null;
  postMessage(message: FromWorker): void;
}

const scope = self as unknown as WorkerScope;

scope.onmessage = ({ data }) => {
  switch (data.type) {
    case 'ping':
      scope.postMessage({ type: 'pong' });
      break;
    case 'probe':
      // Skeleton: no probe is connected yet, so no file is read.
      scope.postMessage({
        type: 'result',
        id: data.id,
        probe: { ok: false, reason: 'unsupported', detail: 'This file type is not supported.' },
      });
      break;
  }
};
