// SPDX-License-Identifier: Apache-2.0

/**
 * Every rule the engine implements, except required screenshots: those rule IDs exist only in the
 * `requirements` of the rules file. The config check demands a setting for each ID listed here.
 */
export const RULE_IDS: readonly string[] = [
  'shot.format',
  'shot.extension',
  'shot.extension-mismatch',
  'shot.alpha',
  'shot.size',
  'shot.exif-rotation',
  'shot.cmyk',
  'shot.animated',
  'set.shot-count',
  'set.watch-consistent',
  'set.locale-gap',
  'file.unreadable',
  'file.ignored',
];
