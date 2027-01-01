// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import type { Finding, RulesData, Severity } from '../contracts/index.ts';
import { fromInput } from './intake.ts';
import { buildReport, codeSpan, escapeText, type Report, toJson, toMarkdown } from './report.ts';
import { type FileEntry, INITIAL_STATE } from './state.ts';
import { countFindings, type FileView, type View } from './view.ts';

const APPLE = 'https://example.com/rule';
const RULES = {
  retrieved: '2030-01-02',
  platforms: [
    { id: 'phone', label: 'Phone' },
    { id: 'tv', label: 'TV' },
    { id: 'watch', label: 'Watch' },
  ],
} as RulesData;
const STATE = { ...INITIAL_STATE, platforms: ['tv', 'phone'] };

const finding = (severity: Severity, itemIds: string[], change: Partial<Finding> = {}): Finding => ({
  ruleId: `shot.${severity}`,
  severity,
  itemIds,
  message: `The ${severity} message.`,
  fix: `The ${severity} fix.`,
  sourceUrl: null,
  ...change,
});

const FOUND = { ruleId: 'r', severity: 'info', message: 'm', fix: 'f', sourceUrl: null } as const;

const file = (id: string, findings: Finding[] = [], path = `${id}.png`, locale = 'default'): FileView => ({
  entry: { id, path } as FileEntry,
  locale,
  group: null,
  choices: [],
  findings,
});

function report(files: FileView[], setFindings: Finding[] = [], change: Partial<View> = {}): Report {
  const view: View = {
    phase: 'done',
    locales: files.map((each) => ({ locale: each.locale, groups: [{ group: null, files: [each] }] })),
    setFindings,
    counts: countFindings([]),
    checked: files.length,
    total: files.length,
    notChecked: [],
    rulesStale: false,
    ...change,
  };
  return buildReport(STATE, view, RULES);
}

describe('buildReport', () => {
  it('holds every finding with its files, the worst first', () => {
    const result = report(
      [file('a', [finding('info', ['a'])]), file('b', [finding('error', ['b'], { sourceUrl: APPLE })], 'ja/b.png', 'ja')],
      [finding('error', ['a', 'b'], { ruleId: 'set.count' }), finding('warning', [], { ruleId: 'set.gap' })],
    );
    expect(result).toMatchObject({
      formatVersion: 1,
      complete: true,
      rulesRetrieved: '2030-01-02',
      platforms: [
        { id: 'phone', label: 'Phone' },
        { id: 'tv', label: 'TV' },
      ],
      notChecked: [],
    });
    expect(result.scope).toContain('App previews (videos) are not checked');
    const a = { path: 'a.png', locale: 'default' };
    const b = { path: 'ja/b.png', locale: 'ja' };
    expect(result.findings.map(({ ruleId, files }) => ({ ruleId, files }))).toEqual([
      { ruleId: 'set.count', files: [a, b] },
      { ruleId: 'shot.error', files: [b] },
      { ruleId: 'set.gap', files: [] },
      { ruleId: 'shot.info', files: [a] },
    ]);
    expect(result.findings[1]).toEqual({
      ruleId: 'shot.error',
      severity: 'error',
      files: [b],
      message: 'The error message.',
      fix: 'The error fix.',
      sourceUrl: APPLE,
    });
  });

  it('holds only relative paths', () => {
    const names = ['/Users/me/a.png', 'C:\\Users\\me\\b.png', '../../c.png'];
    const { picked } = fromInput(names.map((name) => ({ name }) as File) as unknown as FileList);
    const files = picked.map(({ path }, i) => file(`${i}`, [finding('error', [`${i}`])], path));
    const result = report(files, [], { notChecked: picked.map(({ path }) => path) });
    const expected = ['Users/me/a.png', 'Users/me/b.png', 'c.png'];
    expect(result.findings.flatMap((each) => each.files.map(({ path }) => path)).sort()).toEqual(expected);
    expect([...result.notChecked].sort()).toEqual(expected);
    for (const text of [toJson(result), toMarkdown(result)]) expect(text).not.toMatch(/["`]\/|C:|\.\.\//);
  });
});

describe('toJson', () => {
  it('gives the report back, with nothing invisible in the text', () => {
    const path = 'a\n\u202e\u2028"<b>|é日本\ud800.png';
    const result = report([file('a', [finding('error', ['a'])], path)]);
    const json = toJson(result);
    expect(JSON.parse(json)).toEqual(result);
    expect(json).not.toMatch(/[\u202e\u2028]/);
    expect(json).toContain('é日本');
  });
});

describe('toMarkdown', () => {
  it('describes a finding, and lists files with the same one together', () => {
    const same = (id: string) => finding('error', [id], { sourceUrl: APPLE });
    const result = report(
      [file('a', [same('a')]), file('b', [same('b')], 'ja/b.png', 'ja')],
      [finding('info', [], { ruleId: 'set.gap' })],
    );
    expect(toMarkdown(result)).toBe(`# App Store screenshot report

${result.scope}

- Found: 2 errors, 0 warnings, 1 info
- Platforms: Phone, TV
- Rules last checked on January 2, 2030

## Findings

- **Error:** The error message.
  - Fix: The error fix.
  - Rule: \`shot.error\`. [Apple’s specification](<${APPLE}>)
  - 2 files:
    - \`a.png\` (locale: default)
    - \`ja/b.png\` (locale: ja)

- **Info:** The info message.
  - Fix: The info fix.
  - Rule: \`set.gap\`. Not an Apple rule
  - Concerns the whole set
`);
  });

  it('says that no problems were found only if there are no errors and every file was checked', () => {
    const verdict = 'No problems found by these checks';
    const warning = [file('a', [finding('warning', ['a'])])];
    expect(toMarkdown(report([file('a')]))).toContain(verdict);
    expect(toMarkdown(report(warning))).toContain(verdict);
    expect(toMarkdown(report(warning))).toContain('The warning message.');
    expect(toMarkdown(report([file('a', [finding('error', ['a'])])]))).not.toContain(verdict);

    const stopped = report([file('a')], [], { phase: 'stopped', notChecked: ['x|y.png'] });
    expect(stopped.complete).toBe(false);
    expect(toMarkdown(stopped)).not.toContain(verdict);
    expect(toMarkdown(stopped)).toContain('incomplete');
    expect(toMarkdown(stopped)).toContain('## 1 file not checked\n\n- `x|y.png`\n');
  });

  it('lists more files than a function can take arguments', () => {
    const ids = Array.from({ length: 200_000 }, (_, index) => `${index}`);
    const stopped = report([], [], { phase: 'stopped', notChecked: ids });
    expect(toMarkdown(stopped)).toContain('- `199999`\n');
    const same = { ...report([]), findings: ids.map((path) => ({ ...FOUND, files: [{ path, locale: 'ja' }] })) };
    expect(toMarkdown(same)).toContain('  - 200000 files:\n    - `0` (locale: ja)\n');
  });

  it('keeps a file name with line breaks on one line', () => {
    const result = report([file('a', [finding('error', ['a'])], 'a\n\n# b\r- c\u2028.png')]);
    expect(toMarkdown(result)).toContain('- `a\\u000a\\u000a# b\\u000d- c\\u2028.png` (locale');
  });
});

it('writes a file name as code that the name itself cannot end', () => {
  expect(codeSpan('<b>|[x](y)*_~&amp; https://a.b @me.png')).toBe('`<b>|[x](y)*_~&amp; https://a.b @me.png`');
  expect(codeSpan('a`b``c.png')).toBe('```a`b``c.png```');
  expect(codeSpan('`a`')).toBe('`` `a` ``');
  expect(codeSpan(' a ')).toBe('`  a  `');
  expect(codeSpan('a\u202egnp.exe')).toBe('`a\\u202egnp.exe`');
});

it.each([
  ['<b>', '\\<b\\>'],
  ['a|b', 'a\\|b'],
  ['`a`', '\\`a\\`'],
  ['[x](y)', '\\[x\\](y)'],
  ['a\nb', 'a\\\\u000ab'],
  ['# a', '\\# a'],
  ['- a', '\\- a'],
  ['1. a', '1\\. a'],
  ['2) a', '2\\) a'],
  ['    a', 'a'],
  ['*a* _b_ ~c~', '\\*a\\* \\_b\\_ \\~c\\~'],
  ['&lt;', '\\&lt;'],
  ['\\', '\\\\'],
  ['https://a.b', 'https:\u2060//a.b'],
  ['www.a.b', 'www\u2060.a.b'],
  ['me@a.b', 'me\u2060@\u2060a.b'],
  ['a\u202eb', 'a\\\\u202eb'],
  ['It is 1319×2868 pixels, e.g. for iPad 12.9" (a-b).', 'It is 1319×2868 pixels, e.g. for iPad 12.9" (a-b).'],
])('escapes %j as text', (text, expected) => {
  expect(escapeText(text)).toBe(expected);
});
