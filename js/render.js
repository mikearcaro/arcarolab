/* Pure content templates shared by static builds and local source previews. */
'use strict';
function escHtml(value) {
  return String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function imageHtml(src, alt = '', options = {}) {
  const key = src.replace(/^\//, '').split(/[?#]/)[0];
  const images = typeof SITE_IMAGES === 'undefined' ? {} : SITE_IMAGES;
  const image = images[key];
  const responsive = image ? ` width="${image.width}" height="${image.height}" srcset="${image.variants.map(v => escHtml(assetUrl(v.src)) + ' ' + v.width + 'w').join(', ')}" sizes="${escHtml(options.sizes || '100vw')}"` : '';
  return `<img src="${escHtml(src)}" alt="${escHtml(alt)}" loading="${options.loading || 'lazy'}" decoding="async"${responsive}/>`;
}
function groupByYear(items) {
  const groups = new Map();
  items.forEach(item => { const year = String(item.year); if (!groups.has(year)) groups.set(year, []); groups.get(year).push(item); });
  return [...groups.keys()].sort((a, b) => b.localeCompare(a)).map(year => ({ year, items: groups.get(year) }));
}
function paperLink(paper, className = '') {
  return paper.href ? `<a href="${escHtml(paper.href)}" class="${className}" target="_blank" rel="noopener noreferrer">${escHtml(paper.title)}</a>` : escHtml(paper.title);
}
function paperRowHtml(paper) {
  return `<div class="pub-row" data-paper="${paper.id}"><div class="pub-row-meta"><span class="year">${escHtml(paper.year)}</span>
    <span class="journal">${escHtml(paper.journal || paper.venue)}</span></div><div class="pub-row-title">${paperLink(paper, 'pub-row-title-link')}</div><div class="pub-row-author">${escHtml(paper.author)}</div></div>`;
}
function carouselCardHtml(paper) {
  return `<article class="carousel-card"><div class="carousel-card-img">${imageHtml(paper.img, '', { sizes: '(max-width: 768px) 240px, 300px' })}</div>
    <div class="carousel-meta"><span class="carousel-year">${escHtml(paper.year)}</span><span class="carousel-journal">${escHtml(paper.journal || paper.venue)}</span></div>
    <div class="carousel-title">${paperLink(paper, 'carousel-title-link')}</div><div class="carousel-author">${escHtml(paper.author)}</div></article>`;
}
function newsPassHtml() {
  const standby = `<div class="news-item news-standby"><div class="news-body">Please stand by ...</div></div>`;
  const items = NEWS.map(item => `<div class="news-item"><div class="news-date">${escHtml(item.date)}</div>
    <div class="news-body">${escHtml(item.body)}${item.link ? ` <a href="${escHtml(item.link)}" target="_blank" rel="noopener noreferrer">Read <span class="sr-only">${escHtml(item.body)}</span> &rarr;</a>` : ''}</div></div>`).join('');
  const end = `<div class="news-item news-end-transmission"><div class="news-transmission-label">End of transmission</div>
    <div class="transmission-lines"><div class="line line-100"></div><div class="line line-75"></div><div class="line line-56"></div><div class="line line-42"></div><div class="line line-32"></div></div>
    </div><div class="news-gap-spacer"></div>`;
  return standby + items + end;
}
function personCardHtml(person) {
  const links = person.links.map(link => `<a class="person-link" href="${escHtml(link.href)}" target="_blank" rel="noopener noreferrer">${escHtml(link.label)}<span class="sr-only">: ${escHtml(person.name)}</span></a>`).join('');
  return `<div class="person-card"><div class="person-photo">${imageHtml(person.img, 'Portrait of ' + person.name, { sizes: '(max-width: 480px) 110px, (max-width: 768px) 140px, 208px' })}</div>
    <h2 class="person-name">${escHtml(person.name)}</h2><div class="person-role">${escHtml(person.role)}${person.note ? `<div class="person-note">${escHtml(person.note)}</div>` : ''}</div>
    ${links ? `<div class="person-links">${links}</div>` : ''}</div>`;
}
function alumniHtml() {
  return ALUMNI.map(person => `<div class="list-row">${person.href ? `<a href="${escHtml(person.href)}" target="_blank" rel="noopener noreferrer">${escHtml(person.name)}</a>` : `<span class="name">${escHtml(person.name)}</span>`}<span class="detail">${escHtml(person.position || '')}</span></div>`).join('');
}
function collaboratorsHtml() {
  return COLLABORATORS.map(person => `<div class="list-row"><a href="${escHtml(person.href)}" target="_blank" rel="noopener noreferrer">${escHtml(person.name)}</a><span class="detail">${escHtml(person.inst)}</span></div>`).join('');
}
function preprintsHtml() {
  return PREPRINTS.map(paper => `<li class="pub-entry" data-paper="${paper.id}">${escHtml(paper.author)}. ${paperLink(paper)}. <em>${escHtml(paper.venue)}</em>.</li>`).join('');
}
function publicationsHtml() {
  return groupByYear(PUBLICATIONS).map(group => `<div class="pub-group"><h2 class="pub-year">${escHtml(group.year)}</h2><ul class="pub-list">${group.items.map(paper => `<li class="pub-entry" data-paper="${paper.id}">${escHtml(paper.author)}. (${escHtml(paper.year)}). ${paperLink(paper)}. <em>${escHtml(paper.journal)}</em>.</li>`).join('')}</ul></div>`).join('');
}
function conferencesHtml() {
  return groupByYear(PRESENTATIONS).map(group => `<div class="pub-group"><h2 class="pub-year">${escHtml(group.year)}</h2><ul class="pub-list">${group.items.map(paper => `<li class="conf-entry"><span class="conf-entry-author">${escHtml(paper.author)}</span> (${escHtml(paper.yearDisplay || paper.year)}). <span class="conf-entry-title">${escHtml(paper.title)}</span>. <em>${escHtml(paper.venue)}</em>.</li>`).join('')}</ul></div>`).join('');
}
function renderToolbar(currentPage) {
  const nav = ['Research', 'Species', 'People', 'Publications', 'Tools & Data'];
  const pages = {
    'Research':     'research.html',
    'People':       'people.html',
    'Publications': 'publications.html',
    'Species':      'species.html',
    'Tools & Data': 'tools-and-data.html',
  };
  // Nav links (no toggle inside nav-links)
  const links = nav.map(n => {
    const isCurrent = currentPage === n;
    return `<a href="${pages[n]}"${isCurrent ? ' class="current" aria-current="page"' : ''}>${n}</a>`;
  }).join('');

  // Theme toggle sits AFTER nav-links, at the far right of nav-right
  return `
    <nav id="toolbar" aria-label="Main navigation">
      <a href="index.html" class="logo">
        <img src="${assetUrl('img/core-img/logo.png')}" alt="Arcaro Lab" width="1794" height="247"/>
      </a>
      <div class="nav-right">
        <div class="nav-links" id="nav-links">${links}</div>
        <button type="button" class="theme-toggle" id="theme-toggle" aria-label="Switch theme">◐</button>
        <button type="button" class="hamburger" id="hamburger" aria-label="Open menu" aria-expanded="false" aria-controls="nav-links">
          <span></span><span></span><span></span>
        </button>
      </div>
    </nav>`;
}

function renderFooter() {
  return `
    <footer>
      <div class="footer-left">
        <span class="footer-name">Arcaro Lab</span>
        <span>&middot; University of Pennsylvania &middot; Department of Psychology</span>
      </div>
    </footer>`;
}

function projectsHtml() {
  return OPENSCIENCE_PROJECTS.map((p, i) => {
    const reverse = i % 2 === 1;
    const mediaHtml = p.img
      ? `<div class="project-media">${imageHtml(p.img, p.imgAlt || '', { sizes: '(max-width: 900px) calc(100vw - 48px), 48vw' })}</div>`
      : `<div class="project-placeholder">${escHtml(p.title)}</div>`;
    const linksHtml = p.links.map(l =>
      l.href ? `<a class="project-link" href="${escHtml(l.href)}" target="_blank" rel="noopener noreferrer">${escHtml(l.label)} &rarr;</a>` : `<span class="project-link coming-soon">${escHtml(l.label)}</span>`
    ).join('');
    return `<div class="project-card${reverse ? ' reverse' : ''}" id="${p.id}">
      <div class="project-grid">
        <div>
          <h2>${escHtml(p.title)}</h2>
          <div class="project-tagline">${escHtml(p.tagline)}</div>
          <p class="project-desc">${escHtml(p.description)}</p>
          <div class="project-links">${linksHtml}</div>
        </div>
        <div>${mediaHtml}</div>
      </div>
    </div>`;
  }).join('');
}

function speciesHtml() {

  return SPECIES.map((sp, i) => {
    const reverse = i % 2 === 1;

    const imgSrc = sp.detailImg || sp.img;
    const mediaHtml = '<div class="species-img-wrap">'
      + imageHtml(imgSrc, sp.imgAlt, { sizes: '(max-width: 900px) calc(100vw - 48px), 48vw' })
      + '</div>';

    const papersHtml = sp.papers.map(paperRowHtml).join('');

    return '<section class="species-section' + (reverse ? ' reverse' : '') + '" id="' + sp.id + '">'
      + '<div class="species-grid">'
      + '<div>'
      + '<h2 class="species-name">' + escHtml(sp.commonName) + '</h2>'
      + '<div class="species-latin">' + escHtml(sp.latinName) + '</div>'
      + '<p class="species-why">' + escHtml(sp.labWork) + '</p>'
      + '<div class="research-pubs" style="margin-top:28px;">'
      + '<div class="label" style="margin-bottom:14px;">Recent publications</div>'
      + papersHtml
      + '</div>'
      + '</div>'
      + '<div class="species-media">' + mediaHtml + '</div>'
      + '</div>'
      + '</section>';
  }).join('');
}

function researchHtml() {
  return RESEARCH_THEMES.map((th, i) => {
    const reverse = i % 2 === 1;
    const mediaHtml = th.media.kind === 'video'
      ? `<div class="research-media-wrap video-wrap">
           <video src="${th.media.src}" poster="${th.media.poster || ''}" controls muted loop playsinline preload="metadata" aria-label="${escHtml(th.media.caption)}"></video>
         </div>`
      : `<div class="research-media-wrap">
           ${imageHtml(th.media.src, th.media.alt || '', { sizes: '(max-width: 900px) calc(100vw - 48px), 48vw' })}
         </div>`;
    const pubsHtml = th.pubs.map(paperRowHtml).join('');

    return `<section class="research-section${reverse ? ' reverse' : ''}" id="${th.id}">
      <div class="research-grid">
        <div>
          <h2>${escHtml(th.title)}</h2>
          <div class="research-headline">${escHtml(th.headline)}</div>
          <p class="research-body">${escHtml(th.body)}</p>
          <div class="research-pubs">
            <div class="label" style="margin-bottom:14px;">Recent publications</div>
            ${pubsHtml}
          </div>
        </div>
        <div class="research-media">
          ${mediaHtml}
          <div class="research-media-caption">${escHtml(th.media.caption)}</div>
        </div>
      </div>
    </section>`;
  }).join('');
}


function pageContentHtml(page) {
  switch (page) {
    case 'home': return { 'carousel-track': CAROUSEL_PAPERS.map(carouselCardHtml).join(''), 'news-scroll-inner': newsPassHtml() };
    case 'people': return { 'people-grid': LAB_MEMBERS.map(personCardHtml).join(''), 'alumni-list': alumniHtml(), 'collab-list': collaboratorsHtml() };
    case 'publications': case 'conferences': return { 'preprints-list': preprintsHtml(), 'publications-list': publicationsHtml(), 'conferences-list': conferencesHtml() };
    case 'openscience': return { 'openscience-list': projectsHtml() };
    case 'species': return { 'species-list': speciesHtml() };
    case 'research': return { 'research-themes': researchHtml() };
    default: return {};
  }
}
