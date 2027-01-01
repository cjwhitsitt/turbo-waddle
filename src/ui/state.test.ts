// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import type { ProbeResult } from '../contracts/index.ts';
import { type Action, type AppState, type FileEntry, INITIAL_STATE, reduce, replacedIds } from './state.ts';

const PROBE: ProbeResult = { ok: false, reason: 'corrupt', detail: 'It is broken.' };

const entry = (id: string, path = `${id}.png`, change: Partial<FileEntry> = {}): FileEntry => ({
  id,
  path,
  bytes: 1,
  folderLocale: 'default',
  localeOverride: null,
  groupOverride: null,
  probe: null,
  ...change,
});

const run = (actions: Action[], start: AppState = INITIAL_STATE): AppState => actions.reduce(reduce, start);

it('adds files after the ones that are there', () => {
  const state = run([
    { type: 'added', entries: [entry('1')] },
    { type: 'added', entries: [entry('2'), entry('3')] },
  ]);
  expect(state.entries.map(({ id }) => id)).toEqual(['1', '2', '3']);
});

describe('a path that is added again', () => {
  const before = run([
    { type: 'added', entries: [entry('1', 'a.png'), entry('2', 'b.png')] },
    { type: 'group', id: '1', groupId: 'g' },
    { type: 'started', id: '1' },
  ]);
  const after = reduce(before, { type: 'added', entries: [entry('3', 'a.png')] });

  it('replaces the entry, whatever was known about it', () => {
    expect(after.entries).toEqual([entry('2', 'b.png'), entry('3', 'a.png')]);
    expect(after.currentId).toBeNull();
  });

  it('ignores a late result for the old one', () => {
    expect(reduce(after, { type: 'probed', probes: new Map([['1', PROBE]]) })).toEqual(after);
  });
});

it('replaces a folder that could not be opened by the files in it', () => {
  const old = [entry('1', 'shots/ja'), entry('2', 'shots/j'), entry('3', 'shots/en/a.png')];
  expect(replacedIds(old, [entry('4', 'shots/ja/iphone/a.png')])).toEqual(['1']);
});

it('keeps a folder that could only be read in part', () => {
  const added = [entry('1', 'shots/a.png'), entry('2', 'shots')];
  expect(run([{ type: 'added', entries: added }]).entries).toEqual(added);
});

it('follows the file that is being read', () => {
  const reading = run([{ type: 'added', entries: [entry('1'), entry('2')] }, { type: 'started', id: '1' }]);
  expect(reading.currentId).toBe('1');
  const read = reduce(reading, { type: 'probed', probes: new Map([['1', PROBE]]) });
  expect(read.currentId).toBeNull();
  expect(read.entries.map(({ probe }) => probe)).toEqual([PROBE, null]);
});

it('takes many results at once', () => {
  const reading = run([
    { type: 'added', entries: [entry('1'), entry('2'), entry('3')] },
    { type: 'started', id: '3' },
  ]);
  const read = reduce(reading, { type: 'probed', probes: new Map([['1', PROBE], ['2', PROBE], ['old', PROBE]]) });
  expect(read.entries).toEqual([entry('1', '1.png', { probe: PROBE }), entry('2', '2.png', { probe: PROBE }), entry('3')]);
  expect(read.currentId).toBe('3');
});

it('remembers which file was being read when the checker stopped', () => {
  const state = run([
    { type: 'checker', status: 'ready' },
    { type: 'added', entries: [entry('1')] },
    { type: 'started', id: '1' },
    { type: 'checker', status: 'stopped' },
  ]);
  expect(state).toMatchObject({ checker: 'stopped', currentId: '1' });
});

it('keeps choices for one file and takes them back', () => {
  const chosen = run([
    { type: 'added', entries: [entry('1'), entry('2')] },
    { type: 'locale', id: '1', locale: 'ja' },
    { type: 'group', id: '1', groupId: 'g' },
    { type: 'platforms', platforms: ['p'] },
    { type: 'platforms', platforms: [] },
  ]);
  expect(chosen.entries).toEqual([entry('1', '1.png', { localeOverride: 'ja', groupOverride: 'g' }), entry('2')]);
  const undone = run([{ type: 'locale', id: '1', locale: null }, { type: 'group', id: '1', groupId: null }], chosen);
  expect(undone.entries[0]).toEqual(entry('1'));
});

it('clears the files but not the platforms or the checker', () => {
  const state = run([
    { type: 'checker', status: 'ready' },
    { type: 'platforms', platforms: ['p'] },
    { type: 'added', entries: [entry('1')] },
    { type: 'started', id: '1' },
    { type: 'clear' },
  ]);
  expect(state).toEqual({ platforms: ['p'], entries: [], checker: 'ready', currentId: null });
});
