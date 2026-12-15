// Deterministic format/size conversion. Original artwork is never overwritten.
import sharp from 'sharp';
import { createHash } from 'node:crypto';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
export async function responsiveImages(root, contents, content) {
  const sources = new Set();
  function collect(value, key = '') {
    if (typeof value === 'string' && ['img', 'src', 'poster', 'detailImg'].includes(key) && /^img[/].*[.](png|jpe?g)$/i.test(value)) sources.add(value);
    else if (value && typeof value === 'object') Object.entries(value).forEach(([name, item]) => collect(item, name));
  }
  collect(content);
  for (const [name, data] of contents) {
    if (!/[.](html|css)$/.test(name)) continue;
    for (const match of data.toString().matchAll(/(?:src|href)="(img[/][^"?#]+[.](?:png|jpe?g))"|url[(]['"]?(?:[.][.][/])?(img[/][^)'"?#]+[.](?:png|jpe?g))/gi)) sources.add(match[1] || match[2]);
  }
  const images = {}, generated = new Map();
  let originalBytes = 0, largestVariantBytes = 0;
  for (const src of [...sources].sort()) {
    if (/_8bit[.]/i.test(src)) continue;
    const data = contents.get(src);
    if (!data) throw new Error('Missing image: ' + src);
    const metadata = await sharp(data).metadata();
    const rotated = [5, 6, 7, 8].includes(metadata.orientation);
    const width = rotated ? metadata.height : metadata.width;
    const height = rotated ? metadata.width : metadata.height;
    if (!width || !height) throw new Error('Image dimensions unavailable: ' + src);
    const digest = createHash('sha256').update(data).update('webp-q88-smartoff-widths320-640-960-1440-v1').update(JSON.stringify(sharp.versions)).digest('hex').slice(0, 16);
    const variants = [];
    for (const size of [...new Set([320, 640, 960, 1440].map(size => Math.min(size, width)))]) {
      const cache = path.join(root, '.cache/responsive-images', `${digest}-${size}.webp`);
      let converted;
      try { converted = await readFile(cache); }
      catch {
        converted = await sharp(data).rotate().resize({ width: size, withoutEnlargement: true }).webp({ quality: 88, effort: 5, smartSubsample: false }).toBuffer();
        await mkdir(path.dirname(cache), { recursive: true }); await writeFile(cache, converted);
      }
      const fingerprint = createHash('sha256').update(converted).digest('hex').slice(0, 16);
      const name = `img/optimized/${fingerprint}-${size}.webp`;
      generated.set(name, converted);
      variants.push({ src: name, width: size, bytes: converted.length });
    }
    images[src] = { width, height, originalBytes: data.length, variants };
    originalBytes += data.length; largestVariantBytes += variants.at(-1).bytes;
  }
  const previewSource = contents.get('img/research-img/rainbowbrain.png');
  if (previewSource) generated.set('img/social-preview.jpg', await sharp(previewSource).rotate().resize(1200, 630, { fit: 'contain', background: '#ffffff' }).jpeg({ quality: 85 }).toBuffer());
  return { images, generated, report: { imageCount: Object.keys(images).length, originalBytes, largestVariantBytes, images } };
}
export function decorateImages(document, images, assetUrl) {
  for (const image of document.querySelectorAll('img[src]')) {
    const source = image.getAttribute('src').replace(/^[/]/, '').split(/[?#]/)[0];
    const info = images[source];
    if (!info) continue;
    image.setAttribute('width', info.width); image.setAttribute('height', info.height);
    image.setAttribute('decoding', 'async');
    image.setAttribute('srcset', info.variants.map(v => assetUrl(v.src) + ' ' + v.width + 'w').join(', '));
    if (!image.hasAttribute('sizes')) image.setAttribute('sizes', image.classList.contains('hero-bg') ? '(max-width: 768px) 100vw, 62vw' : '100vw');
    if (image.classList.contains('hero-bg')) image.setAttribute('fetchpriority', 'high');
  }
  for (const video of document.querySelectorAll('video[poster]')) {
    const source = video.getAttribute('poster').replace(/^[/]/, '').split(/[?#]/)[0];
    if (images[source]) video.setAttribute('poster', assetUrl(images[source].variants.find(v => v.width >= 640)?.src || images[source].variants.at(-1).src));
  }
}
