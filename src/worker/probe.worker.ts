// SPDX-License-Identifier: Apache-2.0
import { probeImage } from '../probe/image/index.ts';
import type { FromWorker, ToWorker } from './protocol.ts';

/** The DOM and WebWorker libraries conflict, so only what is used here is declared. */
interface WorkerScope {
  onmessage: ((event: MessageEvent<ToWorker>) => void) | null;
  postMessage(message: FromWorker): void;
}

const scope = self as unknown as WorkerScope;

scope.onmessage = async ({ data }) => {
  switch (data.type) {
    case 'ping':
      scope.postMessage({ type: 'pong' });
      break;
    case 'probe':
      // The probe always resolves, also for a file that can no longer be read.
      scope.postMessage({ type: 'result', id: data.id, probe: await probeImage(data.file, data.name) });
      break;
  }
};
