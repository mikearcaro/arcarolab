# Arcaro Lab website

Static website at https://www.arcarolab.org. Edit HTML page shells, canonical content in `js/data.js`, shared templates in `js/render.js`, interaction code in `js/site.js`, and `css/style.css`. Generated pages and image copies are not committed.

## Local development and validation

Requires Node.js 22 or newer (CI uses Node 24).

```sh
npm ci
npx playwright install chromium
npm test
npm run preview
```

Preview the production build at http://127.0.0.1:4173. `npm test` builds the public pages, a custom 404 page and the existing attendance page, then runs browser, content, image-budget and accessibility checks. CI runs the same suite in Chromium and WebKit (Safari engine). To run WebKit locally, install it with `npx playwright install webkit`, then run `SITE_TEST_BROWSER=webkit node --test tests/*.test.mjs` after building. For an installed Chrome, set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` to its executable. Opening source HTML directly still works, but deployment update checks are disabled in development.

## Activate the deployment workflow once

1. Merge this branch into `master` and push it to GitHub.
2. In the repository's **Settings → Pages → Build and deployment**, change **Source** from **Deploy from a branch** to **GitHub Actions**. Until this setting changes, the old branch deployment does not run the versioned build.
3. Run **Test and deploy website** from the Actions tab if the initial push completed before the setting changed. Subsequent pushes to `master` build, test, and deploy automatically; pull requests only build and test.
4. Verify https://www.arcarolab.org/version.json contains the intended commit, page source contains the same `site-version`, and script/style URLs contain fingerprints.

The workflow publishes only `dist/`, preserving the custom domain, images, videos, and PDF downloads. It excludes PSD source files, hidden files, tests, tooling, and dependencies. The unused legacy root `style.css` remains in the repository but is not published.

## Versioning and updates

The build computes a reproducible release identifier from published sources, the build scripts and the dependency lockfile. CSS, JavaScript and generated responsive images receive content fingerprints in their filenames. Local media/PDF URLs receive a release query parameter, including dynamically rendered content, CSS backgrounds, and retro image variants. The manifest records the Git commit separately from the content version.

Each published page checks `version.json` on opening, every five minutes while visible, and when returning to the tab or coming online (at most once per minute). Requests use `cache: no-store` and a unique query to bypass ordinary browser/CDN caching. A newer release displays **Update now**; clicking reloads with a release-specific URL and preserves existing query parameters and fragments. Pages do not automatically reload while someone is reading or completing attendance. Failed/offline checks leave the page usable. No service worker is installed.

Before deployment, `scripts/retain-assets.mjs` reads the live manifest and preserves fingerprinted code and responsive images from the five most recent different releases. It validates paths and content hashes. This lets cached older HTML load its matching code and images and show the update notice after a deployment. A missing manifest is expected on the first deployment; other retention errors fail the deployment so missing prior assets are not silently discarded. An exceptionally old saved page, or more than five rapid releases within the HTML cache lifetime, may require a normal refresh.

Already-open pages from before this feature was first installed cannot run code they have never downloaded. They need one refresh or a new navigation after their existing cache expires. A CDN purge helps first adoption but cannot clear a user's browser cache.

## Hosting configuration to review

The December 14, 2026 inspection found GitHub Pages behind Cloudflare, HTML with `max-age=600`, and CSS/JS with `max-age=14400`. GitHub Pages' API also reported `https_enforced: false`; an HTTP request returned 200 rather than redirecting.

For the best update behavior, configure the serving proxy/host to revalidate HTML and `version.json` (`Cache-Control: no-cache, max-age=0, must-revalidate`), bypass edge caching for the manifest, and retain query parameters in the cache key for media and the update check. Fingerprinted CSS/JS can safely use long cache lifetimes. GitHub Pages does not implement an arbitrary `_headers` file; these are actual host/proxy settings, not HTML meta tags. Enable an HTTP-to-HTTPS redirect at the appropriate Cloudflare/GitHub layer after verifying TLS configuration. These account settings are not changed by this branch.

## Scope of verification

Tests cover rendering and local resources at 390, 768, and 1440 pixels; themes and blocked storage; navigation; publication/conference tabs; carousel recovery and resizing; reduced motion; retro mode; update detection, offline checks and preserved attendance URLs; and attendance validation, success, failure, retry, and duplicate prevention. Attendance requests are mocked and never submit real records. The server-side attendance Worker is not in this repository, so its token validation, CORS/cookie behavior on real devices, storage, and deduplication require a separate backend review.

All core public content, navigation and footer markup are rendered into HTML during the build. JavaScript enhances themes, native carousel scrolling, news movement, publication panels and retro mode. With scripts disabled or blocked, navigation and content remain usable; both publication sections remain visible. Font and selected project image providers are external dependencies. The browser regression suite isolates those third-party services; availability of external publication links needs periodic separate checking. This is not a formal accessibility or penetration-test certification.

## Content and publication editing

`PUBLICATIONS` and `PREPRINTS` in `js/data.js` contain the canonical records. Each has a stable `id`, title, authors, year and venue. Keep an existing ID when correcting a title, author list, link or publication status. Carousel selections use `{ paper: 'id', img: 'img/...' }`; research/species lists use publication IDs; linked news items use `paper: 'id'`. Shared metadata is resolved at build time, so a correction updates all references. The build rejects missing/duplicate IDs, missing required publication fields, and unsupported link protocols. There are currently 53 journal-publication records, four preprints and 82 conference presentations.

`js/render.js` is the shared template layer for builds and local source previews. Production pages contain the rendered HTML and only download the interaction scripts; they do not download the full content data or templates. Local source previews still render using those files. A coming-soon project without a URL displays a label rather than an empty link.

## Responsive images

Keep original images in `img/` and reference them in page shells or content data. The build uses Sharp to generate WebP widths up to 320, 640, 960 and 1440 pixels without upscaling. It records the correctly oriented intrinsic dimensions and adds `srcset`, `sizes` and asynchronous decoding. CSS backgrounds and the research-video poster also use optimized files. Original media and hand-drawn 8-bit variants remain intact. The hero is prioritized; other content images remain lazy-loaded.

Generated WebP filenames hash the encoded bytes. A local `.cache/responsive-images/` avoids repeating unchanged conversions; the cache key includes the source, encoder versions and conversion settings. `dist/image-manifest.json` records dimensions, sizes and generated paths. The test suite enforces an image-size budget and checks responsive image selection. No external image is downloaded during the build. A 1200×630 sharing preview is generated from the existing brain artwork.

## Metadata, fallbacks and accessibility

The build adds canonical HTTPS URLs, Open Graph/Twitter previews, structured page/organization metadata, `sitemap.xml` and `robots.txt`. The sitemap covers the seven public content pages. `404.html` is excluded and marked `noindex`; its assets and navigation resolve correctly even when a missing URL has multiple path segments. The attendance page is excluded from public-page generation and metadata changes.

The carousel preserves its original transform-based dragging, animated card snapping and continuous loop. Only one copy of each paper is in the keyboard sequence; before/after copies support seamless wrapping. The generated HTML remains one readable sequence without scripts. Scripts support the original arrow controls and autoplay with hidden scrollbars; reduced motion disables automatic movement. News keeps its original scrolling presentation, without a visible scrollbar or pause button. It autoscrolls continuously while the page is visible; mouse wheel and touch scrolling do not move the news list manually. Research video uses native playback controls. Theme text and diagram labels have contrast adjustments; the hero retains its original blend and content width; controls have larger touch targets. The automated axe checks cover public pages in light, dark and persisted retro modes, phone/desktop widths and opened mobile menus. They supplement the browser checks and do not replace assistive-technology or physical-device testing.
