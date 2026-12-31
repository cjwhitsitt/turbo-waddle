// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it, vi } from 'vitest';
import type {
  DisplayGroup,
  Finding,
  ImageFacts,
  MediaItem,
  Platform,
  Requirement,
  RulesData,
  Severity,
  SizeText,
  VideoFacts,
} from '../contracts/index.ts';
import { assignedGroup, formatSize, matchingGroups, RULE_IDS, validate } from './index.ts';

// None of these platforms, groups or limits are real, so that a change by Apple can't break a test.

const LINK = 'https://example.com/spec';

function group(id: string, platform: Platform, label: string, screenshotSizes: SizeText[]): DisplayGroup {
  return {
    id,
    platform,
    label,
    screenshotSizes,
    previewSizes: [],
    fallbackGroupId: null,
    sameSizeAcrossLocales: false,
  };
}

function requirement(change: Partial<Requirement>): Requirement {
  return {
    ruleId: 'set.phone-required',
    platform: 'phone',
    groupIds: ['phone-small'],
    softenedBy: [],
    severity: 'error',
    changesOn: null,
    message: 'There is no small phone screenshot.',
    sourceUrl: LINK,
    ...change,
  };
}

/** A fresh copy each time, so that a test can change it. Up to 2 screenshots per group and locale. */
function makeRules(change: (rules: RulesData) => void = () => {}): RulesData {
  const ours = (severity: Severity) => ({ enabled: true, severity, sourceUrl: null });
  const documented = (severity: Severity) => ({ enabled: true, severity, sourceUrl: LINK });
  const rules: RulesData = {
    retrieved: '2026-01-31',
    staleAfterDays: 90,
    sources: [LINK],
    platforms: [
      { id: 'phone', label: 'Phone' },
      { id: 'tv', label: 'TV' },
      { id: 'visor', label: 'Visor' },
      { id: 'band', label: 'Band' },
      { id: 'speaker', label: 'Speaker' },
    ],
    groups: [
      { ...group('phone-small', 'phone', 'Small Phone', ['100x200', '200x100']), fallbackGroupId: 'phone-large' },
      { ...group('phone-large', 'phone', 'Large Phone', ['110x220', '220x110']), fallbackGroupId: 'phone-small' },
      group('tv', 'tv', 'TV', ['300x200', '400x300']),
      group('visor', 'visor', 'Visor', ['300x200', '500x300']),
      { ...group('band', 'band', 'Band', ['40x50', '50x40', '44x54']), sameSizeAcrossLocales: true },
      group('speaker', 'speaker', 'Speaker', []),
    ],
    screenshots: { maxPerGroup: 2, extensions: { png: ['png'], jpeg: ['jpg', 'jpeg'] }, allowAlpha: false },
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
    requirements: [],
    settings: {
      'shot.format': documented('error'),
      'shot.extension': documented('error'),
      'shot.extension-mismatch': ours('warning'),
      'shot.alpha': documented('error'),
      'shot.size': documented('error'),
      'shot.exif-rotation': ours('warning'),
      'shot.cmyk': ours('warning'),
      'shot.animated': ours('warning'),
      'set.shot-count': documented('error'),
      'set.watch-consistent': documented('error'),
      'set.locale-gap': ours('info'),
      'file.unreadable': ours('error'),
      'file.ignored': ours('info'),
    },
  };
  change(rules);
  return rules;
}

const withRequirements = (...requirements: Requirement[]): RulesData =>
  makeRules((rules) => {
    rules.requirements = requirements;
  });

const TODAY = '2026-06-15';

/** `size` is written like 100x200. */
function shot(size: string, change: Partial<Omit<MediaItem, 'probe'>> = {}, facts: Partial<ImageFacts> = {}): MediaItem {
  const [width = 0, height = 0] = size.split('x').map(Number);
  return {
    id: 'a',
    path: 'shot.png',
    bytes: 1000,
    locale: 'default',
    groupOverride: null,
    probe: {
      ok: true,
      facts: {
        kind: 'image',
        container: 'png',
        size: { width, height },
        hasAlpha: false,
        exifOrientation: null,
        colorModel: 'rgb',
        animated: false,
        ...facts,
      },
    },
    ...change,
  };
}

/** `count` screenshots with IDs such as en-0. */
function shots(count: number, size: string, locale = 'en', change: Partial<MediaItem> = {}): MediaItem[] {
  return Array.from({ length: count }, (_, index) => shot(size, { id: `${locale}-${index}`, locale, ...change }));
}

function failed(path: string, reason: 'unsupported' | 'corrupt' | 'truncated', detail = 'It is damaged.'): MediaItem {
  return { ...shot('100x200', { path }), probe: { ok: false, reason, detail } };
}

const VIDEO: VideoFacts = {
  kind: 'video',
  container: 'mp4',
  size: { width: 100, height: 200 },
  rotation: 0,
  durationSec: 1,
  codec: 'other',
  codecTag: 'hvc1',
  h264: null,
  averageFps: 60,
  peakFps: 60,
  bitrate: 1,
  videoTrackCount: 1,
  audioTracks: [],
};

const ruleIds = (findings: Finding[]): string[] => findings.map((finding) => finding.ruleId);
const only = (findings: Finding[], ruleId: string): Finding[] =>
  findings.filter((finding) => finding.ruleId === ruleId);

function check(items: MediaItem[], platforms: Platform[] = ['phone'], rules = makeRules()): Finding[] {
  return validate(items, platforms, rules, TODAY);
}

describe('matching', () => {
  const rules = makeRules();

  it('lists every group on the selected platforms that accepts the size, in rules order', () => {
    const ids = (size: string, platforms: Platform[]) =>
      matchingGroups(shot(size), platforms, rules).map(({ id }) => id);
    expect(ids('300x200', ['visor', 'tv'])).toEqual(['tv', 'visor']);
    expect(ids('300x200', ['visor'])).toEqual(['visor']);
    expect(ids('300x200', ['phone'])).toEqual([]);
    expect(ids('300x200', [])).toEqual([]);
  });

  it('takes orientations only from the rules', () => {
    expect(matchingGroups(shot('200x100'), ['phone'], rules)).toHaveLength(1);
    expect(matchingGroups(shot('200x300'), ['tv'], rules)).toEqual([]);
  });

  it('matches no group for a failed probe or a video', () => {
    const video: MediaItem = { ...shot('100x200'), probe: { ok: true, facts: VIDEO } };
    for (const item of [failed('a.png', 'corrupt'), video]) {
      expect(matchingGroups(item, ['phone'], rules)).toEqual([]);
      expect(assignedGroup(item, ['phone'], rules)).toBeNull();
    }
  });

  it('assigns the first match until the user chooses another', () => {
    const chosen = shot('300x200', { groupOverride: 'visor' });
    expect(assignedGroup(shot('300x200'), ['tv', 'visor'], rules)?.id).toBe('tv');
    expect(assignedGroup(chosen, ['tv', 'visor'], rules)?.id).toBe('visor');
    // The choice doesn't shorten the list that the user chooses from.
    expect(matchingGroups(chosen, ['tv', 'visor'], rules)).toHaveLength(2);
  });

  it.each([
    ['its platform is not selected', '300x200', 'visor', ['tv']],
    ['the size does not fit it', '400x300', 'visor', ['tv', 'visor']],
    ['it is not in the rules', '300x200', 'gone', ['tv', 'visor']],
  ])('ignores a chosen group when %s', (_, size, groupOverride, platforms) => {
    expect(assignedGroup(shot(size, { groupOverride }), platforms, rules)?.id).toBe('tv');
  });

  it('formats a size', () => {
    expect(formatSize({ width: 1200, height: 1600 })).toBe('1200×1600');
  });
});

describe('files that are not readable images', () => {
  it.each(['notes.txt', '.DS_Store', 'en/.DS_Store', 'README', 'v1.2/README', 'odd.', '.png'])(
    'ignores %s',
    (path) => {
      const findings = check([failed(path, 'unsupported')]);
      expect(findings).toMatchObject([{ ruleId: 'file.ignored', severity: 'info', itemIds: ['a'] }]);
    },
  );

  it.each(['._shot.png', 'en-US/._shot.jpg', '._clip.mov'])('ignores the macOS companion file %s', (path) => {
    const findings = check([failed(path, 'unsupported')]);
    expect(findings).toMatchObject([{ ruleId: 'file.ignored', severity: 'info' }]);
    expect(findings[0]?.message).toContain('macOS');
    // Only the name of the file counts, not that of a folder.
    expect(ruleIds(check([failed('._folder/shot.png', 'unsupported')]))).toEqual(['shot.format']);
  });

  it.each(['mov', 'M4V', 'mp4', 'webm', 'mkv', 'avi'])('only notes that a .%s file is not checked', (extension) => {
    for (const reason of ['unsupported', 'corrupt', 'truncated'] as const) {
      const findings = check([failed(`clip.${extension}`, reason)]);
      expect(findings).toMatchObject([{ ruleId: 'file.ignored', severity: 'info' }]);
      expect(findings[0]?.message).toContain('not app previews');
    }
  });

  it('only notes that video facts are not checked', () => {
    const findings = check([{ ...shot('100x200'), probe: { ok: true, facts: VIDEO } }]);
    expect(findings).toMatchObject([{ ruleId: 'file.ignored', severity: 'info' }]);
    expect(findings[0]?.message).toContain('not app previews');
  });

  it.each(['fake.png', 'fake.JPG', 'fake.jpeg', 'a.webp', 'a.gif', 'a.HEIC', 'a.tiff', 'a.bmp', 'a.avif'])(
    'reports the format of %s',
    (path) => {
      const findings = check([failed(path, 'unsupported')]);
      expect(findings).toMatchObject([{ ruleId: 'shot.format', severity: 'error', sourceUrl: LINK }]);
      expect(findings[0]?.message).toContain(path.slice(path.indexOf('.')));
    },
  );

  it.each(['corrupt', 'truncated'] as const)('reports a %s file with the detail from the probe', (reason) => {
    // An error although it has no source, which no other rule may be.
    expect(check([failed('a.png', reason, 'It ends too early.')])).toEqual([
      {
        ruleId: 'file.unreadable',
        severity: 'error',
        itemIds: ['a'],
        message: 'It ends too early.',
        fix: expect.stringMatching(/./),
        sourceUrl: null,
      },
    ]);
  });

  it('neither counts them nor lets them meet a requirement or add a locale', () => {
    const others = [
      failed('fake.png', 'unsupported'),
      failed('bad.png', 'corrupt'),
      failed('.DS_Store', 'unsupported'),
      failed('clip.mov', 'unsupported'),
    ].map((item) => ({ ...item, groupOverride: 'phone-small' }));
    const rules = withRequirements(requirement({}));
    expect(only(check(others, ['phone'], rules), 'set.phone-required')).toHaveLength(1);
    const withShots = check([...others, ...shots(2, '100x200')], ['phone'], rules);
    expect(ruleIds(withShots).filter((id) => id.startsWith('set.'))).toEqual([]);
  });
});

describe('file extension', () => {
  it.each(['a.png', 'a.PNG', 'en-US/a.b.Png'])('accepts %s for a PNG', (path) => {
    expect(check([shot('100x200', { path })])).toEqual([]);
  });

  it.each(['a.jpg', 'a.JPEG'])('accepts %s for a JPEG', (path) => {
    expect(check([shot('100x200', { path }, { container: 'jpeg' })])).toEqual([]);
  });

  it.each([
    ['a.TIFF', 'ends in .TIFF'],
    ['a.mov', 'ends in .mov'],
    ['folder.png/a', 'has no extension'],
    ['.png', 'has no extension'],
    ['a.', 'has no extension'],
  ])('reports %s even if the content is fine', (path, actual) => {
    const findings = check([shot('100x200', { path })]);
    expect(findings).toMatchObject([{ ruleId: 'shot.extension', severity: 'error' }]);
    expect(findings[0]?.message).toContain(actual);
    expect(findings[0]?.message).toContain('.png, .jpg or .jpeg');
    expect(findings[0]?.fix).toContain('ends in .png.');
  });

  it('warns when the extension belongs to the other format', () => {
    const findings = check([
      shot('100x200', { id: 'p', path: 'a.jpg' }),
      shot('100x200', { id: 'j', path: 'a.png' }, { container: 'jpeg' }),
    ]);
    expect(findings).toMatchObject([
      { ruleId: 'shot.extension-mismatch', severity: 'warning', itemIds: ['p'] },
      { ruleId: 'shot.extension-mismatch', severity: 'warning', itemIds: ['j'] },
    ]);
    expect(findings[1]?.message).toBe('The file name ends in .png, but the content is JPEG.');
    expect(findings[1]?.fix).toContain('.jpg or .jpeg');
  });
});

describe('image content', () => {
  it('reports an alpha channel unless the rules allow it', () => {
    const item = shot('100x200', {}, { hasAlpha: true });
    expect(check([item])).toMatchObject([{ ruleId: 'shot.alpha', severity: 'error', itemIds: ['a'] }]);
    const allowed = makeRules((rules) => {
      rules.screenshots.allowAlpha = true;
    });
    expect(check([item], ['phone'], allowed)).toEqual([]);
  });

  it.each([null, 1])('accepts EXIF orientation %s', (exifOrientation) => {
    expect(check([shot('100x200', {}, { exifOrientation })])).toEqual([]);
  });

  it.each([0, 2, 6, 8])('warns about EXIF orientation %s', (exifOrientation) => {
    const findings = check([shot('100x200', {}, { exifOrientation })]);
    expect(findings).toMatchObject([{ ruleId: 'shot.exif-rotation', severity: 'warning' }]);
    expect(findings[0]?.message).toContain(`orientation ${exifOrientation} `);
  });

  it('warns about CMYK and no other color model', () => {
    for (const colorModel of ['gray', 'rgb', 'indexed', 'unknown'] as const) {
      expect(check([shot('100x200', {}, { colorModel })])).toEqual([]);
    }
    const item = shot('100x200', { path: 'a.jpg' }, { container: 'jpeg', colorModel: 'cmyk' });
    expect(check([item])).toMatchObject([{ ruleId: 'shot.cmyk', severity: 'warning' }]);
  });

  it('warns about an animated PNG', () => {
    const findings = check([shot('100x200', {}, { animated: true })]);
    expect(findings).toMatchObject([{ ruleId: 'shot.animated', severity: 'warning' }]);
  });

  it('reports every problem of one file, which still counts and meets a requirement', () => {
    const facts = { hasAlpha: true, exifOrientation: 3, animated: true };
    const bad = shot('100x200', { path: 'a.gif' }, facts);
    const findings = check([bad, ...shots(2, '100x200', 'default')], ['phone'], withRequirements(requirement({})));
    expect(ruleIds(findings)).toEqual([
      'shot.extension',
      'shot.alpha',
      'shot.exif-rotation',
      'shot.animated',
      'set.shot-count',
    ]);
  });
});

describe('screenshot size', () => {
  it('names the actual size and the closest accepted one', () => {
    const findings = check([shot('101x200')], ['phone', 'tv']);
    expect(findings).toMatchObject([{ ruleId: 'shot.size', severity: 'error', itemIds: ['a'] }]);
    expect(findings[0]?.message).toContain('101×200 pixels');
    expect(findings[0]?.message).toContain('for Phone or TV.');
    expect(findings[0]?.fix).toContain('100×200');
    expect(findings[0]?.fix).toContain('Small Phone');
  });

  it('looks for the closest size only on the selected platforms', () => {
    expect(check([shot('101x200')], ['tv'])[0]?.fix).toContain('300×200');
  });

  it('prefers the first size in rules order on a tie', () => {
    // 105x210 is 15 away from both.
    expect(check([shot('105x210')])[0]?.fix).toContain('100×200');
  });

  it('says so when the selected platforms accept no size', () => {
    const findings = check([shot('100x200')], ['speaker']);
    expect(ruleIds(findings)).toEqual(['shot.size']);
    expect(findings[0]?.fix).toContain('no accepted screenshot sizes for Speaker');
  });

  it('is not judged without a platform', () => {
    const items = [shot('1x1'), shot('1x1', { locale: 'ja' }, { hasAlpha: true })];
    expect(ruleIds(check(items, [], withRequirements(requirement({}))))).toEqual(['shot.alpha']);
  });
});

describe('screenshot count', () => {
  it('allows the limit for each group and locale', () => {
    const items = [
      ...shots(2, '100x200', 'en'),
      ...shots(2, '110x220', 'en', { id: 'large' }),
      ...shots(2, '100x200', 'ja'),
      ...shots(2, '110x220', 'ja', { id: 'large' }),
    ];
    expect(check(items)).toEqual([]);
  });

  it('counts both orientations together, and gives the numbers', () => {
    const findings = check([...shots(2, '100x200'), shot('200x100', { locale: 'en' })]);
    expect(findings).toMatchObject([
      { ruleId: 'set.shot-count', severity: 'error', itemIds: ['en-0', 'en-1', 'a'], sourceUrl: LINK },
    ]);
    expect(findings[0]?.message).toBe('Small Phone has 3 screenshots in the en locale, but the limit is 2.');
    expect(findings[0]?.fix).toContain('Remove 1 screenshot from');
    expect(check(shots(4, '100x200'))[0]?.fix).toContain('Remove 2 screenshots from');
  });

  it('takes the limit from the rules', () => {
    const rules = makeRules((changed) => {
      changed.screenshots.maxPerGroup = 10;
    });
    expect(check(shots(10, '100x200'), ['phone'], rules)).toEqual([]);
    expect(check(shots(11, '100x200'), ['phone'], rules)[0]?.message).toContain('limit is 10');
  });

  it('only warns, and asks for a choice, when files that fit several groups cause it', () => {
    const items = [...shots(2, '400x300'), shot('300x200', { locale: 'en' })];
    const findings = check(items, ['tv', 'visor']);
    expect(findings).toMatchObject([
      { ruleId: 'set.shot-count', severity: 'warning', itemIds: ['en-0', 'en-1', 'a'] },
    ]);
    expect(findings[0]?.message).toContain('TV has 3 screenshots');
    expect(findings[0]?.message).toContain('1 of them could also be for Visor');
    expect(findings[0]?.fix).toContain('Choose a display group');
    // With one platform the same file fits only one group.
    expect(check(items, ['tv'])).toMatchObject([{ severity: 'error' }]);
  });

  it('is an error when the other files alone are too many', () => {
    const findings = check([...shots(3, '400x300'), shot('300x200', { locale: 'en' })], ['tv', 'visor']);
    expect(findings).toMatchObject([{ ruleId: 'set.shot-count', severity: 'error' }]);
    expect(findings[0]?.fix).toContain('Remove 2 screenshots');
  });

  it('is an error once the user has assigned too many, and clears when they are split', () => {
    const assigned = (count: number, groupOverride: string) =>
      shots(count, '300x200', 'en', { groupOverride });
    expect(check(assigned(3, 'visor'), ['tv', 'visor'])).toMatchObject([
      { ruleId: 'set.shot-count', severity: 'error', message: expect.stringContaining('Visor has 3') },
    ]);
    expect(check([...assigned(2, 'tv'), ...assigned(1, 'visor')], ['tv', 'visor'])).toEqual([]);
  });

  it('only warns when the choice names a group that does not apply', () => {
    const items = shots(3, '300x200', 'en', { groupOverride: 'phone-small' });
    expect(check(items, ['tv', 'visor'])).toMatchObject([{ severity: 'warning' }]);
  });

  it('does not raise a lower severity when it asks for a choice', () => {
    const rules = makeRules((changed) => {
      changed.settings['set.shot-count'] = { enabled: true, severity: 'info', sourceUrl: null };
    });
    expect(check(shots(3, '300x200'), ['tv', 'visor'], rules)).toMatchObject([{ severity: 'info' }]);
  });
});

describe('one size in every locale', () => {
  it('accepts one size', () => {
    expect(check([...shots(2, '40x50', 'en'), ...shots(1, '40x50', 'ja')], ['band'])).toEqual([]);
  });

  it.each([
    ['another size', '44x54', '44×54'],
    ['the other orientation', '50x40', '50×40'],
  ])('reports %s in another locale', (_, size, shown) => {
    const findings = check([...shots(2, '40x50', 'en'), ...shots(1, size, 'ja')], ['band']);
    expect(findings).toMatchObject([
      { ruleId: 'set.watch-consistent', severity: 'error', itemIds: ['en-0', 'en-1', 'ja-0'] },
    ]);
    expect(findings[0]?.message).toContain(`2 different sizes: 40×50 (2 files) and ${shown} (1 file)`);
  });

  it('reports two sizes in one locale', () => {
    const findings = check([shot('40x50'), shot('44x54', { id: 'b' })], ['band']);
    expect(ruleIds(findings)).toEqual(['set.watch-consistent']);
  });

  it('applies only to groups that ask for it', () => {
    expect(check([shot('100x200'), shot('200x100', { id: 'b' })])).toEqual([]);
  });

  it('only warns while a file that fits several groups causes it', () => {
    const rules = makeRules((changed) => {
      for (const { id, screenshotSizes } of changed.groups) if (id === 'visor') screenshotSizes.push('44x54');
      changed.groups.reverse(); // so that the band comes first
      changed.screenshots.maxPerGroup = 3;
    });
    const items = [shot('40x50'), shot('44x54', { id: 'b' })];
    const findings = check(items, ['band', 'visor'], rules);
    expect(findings).toMatchObject([{ ruleId: 'set.watch-consistent', severity: 'warning' }]);
    expect(findings[0]?.message).toContain('1 of them could also be for Visor');
    expect(findings[0]?.fix).toContain('Choose a display group');

    const assigned = [shot('40x50'), shot('44x54', { id: 'b', groupOverride: 'band' })];
    expect(check(assigned, ['band', 'visor'], rules)).toMatchObject([{ severity: 'error' }]);
    // Two sizes that can only be for the band are wrong whatever the user chooses.
    expect(check([...items, shot('50x40', { id: 'c' })], ['band', 'visor'], rules)).toMatchObject([
      { severity: 'error' },
    ]);
  });
});

describe('locale gaps', () => {
  it('reports each group that a locale lacks, with the group used instead', () => {
    const items = [
      ...shots(1, '100x200', 'en'),
      ...shots(1, '110x220', 'en', { id: 'large' }),
      ...shots(1, '100x200', 'ja'),
    ];
    expect(check(items)).toEqual([
      {
        ruleId: 'set.locale-gap',
        severity: 'info',
        itemIds: [],
        message: 'The ja locale has no screenshot for Large Phone, but the en locale does.',
        fix: expect.stringContaining('Small Phone'),
        sourceUrl: null,
      },
    ]);
  });

  it('counts the other locales, and names no substitute where there is none', () => {
    const items = ['en', 'fr', 'default'].flatMap((locale) => [
      ...shots(1, '100x200', locale),
      ...shots(1, '400x300', locale, { id: `tv-${locale}` }),
    ]);
    const findings = check([...items, ...shots(1, '100x200', 'ja')], ['phone', 'tv']);
    expect(ruleIds(findings)).toEqual(['set.locale-gap']);
    expect(findings[0]?.message).toContain('The ja locale has no screenshot for TV, but 3 other locales do.');
    expect(findings[0]?.fix).not.toContain('scaled');
  });

  it('treats files without a locale as a locale', () => {
    const findings = check([...shots(1, '100x200', 'default'), ...shots(1, '110x220', 'en')]);
    expect(findings.map(({ message }) => message)).toEqual([
      'The en locale has no screenshot for Small Phone, but the default locale does.',
      'The default locale has no screenshot for Large Phone, but the en locale does.',
    ]);
  });

  it('accepts a file that could be for the missing group until it is assigned to another', () => {
    const items = (groupOverride: string | null) => [
      shot('500x300', { locale: 'en' }),
      shot('300x200', { locale: 'en', id: 'b', groupOverride: 'tv' }),
      shot('300x200', { locale: 'ja', id: 'c', groupOverride }),
    ];
    expect(check(items(null), ['tv', 'visor'])).toEqual([]);
    const findings = check(items('tv'), ['tv', 'visor']);
    expect(ruleIds(findings)).toEqual(['set.locale-gap']);
    expect(findings[0]?.message).toContain('Visor');
  });
});

describe('required screenshots', () => {
  const phone = requirement({ softenedBy: ['phone-large'] });
  const tv = requirement({ ruleId: 'set.big-required', platform: 'tv', groupIds: ['tv'], message: 'No TV.' });
  const visor = { ...tv, platform: 'visor', groupIds: ['visor'], message: 'No Visor.' };

  it('reports one for each selected platform when there are no files', () => {
    const findings = check([], ['tv', 'phone'], withRequirements(phone, tv, visor));
    expect(findings).toEqual([
      {
        ruleId: 'set.phone-required',
        severity: 'error',
        itemIds: [],
        message: 'There is no small phone screenshot.',
        fix: 'Add a screenshot for Small Phone at 100×200 or 200×100.',
        sourceUrl: LINK,
      },
      {
        ruleId: 'set.big-required',
        severity: 'error',
        itemIds: [],
        message: 'No TV.',
        fix: 'Add a screenshot for TV at 300×200 or 400×300.',
        sourceUrl: LINK,
      },
    ]);
  });

  it('reports none without a platform', () => {
    expect(check([], [], withRequirements(phone, tv, visor))).toEqual([]);
  });

  it('is met by a screenshot in any locale and any of its groups', () => {
    const either = withRequirements(requirement({ groupIds: ['phone-small', 'phone-large'] }));
    expect(check(shots(1, '110x220', 'ja'), ['phone'], either)).toEqual([]);
    expect(check([], ['phone'], either)[0]?.fix).toBe(
      'Add a screenshot for Small Phone at 100×200 or 200×100, or for Large Phone at 110×220 or 220×110.',
    );
  });

  it('becomes a warning that names the substitute', () => {
    const findings = check([shot('110x220')], ['phone'], withRequirements(phone));
    expect(findings).toMatchObject([{ ruleId: 'set.phone-required', severity: 'warning', itemIds: [] }]);
    expect(findings[0]?.fix).toContain('There are screenshots for Large Phone');
  });

  it('stays an error when the files fit no substitute', () => {
    const findings = check([shot('9x9')], ['phone'], withRequirements(phone));
    expect(only(findings, 'set.phone-required')).toMatchObject([{ severity: 'error' }]);
  });

  it('is never raised by a substitute', () => {
    const rules = withRequirements({ ...phone, severity: 'info' });
    expect(check([shot('110x220')], ['phone'], rules)).toMatchObject([{ severity: 'info' }]);
  });

  it('is met by one file for every group it fits, then only for the assigned group', () => {
    const rules = withRequirements(tv, visor);
    const messages = (groupOverride: string | null, platforms = ['tv', 'visor']) =>
      check([shot('300x200', { groupOverride })], platforms, rules).map(({ message }) => message);
    expect(messages(null)).toEqual([]);
    expect(messages('tv')).toEqual(['No Visor.']);
    expect(messages('visor')).toEqual(['No TV.']);
    // The choice stops applying together with its platform.
    expect(messages('tv', ['visor'])).toEqual([]);
  });

  it('uses the new severity from the given date on, and softens after that', () => {
    const changing = { ...phone, severity: 'info', changesOn: { date: '2027-04-01', severity: 'error' } } as const;
    const severityOn = (today: string, items: MediaItem[] = []) =>
      validate(items, ['phone'], withRequirements(changing), today)[0]?.severity;
    expect(severityOn('2027-03-31')).toBe('info');
    expect(severityOn('2027-04-01')).toBe('error');
    expect(severityOn('2028-01-01')).toBe('error');
    expect(severityOn('2027-03-31', [shot('110x220')])).toBe('info');
    expect(severityOn('2027-04-01', [shot('110x220')])).toBe('warning');
  });
});

/** Fires every rule with the phone, TV and band selected. */
const EVERYTHING: MediaItem[] = [
  failed('fake.png', 'unsupported'),
  failed('bad.png', 'corrupt'),
  failed('.DS_Store', 'unsupported'),
  shot('100x200', { path: 'a.gif' }),
  shot('100x200', { path: 'a.jpg' }, { hasAlpha: true, exifOrientation: 6, animated: true }),
  shot('100x200', { path: 'b.jpg' }, { container: 'jpeg', colorModel: 'cmyk' }),
  shot('1x1'),
  ...shots(1, '40x50', 'en'),
  ...shots(1, '44x54', 'ja'),
];

describe('settings', () => {
  const platforms = ['phone', 'tv', 'band'];

  it('can fire every rule, and no other', () => {
    expect([...new Set(ruleIds(check(EVERYTHING, platforms)))].sort()).toEqual([...RULE_IDS].sort());
  });

  it.each(RULE_IDS)('turns off %s and nothing else', (ruleId) => {
    const rules = makeRules(({ settings }) => {
      const setting = settings[ruleId];
      if (setting) setting.enabled = false;
    });
    const others = check(EVERYTHING, platforms).filter((finding) => finding.ruleId !== ruleId);
    expect(check(EVERYTHING, platforms, rules)).toEqual(others);
  });

  it('uses the severity for the platform of the assigned group', () => {
    const rules = makeRules(({ settings }) => {
      const change = (ruleId: string, platformSeverity: Record<Platform, Severity>) => {
        settings[ruleId] = { enabled: true, severity: 'error', platformSeverity, sourceUrl: null };
      };
      change('shot.alpha', { visor: 'warning' });
      change('shot.size', { visor: 'warning' });
      change('set.shot-count', { visor: 'info' });
    });
    const severity = (size: string, groupOverride: string | null) =>
      check([shot(size, { groupOverride }, { hasAlpha: true })], ['tv', 'visor'], rules).map(
        (finding) => finding.severity,
      );
    expect(severity('300x200', null)).toEqual(['error']);
    expect(severity('300x200', 'visor')).toEqual(['warning']);
    // Without a group there is no platform to go by.
    expect(severity('1x1', null)).toEqual(['error', 'error']);
    expect(check(shots(3, '500x300'), ['visor'], rules)).toMatchObject([{ severity: 'info' }]);
  });
});

it('gives the same findings each time and changes no input', () => {
  const freeze = <T>(value: T): T => {
    if (typeof value === 'object' && value !== null) Object.values(value).forEach(freeze);
    return Object.freeze(value);
  };
  const rules = freeze(withRequirements(requirement({ groupIds: ['tv'], softenedBy: ['band'] })));
  const items = freeze(structuredClone(EVERYTHING));
  const platforms = freeze(['phone', 'band']);
  const first = validate(items, platforms, rules, TODAY);
  expect(validate(items, platforms, rules, TODAY)).toEqual(first);
  for (const finding of first) {
    expect(finding.message).toMatch(/\S/);
    expect(finding.fix).toMatch(/\S/);
  }
});

it('never reads the clock', () => {
  const clock = () => {
    throw new Error('The engine read the clock.');
  };
  const rules = withRequirements(requirement({ changesOn: { date: '2027-04-01', severity: 'warning' } }));
  vi.stubGlobal('Date', new Proxy(Date, { apply: clock, construct: clock, get: clock }));
  vi.stubGlobal('performance', new Proxy(performance, { get: clock }));
  let findings: Finding[];
  try {
    findings = validate(EVERYTHING, ['phone', 'tv', 'band'], rules, TODAY);
  } finally {
    vi.unstubAllGlobals();
  }
  expect(findings.length).toBeGreaterThan(0);
});
