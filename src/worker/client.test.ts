// SPDX-License-Identifier: Apache-2.0
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { ProbeResult } from '../contracts/index.ts';
import { PONG_MS, SLOW_MS, startChecker } from './client.ts';
import type { FromWorker, ToWorker } from './protocol.ts';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

const PROBE: ProbeResult = { ok: false, reason: 'unsupported', detail: 'Not an image.' };
const file = (id: string) => ({ id, file: new File(['x'], `${id}.png`) });

/** A checker with a worker that answers only when the test says so. */
function setUp({ ready = true } = {}) {
  const sent: string[] = [];
  const log: string[] = [];
  const worker = {
    onmessage: null as ((event: { data: FromWorker }) => void) | null,
    onerror: null as (() => void) | null,
    onmessageerror: null as (() => void) | null,
    postMessage: (message: ToWorker) => sent.push(message.type === 'ping' ? 'ping' : message.id),
    terminate: vi.fn(),
  };
  const checker = startChecker(
    {
      onReady: () => log.push('ready'),
      onStart: (id) => log.push(`start ${id}`),
      onResult: (id) => log.push(`result ${id}`),
      onStopped: (id) => log.push(`stopped ${id}`),
    },
    () => worker as unknown as Worker,
  );
  const pong = () => worker.onmessage?.({ data: { type: 'pong' } });
  const answer = (id: string) => worker.onmessage?.({ data: { type: 'result', id, probe: PROBE } });
  if (ready) {
    pong();
    sent.length = 0;
    log.length = 0;
  }
  return { checker, worker, sent, log, pong, answer };
}

it('pings the worker at once and is ready only when it answers', () => {
  const { sent, log, pong } = setUp({ ready: false });
  expect(sent).toEqual(['ping']);
  expect(log).toEqual([]);
  pong();
  pong();
  expect(log).toEqual(['ready']);
});

it('holds files until the worker is ready, however long it takes to load', () => {
  const { checker, sent, log, pong } = setUp({ ready: false });
  checker.add([file('a')]);
  vi.advanceTimersByTime(10 * (SLOW_MS + PONG_MS));
  expect(sent).toEqual(['ping']);
  pong();
  expect(sent).toEqual(['ping', 'a']);
  expect(log).toEqual(['ready', 'start a']);
});

it('sends the next file only after an answer', () => {
  const { checker, sent, log, answer } = setUp();
  checker.add([file('a'), file('b')]);
  checker.add([file('c')]);
  expect(sent).toEqual(['a']);
  answer('a');
  expect(sent).toEqual(['a', 'b']);
  answer('b');
  answer('c');
  expect(log).toEqual(['start a', 'result a', 'start b', 'result b', 'start c', 'result c']);
});

it('takes more files at once than a function can take arguments', () => {
  const { checker, sent, answer } = setUp();
  const { file: content } = file('a');
  checker.add(Array.from({ length: 200_000 }, (_, index) => ({ id: `${index}`, file: content })));
  answer('0');
  expect(sent).toEqual(['0', '1']);
});

it('ignores an answer for a file that is not being read', () => {
  const { checker, sent, log, answer } = setUp();
  checker.add([file('a'), file('b')]);
  answer('b');
  answer('unknown');
  expect(sent).toEqual(['a']);
  expect(log).toEqual(['start a']);
});

it('skips removed files and drops the late answer of one that is being read', () => {
  const { checker, sent, log, answer } = setUp();
  checker.add([file('a'), file('b'), file('c')]);
  checker.remove(['a', 'b']);
  expect(sent).toEqual(['a']);
  answer('a');
  expect(sent).toEqual(['a', 'c']);
  expect(log).toEqual(['start a', 'start c']);
});

it('empties the queue when cleared and can go on with new files', () => {
  const { checker, sent, log, answer } = setUp();
  checker.add([file('a'), file('b')]);
  checker.clear();
  checker.add([file('c')]);
  expect(sent).toEqual(['a']);
  answer('a');
  answer('c');
  expect(log).toEqual(['start a', 'start c', 'result c']);
});

it('leaves a slow worker alone as long as it answers pings', () => {
  const { checker, sent, log, pong, answer } = setUp();
  checker.add([file('a')]);
  vi.advanceTimersByTime(SLOW_MS - 1);
  expect(sent).toEqual(['a']);
  vi.advanceTimersByTime(1);
  for (let round = 0; round < 2; round += 1) {
    vi.advanceTimersByTime(PONG_MS - 1);
    pong();
    vi.advanceTimersByTime(SLOW_MS);
  }
  pong();
  expect(sent).toEqual(['a', 'ping', 'ping', 'ping']);
  answer('a');
  vi.advanceTimersByTime(10 * SLOW_MS);
  expect(sent).toHaveLength(4);
  expect(log).toEqual(['start a', 'result a']);
});

it('keeps a result that comes instead of the pong', () => {
  const { checker, log, answer, pong } = setUp();
  checker.add([file('a')]);
  vi.advanceTimersByTime(SLOW_MS);
  answer('a');
  pong();
  vi.advanceTimersByTime(PONG_MS);
  expect(log).toEqual(['start a', 'result a']);
});

it('gives each file its own time', () => {
  const { checker, sent, answer } = setUp();
  checker.add([file('a'), file('b')]);
  vi.advanceTimersByTime(SLOW_MS - 1);
  answer('a');
  vi.advanceTimersByTime(SLOW_MS - 1);
  expect(sent).toEqual(['a', 'b']);
});

it('stops a worker that does not answer a ping, once and for good', () => {
  const { checker, worker, sent, log, answer } = setUp();
  checker.add([file('a'), file('b')]);
  vi.advanceTimersByTime(SLOW_MS + PONG_MS - 1);
  expect(log).toEqual(['start a']);
  vi.advanceTimersByTime(1);
  expect(worker.terminate).toHaveBeenCalledOnce();

  answer('a');
  worker.onerror?.();
  checker.add([file('c')]);
  vi.advanceTimersByTime(10 * SLOW_MS);
  expect(sent).toEqual(['a', 'ping']);
  expect(log).toEqual(['start a', 'stopped a']);
});

it.each(['onerror', 'onmessageerror'] as const)('stops on %s', (handler) => {
  const { checker, worker, log } = setUp();
  checker.add([file('a')]);
  worker[handler]?.();
  expect(worker.terminate).toHaveBeenCalledOnce();
  expect(log).toEqual(['start a', 'stopped a']);
});

it('names no file if the worker fails to load or was reading a removed file', () => {
  const loading = setUp({ ready: false });
  loading.checker.add([file('a')]);
  loading.worker.onerror?.();
  expect(loading.log).toEqual(['stopped null']);

  const reading = setUp();
  reading.checker.add([file('a')]);
  reading.checker.clear();
  reading.worker.onerror?.();
  expect(reading.log).toEqual(['start a', 'stopped null']);
});
