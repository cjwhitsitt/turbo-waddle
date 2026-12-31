// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import type { DisplayGroup, ProbeResult, RulesData } from '../contracts/index.ts';
import { type AppState, type FileEntry, INITIAL_STATE } from './state.ts';
import { buildView, formatDate } from './view.ts';

const TODAY = '2030-01-01';

const group = (id: string, platform: string, screenshotSizes: DisplayGroup['screenshotSizes']): DisplayGroup => ({
  id,
  platform,
  label: `Label of ${id}`,
  screenshotSizes,
  previewSizes: [],
  fallbackGroupId: null,
  sameSizeAcrossLocales: false,
});

const RULES: RulesData = {
  retrieved: TODAY,
  staleAfterDays: 10,
  sources: [],
  platforms: [
    { id: 'phone', label: 'Phone' },
    { id: 'tv', label: 'TV' },
  ],
  groups: [
    group('small', 'phone', ['10x20']),
    group('wide', 'phone', ['40x30']),
    group('screen', 'tv', ['40x30']),
  ],
  screenshots: { maxPerGroup: 2, extensions: { png: ['png'], jpeg: ['jpg'] }, allowAlpha: false },
  previews: {} as RulesData['previews'], // the engine doesn't use them yet
  requirements: [
    {
      ruleId: 'set.tv-required',
      platform: 'tv',
      groupIds: ['screen'],
      softenedBy: [],
      severity: 'error',
      changesOn: null,
      message: 'There is no TV screenshot.',
      sourceUrl: null,
    },
  ],
  settings: {
    'shot.size': { enabled: true, severity: 'error', sourceUrl: null },
    'shot.alpha': { enabled: true, severity: 'error', sourceUrl: null },
    'set.shot-count': { enabled: true, severity: 'error', sourceUrl: null },
    'set.locale-gap': { enabled: true, severity: 'info', sourceUrl: null },
    'file.ignored': { enabled: true, severity: 'info', sourceUrl: null },
  },
};

const image = (width: number, height: number, hasAlpha = false): ProbeResult => ({
  ok: true,
  facts: {
    kind: 'image',
    container: 'png',
    size: { width, height },
    hasAlpha,
    exifOrientation: null,
    colorModel: 'rgb',
    animated: false,
  },
});

const entry = (id: string, probe: ProbeResult | null, change: Partial<FileEntry> = {}): FileEntry => ({
  id,
  path: `${id}.png`,
  bytes: 1,
  folderLocale: 'default',
  localeOverride: null,
  groupOverride: null,
  probe,
  ...change,
});

const view = (entries: FileEntry[], change: Partial<AppState> = {}) =>
  buildView({ ...INITIAL_STATE, checker: 'ready', platforms: ['phone'], entries, ...change }, RULES, TODAY);

/** `locale / group: files` for every section, in order. */
const outline = ({ locales }: ReturnType<typeof view>) =>
  locales.flatMap(({ locale, groups }) =>
    groups.map(({ group, files }) => `${locale} / ${group?.id}: ${files.map((file) => file.entry.id).join(' ')}`),
  );

describe('phase', () => {
  const read = entry('a', image(10, 20));

  it('needs both a platform and a file', () => {
    expect(view([]).phase).toBe('needs-input');
    const noPlatform = view([read], { platforms: [] });
    expect(noPlatform).toMatchObject({ phase: 'needs-input', locales: [], setFindings: [], checked: 1, total: 1 });
    expect(noPlatform.counts).toEqual({ error: 0, warning: 0, info: 0 });
  });

  it('is done when every file has a result', () => {
    expect(view([read, entry('b', null)]).phase).toBe('checking');
    expect(view([read, entry('b', null)], { checker: 'starting' }).phase).toBe('checking');
    expect(view([read]).phase).toBe('done');
  });

  it('is stopped, not done, when the checker stopped', () => {
    expect(view([read, entry('b', null)], { checker: 'stopped' }).phase).toBe('stopped');
    expect(view([read], { checker: 'stopped' }).phase).toBe('stopped');
  });
});

it('shows results of checked files at once, but set findings only at the end', () => {
  const entries = [entry('a', image(10, 20, true)), entry('b', null)];
  const platforms = ['phone', 'tv'];
  const checking = view(entries, { platforms });
  expect(outline(checking)).toEqual(['default / small: a']);
  expect(checking.locales[0]?.groups[0]?.files[0]?.findings.map(({ ruleId }) => ruleId)).toEqual(['shot.alpha']);
  expect(checking).toMatchObject({ checked: 1, total: 2, notChecked: ['b.png'], setFindings: [] });
  expect(checking.counts).toEqual({ error: 1, warning: 0, info: 0 });

  const stopped = view(entries, { platforms, checker: 'stopped' });
  expect(stopped).toMatchObject({ notChecked: ['b.png'], setFindings: [] });

  const done = view([entries[0]!, entry('b', image(10, 20))], { platforms });
  expect(done.setFindings.map(({ ruleId }) => ruleId)).toEqual(['set.tv-required']);
  expect(done.counts).toEqual({ error: 2, warning: 0, info: 0 });
});

it('groups by locale, with the default first, then by group in rules order', () => {
  const result = view([
    entry('a', image(1, 1), { folderLocale: 'ja' }),
    entry('b', image(40, 30), { folderLocale: 'ja' }),
    entry('c', image(10, 20), { folderLocale: 'ja' }),
    entry('d', image(10, 20), { folderLocale: 'de' }),
    entry('e', image(10, 20)),
    entry('f', image(10, 20), { folderLocale: 'ja' }),
  ]);
  expect(outline(result)).toEqual([
    'default / small: e',
    'de / small: d',
    'ja / small: c f',
    'ja / wide: b',
    'ja / undefined: a',
  ]);
});

it('puts the files with the worst findings first in each group', () => {
  const ignored: ProbeResult = { ok: false, reason: 'unsupported', detail: 'Unknown.' };
  const result = view([
    entry('a', ignored, { path: 'a.txt' }),
    entry('b', image(1, 1)),
    entry('c', image(10, 20)),
    entry('d', image(10, 20, true)),
  ]);
  expect(outline(result)).toEqual(['default / small: d c', 'default / undefined: b a']);
});

it('uses the chosen locale instead of the folder', () => {
  const chosen = entry('a', image(10, 20), { folderLocale: 'ja', localeOverride: 'default' });
  expect(outline(view([chosen]))).toEqual(['default / small: a']);
});

it('moves a file to the chosen group while its platform is selected', () => {
  const chosen = entry('a', image(40, 30), { groupOverride: 'screen' });
  const both = view([chosen], { platforms: ['phone', 'tv'] });
  expect(outline(both)).toEqual(['default / screen: a']);
  expect(both.locales[0]?.groups[0]?.files[0]?.choices.map(({ id }) => id)).toEqual(['wide', 'screen']);

  const one = view([chosen]);
  expect(outline(one)).toEqual(['default / wide: a']);
  expect(one.locales[0]?.groups[0]?.files[0]?.choices).toHaveLength(1);
});

it('keeps a set finding that names files out of the file results', () => {
  const result = view(['a', 'b', 'c'].map((id) => entry(id, image(10, 20))));
  expect(result.setFindings).toMatchObject([{ ruleId: 'set.shot-count', itemIds: ['a', 'b', 'c'] }]);
  expect(result.locales[0]?.groups[0]?.files.flatMap(({ findings }) => findings)).toEqual([]);
  expect(result.counts.error).toBe(1);
});

it('puts the worst set findings first', () => {
  const entries = ['a', 'b', 'c'].map((id) => entry(id, image(10, 20)));
  const rules: RulesData = {
    ...RULES,
    requirements: [{ ...RULES.requirements[0]!, severity: 'info' }],
  };
  const state = { ...INITIAL_STATE, platforms: ['phone', 'tv'], entries };
  const { setFindings } = buildView(state, rules, TODAY);
  expect(setFindings.map(({ severity }) => severity)).toEqual(['error', 'info']);
});

it('calls the rules stale only after the last day', () => {
  const on = (today: string) => buildView(INITIAL_STATE, RULES, today).rulesStale;
  expect(on('2030-01-11')).toBe(false);
  expect(on('2030-01-12')).toBe(true);
});

it('formats a local date', () => {
  expect(formatDate(new Date(2027, 3, 1, 0, 5))).toBe('2027-04-01');
  expect(formatDate(new Date(2027, 11, 31, 23, 55))).toBe('2027-12-31');
});
