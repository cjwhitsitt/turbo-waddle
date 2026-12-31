// SPDX-License-Identifier: Apache-2.0

const SOURCE_FILE = /\.([cm]?[jt]sx?|css|html|ya?ml)$/;
const TAG = /^\W*SPDX-License-Identifier: Apache-2\.0\W*$/m;

/** The comment a file starts with. Only a shebang or a doctype may come before it. */
const OPENING_COMMENT = {
  hash: /^(?:#.*(?:\n|$))+/,
  html: /^\s*(?:<!doctype[^>]*>\s*)?<!--[^]*?-->/i,
  code: /^(?:#!.*\n)?\s*(?:\/\*[^]*?\*\/|(?:\/\/.*(?:\n|$))+)/,
};

export function needsHeader(file: string): boolean {
  return SOURCE_FILE.test(file);
}

export function hasHeader(file: string, text: string): boolean {
  let comment = OPENING_COMMENT.code;
  if (/\.ya?ml$/.test(file)) comment = OPENING_COMMENT.hash;
  if (/\.html$/.test(file)) comment = OPENING_COMMENT.html;
  return TAG.test(comment.exec(text)?.[0] ?? '');
}
