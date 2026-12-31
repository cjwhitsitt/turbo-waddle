// SPDX-License-Identifier: Apache-2.0
import type { ProbeResult } from '../contracts/index.ts';

export type ToWorker =
  | { type: 'ping' }
  | { type: 'probe'; id: string; file: Blob; name: string };

export type FromWorker =
  | { type: 'pong' }
  | { type: 'result'; id: string; probe: ProbeResult };
