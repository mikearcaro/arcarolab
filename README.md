# Arcaro Lab website

Static website at https://www.arcarolab.org. Edit the HTML, `js/data.js`, `js/site.js`, and `css/style.css`; generated files are not committed.

## Local development and validation

Requires Node.js 22 or newer (CI uses Node 24).

```sh
npm ci
npx playwright install chromium
npm test
npm run preview
```

Preview the production build at http://127.0.0.1:4173. `npm test` builds all eight pages and runs browser regression tests. CI runs the same suite in Chromium and WebKit (Safari engine). To run WebKit locally, install it with `npx playwright install webkit`, then run `SITE_TEST_BROWSER=webkit node --test tests/*.test.mjs` after building. For an installed Chrome, set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` to its executable. Opening source HTML directly still works, but deployment update checks are disabled in development.

## Activate the deployment workflow once

1. Merge this branch into `master` and push it to GitHub.
2. In the repository's **Settings → Pages → Build and deployment**, change **Source** from **Deploy from a branch** to **GitHub Actions**. Until this setting changes, the old branch deployment does not run the versioned build.
3. Run **Test and deploy website** from the Actions tab if the initial push completed before the setting changed. Subsequent pushes to `master` build, test, and deploy automatically; pull requests only build and test.
4. Verify https://www.arcarolab.org/version.json contains the intended commit, page source contains the same `site-version`, and script/style URLs contain fingerprints.

The workflow publishes only `dist/`, preserving the custom domain, images, videos, and PDF downloads. It excludes PSD source files, hidden files, tests, tooling, and dependencies. The unused legacy root `style.css` remains in the repository but is not published.

## Versioning and updates

The build computes a reproducible release identifier from published sources and the build script. CSS and JavaScript receive content fingerprints in their filenames. Local media/PDF URLs receive a release query parameter, including dynamically rendered content, CSS backgrounds, and retro image variants. The manifest records the Git commit separately from the content version.

Each published page checks `version.json` on opening, every five minutes while visible, and when returning to the tab or coming online (at most once per minute). Requests use `cache: no-store` and a unique query to bypass ordinary browser/CDN caching. A newer release displays **Update now**; clicking reloads with a release-specific URL and preserves existing query parameters and fragments. Pages do not automatically reload while someone is reading or completing attendance. Failed/offline checks leave the page usable. No service worker is installed.

Before deployment, `scripts/retain-assets.mjs` reads the live manifest and preserves the fingerprinted CSS/JS from the five most recent different releases. It validates paths and content hashes. This lets cached older HTML load its matching code and show the update notice after a deployment. A missing manifest is expected on the first deployment; other retention errors fail the deployment so missing prior assets are not silently discarded. An exceptionally old saved page, or more than five rapid releases within the HTML cache lifetime, may require a normal refresh.

Already-open pages from before this feature was first installed cannot run code they have never downloaded. They need one refresh or a new navigation after their existing cache expires. A CDN purge helps first adoption but cannot clear a user's browser cache.

## Hosting configuration to review

The December 14, 2026 inspection found GitHub Pages behind Cloudflare, HTML with `max-age=600`, and CSS/JS with `max-age=14400`. GitHub Pages' API also reported `https_enforced: false`; an HTTP request returned 200 rather than redirecting.

For the best update behavior, configure the serving proxy/host to revalidate HTML and `version.json` (`Cache-Control: no-cache, max-age=0, must-revalidate`), bypass edge caching for the manifest, and retain query parameters in the cache key for media and the update check. Fingerprinted CSS/JS can safely use long cache lifetimes. GitHub Pages does not implement an arbitrary `_headers` file; these are actual host/proxy settings, not HTML meta tags. Enable an HTTP-to-HTTPS redirect at the appropriate Cloudflare/GitHub layer after verifying TLS configuration. These account settings are not changed by this branch.

## Scope of verification

Tests cover rendering and local resources at 390, 768, and 1440 pixels; themes and blocked storage; navigation; publication/conference tabs; carousel recovery and resizing; reduced motion; retro mode; update detection, offline checks and preserved attendance URLs; and attendance validation, success, failure, retry, and duplicate prevention. Attendance requests are mocked and never submit real records. The server-side attendance Worker is not in this repository, so its token validation, CORS/cookie behavior on real devices, storage, and deduplication require a separate backend review.

Most substantive content and navigation are rendered by JavaScript. Font and selected project image providers are external dependencies. The browser regression suite isolates those third-party services; availability of external publication links needs periodic separate checking. This is not a formal accessibility or penetration-test certification.
