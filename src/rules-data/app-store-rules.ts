// SPDX-License-Identifier: Apache-2.0
import type { RulesData } from '../contracts/index.ts';

// Every value that comes from Apple is in this file. When Apple changes one, edit it here and
// nowhere else. Data only: no functions, conditions or calculations. `npm run check` finds
// mistakes such as a misspelled group ID.
//
// Sizes are width x height in pixels. Every accepted orientation is written out, because
// landscape is not always portrait with the numbers swapped.

const SCREENSHOT_SPEC =
  'https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications';
const PREVIEW_SPEC =
  'https://developer.apple.com/help/app-store-connect/reference/app-information/app-preview-specifications';

export const appStoreRules: RulesData = {
  // The day someone last compared this file with Apple's pages.
  retrieved: '2026-12-31',
  // After this many days the page says that the rules may be out of date.
  staleAfterDays: 90,
  sources: [SCREENSHOT_SPEC, PREVIEW_SPEC],

  // Offered in the platform picker, in this order.
  platforms: [
    { id: 'iphone', label: 'iPhone' },
    { id: 'ipad', label: 'iPad' },
    { id: 'mac', label: 'Mac' },
    { id: 'appletv', label: 'Apple TV' },
    { id: 'visionpro', label: 'Apple Vision Pro' },
    { id: 'watch', label: 'Apple Watch' },
  ],

  // Order matters: a file that fits several groups is shown under the first one.
  // `fallbackGroupId` is the group whose scaled media Apple uses when this one is empty. Two
  // groups may name each other, as Apple's do.
  // `previewSizes` is not used yet, because app previews are not checked yet.
  groups: [
    {
      id: 'iphone-di-medium',
      platform: 'iphone',
      label: 'iPhone with Dynamic Island (medium display)',
      // iPhone 18 Pro, 17 Pro, 17, 16 Pro, 16, 15 Pro, 15, 14 Pro
      screenshotSizes: ['1179x2556', '2556x1179', '1206x2622', '2622x1206'],
      previewSizes: ['886x1920', '1920x886'],
      fallbackGroupId: 'iphone-faceid-large',
      sameSizeAcrossLocales: false,
    },
    {
      id: 'iphone-di-large',
      platform: 'iphone',
      label: 'iPhone with Dynamic Island (large display)',
      // iPhone Air, 18 Pro Max, 17 Pro Max, 16 Pro Max, 16 Plus, 15 Pro Max, 15 Plus, 14 Pro Max
      screenshotSizes: [
        '1260x2736', '2736x1260',
        '1290x2796', '2796x1290',
        '1320x2868', '2868x1320',
      ],
      previewSizes: ['886x1920', '1920x886'],
      fallbackGroupId: 'iphone-faceid-large',
      sameSizeAcrossLocales: false,
    },
    {
      id: 'iphone-duo',
      platform: 'iphone',
      label: 'iPhone Duo',
      screenshotSizes: [
        '1398x2034', '2034x1398', // outer display
        '2007x2853', '2853x2007', // inner display
      ],
      previewSizes: ['886x1920', '1920x886'],
      fallbackGroupId: null,
      sameSizeAcrossLocales: false,
    },
    {
      id: 'iphone-faceid-large',
      platform: 'iphone',
      label: 'iPhone with Face ID (large display)',
      // iPhone 14 Plus, 13 Pro Max, 12 Pro Max, 11 Pro Max, 11, XS Max, XR
      screenshotSizes: ['1284x2778', '2778x1284', '1242x2688', '2688x1242'],
      previewSizes: ['886x1920', '1920x886'],
      fallbackGroupId: 'iphone-di-large',
      sameSizeAcrossLocales: false,
    },
    {
      id: 'iphone-faceid-medium',
      platform: 'iphone',
      label: 'iPhone with Face ID (medium display)',
      // iPhone 17e, 16e, 14, 13 Pro, 13, 13 mini, 12 Pro, 12, 12 mini, 11 Pro, XS, X
      screenshotSizes: [
        '1170x2532', '2532x1170',
        '1125x2436', '2436x1125',
        '1080x2340', '2340x1080',
      ],
      previewSizes: ['886x1920', '1920x886'],
      fallbackGroupId: 'iphone-di-medium',
      sameSizeAcrossLocales: false,
    },
    {
      id: 'iphone-home-large',
      platform: 'iphone',
      label: 'iPhone with Home button (large display)',
      // iPhone 8 Plus, 7 Plus, 6S Plus, 6 Plus
      screenshotSizes: ['1242x2208', '2208x1242'],
      previewSizes: ['1080x1920', '1920x1080'],
      fallbackGroupId: 'iphone-faceid-medium',
      sameSizeAcrossLocales: false,
    },
    {
      id: 'iphone-home-medium',
      platform: 'iphone',
      label: 'iPhone with Home button (medium display)',
      // iPhone SE (3rd and 2nd generation), 8, 7, 6S, 6
      screenshotSizes: ['750x1334', '1334x750'],
      previewSizes: ['750x1334', '1334x750'],
      fallbackGroupId: 'iphone-home-large',
      sameSizeAcrossLocales: false,
    },
    {
      id: 'iphone-home-4',
      platform: 'iphone',
      label: 'iPhone with Home button (4" display)',
      // iPhone SE (1st generation), 5S, 5C, 5
      screenshotSizes: [
        '640x1096', '640x1136', // portrait, without and with the status bar
        '1136x600', '1136x640', // landscape, without and with the status bar
      ],
      previewSizes: ['1080x1920', '1920x1080'],
      fallbackGroupId: 'iphone-home-medium',
      sameSizeAcrossLocales: false,
    },
    {
      id: 'iphone-home-3-5',
      platform: 'iphone',
      label: 'iPhone with Home button (3.5" display)',
      // iPhone 4S, 4
      screenshotSizes: [
        '640x920', '640x960', // portrait, without and with the status bar
        '960x600', '960x640', // landscape, without and with the status bar
      ],
      previewSizes: [], // not supported
      fallbackGroupId: 'iphone-home-4',
      sameSizeAcrossLocales: false,
    },
    {
      id: 'ipad-13',
      platform: 'ipad',
      label: 'iPad 13"',
      // iPad Pro (M5, M4, 6th to 3rd and 1st generation), iPad Air (M4, M3, M2)
      screenshotSizes: ['2064x2752', '2752x2064', '2048x2732', '2732x2048'],
      previewSizes: ['1200x1600', '1600x1200'],
      fallbackGroupId: null,
      sameSizeAcrossLocales: false,
    },
    {
      id: 'ipad-12-9',
      platform: 'ipad',
      label: 'iPad 12.9"',
      // iPad Pro (2nd generation)
      screenshotSizes: ['2048x2732', '2732x2048'],
      previewSizes: ['1200x1600', '1600x1200', '900x1200', '1200x900'],
      fallbackGroupId: 'ipad-13',
      sameSizeAcrossLocales: false,
    },
    {
      id: 'ipad-11',
      platform: 'ipad',
      label: 'iPad 11"',
      // iPad Pro (M5, M4, 4th to 1st generation), iPad Air (M4, M3, M2, 5th and 4th generation),
      // iPad (A16, 10th generation), iPad mini (A20 Pro, A17 Pro, 6th generation)
      screenshotSizes: [
        '1488x2266', '2266x1488',
        '1512x2316', '2316x1512',
        '1668x2420', '2420x1668',
        '1668x2388', '2388x1668',
        '1640x2360', '2360x1640',
      ],
      previewSizes: ['1200x1600', '1600x1200'],
      fallbackGroupId: 'ipad-13',
      sameSizeAcrossLocales: false,
    },
    {
      id: 'ipad-10-5',
      platform: 'ipad',
      label: 'iPad 10.5"',
      // iPad Pro, iPad Air (3rd generation), iPad (9th to 7th generation)
      screenshotSizes: ['1668x2224', '2224x1668'],
      previewSizes: ['1200x1600', '1600x1200'],
      fallbackGroupId: 'ipad-12-9',
      sameSizeAcrossLocales: false,
    },
    {
      id: 'ipad-9-7',
      platform: 'ipad',
      label: 'iPad 9.7"',
      // iPad Pro, iPad Air, Air 2, iPad, iPad 2, iPad (6th to 3rd generation),
      // iPad mini (5th generation), mini 4, mini 3, mini 2
      screenshotSizes: [
        '1536x2008', '1536x2048', // portrait, without and with the status bar
        '2048x1496', '2048x1536', // landscape, without and with the status bar
        '768x1004', '768x1024', // portrait, without and with the status bar
        '1024x748', '1024x768', // landscape, without and with the status bar
      ],
      previewSizes: ['900x1200', '1200x900'],
      fallbackGroupId: 'ipad-10-5',
      sameSizeAcrossLocales: false,
    },
    {
      id: 'mac',
      platform: 'mac',
      label: 'Mac',
      screenshotSizes: ['1280x800', '1440x900', '2560x1600', '2880x1800'], // landscape only
      previewSizes: ['1920x1080'], // landscape only
      fallbackGroupId: null,
      sameSizeAcrossLocales: false,
    },
    {
      id: 'appletv',
      platform: 'appletv',
      label: 'Apple TV',
      screenshotSizes: ['1920x1080', '3840x2160'], // landscape only
      previewSizes: ['1920x1080'], // landscape only
      fallbackGroupId: null,
      sameSizeAcrossLocales: false,
    },
    {
      id: 'visionpro',
      platform: 'visionpro',
      label: 'Apple Vision Pro',
      screenshotSizes: ['3840x2160'], // landscape only
      previewSizes: ['3840x2160'], // landscape only
      fallbackGroupId: null,
      sameSizeAcrossLocales: false,
    },
    {
      id: 'watch',
      platform: 'watch',
      label: 'Apple Watch',
      // Portrait only
      screenshotSizes: [
        '422x514', // Ultra 4, Ultra 3
        '410x502', // Ultra 2, Ultra
        '416x496', // Series 12, 11, 10
        '396x484', // Series 9, 8, 7
        '368x448', // Series 6, 5, 4, SE 3, SE 2, SE
        '312x390', // Series 3, 2, 1
      ],
      previewSizes: [], // Apple lists none
      fallbackGroupId: null,
      sameSizeAcrossLocales: true,
    },
  ],

  screenshots: {
    maxPerGroup: 10, // for each display group and locale
    extensions: { png: ['png'], jpeg: ['jpg', 'jpeg'] }, // lower case, without the dot
    allowAlpha: false,
  },

  // Not used yet, because app previews are not checked yet.
  previews: {
    maxPerGroup: 3, // for each display group and locale
    minSeconds: 15,
    maxSeconds: 30,
    // Apple says 500 MB without defining MB, so files between the two readings get a warning.
    warnBytes: 500_000_000,
    maxBytes: 524_288_000,
    maxFps: 30,
    fpsTolerance: 0.05,
    formats: {
      h264: { extensions: ['mov', 'm4v', 'mp4'], audioCodecs: ['aac'] },
      prores422hq: { extensions: ['mov'], audioCodecs: ['aac', 'pcm'] },
    },
    h264: {
      maxProfileIdc: 100, // High Profile
      maxLevelIdc: 40, // Level 4.0
      minBitrate: 10_000_000, // bits per second
      maxBitrate: 12_000_000,
    },
    audio: {
      sampleRates: [44_100, 48_000],
      pcmBitDepths: [16, 24, 32],
      aacBitrate: 256_000, // bits per second
      aacTolerance: 0.1, // 10% either way
    },
  },

  // A screenshot in any of `groupIds` meets the requirement. If there is none, one in `softenedBy`
  // lowers the finding to a warning.
  requirements: [
    {
      ruleId: 'set.iphone-required',
      platform: 'iphone',
      groupIds: ['iphone-di-medium'],
      // Apple's overview asks for the medium display, but its table also describes using scaled
      // screenshots from the large ones.
      softenedBy: ['iphone-di-large', 'iphone-faceid-large'],
      severity: 'error',
      changesOn: null,
      message:
        'There is no screenshot for iPhone with Dynamic Island (medium display). Apple asks for at least one for every iPhone app.',
      sourceUrl: SCREENSHOT_SPEC,
    },
    {
      ruleId: 'set.ipad-required',
      platform: 'ipad',
      groupIds: ['ipad-13'],
      softenedBy: [],
      severity: 'error',
      changesOn: null,
      message:
        'There is no screenshot for iPad 13". Apple requires at least one for every app that runs on iPad.',
      sourceUrl: SCREENSHOT_SPEC,
    },
    {
      ruleId: 'set.platform-required',
      platform: 'mac',
      groupIds: ['mac'],
      softenedBy: [],
      severity: 'error',
      changesOn: null,
      message: 'There is no Mac screenshot. Apple requires at least one for every Mac app.',
      sourceUrl: SCREENSHOT_SPEC,
    },
    {
      ruleId: 'set.platform-required',
      platform: 'appletv',
      groupIds: ['appletv'],
      softenedBy: [],
      severity: 'error',
      changesOn: null,
      message: 'There is no Apple TV screenshot. Apple requires at least one for every Apple TV app.',
      sourceUrl: SCREENSHOT_SPEC,
    },
    {
      ruleId: 'set.platform-required',
      platform: 'visionpro',
      groupIds: ['visionpro'],
      softenedBy: [],
      severity: 'error',
      changesOn: null,
      message:
        'There is no Apple Vision Pro screenshot. Apple requires at least one for every Apple Vision Pro app.',
      sourceUrl: SCREENSHOT_SPEC,
    },
    {
      ruleId: 'set.platform-required',
      platform: 'watch',
      groupIds: ['watch'],
      softenedBy: [],
      severity: 'error',
      changesOn: null,
      message:
        'There is no Apple Watch screenshot. Apple requires at least one for every Apple Watch app.',
      sourceUrl: SCREENSHOT_SPEC,
    },
    {
      ruleId: 'set.duo-upcoming',
      platform: 'iphone',
      groupIds: ['iphone-duo'],
      softenedBy: [],
      severity: 'info',
      changesOn: { date: '2027-04-01', severity: 'warning' },
      message:
        'iPhone Duo screenshots are required from April 2027 for apps built with the iOS 27.1 SDK or later.',
      sourceUrl: SCREENSHOT_SPEC,
    },
  ],

  // Keyed by rule ID. `sourceUrl: null` marks our own check, which the page labels
  // "Not an Apple rule".
  settings: {
    'shot.format': { enabled: true, severity: 'error', sourceUrl: SCREENSHOT_SPEC },
    'shot.extension': { enabled: true, severity: 'error', sourceUrl: SCREENSHOT_SPEC },
    'shot.extension-mismatch': { enabled: true, severity: 'warning', sourceUrl: null },
    'shot.alpha': { enabled: true, severity: 'error', sourceUrl: SCREENSHOT_SPEC },
    'shot.size': { enabled: true, severity: 'error', sourceUrl: SCREENSHOT_SPEC },
    'shot.exif-rotation': { enabled: true, severity: 'warning', sourceUrl: null },
    'shot.cmyk': { enabled: true, severity: 'warning', sourceUrl: null },
    'shot.animated': { enabled: true, severity: 'warning', sourceUrl: null },
    'set.shot-count': { enabled: true, severity: 'error', sourceUrl: SCREENSHOT_SPEC },
    'set.watch-consistent': { enabled: true, severity: 'error', sourceUrl: SCREENSHOT_SPEC },
    'set.locale-gap': { enabled: true, severity: 'info', sourceUrl: null },
    'file.unreadable': { enabled: true, severity: 'error', sourceUrl: null },
    'file.ignored': { enabled: true, severity: 'info', sourceUrl: null },
  },
};
