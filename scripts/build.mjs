import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readdir, readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { parseHTML } from 'linkedom';
import { loadContent } from './content.mjs';
import { responsiveImages, decorateImages } from './images.mjs';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const output = path.join(root, 'dist');
const allowed = new Set(['.html', '.css', '.js', '.png', '.jpg', '.jpeg', '.gif', '.svg', '.ico', '.webp', '.avif', '.mp4', '.webm', '.pdf', '.woff', '.woff2', '.ttf', '.eot']);
async function walk(dir) {
  return (await Promise.all((await readdir(path.join(root, dir), { withFileTypes: true })).filter(e => !e.name.startsWith('.')).map(e => {
    const name = path.posix.join(dir, e.name);
    return e.isDirectory() ? walk(name) : allowed.has(path.extname(name).toLowerCase()) ? [name] : [];
  }))).flat();
}
const pages = (await readdir(root)).filter(name => name.endsWith('.html')).sort();
const files = [...pages, ...(await Promise.all(['css', 'js', 'img', 'pdf'].map(walk))).flat(), 'CNAME'].sort();
const contents = new Map(await Promise.all(files.map(async name => [name, await readFile(path.join(root, name))])));
const digest = createHash('sha256');
for (const [name, data] of contents) digest.update(name).update('\0').update(data).update('\0');
for (const script of ['scripts/build.mjs', 'scripts/content.mjs', 'scripts/images.mjs', 'package-lock.json']) {
  try { digest.update(script).update(await readFile(path.join(root, script))); } catch (e) { if (e.code !== 'ENOENT') throw e; }
}
const version = digest.digest('hex').slice(0, 16);
let commit;
try { commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { commit = 'unknown'; }
const host = contents.get('CNAME').toString().trim();
if (!/^[a-z0-9.-]+$/i.test(host)) throw new Error('Invalid custom domain');
const base = `https://${host}/`;
function assetUrl(url) {
  if (!url || !/^[/]?(?:img|pdf)[/]/.test(url)) return url;
  const parsed = new URL(url, base); parsed.searchParams.set('v', version);
  return parsed.pathname.replace(/^[/]/, '') + parsed.search + parsed.hash;
}
let images = {}, imageReport = null, contentContext, publicationCount = 0;
if (contents.has('js/render.js')) {
  const source = await loadContent(root);
  publicationCount = source.content.PUBLICATIONS.length + source.content.PREPRINTS.length;
  const converted = await responsiveImages(root, contents, source.content);
  images = converted.images; imageReport = converted.report;
  for (const [name, data] of converted.generated) contents.set(name, data);

  ({ context: contentContext } = await loadContent(root, assetUrl, images));
  vm.runInContext(contents.get('js/render.js').toString(), contentContext);
}
const names = new Map(), compiled = new Map();
function cssMedia(url) {
  const source = url.replace(/^[.][.][/]/, '').split(/[?#]/)[0];
  const optimized = images[source]?.variants.at(-1)?.src;
  if (optimized) return '../' + assetUrl(optimized);
  return url.startsWith('../') ? '../' + assetUrl(url.slice(3)) : assetUrl(url);
}
for (const [name, data] of contents) {
  if (name.startsWith('img/optimized/')) names.set(name, name);
  if (!/[.](css|js)$/.test(name)) continue;
  let text = data.toString();
  if (name.endsWith('.css')) text = text.replace(/url[(]['"]?([^)'" ]+)['"]?[)]/g, (_, url) => `url("${cssMedia(url)}")`);
  const hash = createHash('sha256').update(text).digest('hex').slice(0, 16);
  names.set(name, name.replace(/([.][^.]+)$/, `.${hash}$1`)); compiled.set(name, text);
}
await rm(output, { recursive: true, force: true }); await mkdir(output, { recursive: true });
const publicPages = [];
for (const [name, data] of contents) {
  let value = compiled.get(name) || data;
  if (name.endsWith('.html')) {
    const { document } = parseHTML(data.toString());
    document.querySelector('meta[name="site-version"]')?.setAttribute('content', version);
    const page = (document.body?.dataset.page || '').toLowerCase();
    if (contentContext && page) {
      document.documentElement.setAttribute('data-prerendered', 'true');
      document.documentElement.setAttribute('data-publication-count', String(publicationCount));
      contentContext.__page = page; contentContext.__nav = document.body.dataset.nav || document.body.dataset.page;
      const toolbar = document.getElementById('toolbar');
      if (toolbar) toolbar.outerHTML = vm.runInContext('renderToolbar(__nav)', contentContext);
      const footer = document.getElementById('footer-placeholder');
      if (footer) footer.outerHTML = vm.runInContext('renderFooter()', contentContext);
      const rendered = vm.runInContext('pageContentHtml(__page)', contentContext);
      for (const [id, html] of Object.entries(rendered)) {
        const target = document.getElementById(id); if (!target) throw new Error(`Missing ${id} in ${name}`);
        target.innerHTML = html;
      }
      for (const script of document.querySelectorAll('script[src="js/data.js"], script[src="js/render.js"]')) script.remove();
      decorateImages(document, images, assetUrl);
      const description = document.querySelector('meta[name="description"]')?.getAttribute('content') || '';
      const canonical = new URL(name === 'index.html' ? '' : name, base).href;
      const link = document.createElement('link'); link.setAttribute('rel', 'canonical'); link.setAttribute('href', canonical); document.head.appendChild(link);
      for (const [key, text] of Object.entries({ 'og:type': 'website', 'og:site_name': 'Arcaro Lab', 'og:title': document.title,
        'og:description': description, 'og:url': canonical, 'og:image': new URL(assetUrl('img/social-preview.jpg'), base).href,
        'og:image:width': '1200', 'og:image:height': '630', 'og:image:alt': 'Arcaro Lab research on visual brain organization',
        'twitter:card': 'summary_large_image', 'twitter:title': document.title, 'twitter:description': description,
        'twitter:image': new URL(assetUrl('img/social-preview.jpg'), base).href })) {
        const meta = document.createElement('meta'); meta.setAttribute(key.startsWith('og:') ? 'property' : 'name', key); meta.setAttribute('content', text); document.head.appendChild(meta);
      }
      if (name === '404.html') {
        const baseTag = document.createElement('base'); baseTag.setAttribute('href', '/'); document.head.prepend(baseTag);
        const meta = document.createElement('meta'); meta.setAttribute('name', 'robots'); meta.setAttribute('content', 'noindex'); document.head.appendChild(meta);
      } else publicPages.push(canonical);
      const structured = document.createElement('script'); structured.setAttribute('type', 'application/ld+json');
      structured.textContent = JSON.stringify({ '@context': 'https://schema.org', '@type': 'WebPage', name: document.title, description,
        url: canonical, isPartOf: { '@type': 'WebSite', name: 'Arcaro Lab', url: base },
        about: { '@type': 'Organization', '@id': base + '#lab', name: 'Arcaro Lab', url: base, sameAs: ['https://github.com/arcaro-lab'] } }).replaceAll('<', String.fromCharCode(92) + 'u003c');
      document.head.appendChild(structured);
    }
    for (const element of document.querySelectorAll('[src], [href], [poster]')) {
      for (const attr of ['src', 'href', 'poster']) {
        let url = element.getAttribute(attr); if (!url) continue;
        url = names.get(url) || assetUrl(url);
        if (name === '404.html' && !/^(?:[a-z]+:|#|[/])/i.test(url)) url = '/' + url;
        element.setAttribute(attr, url);
      }
    }
    value = document.toString();
  }
  const destination = path.join(output, names.get(name) || name);
  await mkdir(path.dirname(destination), { recursive: true }); await writeFile(destination, value);
}
await writeFile(path.join(output, 'version.json'), JSON.stringify({ version, commit, assets: Object.fromEntries(names) }, null, 2) + '\n');
if (imageReport) await writeFile(path.join(output, 'image-manifest.json'), JSON.stringify(imageReport, null, 2) + '\n');
await writeFile(path.join(output, 'sitemap.xml'), '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + publicPages.sort().map(url => `  <url><loc>${url}</loc></url>`).join('\n') + '\n</urlset>\n');
await writeFile(path.join(output, 'robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${base}sitemap.xml\n`);
await writeFile(path.join(output, '.nojekyll'), '');
console.log(`Built ${pages.length} pages; release ${version}; commit ${commit.slice(0, 8)}`);
if (imageReport) console.log(`Responsive images: ${imageReport.imageCount}; original ${(imageReport.originalBytes / 1048576).toFixed(2)} MiB → largest variants ${(imageReport.largestVariantBytes / 1048576).toFixed(2)} MiB`);
