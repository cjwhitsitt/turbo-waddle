// SPDX-License-Identifier: Apache-2.0
import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { distProblems, MAX_SCRIPT_BYTES } from './dist.ts';

const LINK = 'https://developer.example/specification';

/** What the build writes, in short. */
const GOOD = {
  'index.html': `<!doctype html>
<!-- <script>alert(1)</script> in a comment does nothing -->
<html lang="en"><head>
<meta http-equiv="Content-Security-Policy" content="default-src &#39;none&#39;; img-src &#39;self&#39; blob:">
<link rel="icon" type="image/svg+xml" href="./assets/icon.svg" />
<script type="module" crossorigin src="./assets/index.js"></script>
<link rel="stylesheet" crossorigin href="./assets/index.css">
</head><body><div id="app"></div><a href="https://example.com/">A link</a></body></html>`,
  'assets/index.js': `const l="${LINK}",n="http://www.w3.org/2000/svg";new Worker(new URL("./worker.js",import.meta.url),{type:"module"});onmessage=({data:e})=>e;`,
  'assets/worker.js': 'self.onmessage=async({data:e})=>{await e.file.slice(0,8).arrayBuffer()}',
  'assets/index.css': '.a{background:url(./icon.svg)}.b{fill:url(#c)}',
  'assets/icon.svg': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><path d="M0 0"/></svg>',
  'third-party-licenses.md': 'https://example.com/',
};

/** Adds text to one of the files, or adds a file. */
function problemsWith(path: string, text: string | Buffer): string[] {
  const files = Object.fromEntries(Object.entries(GOOD).map(([name, content]) => [name, Buffer.from(content)]));
  files[path] = Buffer.concat([files[path] ?? Buffer.alloc(0), Buffer.from(text)]);
  return distProblems(files, [LINK]);
}

describe('distProblems', () => {
  it('accepts a good site', () => expect(problemsWith('index.html', '')).toEqual([]));

  it('rejects an empty site', () => expect(distProblems({}, [])).toHaveLength(1));

  it.each([
    ['fetch', 'fetch("/a")'],
    ['fetch', 'const f=self.fetch;f("/a")'],
    ['XMLHttpRequest', 'new XMLHttpRequest'],
    ['WebSocket', 'new WebSocket(u)'],
    ['WebTransport', 'new WebTransport(u)'],
    ['EventSource', 'new EventSource(u)'],
    ['RTCPeerConnection', 'new RTCPeerConnection'],
    ['sendBeacon', 'navigator.sendBeacon(u)'],
    ['importScripts', 'importScripts(u)'],
    ['import()', 'import(u)'],
    ['import()', 'import /* later */ (u)'],
  ])('finds %s in %j', (name, code) => {
    expect(problemsWith('assets/index.js', code)).toEqual([`assets/index.js uses ${name}.`]);
    expect(problemsWith('assets/worker.js', code)).toEqual([`assets/worker.js uses ${name}.`]);
  });

  it.each([
    ['assets/index.js', 'new Worker("data:text/javascript,1")', 'data:'],
    ['assets/index.js', 'i.src="https://cdn.example/a.png"', 'https://cdn.example/a.png'],
    ['assets/index.js', "i.src='//cdn.example/a.png'", '//cdn.example/a.png'],
    ['assets/index.js', `i.src="${LINK}/a.png"`, `${LINK}/a.png`],
    ['index.html', '<script>1</script>', 'inline script'],
    ['index.html', '<SCRIPT type="module">1</SCRIPT>', 'inline script'],
    ['index.html', '<b onclick="a()">', 'inline script'],
    ['index.html', '<a href="javascript:a()">', 'javascript:a()'],
    ['index.html', '<style>a{}</style>', 'inline style'],
    ['index.html', "<b style='color:red'>", 'inline style'],
    ['index.html', '<img src="data:image/png;base64,AA">', 'data:image/png'],
    ['index.html', '<script src="https://cdn.example/a.js"></script>', 'https://cdn.example/a.js'],
    ['index.html', '<link rel=stylesheet href=//cdn.example/a.css>', '//cdn.example/a.css'],
    ['index.html', '<img srcset="./a.png 1x, https://cdn.example/b.png 2x">', 'https://cdn.example/b.png'],
    ['assets/icon.svg', '<image href="https://cdn.example/a.png"/>', 'https://cdn.example/a.png'],
    ['assets/icon.svg', '<path fill="url(https://cdn.example/a.svg#b)"/>', 'https://cdn.example/a.svg'],
    ['assets/index.css', '.c{background:url("data:image/png;base64,AA")}', 'data:image/png'],
    ['assets/index.css', '@import "https://fonts.example/a.css";', 'https://fonts.example/a.css'],
    ['assets/index.css', '@font-face{src:url(//fonts.example/a.woff2)}', '//fonts.example/a.woff2'],
  ])('finds what %s must not have: %s', (path, text, expected) => {
    const problems = problemsWith(path, text);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(new RegExp(`^${path} `));
    expect(problems[0]).toContain(expected);
  });

  it.each(['index.html', 'assets/index.js', 'assets/index.css', 'third-party-licenses.md'])(
    'finds a banned phrase in %s',
    (path) => {
      expect(problemsWith(path, '/* Approved */')).toEqual([`${path} says "approved".`]);
      expect(problemsWith(path, '/* ready for  the\napp store */')).toEqual([`${path} says "ready for the App Store".`]);
    },
  );

  it('limits the size of all scripts together', () => {
    // Random bytes can't be compressed. `latin1` text would grow in UTF-8, so these stay bytes.
    const half = () => Buffer.from(`/*${randomBytes(MAX_SCRIPT_BYTES).toString('hex').slice(0, MAX_SCRIPT_BYTES)}*/`);
    expect(problemsWith('assets/a.js', half())).toEqual([]);
    const files = { 'a.js': half(), 'b.js': half() };
    expect(distProblems(files, [])).toEqual([expect.stringContaining('bytes compressed')]);
  });
});
