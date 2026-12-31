// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import type { DisplayGroup, Requirement, RulesData, SizeText } from '../contracts/index.ts';
import { checkRules } from './check.ts';

const ENGINE_RULE_IDS = ['shot.size', 'set.shot-count'];

function group(id: string, fallbackGroupId: string | null): DisplayGroup {
  return {
    id,
    platform: 'phone',
    label: id,
    screenshotSizes: ['100x200', '200x100'],
    previewSizes: ['50x100'],
    fallbackGroupId,
    sameSizeAcrossLocales: false,
  };
}

function requirement(change: Partial<Requirement>): Requirement {
  return {
    ruleId: 'set.phone-required',
    platform: 'phone',
    groupIds: ['small'],
    softenedBy: ['large'],
    severity: 'error',
    changesOn: { date: '2028-02-29', severity: 'warning' },
    message: 'There is no phone screenshot.',
    sourceUrl: null,
    ...change,
  };
}

/** Valid, with two groups that fall back to each other. */
function validRules(): RulesData {
  return {
    retrieved: '2026-01-31',
    staleAfterDays: 90,
    sources: [],
    platforms: [{ id: 'phone', label: 'Phone' }],
    groups: [group('small', 'large'), group('large', 'small')],
    screenshots: { maxPerGroup: 2, extensions: { png: ['png'], jpeg: ['jpg'] }, allowAlpha: false },
    previews: {
      maxPerGroup: 1,
      minSeconds: 1,
      maxSeconds: 2,
      warnBytes: 10,
      maxBytes: 20,
      maxFps: 30,
      fpsTolerance: 0,
      formats: {
        h264: { extensions: ['mp4'], audioCodecs: ['aac'] },
        prores422hq: { extensions: ['mov'], audioCodecs: ['pcm'] },
      },
      h264: { maxProfileIdc: 100, maxLevelIdc: 40, minBitrate: 5, maxBitrate: 6 },
      audio: { sampleRates: [48_000], pcmBitDepths: [16], aacBitrate: 256, aacTolerance: 0 },
    },
    requirements: [requirement({})],
    settings: {
      'shot.size': { enabled: true, severity: 'error', sourceUrl: null },
      'set.shot-count': {
        enabled: true,
        severity: 'error',
        platformSeverity: { phone: 'warning' },
        sourceUrl: null,
      },
    },
  };
}

function problemsAfter(change: (rules: RulesData) => void): string[] {
  const rules = validRules();
  change(rules);
  return checkRules(rules, ENGINE_RULE_IDS);
}

it('accepts valid rules, mutual fallbacks included', () => {
  expect(checkRules(validRules(), ENGINE_RULE_IDS)).toEqual([]);
});

it('accepts limits that are equal', () => {
  expect(
    problemsAfter((rules) => {
      rules.previews.minSeconds = rules.previews.maxSeconds;
      rules.previews.warnBytes = rules.previews.maxBytes;
      rules.previews.h264.minBitrate = rules.previews.h264.maxBitrate;
    }),
  ).toEqual([]);
});

/** A change to the valid rules, and the texts its only problem must contain. */
const MISTAKES: [string, (rules: RulesData) => void, string[]][] = [
  ['a duplicate platform', (r) => r.platforms.push({ id: 'phone', label: 'B' }), ["'phone'", 'more than once']],
  ['a duplicate group', (r) => r.groups.push(group('small', null)), ["'small'", 'more than once']],
  ['an unknown fallback', (r) => r.groups.push(group('mini', 'nope')), ["'mini'", 'fallbackGroupId', "'nope'"]],
  [
    'an unknown platform in a group',
    (r) => r.groups.push({ ...group('mini', null), platform: 'nope' }),
    ["'mini'", 'platform', "'nope'"],
  ],
  [
    'an unknown group in groupIds',
    (r) => r.requirements.push(requirement({ groupIds: ['small', 'nope'] })),
    ["'set.phone-required'", 'groupIds', "'nope'"],
  ],
  [
    'an unknown group in softenedBy',
    (r) => r.requirements.push(requirement({ softenedBy: ['nope'] })),
    ["'set.phone-required'", 'softenedBy', "'nope'"],
  ],
  [
    'an unknown platform in a requirement',
    (r) => r.requirements.push(requirement({ platform: 'nope' })),
    ["'set.phone-required'", 'platform', "'nope'"],
  ],
  [
    'an unknown platform in platformSeverity',
    (r) => (r.settings['shot.size']!.platformSeverity = { nope: 'info' }),
    ["'shot.size'", 'platformSeverity', "'nope'"],
  ],
  ['seconds in the wrong order', (r) => (r.previews.minSeconds = 3), ['previews', 'minSeconds (3)', 'maxSeconds (2)']],
  ['bytes in the wrong order', (r) => (r.previews.warnBytes = 21), ['previews', 'warnBytes (21)', 'maxBytes (20)']],
  [
    'bitrates in the wrong order',
    (r) => (r.previews.h264.minBitrate = 7),
    ['previews.h264', 'minBitrate (7)', 'maxBitrate (6)'],
  ],
  ['a rule with no setting', (r) => delete r.settings['shot.size'], ["'shot.size'", 'no entry in settings']],
  [
    'a setting for a rule that does not exist',
    (r) => (r.settings['shot.sise'] = { enabled: true, severity: 'error', sourceUrl: null }),
    ["'shot.sise'", 'no check'],
  ],
  [
    'a rule ID with a requirement and a setting',
    (r) => (r.settings['set.phone-required'] = { enabled: true, severity: 'error', sourceUrl: null }),
    ["'set.phone-required'", 'must not have a setting'],
  ],
  [
    'a requirement ID that is not a set rule',
    (r) => r.requirements.push(requirement({ ruleId: 'shot.required' })),
    ["'shot.required'", "'set.'"],
  ],
];

describe('mistakes', () => {
  it.each(MISTAKES)('rejects %s', (_name, change, texts) => {
    const problems = problemsAfter(change);
    expect(problems).toHaveLength(1);
    for (const text of texts) expect(problems[0]).toContain(text);
  });

  it.each(['1179x', 'x1179', '0x100', '100x0', '0100x200', '1179×2556', '1179X2556', '1.5x2', '1e3x5', ' 1x1', ''])(
    'rejects the size %j',
    (size) => {
      for (const field of ['screenshotSizes', 'previewSizes'] as const) {
        const problems = problemsAfter((rules) => rules.groups[0]?.[field].push(size as SizeText));
        expect(problems).toHaveLength(1);
        for (const text of ["'small'", field, `'${size}'`]) expect(problems[0]).toContain(text);
      }
    },
  );

  it.each(['2027-02-30', '2027-02-29', '2027-13-01', '2027-00-10', '2027-4-1', '01.04.2027', '2027-04-01T00:00', ''])(
    'rejects the date %j',
    (date) => {
      const retrieved = problemsAfter((rules) => (rules.retrieved = date));
      expect(retrieved).toHaveLength(1);
      expect(retrieved[0]).toContain(`retrieved: '${date}'`);

      const changesOn = problemsAfter((rules) => {
        rules.requirements = [requirement({ changesOn: { date, severity: 'info' } })];
      });
      expect(changesOn).toHaveLength(1);
      for (const text of ["'set.phone-required'", 'changesOn', `'${date}'`]) {
        expect(changesOn[0]).toContain(text);
      }
    },
  );

  it('reports every problem, not only the first', () => {
    const problems = problemsAfter((rules) => {
      rules.retrieved = 'today';
      rules.previews.minSeconds = 3;
      delete rules.settings['shot.size'];
    });
    expect(problems).toHaveLength(3);
  });
});
