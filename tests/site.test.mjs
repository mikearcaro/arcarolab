import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, access, readdir } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { execFileSync } from 'node:child_process';
import { chromium, webkit } from 'playwright';
import http from 'node:http';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, writeFile, rm, cp, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createServer } from './server.mjs';
import { loadContent, validateContent } from '../scripts/content.mjs';
import AxeBuilder from '@axe-core/playwright';

let browser, server, origin, release, content;
before(async () => {
  release = JSON.parse(await readFile('dist/version.json'));
  ({ content } = await loadContent(process.cwd()));
  server = createServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  origin = 'http://127.0.0.1:' + server.address().port;
  browser = await (process.env.SITE_TEST_BROWSER === 'webkit' ? webkit : chromium).launch({ headless: true,
    ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH } : {}) });
});
after(async () => { await browser?.close(); await new Promise(resolve => server?.close(resolve)); });
async function context(options = {}) {
  const ctx = await browser.newContext(options);
  ctx.setDefaultTimeout(10000);
  // Third-party services are audited separately. Tests must never submit real attendance.
  await ctx.route('**/*', route => route.request().url().startsWith(origin)
    ? route.continue() : route.abort());
  return ctx;
}
async function pageFor(name = 'index', options = {}) {
  const ctx = await context(options);
  const page = await ctx.newPage();
  await page.goto(origin + '/' + name + '.html', { waitUntil: 'domcontentloaded' });
  return { page, ctx };
}
const pages = ['404', 'index', 'research', 'species', 'people', 'publications', 'conferences', 'tools-and-data', 'attendance'];
for (const width of [320, 390, 768, 1024, 1440]) for (const name of pages) {
  test(`${name}: renders without errors or local broken resources at ${width}px`, async () => {
    const ctx = await context({ viewport: { width, height: 900 } });
    const page = await ctx.newPage();
    const errors = [], missing = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('response', r => { if (r.url().startsWith(origin) && r.status() >= 400) missing.push(r.url()); });
    await page.goto(origin + '/' + name + '.html', { waitUntil: 'load' });
    await page.evaluate(async () => {
      for (let y = 0; y < document.body.scrollHeight; y += 700) {
        scrollTo(0, y); await new Promise(r => setTimeout(r, 15));
      }
    });
    await page.locator('img').evaluateAll(images => images.forEach(i => { i.loading = 'eager'; }));
    await page.waitForFunction(() => [...document.images].filter(i => i.src.startsWith(location.origin)).every(i => i.complete), null, { timeout: 10000 });
    assert.deepEqual(await page.locator('img').evaluateAll(images => images.filter(i => i.src.startsWith(location.origin) && !i.naturalWidth).map(i => i.src)), []);
    assert.deepEqual(errors, []);
    assert.deepEqual(missing, []);
    assert.equal(await page.locator('h1').count(), 1);
    if (name === 'species') assert.equal(await page.locator('.species-label').count(), 0);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    const ids = await page.locator('[id]').evaluateAll(elements => elements.map(e => e.id));
    assert.equal(ids.length, new Set(ids).size, 'Duplicate DOM IDs');
    if (name !== 'attendance') {
      assert.equal(await page.locator('#toolbar a').count(), 6);
      assert.equal(await page.locator('footer').count(), 1);
      const anchors = await page.locator('a[href^="#"]').evaluateAll(links => links.map(a => a.getAttribute('href').slice(1)).filter(id => id && !document.getElementById(id)));
      assert.deepEqual(anchors, [], 'Broken section anchors');
    }
    await ctx.close();
  });
}

test('build versions all HTML, CSS, JS and dynamic local media; excludes source files', async () => {
  assert.match(release.version, /^[a-f0-9]{16}$/);
  const ctx = await context();
  for (const name of pages) {
    const page = await ctx.newPage();
    await page.goto(origin + '/' + name + '.html');
    assert.equal(await page.locator('meta[name="site-version"]').getAttribute('content'), release.version);
    const assets = await page.locator('script[src],link[rel="stylesheet"]').evaluateAll(es => es.map(e => e.src || e.href).filter(v => v.startsWith(location.origin)));
    assert(assets.every(url => /\.[a-f0-9]{16}\.(js|css)$/.test(url)), assets.join('\n'));
    const media = await page.locator('img[src],video[src],image[href],a[href*="pdf/"]').evaluateAll(es => es.map(e => e.getAttribute('src') || e.getAttribute('href')).filter(v => v && !/^https?:/.test(v)));
    assert(media.every(url => new URL(url, origin).searchParams.get('v') === release.version), media.join('\n'));
    await page.close();
  }
  await ctx.close();
  assert.equal((await readdir('dist')).includes('node_modules'), false);
  await assert.rejects(access('dist/img/core-img/arcarolab_single.psd'));
  await access('dist/.nojekyll');
});

test('build is reproducible and every data reference resolves locally', async () => {
  const original = await readFile('dist/version.json', 'utf8');
  execFileSync(process.execPath, ['scripts/build.mjs']);
  assert.equal(await readFile('dist/version.json', 'utf8'), original);
  const source = await readFile('js/data.js', 'utf8');
  const data = runInNewContext(source + ';[PREPRINTS,CAROUSEL_PAPERS,PUBLICATIONS,NEWS,LAB_MEMBERS,ALUMNI,COLLABORATORS,RESEARCH_THEMES,OPENSCIENCE_PROJECTS,PRESENTATIONS,SPECIES]', { assetUrl: x => x });
  const urls = new Set();
  function walk(v) {
    if (typeof v === 'string' && /^(img|pdf)\//.test(v)) urls.add(v);
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  }
  walk(data);
  for (const url of urls) await access('dist/' + url);
});

test('blocked storage still renders every page and allows theme toggling', async () => {
  const ctx = await context();
  await ctx.addInitScript(() => {
    for (const key of ['localStorage', 'sessionStorage']) Object.defineProperty(window, key, { get() { throw new DOMException('Blocked', 'SecurityError'); } });
  });
  for (const name of pages.filter(n => n !== 'attendance')) {
    const page = await ctx.newPage(); const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(origin + '/' + name + '.html');
    await page.locator('#theme-toggle').click();
    assert.deepEqual(errors, []);
    assert.equal(await page.locator('#toolbar a').count(), 6);
    await page.close();
  }
  await ctx.close();
});

test('theme persists, navigation works, and mobile Escape restores focus', async () => {
  const { page, ctx } = await pageFor('index', { viewport: { width: 390, height: 844 } });
  await page.locator('#theme-toggle').click();
  const theme = await page.locator('html').getAttribute('data-theme');
  await page.locator('#hamburger').click();
  assert.equal(await page.locator('#hamburger').getAttribute('aria-expanded'), 'true');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#hamburger').getAttribute('aria-expanded'), 'false');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'hamburger');
  await page.locator('#hamburger').click();
  await page.locator('#nav-links a[href="people.html"]').click();
  await page.waitForURL('**/people.html');
  await page.locator('.person-card').first().waitFor();
  assert.equal(await page.locator('html').getAttribute('data-theme'), theme);
  assert.equal(await page.locator('#nav-links .current').textContent(), 'People');
  assert(await page.locator('.person-card').count() > 0);
  await ctx.close();
});

test('publication and conference tabs show complete data', async () => {
  const { page, ctx } = await pageFor('publications');
  const counts = [content.PUBLICATIONS.length, content.PREPRINTS.length, content.PRESENTATIONS.length];
  assert.equal(await page.locator('#publications-list .pub-entry').count(), counts[0]);
  assert.equal(await page.locator('#preprints-list .pub-entry').count(), counts[1]);
  assert.equal(await page.locator('#conferences-list .conf-entry').count(), counts[2]);
  await page.locator('[data-tab="conferences"]').click();
  assert(await page.locator('#tab-conferences').isVisible());
  assert.equal(await page.locator('#tab-publications').isVisible(), false);
  await page.locator('[data-tab="publications"]').click();
  assert(await page.locator('#tab-publications').isVisible());
  await ctx.close();
});

test('carousel preserves arrow and keyboard navigation without added controls', async () => {
  const { page, ctx } = await pageFor('index', { reducedMotion: 'reduce' });
  const viewport = page.locator('.carousel-viewport');
  await page.waitForFunction(() => document.getElementById('carousel-track').style.transform);
  const position = () => page.locator('#carousel-track').evaluate(e => new DOMMatrixReadOnly(getComputedStyle(e).transform).m41);
  assert.equal(await page.locator('#carousel-pause, #news-pause, #carousel-dots, .dot').count(), 0);
  assert.equal(await viewport.evaluate(e => getComputedStyle(e).scrollbarWidth), 'none');
  assert.equal(await page.locator('#news-scroll').evaluate(e => getComputedStyle(e).overflowY), 'hidden');
  const initial = await position();
  await page.locator('#carousel-next').click();
  await page.waitForFunction(old => new DOMMatrixReadOnly(getComputedStyle(document.getElementById('carousel-track')).transform).m41 < old, initial);
  const desktop = await position();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForFunction(old => new DOMMatrixReadOnly(getComputedStyle(document.getElementById('carousel-track')).transform).m41 !== old, desktop);
  await viewport.focus();
  const before = await position();
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(old => new DOMMatrixReadOnly(getComputedStyle(document.getElementById('carousel-track')).transform).m41 < old, before);
  const lastLink = page.locator('.carousel-card:not([data-carousel-copy]) .carousel-title-link').last();
  await lastLink.focus();
  assert(await lastLink.isVisible());
  assert.equal(await page.locator('.carousel-card:not([data-carousel-copy])').count(), content.CAROUSEL_PAPERS.length);
  await ctx.close();
});

test('mouse dragging follows small movements continuously and snaps smoothly on release', async () => {
  const { page, ctx } = await pageFor('index', { viewport: { width: 1440, height: 1000 }, reducedMotion: 'no-preference' });
  await page.waitForFunction(() => document.getElementById('carousel-track').style.transform);
  const viewport = page.locator('.carousel-viewport');
  await viewport.scrollIntoViewIfNeeded();
  const box = await viewport.boundingBox();
  const position = () => page.locator('#carousel-track').evaluate(e => new DOMMatrixReadOnly(getComputedStyle(e).transform).m41);
  const x = box.x + 280, y = box.y + 80;
  await page.mouse.move(x, y); await page.mouse.down();
  const original = await position();
  for (const delta of [4, 20, 40, 220]) {
    await page.mouse.move(x - delta, y);
    assert(Math.abs((await position()) - (original - delta)) < 1, `Drag should follow ${delta}px without scroll snapping`);
  }
  await page.mouse.up();
  assert.equal(await page.locator('#carousel-track').evaluate(e => getComputedStyle(e).transitionDuration), '1.5s');
  const step = await page.locator('.carousel-card').first().evaluate(e => e.getBoundingClientRect().width + parseFloat(getComputedStyle(e.parentElement).gap));
  const target = -Math.round((-original + 220) / step) * step;
  await page.waitForFunction(expected => Math.abs(new DOMMatrixReadOnly(getComputedStyle(document.getElementById('carousel-track')).transform).m41 - expected) < 1, target);
  await page.waitForTimeout(120);
  // A press/release without movement must not leave navigation locked.
  await page.mouse.down(); await page.mouse.up();
  const beforeNext = await position();
  await page.locator('#carousel-next').click();
  await page.waitForFunction(before => new DOMMatrixReadOnly(getComputedStyle(document.getElementById('carousel-track')).transform).m41 < before - 20, beforeNext);
  await ctx.close();
});

test('Lab News autoscrolls over hover and cannot be manually scrolled', async () => {
  const { page, ctx } = await pageFor('index', { reducedMotion: 'reduce' });
  const news = page.locator('#news-scroll');
  await news.scrollIntoViewIfNeeded();
  const box = await news.boundingBox();
  await page.mouse.move(box.x + 40, box.y + 40);
  assert.equal(await news.getAttribute('tabindex'), null);
  assert.equal(await news.evaluate(e => getComputedStyle(e).overflowY), 'hidden');
  const before = await news.evaluate(e => e.scrollTop);
  await page.waitForFunction(previous => document.getElementById('news-scroll').scrollTop > previous + 3, before);
  const wheelStart = await news.evaluate(e => e.scrollTop);
  await page.mouse.wheel(0, 200);
  await page.waitForTimeout(150);
  const movement = (await news.evaluate(e => e.scrollTop)) - wheelStart;
  assert(movement >= 0 && movement < 30, 'Wheel must not move the news list by its scroll delta');
  await ctx.close();
});

test('retro mode swaps existing images and fully restores the normal theme', async () => {
  const { page, ctx } = await pageFor('index');
  const missing = [];
  page.on('response', r => { if (r.url().startsWith(origin) && r.status() >= 400) missing.push(r.url()); });
  async function konami() { for (const key of ['ArrowUp','ArrowUp','ArrowDown','ArrowDown','ArrowLeft','ArrowRight','ArrowLeft','ArrowRight','b','a']) await page.keyboard.press(key); }
  await konami();
  await page.waitForTimeout(1000);
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.body.classList.contains('retro-mode'));
  assert.match(await page.locator('.hero-bg').getAttribute('src'), /people-img\/rainbowbrain_8bit\.png/);
  await page.reload();
  await page.waitForFunction(() => document.body.classList.contains('retro-mode'));
  await konami();
  assert.equal(await page.locator('html').evaluate(e => e.classList.contains('retro-pending')), false);
  assert.equal(await page.locator('body').evaluate(e => e.classList.contains('retro-mode')), false);
  assert.deepEqual(missing, []);
  await ctx.close();
});

test('outdated tab offers one update and preserves form values, query and fragment', async () => {
  const ctx = await context();
  const page = await ctx.newPage();
  const next = '0123456789abcdef'; let checks = 0;
  await page.route('**/version.json?*', route => { checks++; return route.fulfill({ json: { version: next } }); });
  await page.route('https://psyc1230.arcarolab.org/**', route => route.fulfill({ json: {} }));
  await page.goto(origin + '/attendance.html?token=test-token#form');
  await page.locator('#name').fill('Example Student');
  await page.locator('#email').fill('student@upenn.edu');
  await page.locator('#site-update-notice button').waitFor();
  assert.equal(await page.locator('#site-update-notice').count(), 1);
  assert.equal(await page.locator('#name').inputValue(), 'Example Student');
  assert.equal(checks, 1);
  await page.locator('#site-update-notice button').click();
  await page.waitForURL(url => url.searchParams.get('site-version') === next);
  const url = new URL(page.url());
  assert.equal(url.searchParams.get('token'), 'test-token');
  assert.equal(url.hash, '#form');
  await ctx.close();
});

for (const response of ['same', 'offline', 'malformed', 'invalid']) test(`update check handles ${response} without errors or reloads`, async () => {
  const ctx = await context(); const page = await ctx.newPage(); const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/version.json?*', route => response === 'offline' ? route.abort()
    : response === 'malformed' ? route.fulfill({ body: '<html>not JSON</html>' })
    : route.fulfill({ json: { version: response === 'same' ? release.version : 'not-a-release' } }));
  await page.goto(origin + '/people.html');
  await page.waitForTimeout(100);
  assert.deepEqual(errors, []);
  assert.equal(await page.locator('#site-update-notice').count(), 0);
  assert.equal(new URL(page.url()).search, '');
  await ctx.close();
});

test('update polling bypasses caches on return to a tab and suppresses duplicate notices', async () => {
  const ctx = await context(); const page = await ctx.newPage();
  let checks = 0; const requests = [];
  await page.route('**/version.json?*', route => {
    requests.push(route.request().url());
    return route.fulfill({ json: { version: ++checks === 1 ? release.version : 'abcdef0123456789' } });
  });
  await page.clock.install();
  await page.goto(origin + '/people.html');
  await page.waitForTimeout(30);
  await page.clock.fastForward(61000);
  await page.evaluate(() => dispatchEvent(new Event('focus')));
  await page.locator('#site-update-notice button').waitFor();
  await page.clock.fastForward(310000);
  assert.equal(await page.locator('#site-update-notice').count(), 1);
  assert(requests.length >= 2);
  assert.equal(new Set(requests).size, requests.length);
  await ctx.close();
});

test('attendance validates names and Penn domains, normalizes data, and blocks double submission', async () => {
  const ctx = await context(); const page = await ctx.newPage();
  let submissions = 0, submitted = '';
  await page.route('https://psyc1230.arcarolab.org/**', async route => {
    if (route.request().url().endsWith('/submit')) {
      submissions++; submitted = route.request().postData();
      await new Promise(r => setTimeout(r, 100));
    }
    await route.fulfill({ json: { message: 'Test submission accepted.' } });
  });
  await page.goto(origin + '/attendance.html?token=test-token');
  const valid = await page.evaluate(() => ['a@upenn.edu','a@sas.upenn.edu','a@evilupenn.edu','a@upenn.edu.evil','a@x.com.upenn.edu.evil','a.upenn.edu','@upenn.edu','a@@upenn.edu'].map(isValidPennEmail));
  assert.deepEqual(valid, [true,true,false,false,false,false,false,false]);
  await page.locator('#name').fill('   ');
  await page.locator('#email').fill('Student@SAS.UPENN.EDU');
  await page.locator('#submitButton').click();
  assert.equal(submissions, 0);
  assert.match(await page.locator('#status').textContent(), /name/);
  await page.locator('#name').fill(' Example Student ');
  await page.locator('#submitButton').click();
  await page.locator('#attendanceForm').dispatchEvent('submit');
  await page.locator('#confirmation').waitFor({ state: 'visible' });
  assert.equal(submissions, 1);
  assert.match(submitted, /student@sas.upenn.edu/);
  assert.match(submitted, /test-token/);
  await ctx.close();
});

test('attendance missing-token, server-error and retry paths remain usable', async () => {
  const { page, ctx } = await pageFor('attendance');
  assert.equal(await page.locator('#attendanceForm').isVisible(), false);
  assert.match(await page.locator('#status').textContent(), /QR code/);
  let fail = true;
  await page.route('https://psyc1230.arcarolab.org/**', route => route.fulfill({ status: route.request().url().endsWith('/submit') && fail ? 500 : 200,
    json: fail ? {} : { message: 'Accepted' } }));
  await page.goto(origin + '/attendance.html?token=test-token');
  await page.locator('#name').fill('Example Student');
  await page.locator('#email').fill('student@upenn.edu');
  await page.locator('#submitButton').click();
  await page.waitForFunction(() => document.getElementById('status').textContent.includes('Submit failed'));
  assert.equal(await page.locator('#submitButton').isEnabled(), true);
  assert.doesNotMatch(await page.locator('#status').textContent(), /Attendance submitted/);
  fail = false;
  await page.locator('#submitButton').click();
  await page.locator('#confirmation').waitFor({ state: 'visible' });
  await ctx.close();
});

for (const scenario of ['retain', 'retained-media', 'first-deploy', 'unsafe-path', 'corrupted-asset']) {
  test(`deployment retention: ${scenario}`, async () => {
    const fixture = await mkdtemp(path.join(tmpdir(), 'arcarolab-retention-'));
    const code = 'console.log("previous release");';
    const hash = createHash('sha256').update(code).digest('hex').slice(0, 16);
    const asset = scenario === 'retained-media' ? `img/optimized/${hash}-320.webp` : `js/site.${hash}.js`;
    const previous = { version: '1111111111111111', assets: { 'js/site.js': scenario === 'unsafe-path' ? '../../outside.js' : asset },
      previousReleases: Array.from({ length: 8 }, (_, i) => ({ version: String(i + 2).repeat(16), assets: [asset] })) };
    const upstream = http.createServer((req, res) => {
      if (req.url.startsWith('/version.json')) {
        res.writeHead(scenario === 'first-deploy' ? 404 : 200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(previous));
      } else res.end(scenario === 'corrupted-asset' ? 'corrupted' : code);
    });
    await new Promise(resolve => upstream.listen(0, '127.0.0.1', resolve));
    try {
      await mkdir(path.join(fixture, 'dist'));
      await writeFile(path.join(fixture, 'dist/version.json'), JSON.stringify(release));
      const execute = () => promisify(execFile)(process.execPath, [path.resolve('scripts/retain-assets.mjs')], {
        cwd: fixture, env: { ...process.env, SITE_PREVIOUS_URL: `http://127.0.0.1:${upstream.address().port}/` } });
      if (scenario === 'unsafe-path' || scenario === 'corrupted-asset') {
        await assert.rejects(execute(), scenario === 'unsafe-path' ? /Invalid previous asset path/ : /Fingerprint mismatch/);
      } else {
        await execute();
        const result = JSON.parse(await readFile(path.join(fixture, 'dist/version.json')));
        if (scenario === 'retain' || scenario === 'retained-media') {
          assert.equal(result.previousReleases.length, 5);
          assert.equal(await readFile(path.join(fixture, 'dist', asset), 'utf8'), code);
          assert.equal(result.version, release.version);
        } else assert.equal(result.previousReleases, undefined);
      }
    } finally {
      await new Promise(resolve => upstream.close(resolve));
      await rm(fixture, { recursive: true, force: true });
    }
  });
}

test('content edits automatically change the release and affected code fingerprint', async () => {
  const fixture = await mkdtemp(path.join(tmpdir(), 'arcarolab-build-'));
  try {
    for (const dir of ['scripts', 'css', 'js', 'img', 'pdf']) await mkdir(path.join(fixture, dir));
    for (const name of ['build.mjs', 'content.mjs', 'images.mjs']) await writeFile(path.join(fixture, 'scripts', name), await readFile('scripts/' + name));
    await symlink(path.resolve('node_modules'), path.join(fixture, 'node_modules'), 'dir');
    await writeFile(path.join(fixture, 'CNAME'), 'www.arcarolab.org');
    await writeFile(path.join(fixture, 'index.html'), '<!DOCTYPE html><html><head><meta name="site-version" content="development"><script src="js/data.js"></script></head><body></body></html>');
    await writeFile(path.join(fixture, 'js/data.js'), 'const papers = ["old"];');
    const build = () => execFileSync(process.execPath, ['scripts/build.mjs'], { cwd: fixture, stdio: 'pipe' });
    build();
    const first = JSON.parse(await readFile(path.join(fixture, 'dist/version.json')));
    await writeFile(path.join(fixture, 'js/data.js'), 'const papers = ["new"];');
    build();
    const second = JSON.parse(await readFile(path.join(fixture, 'dist/version.json')));
    assert.notEqual(first.version, second.version);
    assert.notEqual(first.assets['js/data.js'], second.assets['js/data.js']);
    assert((await readFile(path.join(fixture, 'dist/index.html'), 'utf8')).includes(second.assets['js/data.js']));
  } finally { await rm(fixture, { recursive: true, force: true }); }
});


test('attendance recovers from a stalled network request', async () => {
  const ctx = await context(); const page = await ctx.newPage();
  let held;
  await page.route('https://psyc1230.arcarolab.org/**', route => {
    if (route.request().url().endsWith('/submit')) { held = route; return; }
    return route.fulfill({ json: {} });
  });
  await page.clock.install();
  await page.goto(origin + '/attendance.html?token=test-token');
  await page.locator('#name').fill('Example Student');
  await page.locator('#email').fill('student@upenn.edu');
  await page.locator('#submitButton').click();
  await page.clock.fastForward(16000);
  await page.waitForFunction(() => document.getElementById('status').textContent.includes('timed out'));
  assert.equal(await page.locator('#submitButton').isEnabled(), true);
  await held?.abort().catch(() => {});
  await ctx.close();
});


const publicPages = pages.filter(name => name !== 'attendance');
for (const width of [390, 1440]) for (const name of publicPages) {
  test(`${name}: navigation and substantive content work without JavaScript at ${width}px`, async () => {
    const { page, ctx } = await pageFor(name, { javaScriptEnabled: false, viewport: { width, height: 900 } });
    // WebKit can finish parsing before the external stylesheet has finished loading.
    await page.waitForLoadState('load');
    for (const link of await page.locator('#nav-links a').all()) await link.waitFor({ state: 'visible' });
    assert.equal(await page.locator('#nav-links a').count(), 5);
    assert((await page.locator('main').innerText()).length > 100);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    const expected = { index: ['.carousel-card', content.CAROUSEL_PAPERS.length], people: ['.person-card', content.LAB_MEMBERS.length],
      research: ['.research-section', content.RESEARCH_THEMES.length], species: ['.species-section', content.SPECIES.length],
      'tools-and-data': ['.project-card', content.OPENSCIENCE_PROJECTS.length] }[name];
    if (expected) assert.equal(await page.locator(expected[0]).count(), expected[1]);
    if (['publications', 'conferences'].includes(name)) {
      assert(await page.locator('#tab-publications').isVisible()); assert(await page.locator('#tab-conferences').isVisible());
      assert.equal(await page.locator('#publications-list .pub-entry').count(), content.PUBLICATIONS.length);
      assert.equal(await page.locator('#conferences-list .conf-entry').count(), content.PRESENTATIONS.length);
    }
    await ctx.close();
  });
}

test('public pages have canonical URLs, social previews and structured metadata', async () => {
  const { page, ctx } = await pageFor('index');
  for (const name of publicPages) {
    await page.goto(origin + '/' + name + '.html');
    const canonical = await page.locator('link[rel="canonical"]').getAttribute('href');
    assert.equal(canonical, 'https://www.arcarolab.org/' + (name === 'index' ? '' : name + '.html'));
    assert.equal(await page.locator('meta[property="og:url"]').getAttribute('content'), canonical);
    assert.equal(await page.locator('meta[name="twitter:card"]').getAttribute('content'), 'summary_large_image');
    const structured = JSON.parse(await page.locator('script[type="application/ld+json"]').textContent());
    assert.equal(structured.url, canonical);
    assert.equal(structured.about.name, 'Arcaro Lab');
    assert.equal(await page.locator('script[src*="data."],script[src*="render."]').count(), 0);
  }
  const sitemap = await readFile('dist/sitemap.xml', 'utf8');
  assert.equal((sitemap.match(/<loc>/g) || []).length, 7);
  assert(!sitemap.includes('404.html') && !sitemap.includes('attendance'));
  assert((await readFile('dist/robots.txt', 'utf8')).includes('https://www.arcarolab.org/sitemap.xml'));
  await ctx.close();
});

test('a missing nested URL serves a functional 404 without broken assets', async () => {
  const { page, ctx } = await pageFor('index'); const errors = [], missing = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => { if (response.status() >= 400 && !response.request().isNavigationRequest()) missing.push(response.url()); });
  const response = await page.goto(origin + '/some/missing/page');
  assert.equal(response.status(), 404);
  assert.match(await page.locator('h1').textContent(), /not found/);
  await page.waitForFunction(() => document.querySelector('#toolbar img').naturalWidth > 0);
  assert.equal(await page.locator('meta[name="robots"]').getAttribute('content'), 'noindex');
  assert.deepEqual(errors, []); assert.deepEqual(missing, []);
  await ctx.close();
});

test('responsive images preserve originals and reduce transferred image sizes', async () => {
  const manifest = JSON.parse(await readFile('dist/image-manifest.json'));
  assert(manifest.imageCount >= 20);
  assert(manifest.largestVariantBytes < manifest.originalBytes * 0.25);
  for (const [source, image] of Object.entries(manifest.images)) {
    assert.equal((await readFile(source)).length, image.originalBytes);
    assert(image.variants.every(v => v.width <= image.width));
    for (const variant of image.variants) await access('dist/' + variant.src);
  }
  const { page, ctx } = await pageFor('people', { viewport: { width: 390, height: 844 } });
  await page.locator('.person-photo img').evaluateAll(images => images.forEach(image => image.loading = 'eager'));
  await page.waitForFunction(() => [...document.querySelectorAll('.person-photo img')].every(image => image.complete && image.naturalWidth));
  const portraits = await page.locator('.person-photo img').evaluateAll(images => images.map(image => ({ src: image.currentSrc, width: image.getAttribute('width'), height: image.getAttribute('height') })));
  assert(portraits.every(image => image.src.includes('/img/optimized/') && image.src.includes('.webp') && image.width && image.height));
  await ctx.close();
});

test('canonical publication edits propagate through each referencing page section', async () => {
  const source = await readFile('js/data.js', 'utf8');
  const paper = content.CAROUSEL_PAPERS[0];
  const replacement = 'Updated canonical paper title';
  const modified = source.replace(JSON.stringify(paper.title), JSON.stringify(replacement));
  const result = runInNewContext(modified + ';({PUBLICATION_CATALOG,CAROUSEL_PAPERS,RESEARCH_THEMES,SPECIES})', { assetUrl: value => value });
  assert.equal(result.PUBLICATION_CATALOG.find(p => p.id === paper.id).title, replacement);
  assert.equal(result.CAROUSEL_PAPERS.find(p => p.id === paper.id).title, replacement);
  for (const species of result.SPECIES) for (const reference of species.papers.filter(p => p.id === paper.id)) assert.equal(reference.title, replacement);
  const invalid = JSON.parse(JSON.stringify(content));
  invalid.PUBLICATION_CATALOG[0].href = 'javascript:alert(1)';
  assert.throws(() => validateContent(invalid), /Unsupported content URL/);
  invalid.PUBLICATION_CATALOG[0].href = '';
  invalid.PUBLICATION_CATALOG[0].author = '';
  assert.throws(() => validateContent(invalid), /missing author/);
});

for (const theme of ['light', 'dark']) for (const width of [390, 1440]) for (const name of publicPages) {
  test(`${name}: automated accessibility checks in ${theme} mode at ${width}px`, async () => {
    const { page, ctx } = await pageFor(name, { colorScheme: theme, reducedMotion: 'reduce', viewport: { width, height: 900 } });
    const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
    assert.deepEqual(result.violations.map(v => ({ id: v.id, impact: v.impact, targets: v.nodes.map(n => n.target), details: v.nodes.map(n => n.failureSummary) })), []);
    if (width < 900) {
      await page.locator('#hamburger').click();
      const menu = await new AxeBuilder({ page }).include('#toolbar').withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
      assert.deepEqual(menu.violations.map(v => ({ id: v.id, targets: v.nodes.map(n => n.target) })), []);
    }
    await ctx.close();
  });
}


for (const name of publicPages) test(`${name}: persisted retro mode remains accessible`, async () => {
  const ctx = await context({ colorScheme: 'light', reducedMotion: 'reduce', viewport: { width: 1440, height: 900 } });
  await ctx.addInitScript(() => localStorage.setItem('retro_mode', '1'));
  const page = await ctx.newPage(); await page.goto(origin + '/' + name + '.html');
  await page.waitForFunction(() => document.body.classList.contains('retro-mode'));
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  assert.deepEqual(result.violations.map(v => ({ id: v.id, targets: v.nodes.map(n => n.target), details: v.nodes.map(n => n.failureSummary) })), []);
  await ctx.close();
});
