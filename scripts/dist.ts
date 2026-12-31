// SPDX-License-Identifier: Apache-2.0
import { gzipSync } from 'node:zlib';

/** All JavaScript together, the worker included, must stay below this once it is compressed. */
export const MAX_SCRIPT_BYTES = 100_000;

/** Ways for a script to reach the network, or to load more code. */
const NETWORK_APIS: [name: string, pattern: RegExp][] = [
  // Any mention, because a call can go through another name.
  ...[
    'fetch',
    'XMLHttpRequest',
    'WebSocket',
    'WebTransport',
    'EventSource',
    'RTCPeerConnection',
    'sendBeacon',
    'importScripts',
  ].map((name): [string, RegExp] => [name, new RegExp(`\\b${name}\\b`)]),
  ['import()', /\bimport\s*(?:\/\*[^]*?\*\/\s*)*\(/],
];

/** Claims that only Apple can make. */
const BANNED_PHRASES: [phrase: string, pattern: RegExp][] = [
  ['approved', /approved/i],
  ['ready for the App Store', /ready\s+for\s+the\s+app\s+store/i],
];

/** Names of XML vocabularies. Nothing loads them. */
const NAMESPACES = [
  'http://www.w3.org/1999/xhtml',
  'http://www.w3.org/2000/svg',
  'http://www.w3.org/1998/Math/MathML',
];

const TEXT_FILE = /\.(?:[cm]?js|css|html|svg|json|md|txt|map|webmanifest)$/;
const SCRIPT = /\.[cm]?js$/;
const MARKUP = /\.(?:html|svg)$/;
const STYLE = /\.css$/;

/** With a scheme or a host, so it isn't part of the site. */
const isElsewhere = (url: string): boolean => /^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(url.trim());

/**
 * What is wrong with the built site. `files` are its contents by path. `links` are the addresses
 * that the page may link to: a script may hold these and no others.
 */
export function distProblems(files: Record<string, Buffer>, links: string[]): string[] {
  const problems: string[] = [];
  const scripts = Object.keys(files).filter((path) => SCRIPT.test(path));
  if (scripts.length === 0) problems.push('There is no JavaScript. Run `npm run build` first.');

  for (const [path, content] of Object.entries(files)) {
    if (!TEXT_FILE.test(path)) continue;
    const text = content.toString('utf8');
    const found = BANNED_PHRASES.filter(([, pattern]) => pattern.test(text)).map(([phrase]) => `says "${phrase}"`);
    if (SCRIPT.test(path)) found.push(...scriptProblems(text, links));
    if (MARKUP.test(path)) found.push(...markupProblems(text));
    if (STYLE.test(path)) found.push(...styleProblems(text));
    problems.push(...found.map((problem) => `${path} ${problem}.`));
  }

  const size = scriptSize(files);
  if (size >= MAX_SCRIPT_BYTES) {
    problems.push(`The JavaScript is ${size} bytes compressed. It must be less than ${MAX_SCRIPT_BYTES}.`);
  }
  return problems;
}

/** Bytes of all JavaScript after gzip, each file on its own as a server sends it. */
export function scriptSize(files: Record<string, Buffer>): number {
  return Object.entries(files)
    .filter(([path]) => SCRIPT.test(path))
    .reduce((sum, [, content]) => sum + gzipSync(content).length, 0);
}

function scriptProblems(text: string, links: string[]): string[] {
  const allowed = [...links, ...NAMESPACES];
  const urls = Array.from(text.matchAll(/(?:https?|wss?):\/\/[^\s"'`<>\\)]*|(?<=["'`])\/\/[^\s"'`<>\\)]+/gi), ([url]) => url);
  return [
    ...NETWORK_APIS.filter(([, pattern]) => pattern.test(text)).map(([name]) => `uses ${name}`),
    ...(/["'`]\s*data:/i.test(text) ? ['has a data: asset'] : []),
    ...urls.filter((url) => !allowed.includes(url)).map((url) => `has the unknown address ${url}`),
  ];
}

function markupProblems(text: string): string[] {
  const problems: string[] = [];
  const markup = text.replace(/<!--[^]*?-->/g, '');
  for (const [, tag = '', rest = ''] of markup.matchAll(/<([a-z][\w:-]*)((?:"[^"]*"|'[^']*'|[^'">])*)>/gi)) {
    const name = tag.toLowerCase();
    const attributes = Array.from(
      rest.matchAll(/([^\s"'=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g),
      ([, key = '', double, single, bare]): [string, string] => [key.toLowerCase(), double ?? single ?? bare ?? ''],
    );
    if (name === 'script' && !attributes.some(([key]) => /^(?:xlink:)?(?:src|href)$/.test(key))) problems.push('has an inline script');
    if (name === 'style') problems.push('has an inline style');
    for (const [key, value] of attributes) {
      if (key === 'style') problems.push(`has an inline style on <${name}>`);
      if (key.startsWith('on')) problems.push(`has an inline script in ${key} on <${name}>`);
      if (/^(?:src|href|xlink:href|srcset|imagesrcset|data|poster|action|formaction|background)$/.test(key)) {
        // An address in a list can follow a comma.
        for (const url of key.endsWith('srcset') ? value.split(',') : [value]) {
          const isLink = name === 'a' && /^https?:/i.test(url.trim());
          if (isElsewhere(url) && !isLink) problems.push(`loads ${url.trim().slice(0, 80)} in <${name}>`);
        }
      }
    }
    // Such as fill="url(https://…)"
    problems.push(...styleProblems(attributes.map(([, value]) => value).join('\n')));
  }
  return problems;
}

function styleProblems(text: string): string[] {
  const urls = Array.from(text.matchAll(/url\(\s*["']?([^"')]*)|@import\s+["']([^"']*)/gi), ([, url, imported]) => url ?? imported ?? '');
  return urls.filter(isElsewhere).map((url) => `loads ${url.slice(0, 80)}`);
}
