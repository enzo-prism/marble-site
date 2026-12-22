# marble site

marketing site for the marble fitness app: a home page, a features page, search-intent guides, free calculators, an about page and generated release notes.

**Brand:** built the way Apple builds a product page: SF Pro through the system font stack, a 980px column, big tight headlines, white and `#f5f5f7` sections, one blue (`#0071e3`) for buttons and `#0066cc` for links. No web fonts and no external assets. Light and dark follow the system (`prefers-color-scheme`); there is no theme toggle.

## design system

- **Tokens** are at the top of `styles.css` (`--bg`, `--bg-alt`, `--tile`, `--text`, `--text-2`, `--link`, `--accent`, `--hairline`, radii, `--ease`, `--gn-h` 44px, `--ln-h` 52px), with dark values in the `prefers-color-scheme: dark` block. New styles use tokens, never raw colours.
- **Breakpoints** are Apple's: wide ≥1069px, medium 735–1068px, small ≤734px. `--content` is 980px, 692px, then 87.5vw.
- **Type scale:** hero 80/64/48px (`.headline-hero`), section 56/48/40px (`.headline-section`), tile 28/24px (`.headline-tile`), eyebrow 21px (`.eyebrow`), intro 21/19/17px (`.intro`), footnotes 12px.
- **Buttons and links:** `.button` (`.btn`) is the blue pill, `.button-lg` the big one, `.button-secondary` the outline. `.more` is the "Learn more ›" link (the chevron is a CSS mask); `.more-play` adds a play glyph.
- **Chrome is generated.** `scripts/chrome.js` is the one source for the translucent global nav (`.gn`), the sticky local nav (`.ln`: page title, section links and a blue Download pill) and the footer (`.ft`: footnotes, breadcrumbs, five directory columns, legal line). It rewrites the `<!-- marble:chrome-header -->` and `<!-- marble:chrome-footer -->` regions in every hand-written page from the body's `data-page`, `data-ln-current` and `data-crumb`, and `build-releases.js` calls it for the release pages. Edit `SECTIONS`, `GLOBAL_LINKS` or `FOOTER_COLUMNS` there, never the pages; the validator runs `chrome.js --check`.
  - Under 834px the global nav becomes a full-screen menu (`html.gn-open`), the local nav's links fold into a tray (`html.ln-open`) and the footer columns become accordions. The local nav gets its blur only once it sticks (`.is-stuck`), and it marks the section on screen with `aria-current`.
- **Home** (`index.html`, sections in order): hero with an HTML iPhone that types a real note and shows the review the 2.7 app gives it (examples in `#demo-examples`; the segmented control picks one); `#highlights`, a snap-scrolling gallery with Apple's dot-nav progress pill and play/pause; `#tour` (Add / Log / Progress); `#notation`, a dark section with gradient type and a ticker; `#ios`, a bento of Live Activity, widgets, Siri, Quick log, Apple Health, Spotlight and iPad; `#privacy` with the "Data Not Collected" label; `#switch`; `#screens` ("Take a closer look", with paddles); `#whats-new` (generated); `#faq`; `#download`; footnotes.
- **Content pages** (`pages.css`): a centred `.page-hero` for index pages, a left-aligned article hero for guides, tools and About (`.guide`), a 692px `.prose` column with a sticky framed phone (`.guide-shot`), hairline tables (`.format-table`, stacked cards on phones for `.compare-table`), numbered `.steps`, card links (`.guide-list`), the `.calc` calculator tile, `.page-faq` and the `.page-cta` with the app icon.
- **Release notes** (`releases/releases.css`): the index is a hairline list where each row is one link; a release page has a lede, check-marked notes, a download tile and older / newer cards.
- **Icons.** `icons.svg` is a sprite of 24 × 24 line icons. Use `<svg class="icon" aria-hidden="true"><use href="/icons.svg#i-name"/></svg>`, inside `.icon-tile` for a rounded square. The validator fails on an id that isn't in the sprite.
- **Motion** (`scripts/site.js`, no other script on most pages):
  - An inline script in every `<head>` adds `html.js`. `data-reveal` elements fade up once on screen (`.is-in`), and only under `.js`, so nothing is hidden without JavaScript. `data-animate` marks a one-shot widget.
  - The hero demo types at 16–42ms a character, lights the parts it reads, presses Review and holds the review for 4.6s, then loops. It pauses off screen and in a hidden tab. Picking an example stops the autoplay.
  - The highlights gallery advances every 6.5s and stops for good once someone scrolls, swipes or picks a dot. Arrow keys move it.
  - The ticker, bento loops and rest timer pause when off screen (`.is-offscreen`).
  - `prefers-reduced-motion: reduce` shows a still demo and turns off autoplay and every loop.

## quick start

```bash
pnpm run dev
```

then open: http://127.0.0.1:5173

## scripts

- `pnpm run dev` starts a lightweight local static server
- `pnpm run validate` checks local links, assets, metadata, share images, structured data, accessibility labels, App Store links, and required product copy
- `pnpm run build:app-store` rewrites every App Store link and the home page rating from `data/app-store.json`
- `pnpm run check:listing` checks the public App Store name, ID and version against the local data before publishing. This read-only network check runs separately from offline validation.
- `pnpm run refresh:ratings` fetches the current US App Store rating first, then rebuilds
- `pnpm run build` regenerates everything derived from data: the shared chrome, release pages, App Store links, FAQ schema, then `llms-full.txt` (run it after any data or page change)
- `pnpm run build:chrome` rewrites only the nav and footer regions from `scripts/chrome.js`
- `pnpm run build:faq` updates FAQPage structured data from the visible questions and answers in each page’s FAQ section. Edit the HTML details elements and keep the FAQPage block in place. Validation checks that they agree.
- `pnpm run build:llms` regenerates `llms-full.txt` from `llms.txt` and the pages' `<main>` content
- `pnpm run build:og` renders the share cards in `images/og/` with headless Chromium
- `pnpm run crop:screens` crops the App Store screenshots to the phone (needs Python with Pillow)
- `pnpm run build:dist` writes `dist/`, the fast copy that Vercel serves; `pnpm run preview` builds it and serves it locally
- `pnpm run indexnow` tells Bing and other IndexNow engines about every sitemap URL (run after a production deploy)

## structure

- `index.html` home page: hero demo, highlights gallery, Add / Log / Progress, notation, iOS bento, privacy, switching, a closer look, what's new, FAQ and download
- `icons.svg` the icon sprite; `scripts/site.js` global and local nav, footer accordions, reveals, hero demo, highlights gallery, closer-look paddles, film dialog and rest timer
- `scripts/chrome.js` writes the global nav, local nav and footer into every page (`--check` reports stale pages)
- `features/` every feature, grouped by the app's tabs
- `guides/` search-intent guides (Hevy and Strong alternatives, Hevy/Strong import, Apple Notes, workout notation, private offline tracker, sprint log, Apple Watch controls and Health imports, scanning handwritten workouts, Siri and Shortcuts, Garmin, free tracker comparisons, Apple Intelligence and progressive overload); shared styles in `pages.css`
- `scripts/note-preview.js` previews explicit sets × reps @ weight lines locally in the Apple Notes guide. Keep the static fallback in sync with the three-line example.
- `samples/` contains synthetic CSV fixtures tested against Marble 2.7.1 (92). The import guide includes the same rows for readers without a download.
- `tools/` free calculators: one-rep max (Epley, the same formula as the app) and DOTS (OpenPowerlifting's published coefficients). `scripts/tools.js` recalculates as you type; the HTML already shows a worked example, so the answer is there without JS
- `about/` the developer, key facts, principles and contact; its "Latest version" and "First release" rows are a generated region (`<!-- marble:about-release -->`) written by `build-releases.js`
- `404.html` not-found page (`noindex`, no canonical, links to the main pages); Vercel serves it for unknown paths
- `releases/` release notes, **generated**: one page per App Store version plus an index
- `data/releases.json` the single source of truth for versions and release notes (the public App Store version history)
- `data/app-store.json` the App Store listing: URL, listing name, App Store Connect provider token, and the last rating snapshot
- `scripts/build-app-store.js` generates every App Store link, the home page rating line and its JSON-LD `aggregateRating`
- `scripts/build-og.js` renders `images/og/<page>.png` share cards; `scripts/crop-screens.py` makes `images/app-store-<version>/screens/` from App Store compositions; `scripts/prepare-screens.py` makes them from raw simulator captures (the 2.7 set)
- `privacy/` privacy policy for the app and website
- `styles.css` base styles and the home page; `pages.css` content pages; `releases/releases.css` release notes
- `scripts/build-releases.js` generates `releases/` and the home page's latest-release block from `data/releases.json`
- `scripts/build-llms-full.js` converts each page's `<main>` to Markdown and appends it to `llms.txt` as `llms-full.txt`; `--check` (used by the validator) fails when it is stale
- `scripts/validate-site.js` build-time checks (Vercel runs it first, then `build:dist`)
- `scripts/build-dist.js` writes `dist/` (see [performance](#performance))
- `server.js` tiny static server for local preview; `ROOT=dist` serves the built copy

## shipping a new app version

1. Add the new version to the top of `data/releases.json` with the App Store "What's New" text and release timestamp. The public App Store page's version history is the source.
2. Run `npm run build`. Its `build:releases` step writes `releases/<version>/`, updates `releases/index.html`, and rewrites the home page's `<!-- marble:latest-release -->` region, the JSON-LD `softwareVersion`, the about page's release rows and the `llms.txt` release status; the last step then regenerates `llms-full.txt` to match.
3. Add the new `releases/<version>/` URL to `sitemap.xml`. Update `lastmod` for pages with substantive changes. The Markdown build reads routes from the sitemap and summarizes releases through their index. For a new guide, also add its URL to `llms.txt`, the guide index and its structured lists before building.
4. If the App Store screenshots changed: add the 1320 × 2868 set as `images/app-store-<version>/NN-name.png`, run `python3 scripts/crop-screens.py images/app-store-<version>`, point the pages and `scripts/build-og.js` at the new folder, and run `npm run build:og`.
5. Run `npm run refresh:ratings` so the home page shows the current rating (it stays hidden below `minRatingsToShow`).
6. Run `npm run validate`. It fails if the generated pages are stale, if a version number is hard-coded elsewhere on the home page, if a page is missing from the sitemap, or if an App Store link lacks its `ct` campaign token.

Keep submitted updates separate from public releases. `data/releases.json` may
contain a `pendingUpdate` object with `version`, `submittedAt` and `summary`,
verified against App Store Connect. The generator adds a dated submission notice
to home, the release index and `llms.txt`; it never adds that version to the
released timeline or `softwareVersion`. Once the public release list reaches that
version, the pending notice disappears automatically. Run `build:releases` after
either public release data or the pending submission changes.

The November 13, 2026 refresh verified released 2.7 (build 86) against App Store
Connect and uses its release/phased-rollout start timestamp. Build 87 remains
TestFlight and is not represented as a public release. Earlier release timestamps
come from the public App Store version history, not ASC creation or upload dates.
The retained sample screenshots still depict supported interfaces; their asset
folder name records their capture provenance rather than the current app version.

Never write a version number into the home page by hand. The validator rejects it outside the generated region.

## seo / aeo

The canonical domain is **https://marble-fit.app**. URLs end in a slash (`vercel.json` sets `cleanUrls` and `trailingSlash`, so `/features` and `/features/index.html` redirect to `/features/`). Search and answer-engine files live at the repo root and are served as-is:

- `robots.txt` allows every crawler, names the AI search and answer bots explicitly, and points to the sitemap
- `sitemap.xml` lists every indexable page. The validator fails if a page is missing, a listed URL has no page, or a `noindex` page is listed.
- `llms.txt` a hand-written summary for language models: exact naming (marble, listed as marble.fit, website marble-fit.app; the marble.fit domain is not ours), key facts, the formulas the app uses, comparisons, page list and FAQ. Its release status is a generated region.
- `llms-full.txt` **generated** by `npm run build:llms`: `llms.txt` followed by the canonical pages as Markdown, with release summaries and links, so an answer engine can read the whole site in one request
- `*.vercel.app` deployment hosts send `X-Robots-Tag: noindex, nofollow`, so preview URLs never compete with the canonical site

Every indexable page ships a canonical link, a title of at most 70 characters, a description of 50–165, Open Graph and Twitter Card tags pointing at its own 1200 × 630 card in `images/og/` (the validator checks the file exists), the Smart App Banner (`apple-itunes-app`), and one JSON-LD `@graph`. The validator checks all of that, and that every referenced `@id` is defined. App, website and article references can resolve on another page.

Structured data:

- **Entity:** `Organization` (`/#organization`, logo `images/icon-512.png`) and `Person` (`/about/#lorenzo`, the developer) are repeated on the pages that reference them; guides and tools cite the person as `author`.
- **Home:** `MobileApplication` (App Store ID, price, iOS 26 requirement, release notes, screenshots), `WebSite`, `VideoObject` (the product film) and `FAQPage`.
- **Guides:** `TechArticle` + `FAQPage` + `BreadcrumbList`, with a visible byline and updated date (`.guide-meta`) that match `dateModified`. The notation guide adds a `DefinedTermSet` glossary.
- **Tools:** `WebApplication` + `FAQPage` + `BreadcrumbList`; `/tools/` is a `CollectionPage`.
- **About:** `AboutPage`; features, releases and privacy: `WebPage` + `BreadcrumbList`.

Edit visible FAQs in the HTML and run `npm run build` to regenerate the matching `FAQPage` questions and answers.

Writing for answer engines: open each page with a self-contained answer paragraph (`.guide-answer`) that names marble and states the fact plainly, keep numbers checkable (worked examples, formulas, sources), and use the same names everywhere.

App Store links carry an App Store Connect campaign token (`?ct=<page>-<location>`). Apple only attributes installs to a campaign when the link also has the provider token, so:

1. In App Store Connect, open Analytics → Acquisition → Campaigns → Generate a campaign link, and copy the number after `pt=`.
2. Put it in `data/app-store.json` as `"providerToken": "<number>"`.
3. Run `npm run build:app-store`. Every link becomes `…/id6757725234?pt=<number>&ct=<campaign>&mt=8`, including the generated release pages.

The validator fails if any link differs from what `data/app-store.json` produces, so links can't drift.

The App Store listing is named **marble.fit** and searching "marble" returns games, so pages say "on the App Store as marble.fit" next to download buttons.

### getting indexed

- **Google:** the `marble-fit.app` Domain property already tracks `https://marble-fit.app/sitemap.xml`. Verify the submitted page count and inspect new guides in Search Console.
- **Bing and friends:** after a production deploy that adds pages, run `npm run indexnow`. The key file is `<key>.txt` at the repo root; it has to be live before the ping.

`/changelog/` (the old commit feed) permanently redirects to `/releases/`.

If you change the domain, update the absolute URLs in the HTML pages, `scripts/build-releases.js`, `scripts/validate-site.js`, `robots.txt`, `sitemap.xml`, `llms.txt`, and `vercel.json`.

## performance

The files in the repo are the readable source and run as they are. `scripts/build-dist.js` makes the copy visitors get, with no dependencies:

- **Inline CSS.** Each page carries only the rules its own classes, or classes named in the client scripts, can use. A class that a new client script adds has to appear in that script by its full name.
- **Screens.** App screenshots become `<picture>` with AVIF at 360, 540 and 720 px and the WebP as the fallback. `prepare-screens.py` writes the AVIF files; the build fails if one is missing.
- **Caching.** Local assets get `?v=<content hash>`, and `vercel.json` caches those URLs for a year. The same files without `?v` keep a one-day cache.
- **Prefetch.** Speculation rules fetch a page when someone hovers or touches its link, in browsers that support them.
- **Checks.** The build stops if a page's text differs from its source or an asset is missing.

Keep the hero visible from the first paint: animate `transform`, never `opacity`, on the headline. Run timed UI, such as the gallery's dots, as browser animations instead of a `requestAnimationFrame` loop.

## deploy

this project is static. Vercel runs `npm run validate`, then `npm run build:dist`, and serves `dist/`. Any static host can serve the same folder. `dist/` isn't committed.

`vercel.json` permanently redirects `www.marble-fit.app` → the apex `marble-fit.app` so the canonical host is unambiguous. In the Vercel dashboard, `marble-fit.app` is the primary domain.

> Note: the site originally canonicalized to `marble.fit`. As of 2026-11-25 that domain resolves to a parked sale lander (Afternic nameservers), not to this site. All absolute URLs now point to `marble-fit.app` (the working domain). If `marble.fit` is acquired later, attach it + `www.marble.fit` in Vercel, set the apex as primary, and flip the absolute URLs listed above.

## assets

- media is fully self-hosted: no CDNs or web fonts. The site uses Vercel Analytics.
- **2.7 screens** (`images/app-store-2.7/`): `raw/` holds full-screen simulator captures (1320 × 2868, light mode, 9:41 status bar) from the app's own XCUITest screenshot suite at the released 2.7 source, with sample data. `python3 scripts/prepare-screens.py images/app-store-2.7` (Pillow) writes `screens/` at 720 px with rounded corners, PNG and WebP, plus AVIF at 360, 540 and 720 px. Every page and share card uses these. To refresh them, rerun the app's `AppStoreScreenshotUITests` with `xcrun simctl status_bar <device> override --time 9:41` applied after the simulator boots, export the attachments with `xcrun xcresulttool export attachments`, copy them into `raw/` under the same names, and rerun the script. `s01-typed-note` and `s02-typed-review` came from two extra tests that aren't in the app repo: they type the home demo's Leg day note into Add and open its review. If the note or review screens change, update the matching example in `#demo-examples` on the home page so the hero demo still shows what the app shows.
- **Product film** (`videos/marble-film.mp4` and its poster): silent, 1920 × 1080, made with HyperFrames; the source project lives outside this repo at `~/Documents/Codex/Projects/marble-film`. The hero's "Watch the film" link opens it in a dialog and only then loads it; without JS the link is the MP4 itself.
- The 2.5 App Store compositions are in `images/app-store-<version>/` as complete 1320 × 2868 compositions. Pages don't show those directly: their baked-in headlines are unreadable at web sizes. `screens/` holds 600 px crops of just the phone (transparent rounded corners), rendered with `.phone-shot` inside `<picture>` (WebP source, PNG fallback), with the page's own heading or `figcaption` as the caption. The full compositions stay as the crop source. JSON-LD `screenshot` uses the 2.7 screens.
- Icons come from the app's 1024 px icon: `favicon.ico` (48 px), `apple-touch-icon.png` (180 px), `images/icon-264.webp` (the home hero), and `images/icon-192.png` / `images/icon-512.png` for the manifest and the JSON-LD logo. The older `favicon small.png` stays as the 32 px PNG icon. The mark in the nav and in the final call to action is `images/mark-80.webp` / `images/mark-192.webp` (1.5 KB and 6 KB), cut from `Favicon large.png`. That file stays for the privacy page's touch icon and the share-card renderer.
- `images/og/` holds the share cards. Edit the card list in `scripts/build-og.js`, then run `npm run build:og`. `Opengraph.png` is the old card, kept so existing shares don't break.
