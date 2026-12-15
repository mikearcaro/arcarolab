import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import path from 'node:path';
export const contentNames = ['PREPRINTS', 'PUBLICATIONS', 'PUBLICATION_CATALOG', 'CAROUSEL_PAPERS', 'NEWS', 'LAB_MEMBERS', 'ALUMNI', 'COLLABORATORS', 'RESEARCH_THEMES', 'OPENSCIENCE_PROJECTS', 'PRESENTATIONS', 'SPECIES'];
export async function loadContent(root, assetUrl = value => value, images = {}) {
  const context = vm.createContext({ assetUrl, SITE_IMAGES: images });
  vm.runInContext(await readFile(path.join(root, 'js/data.js'), 'utf8'), context);
  const content = vm.runInContext('({' + contentNames.join(',') + '})', context);
  validateContent(content);
  return { context, content };
}
export function validateContent(data) {
  const ids = new Set();
  for (const paper of data.PUBLICATION_CATALOG) {
    if (!paper.id || ids.has(paper.id)) throw new Error('Missing or duplicate publication ID: ' + paper.id);
    ids.add(paper.id);
    for (const field of ['title', 'author', 'year']) if (!String(paper[field] || '').trim()) throw new Error(`Publication ${paper.id} is missing ${field}`);
    if (!paper.journal && !paper.venue) throw new Error(`Publication ${paper.id} has no venue`);
  }
  for (const name of ['SPECIES', 'RESEARCH_THEMES', 'OPENSCIENCE_PROJECTS']) {
    const sectionIds = data[name].map(item => item.id);
    if (new Set(sectionIds).size !== sectionIds.length) throw new Error('Duplicate section ID in ' + name);
  }
  function walk(value, key = '') {
    if (typeof value === 'string' && ['href', 'link', 'img', 'src', 'poster'].includes(key) && value) {
      if (/^(?:https?:|mailto:)/.test(value) || /^(?:img|pdf)[/]/.test(value) || value.startsWith('#')) return;
      throw new Error('Unsupported content URL: ' + value);
    }
    if (value && typeof value === 'object') Object.entries(value).forEach(([name, item]) => walk(item, name));
  }
  walk(data);
}
