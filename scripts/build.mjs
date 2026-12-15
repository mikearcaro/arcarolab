import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readdir, readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const output = path.join(root, 'dist');
const allowed = new Set(['.html', '.css', '.js', '.png', '.jpg', '.jpeg', '.gif', '.svg',
  '.ico', '.webp', '.avif', '.mp4', '.webm', '.pdf', '.woff', '.woff2', '.ttf', '.eot']);
async function walk(dir) {
  const entries = await readdir(path.join(root, dir), { withFileTypes: true });
  const files = await Promise.all(entries.filter(e => !e.name.startsWith('.')).map(e => {
    const name = path.posix.join(dir, e.name);
    return e.isDirectory() ? walk(name) : allowed.has(path.extname(name).toLowerCase()) ? [name] : [];
  }));
  return files.flat();
}
const pages = (await readdir(root)).filter(n => n.endsWith('.html'));
const files = [...pages, ...(await Promise.all(['css', 'js', 'img', 'pdf'].map(walk))).flat(), 'CNAME'].sort();
const contents = new Map(await Promise.all(files.map(async name => [name, await readFile(path.join(root, name))])));
const digest = createHash('sha256');
for (const [name, data] of contents) digest.update(name).update('\0').update(data).update('\0');
digest.update(await readFile(fileURLToPath(import.meta.url)));
const version = digest.digest('hex').slice(0, 16);
let commit;
try { commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(); }
catch { commit = 'unknown'; }
const names = new Map();
const compiled = new Map();
// Media URLs include the release version. CSS/JS use fingerprinted filenames,
// so a new HTML document cannot accidentally request cached code from a prior release.
function mediaUrl(url) {
  const [, pathname, query = '', hash = ''] = url.match(/^([^?#]*)(\?[^#]*)?(#.*)?$/);
  if (!/^(?:\.\.\/)?(?:img|pdf)\//.test(pathname)) return url;
  const params = new URLSearchParams(query);
  params.set('v', version);
  return pathname + '?' + params + hash;
}
for (const [name, data] of contents) {
  if (!/\.(css|js)$/.test(name)) continue;
  let text = data.toString();
  if (name.endsWith('.css')) text = text.replace(/url\(['"]?([^)'"\s]+)['"]?\)/g, (_, url) => `url("${mediaUrl(url)}")`);
  const hash = createHash('sha256').update(text).digest('hex').slice(0, 16);
  names.set(name, name.replace(/(\.[^.]+)$/, `.${hash}$1`));
  compiled.set(name, text);
}
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
for (const [name, data] of contents) {
  const destination = path.join(output, names.get(name) || name);
  await mkdir(path.dirname(destination), { recursive: true });
  let value = compiled.get(name) || data;
  if (name.endsWith('.html')) {
    value = data.toString().replace('name="site-version" content="development"', `name="site-version" content="${version}"`)
      .replace(/((?:src|href|poster)=")([^"]+)(")/g, (_, before, url, after) => before + (names.get(url) || mediaUrl(url)) + after);
  }
  await writeFile(destination, value);
}
await writeFile(path.join(output, 'version.json'), JSON.stringify({ version, commit, assets: Object.fromEntries(names) }, null, 2) + '\n');
await writeFile(path.join(output, '.nojekyll'), '');
console.log(`Built ${pages.length} pages; release ${version}; commit ${commit.slice(0, 8)}`);
