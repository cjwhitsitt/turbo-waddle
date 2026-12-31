// SPDX-License-Identifier: Apache-2.0
import type { ImageFacts, MediaItem, Platform, RulesData } from '../contracts/index.ts';
import { assignedGroup, closestSize } from './matching.ts';
import type { Report } from './report.ts';
import { formatList, formatSize } from './text.ts';

// The extension is the only hint about a file that the probe doesn't know. These lists sort such
// files. The accepted extensions are in the rules file.
const OTHER_IMAGE_EXTENSIONS = ['webp', 'gif', 'heic', 'heif', 'tif', 'tiff', 'bmp', 'avif'];
const VIDEO_EXTENSIONS = ['mov', 'm4v', 'mp4', 'webm', 'mkv', 'avi'];

const FORMAT_NAMES: Record<ImageFacts['container'], string> = { png: 'PNG', jpeg: 'JPEG' };

/** As written in the file name, without the dot. Null if there is none, as in `.DS_Store`. */
function extensionOf(path: string): string | null {
  const name = path.slice(path.lastIndexOf('/') + 1);
  const dot = name.lastIndexOf('.');
  return dot > 0 && dot < name.length - 1 ? name.slice(dot + 1) : null;
}

/** macOS adds these next to the real files on some drives and in archives: `._shot.png`. */
const isCompanionFile = (path: string): boolean => /(^|\/)\._[^/]*$/.test(path);

function formatExtensions(extensions: string[]): string {
  return formatList(extensions.map((extension) => `.${extension}`), 'or');
}

/** Reports what is wrong with one file by itself. */
export function checkFile(item: MediaItem, platforms: Platform[], rules: RulesData, report: Report): void {
  const { probe } = item;
  if (probe.ok && probe.facts.kind === 'image') {
    checkImage(item, probe.facts, platforms, rules, report);
    return;
  }

  const written = extensionOf(item.path);
  const extension = written?.toLowerCase() ?? '';
  const { png, jpeg } = rules.screenshots.extensions;
  const file = { platform: null, itemIds: [item.id] };

  if (probe.ok || (VIDEO_EXTENSIONS.includes(extension) && !isCompanionFile(item.path))) {
    report('file.ignored', {
      ...file,
      message: 'This video was not checked. This version checks only screenshots, not app previews.',
      fix: 'Compare it with the app preview specifications yourself before you upload it.',
    });
  } else if (probe.reason === 'unsupported' && isCompanionFile(item.path)) {
    report('file.ignored', {
      ...file,
      message: 'This file was skipped, because it holds only information that macOS added.',
      fix: 'You can leave it out of the upload.',
    });
  } else if (probe.reason !== 'unsupported') {
    report('file.unreadable', {
      ...file,
      message: probe.detail,
      fix: 'Export the screenshot again and replace this file.',
    });
  } else if ([...png, ...jpeg].includes(extension)) {
    report('shot.format', {
      ...file,
      message: `The file name ends in .${written}, but the content is not a PNG or JPEG image.`,
      fix: 'Export the screenshot again as PNG or JPEG. Renaming the file does not convert it.',
    });
  } else if (OTHER_IMAGE_EXTENSIONS.includes(extension)) {
    report('shot.format', {
      ...file,
      message: `This is a .${written} file, but screenshots must be PNG or JPEG images.`,
      fix: 'Export the screenshot again as PNG or JPEG. Renaming the file does not convert it.',
    });
  } else {
    report('file.ignored', {
      ...file,
      message: 'This file was skipped, because it is not a PNG or JPEG image.',
      fix: 'You can leave it out of the upload. If it should be a screenshot, export it as PNG or JPEG.',
    });
  }
}

function checkImage(
  item: MediaItem,
  facts: ImageFacts,
  platforms: Platform[],
  rules: RulesData,
  report: Report,
): void {
  const { extensions, allowAlpha } = rules.screenshots;
  const group = assignedGroup(item, platforms, rules);
  const file = { platform: group?.platform ?? null, itemIds: [item.id] };
  const format = FORMAT_NAMES[facts.container];

  const written = extensionOf(item.path);
  const extension = written?.toLowerCase() ?? '';
  const accepted = [...extensions.png, ...extensions.jpeg];
  const fitting = extensions[facts.container];
  if (!accepted.includes(extension)) {
    const actual = written === null ? 'The file name has no extension' : `The file name ends in .${written}`;
    report('shot.extension', {
      ...file,
      message: `${actual}, but the name of a screenshot must end in ${formatExtensions(accepted)}.`,
      fix: `Rename the file so that it ends in ${formatExtensions(fitting)}. Its content is ${format}.`,
    });
  } else if (!fitting.includes(extension)) {
    report('shot.extension-mismatch', {
      ...file,
      message: `The file name ends in .${written}, but the content is ${format}.`,
      fix: `Rename the file so that it ends in ${formatExtensions(fitting)}.`,
    });
  }

  if (facts.hasAlpha && !allowAlpha) {
    report('shot.alpha', {
      ...file,
      message: `The ${format} has an alpha channel or transparency. That is not allowed, even if every pixel is opaque.`,
      fix: 'Export the screenshot again without transparency or an alpha channel.',
    });
  }

  if (!group && platforms.length > 0) {
    const labels = rules.platforms.filter(({ id }) => platforms.includes(id)).map(({ label }) => label);
    const target = formatList(labels, 'or');
    const closest = closestSize(facts.size, platforms, rules);
    report('shot.size', {
      ...file,
      message: `The screenshot is ${formatSize(facts.size)} pixels, which is not an accepted size for ${target}.`,
      fix: closest
        ? `Export it at ${formatSize(closest.size)}, the closest accepted size. That size is for ${closest.group.label}.`
        : `There are no accepted screenshot sizes for ${target}. Remove the file, or select the platform it is for.`,
    });
  }

  if (facts.exifOrientation !== null && facts.exifOrientation !== 1) {
    report('shot.exif-rotation', {
      ...file,
      message: `The image has EXIF orientation ${facts.exifOrientation} instead of 1, so it may appear rotated or mirrored.`,
      fix: 'Turn the image itself the right way up, then export it with EXIF orientation 1 or none.',
    });
  }
  if (facts.colorModel === 'cmyk') {
    report('shot.cmyk', {
      ...file,
      message: `The ${format} uses CMYK colors, which are meant for print. Its colors may look wrong on a screen.`,
      fix: 'Export the screenshot again in RGB.',
    });
  }
  if (facts.animated) {
    report('shot.animated', {
      ...file,
      message: `The ${format} is animated, but a screenshot is a still image.`,
      fix: 'Export a single frame as a still PNG or JPEG.',
    });
  }
}
