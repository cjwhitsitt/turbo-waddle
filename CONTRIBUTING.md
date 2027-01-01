# Contributing

## License of contributions

Contributions come in under the [Apache License 2.0](LICENSE), the license of this project. You don't
need to sign a separate contributor agreement. Contribute only what you have the right to license this
way.

## Set up and check your change

The [README](README.md#run-it-on-your-computer) explains the setup and every command. Before you open
a pull request, run:

```sh
npm run lint
npm run typecheck
npm run test:coverage
npm run test:fuzz
npm run check
npm run build
npm run check:dist
npm run test:e2e
npm run test:rules
```

The last two need the browsers from [Browser tests](README.md#browser-tests). If you can't install all
three, run `npm run test:e2e -- --project=chromium`. CI runs the browser tests in Chromium, Firefox and
WebKit. Two parts run only in Chromium: the files named `e2e/*.chromium.ts`, which test what only that
browser can show, and `npm run test:rules`.

## Rules for the code

- **Apple's values belong in the rules file.** Sizes, limits, severities and group IDs go in
  `src/rules-data/app-store-rules.ts` and nowhere else. See
  [Updating the rules](README.md#updating-the-rules).
- **Don't invent requirements.** Link each Apple rule to Apple's page with `sourceUrl`. A check of our
  own has `sourceUrl: null` and is a warning at most. The one exception is `file.unreadable`.
- **Never promise acceptance.** Only Apple decides. `npm run check:dist` rejects some phrases that
  would claim it.
- **Make no network requests and store nothing.** Don't add analytics, web fonts, cookies or scripts
  from elsewhere.
- **Treat every file as hostile.** Check each length and count before you use it. Show file names as
  text, never as HTML.
- **Don't use Apple logos or pictures of Apple devices.**
- **Start each source file with** `SPDX-License-Identifier: Apache-2.0` in a comment.
- **Ask before you add a runtime dependency.** Only MIT, BSD, ISC and Apache-2.0 are allowed.
- **Never commit screenshots of real apps.** The scripts in `fixtures/` create the test images.
- **Don't weaken or skip a test** to make it pass.

## Where things are

`npm run lint` enforces the last column. "Contracts" means the shared types.

| Folder | What it does | May import |
| --- | --- | --- |
| `src/contracts/` | Shared types | Nothing |
| `src/rules-data/` | The rules file and the check for it | contracts |
| `src/probe/image/` | Reads PNG and JPEG headers and reports facts | contracts |
| `src/engine/` | Judges the facts by the rules. Never touches a file | contracts |
| `src/worker/` | Runs the probe in the background | contracts, probe |
| `src/ui/` | The page and the reports | contracts, engine, rules-data, worker |
| `scripts/` | Checks for the rules, licenses and build, and our own lint rules | |
| `fixtures/` | Creates the test images | |
| `e2e/` | Browser tests | |
