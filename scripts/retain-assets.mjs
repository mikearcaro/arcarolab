// Preserve recent code and generated images so cached HTML remains complete.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
const base = new URL(process.env.SITE_PREVIOUS_URL || 'https://www.arcarolab.org/');
const manifest = new URL('version.json', base);
manifest.searchParams.set('_check', Date.now().toString());
const response = await fetch(manifest, { cache: 'no-store', signal: AbortSignal.timeout(15000) });
if (response.status === 404) {
  console.log('First versioned deployment: no earlier fingerprints to retain.');
} else {
  if (!response.ok) throw new Error(`Previous manifest returned HTTP ${response.status}`);
  const previous = await response.json();
  if (!/^[a-f0-9]{16}$/.test(previous.version)) throw new Error('Invalid previous release manifest');
  const current = JSON.parse(await readFile('dist/version.json', 'utf8'));
  const releases = [{ version: previous.version, assets: Object.values(previous.assets) },
    ...(previous.previousReleases || [])].filter((r, i, all) => r.version !== current.version && all.findIndex(x => x.version === r.version) === i).slice(0, 5);
  const required = [...new Set(releases.flatMap(r => r.assets))];
  const active = new Set(Object.values(current.assets));
  for (const name of required) {
    const match = /^(?:(?:js|css)[/][a-z-]+[.]([a-f0-9]{16})[.](?:js|css)|img[/]optimized[/]([a-f0-9]{16})-[0-9]+[.]webp)$/.exec(name);
    if (!match) throw new Error(`Invalid previous asset path: ${name}`);
    if (active.has(name)) continue;
    const asset = await fetch(new URL(name, base), { signal: AbortSignal.timeout(15000) });
    if (!asset.ok) throw new Error(`Could not retain ${name}: HTTP ${asset.status}`);
    const data = Buffer.from(await asset.arrayBuffer());
    if (createHash('sha256').update(data).digest('hex').slice(0, 16) !== (match[1] || match[2])) throw new Error(`Fingerprint mismatch: ${name}`);
    await mkdir(path.dirname('dist/' + name), { recursive: true });
    await writeFile('dist/' + name, data);
  }
  current.previousReleases = releases;
  await writeFile('dist/version.json', JSON.stringify(current, null, 2) + '\n');
  console.log(`Retained fingerprints from ${releases.length} prior releases.`);
}
