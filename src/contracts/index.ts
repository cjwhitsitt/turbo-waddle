// SPDX-License-Identifier: Apache-2.0
export type Platform = string;   // a platform id from the rules file
export type Severity = 'error' | 'warning' | 'info';

export interface Size { width: number; height: number }

export interface ImageFacts {
  kind: 'image';
  container: 'png' | 'jpeg';
  size: Size;                    // as stored, before EXIF rotation
  hasAlpha: boolean;             // PNG color type 4 or 6, or a tRNS chunk
  exifOrientation: number | null;
  colorModel: 'gray' | 'rgb' | 'indexed' | 'cmyk' | 'unknown';
  animated: boolean;             // PNG with an acTL chunk
}

export interface AudioTrackFacts {
  codec: 'aac' | 'pcm' | 'other';
  codecTag: string;
  channels: number;
  sampleRate: number;
  bitDepth: number | null;       // PCM only
  bitrate: number | null;        // bits per second
  enabled: boolean;
}

export interface VideoFacts {
  kind: 'video';
  container: 'mp4' | 'mov';
  size: Size;                    // as displayed, after rotation
  rotation: 0 | 90 | 180 | 270;
  durationSec: number;
  codec: 'h264' | 'prores422hq' | 'other';
  codecTag: string;              // e.g. avc1, apch, hvc1
  h264: { profileIdc: number; levelIdc: number; progressive: boolean } | null;
  averageFps: number;
  peakFps: number;
  bitrate: number;               // video track, bits per second
  videoTrackCount: number;
  audioTracks: AudioTrackFacts[];
}

export type ProbeResult =
  | { ok: true; facts: ImageFacts | VideoFacts }
  | { ok: false; reason: 'unsupported' | 'corrupt' | 'truncated'; detail: string };

export interface MediaItem {
  id: string;
  path: string;                  // relative path from the drop
  bytes: number;
  locale: string;                // 'default' when unknown
  groupOverride: string | null;
  probe: ProbeResult;
}

export type SizeText = `${number}x${number}`;   // width x height, e.g. '1179x2556'

export interface DisplayGroup {
  id: string;
  platform: Platform;
  label: string;
  screenshotSizes: SizeText[];   // every accepted orientation listed
  previewSizes: SizeText[];      // empty = previews not supported
  fallbackGroupId: string | null;
  sameSizeAcrossLocales: boolean; // true for Apple Watch
}

export interface Requirement {
  ruleId: string;
  platform: Platform;
  groupIds: string[];            // a screenshot in any one satisfies it
  softenedBy: string[];          // a screenshot here lowers it to a warning
  severity: Severity;
  changesOn: { date: string; severity: Severity } | null;
  message: string;
  sourceUrl: string | null;
}

export interface RuleSetting {
  enabled: boolean;
  severity: Severity;
  platformSeverity?: Record<Platform, Severity>;
  sourceUrl: string | null;
}

export interface ScreenshotLimits {
  maxPerGroup: number;
  extensions: { png: string[]; jpeg: string[] };
  allowAlpha: boolean;
}

export interface PreviewFormat { extensions: string[]; audioCodecs: ('aac' | 'pcm')[] }

export interface PreviewLimits {
  maxPerGroup: number;
  minSeconds: number;
  maxSeconds: number;
  warnBytes: number;
  maxBytes: number;
  maxFps: number;
  fpsTolerance: number;
  formats: { h264: PreviewFormat; prores422hq: PreviewFormat };
  h264: { maxProfileIdc: number; maxLevelIdc: number; minBitrate: number; maxBitrate: number };
  audio: { sampleRates: number[]; pcmBitDepths: number[]; aacBitrate: number; aacTolerance: number };
}

export interface RulesData {
  retrieved: string;             // YYYY-MM-DD
  staleAfterDays: number;
  sources: string[];
  platforms: { id: Platform; label: string }[];
  groups: DisplayGroup[];        // order sets which match is shown first
  screenshots: ScreenshotLimits;
  previews: PreviewLimits;
  requirements: Requirement[];
  settings: Record<string, RuleSetting>;   // keyed by rule ID
}

export interface Finding {
  ruleId: string;
  severity: Severity;
  itemIds: string[];             // empty for a missing-media finding
  message: string;               // what is wrong, with the actual value
  fix: string;                   // what to do about it
  sourceUrl: string | null;      // null = our heuristic, not Apple's rule
}

export type Probe = (file: Blob, name: string) => Promise<ProbeResult>;
export type Validate = (
  items: MediaItem[], platforms: Platform[], rules: RulesData, today: string
) => Finding[];
