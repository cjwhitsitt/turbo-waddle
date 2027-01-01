# Media Validator

Media Validator checks App Store screenshots before you upload them. Drop a folder of screenshots on
the page, and it tells you which files App Store Connect is likely to refuse, why, and how to fix
them. It is for developers and anyone else who prepares App Store listings.

- **Your files never leave the browser.** The page has no server behind it. It reads the files on
  your device and sends nothing anywhere. It stores nothing either: when you close the tab, the
  files and results are gone.
- **It checks screenshots only.** It does not check app previews (videos) yet. It lists a video as
  not checked and says nothing about whether Apple will accept it.
- **It covers** iPhone, iPad, Mac, Apple TV, Apple Vision Pro and Apple Watch.

Media Validator is not affiliated with Apple or endorsed by it.

## What it checks

- **Each file:** format, file extension, pixel size, transparency, EXIF rotation, CMYK color and
  animation.
- **The whole set:** the number of screenshots in each display group and locale, required
  screenshots that are missing, mixed Apple Watch sizes, and locales that lack a display group.

Select the platforms your app supports, then add files or a folder. A folder named like a locale,
such as `en-US` or `ja`, sets the locale of the files in it. You can change the locale of a file, and
its display group if its size fits several. You can download the results as Markdown or JSON.

An error breaks a limit that Apple documents, or means that the file can't be read. A warning is
less certain. The page labels checks that don't come from Apple "Not an Apple rule".

"No problems found by these checks" means only that. Apple may still refuse a file.

## Supported browsers

The current and previous major versions of Safari, Chrome, Edge and Firefox on desktop.

The build targets Chrome 111, Edge 111, Firefox 114 and Safari 16.4, and later versions. The browser
tests run only in the versions of Chromium, Firefox and WebKit that come with Playwright. Nobody
tests older versions or phones.

## Known limits

- **Only the start of a file is read.** The checks stop where the image data begins. They don't
  notice damage after that point, such as a file that was cut off halfway through a download.
- **Some unusual files are reported as damaged** although an image viewer opens them. Examples are a
  JPEG with stray bytes between its header parts, and a file with an extreme amount of data before
  the image.
- **The picture itself is not judged.** The tool does not compare it with the App Review Guidelines.
- **The tool does not know how your app is built.** iPhone Duo screenshots, for example, will be
  required only for apps built with a certain SDK, so the message states that condition.
- **Apple's pages are unclear in places.** One example is whether large iPhone screenshots can
  replace the medium ones. The tool gives a warning there, not an error.
- **The rules can be out of date.** The page shows when someone last compared them with Apple's
  pages, and shows a notice when that was more than 90 days ago.
- **Locale folders need a two-letter language code**, with an optional script or region: `ja`,
  `en-US`, `zh-Hans`. Files in other folders get the locale "default". A few other names look the
  same: `to-do` is read as Tongan in the Dominican Republic. You can change the locale on the page.
- **Folders with very many files take a while.** On one test computer, 10,000 small files took about
  3 seconds and 130,000 about a minute. The page shows long lists in parts of 500 files.
- **A file replaces an earlier one with the same path.** This also applies to files from two folders
  with the same name.
- **App previews are not checked.** The rules file already holds Apple's limits for them. The plan is
  to measure the length of the video track with no tolerance, so 900 frames at 29.97 frames per
  second (30.03 seconds) will be over a 30-second limit.

## Run it on your computer

You need [nvm](https://github.com/nvm-sh/nvm) and Git. Clone this repository, open a terminal in its
folder, and run:

```sh
nvm install
nvm use
npm ci
npm run dev
```

`nvm install` and `nvm use` read the Node.js version from `.nvmrc`. Without nvm, install Node.js
22.18 or a later 22 release.

`npm run dev` prints the address of the page. The content security policy is only in the production
build. To see that build, run:

```sh
npm run build
npx vite preview
```

The build is in `dist/`. It needs a web server and does not work if you open `dist/index.html` as a
file.

### Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Starts a local server that reloads the page when you edit a file |
| `npm run lint` | Runs ESLint, with the rules for imports and for Apple values outside the rules file |
| `npm run typecheck` | Checks the types |
| `npm test` | Runs the unit tests |
| `npm run test:coverage` | Runs the unit tests and fails if too little of the engine or probe is covered |
| `npm run test:fuzz` | Reads 10,000 damaged PNG files and 10,000 damaged JPEG files |
| `npm run check` | Checks the rules file, the license headers and the licenses of dependencies |
| `npm run build` | Checks the rules file and builds the site in `dist/` |
| `npm run check:dist` | Checks the built site: no known network functions, nothing loaded from elsewhere, size limit. Run `npm run build` first |
| `npm run fixtures` | Creates the test images in `fixtures/out/`. The tests do this themselves |
| `npm run test:e2e` | Runs the browser tests against a production build |
| `npm run test:rules` | Edits the rules file in temporary copies, builds each one and tests it in Chromium |

### Browser tests

Install the browsers once, and again after an update of Playwright:

```sh
npx playwright install
```

On Linux, `npx playwright install --with-deps` also installs the system packages they need. Then run
the tests in all three browsers, or in one:

```sh
npm run test:e2e
npm run test:e2e -- --project=chromium
```

The other projects are `firefox` and `webkit`. The tests build the site and serve it on port 4173,
which must be free.

## Updating the rules

Every value that comes from Apple is in one file,
[`src/rules-data/app-store-rules.ts`](src/rules-data/app-store-rules.ts). To change a value, edit that
file and nothing else. It holds only data, and `npm run lint` rejects functions, conditions and
calculations in it.

| To change | Edit |
| --- | --- |
| Platforms offered in the picker | `platforms` |
| Display groups: names, sizes, order and fallbacks | `groups` |
| Which screenshots are required, and from what date | `requirements` |
| How many screenshots, which extensions, whether transparency is allowed | `screenshots` |
| Limits for app previews (not used yet) | `previews` |
| Whether a check runs, how severe it is, and its link | `settings` |
| The date of the last comparison, and when the notice appears | `retrieved`, `staleAfterDays` |

A new file format or a new kind of check still needs code.

### Example: add a display group

Suppose Apple adds a display that takes screenshots of 1000 × 2000 pixels. This group is made up, so
don't publish it.

1. Open `src/rules-data/app-store-rules.ts` and find the line `groups: [`. Add this below it:

   ```ts
       {
         id: 'iphone-example',
         platform: 'iphone',
         label: 'iPhone Example',
         screenshotSizes: ['1000x2000', '2000x1000'],
         previewSizes: [],
         fallbackGroupId: null,
         sameSizeAcrossLocales: false,
       },
   ```

   - `platform` must be an `id` from `platforms`.
   - Write out every orientation as width x height. The tool doesn't swap the numbers for you.
   - The order matters. A file that fits several groups appears under the first one.
   - `fallbackGroupId` is the group whose screenshots Apple scales when this one has none, or `null`.

2. Check the file. If there is a mistake, the message names the entry:

   ```sh
   npm run lint
   npm run typecheck
   npm run check
   ```

3. A test compares the rules with a saved copy, so it fails after every change. Update the copy, then
   read the difference and make sure that it shows only what you meant to change:

   ```sh
   npm test -- -u
   git diff src/rules-data
   ```

4. Create a test image with the new size, then start the page:

   ```sh
   node --input-type=module -e "import { png } from './fixtures/encode.ts'; import { writeFileSync } from 'node:fs'; writeFileSync('example.png', png({ size: { width: 1000, height: 2000 } }).bytes)"
   npm run dev
   ```

   Open the address, select iPhone and add `example.png`. It appears under "iPhone Example". The page
   still reports required screenshots that are missing, because this is the only file.

5. Stop the page with Ctrl+C and delete `example.png`.

6. Run the browser tests. They take most values from the rules file, so they should still pass:

   ```sh
   npm run test:e2e
   npm run test:rules
   ```

   Port 4173 must be free. If you haven't installed all three browsers, run
   `npm run test:e2e -- --project=chromium`.

For a real change, compare the whole file with Apple's
[screenshot](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications)
and
[app preview](https://developer.apple.com/help/app-store-connect/reference/app-information/app-preview-specifications)
specifications, and set `retrieved` to the day you did that. The change reaches users when you publish
a new build.

### When a rules change needs a test change

A new date, another limit, new platforms, new or renamed display groups and new sizes need no change
to the tests, apart from the saved copy in step 3. The browser tests do name some things on purpose,
because the product was specified with them. If you change one of these, change the tests in `e2e/`
that then fail:

- The name of a platform, or the display group name of Apple TV or Apple Vision Pro.
- The sizes 1320 × 2868 and 3840 × 2160, or the Apple Watch group and its rule of one size.
- A required screenshot that is removed, or gets another severity or other groups.
- The date and severities of the iPhone Duo requirement. They will change when it starts in April 2027.
- The severity or link of a check, or a check that is turned off.
- What a screenshot may contain or be called: `allowAlpha` and `extensions`.
- A limit below 10. The set of 100 screenshots in `fixtures/generate.ts` has 10 in each locale.

## Hosting

The build is a folder of static files with relative addresses, so it works at the root of a site and
under a path such as `/turbo-waddle/`.

### GitHub Pages

1. In the repository settings, open **Pages** and set the source to **GitHub Actions**.
2. On the **Actions** tab, choose **Publish to GitHub Pages** and run the workflow.

The workflow is [`.github/workflows/pages.yml`](.github/workflows/pages.yml). It runs only when
someone starts it. It runs the checks and the Chromium tests, builds the site, checks the build and
then publishes it.

### Content security policy

The build puts this tag first in the `<head>` of the page:

```html
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; worker-src 'self'; style-src 'self'; img-src 'self' blob:; media-src blob:; connect-src 'none'; form-action 'none'; base-uri 'none'">
```

In `dist/index.html` the single quotes are written as `&#39;`, which means the same. With this tag, the
browser stops the page from loading anything from another site, and stops its code from using `fetch`,
`XMLHttpRequest` or `WebSocket`, even for its own site.

**The tag does not block every request.** It allows scripts, styles and images from the page's own
site, and it doesn't stop a page from opening another address. After it has loaded, this page does
neither by itself. It opens another address only when you follow a link.

**The tag does not cover the worker.** The page reads files in a web worker, a script that runs in
the background. A worker follows the policy sent with its own file, not the one in the page, and
GitHub Pages can't send such a header. On GitHub Pages the browser would therefore not stop a request
from the worker. Two checks cover that gap:

- `npm run check:dist` fails if any built script, the worker included, mentions one of the network
  functions on a list, such as `fetch` and `WebSocket`. It can't find every possible way to make a
  request. The list is in [`scripts/dist.ts`](scripts/dist.ts).
- A browser test uses the whole page with the network turned off and fails if the page or the worker
  makes a single request. It first proves that it would notice a request from the worker.

These checks run before publishing. They are not a block by the browser. If your host can send
headers, send the same policy with every file, the worker script included. The browser then applies
it to the worker too:

```
Content-Security-Policy: default-src 'none'; script-src 'self'; worker-src 'self'; style-src 'self'; img-src 'self' blob:; media-src blob:; connect-src 'none'; form-action 'none'; base-uri 'none'
```

## Before a release

Check these by hand, because no automated test covers them:

- [ ] Drop a real folder with locale folders in it on the page in Safari and in Firefox. The tests
      drop a real folder only in Chromium.
- [ ] Load the page in Safari, turn off Wi-Fi and check a folder. The test tool can't take Safari's
      engine offline without also stopping it from reading files, so that test blocks requests instead.
- [ ] Use the page with a real screen reader, such as VoiceOver or NVDA: select a platform, add files,
      and listen for the results and the counts.
- [ ] Compare the rules file with Apple's pages.

The owner still has to decide or do these:

- [ ] Choose a product name that doesn't suggest that Apple made or endorses it. "Media Validator" is
      a placeholder.
- [ ] Choose the copyright holder for [`NOTICE`](NOTICE). "The Media Validator Authors" is a
      placeholder. If an employer may own the work, settle that first.
- [ ] Confirm GitHub Pages as the host.
- [ ] Turn on private vulnerability reporting. [`SECURITY.md`](SECURITY.md) depends on it.
- [ ] Upload sample files to App Store Connect to find out whether large iPhone screenshots can
      replace the medium ones, and whether it refuses an opaque alpha channel. Then adjust the
      severities. App previews raise two more questions: a missing audio track, and the H.264 level
      for Apple Vision Pro.
- [ ] Name who compares the rules with Apple's pages every quarter and in April 2027, when the iPhone
      Duo requirement starts.

## Contributing and security

See [`CONTRIBUTING.md`](CONTRIBUTING.md) to contribute and [`SECURITY.md`](SECURITY.md) to report a
vulnerability.

## License

[Apache-2.0](LICENSE). The license gives no right to the project's name. The build contains Preact,
which is under the MIT license; its notice is in `dist/third-party-licenses.md`.

Apple, App Store, iPhone, iPad, Mac, Apple TV, Apple Vision Pro and Apple Watch are trademarks of
Apple Inc.
