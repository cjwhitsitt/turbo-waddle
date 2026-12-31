// SPDX-License-Identifier: Apache-2.0
import { expect, it, vi } from 'vitest';
import { startChecker } from './client.ts';
import type { FromWorker } from './protocol.ts';

it('pings the worker at once and is ready only when it answers', () => {
  const worker = {
    onmessage: null as ((event: { data: FromWorker }) => void) | null,
    postMessage: vi.fn(),
  };
  const onReady = vi.fn();

  startChecker({ onReady }, () => worker as unknown as Worker);
  expect(worker.postMessage.mock.calls).toEqual([[{ type: 'ping' }]]);
  expect(onReady).not.toHaveBeenCalled();

  worker.onmessage?.({ data: { type: 'pong' } });
  expect(onReady).toHaveBeenCalledOnce();
});
