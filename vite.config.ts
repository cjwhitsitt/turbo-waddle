// SPDX-License-Identifier: Apache-2.0
import { defineConfig, type Plugin } from 'vite';
import { assertRules } from './scripts/assert-rules.ts';

const CONTENT_SECURITY_POLICY =
  "default-src 'none'; script-src 'self'; worker-src 'self'; style-src 'self'; img-src 'self' blob:; media-src blob:; connect-src 'none'; form-action 'none'; base-uri 'none'";

/** Builds only: the dev server needs inline code and a socket, which the policy forbids. */
function contentSecurityPolicy(): Plugin {
  return {
    name: 'content-security-policy',
    apply: 'build',
    transformIndexHtml: {
      // Vite has added its own script and style tags by now, so this lands before them.
      order: 'post',
      handler: () => [
        {
          tag: 'meta',
          attrs: { 'http-equiv': 'Content-Security-Policy', content: CONTENT_SECURITY_POLICY },
          injectTo: 'head-prepend',
        },
      ],
    },
  };
}

/** Stops a build whose rules file has a mistake, so that it can't be published. */
function rulesCheck(): Plugin {
  return { name: 'rules-check', apply: 'build', buildStart: () => assertRules() };
}

export default defineConfig({
  base: './',
  plugins: [rulesCheck(), contentSecurityPolicy()],
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  build: {
    target: ['chrome111', 'edge111', 'firefox114', 'safari16.4'],
    assetsInlineLimit: 0, // the policy blocks data: assets
    modulePreload: { polyfill: false }, // the polyfill calls fetch
    license: { fileName: 'third-party-licenses.md' },
  },
  worker: { format: 'es' },
});
