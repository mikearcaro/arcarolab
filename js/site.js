/* site.js — shared behavior for all pages */
'use strict';

// ── Theme ────────────────────────────────────────────────────────────────
const THEME_KEY = 'arcarolab-theme';

function getInitialTheme() {
  const stored = readPreference(THEME_KEY);
  if (stored === 'dark' || stored === 'light') return stored;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  const btn = document.getElementById('theme-toggle');
  if (!btn) return;
  const isDark = theme === 'dark';
  btn.setAttribute('aria-label', isDark ? 'Switch to light mode' : 'Switch to dark mode');
  btn.innerHTML = isDark ? sunIcon() : moonIcon();
}

function sunIcon() {
  return `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true">
    <circle cx="8" cy="8" r="3"/>
    <path d="M8 1v2M8 13v2M1 8h2M13 8h2M3.05 3.05l1.4 1.4M11.55 11.55l1.4 1.4M3.05 12.95l1.4-1.4M11.55 4.45l1.4-1.4"/>
  </svg>`;
}
function moonIcon() {
  return `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M13.5 9.5A5.5 5.5 0 1 1 6.5 2.5a4.5 4.5 0 0 0 7 7z"/>
  </svg>`;
}


// ── Logo: animated GIF on first page load per session, static PNG thereafter ──
function getLogoSrc() {
  if (readPreference('logo_shown', 'session') || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    return assetUrl('img/core-img/logo.png');
  }
  writePreference('logo_shown', '1', 'session');
  return assetUrl('img/core-img/arcarolab_single.gif');
}

// ── Bootstrap ────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  const theme = getInitialTheme();
  document.documentElement.setAttribute('data-theme', theme);

  const prerendered = document.documentElement.hasAttribute('data-prerendered');
  if (!prerendered) {
    for (const [id, html] of Object.entries(pageContentHtml((document.body.dataset.page || '').toLowerCase()))) {
      const element = document.getElementById(id);
      if (element) element.innerHTML = html;
    }
  }

  // Enhance the existing toolbar, or render it in local source previews.
  const toolbarEl = document.getElementById('toolbar');
  const currentPage = document.body.dataset.nav || document.body.dataset.page || '';
  if (toolbarEl) {
    if (!prerendered) toolbarEl.outerHTML = renderToolbar(currentPage);
    const logo = document.querySelector('#toolbar .logo img');
    if (logo) logo.src = getLogoSrc();
    applyTheme(document.documentElement.getAttribute('data-theme') || theme);
  }

  // Inject footer
  const footerEl = document.getElementById('footer-placeholder');
  if (footerEl) footerEl.outerHTML = renderFooter();

  // Theme toggle (event delegation)
  document.addEventListener('click', (e) => {
    if (e.target.closest('#theme-toggle')) {
      const cur = document.documentElement.getAttribute('data-theme') || 'light';
      const next = cur === 'dark' ? 'light' : 'dark';
      writePreference(THEME_KEY, next);
      applyTheme(next);
    }
    if (e.target.closest('#hamburger')) {
      const navLinks = document.getElementById('nav-links');
      const burger = document.getElementById('hamburger');
      if (!navLinks) return;
      const open = navLinks.classList.toggle('open');
      burger && burger.setAttribute('aria-expanded', String(open));
      burger && burger.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    }
    if (e.target.closest('.nav-links a')) {
      document.getElementById('nav-links')?.classList.remove('open');
      document.getElementById('hamburger')?.setAttribute('aria-expanded', 'false');
      document.getElementById('hamburger')?.setAttribute('aria-label', 'Open menu');
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && document.getElementById('nav-links')?.classList.contains('open')) {
      document.getElementById('nav-links').classList.remove('open');
      const burger = document.getElementById('hamburger');
      burger.setAttribute('aria-expanded', 'false');
      burger.setAttribute('aria-label', 'Open menu');
      burger.focus();
    }
  });

  const page = (document.body.dataset.page || '').toLowerCase();
  if (page === 'home') { initNews(); initCarousel(); }
  if (page === 'publications' || page === 'conferences') switchTab(page);
  document.documentElement.classList.add('site-enhanced');
});

function initNews() {
  const container = document.getElementById('news-scroll');
  const inner = document.getElementById('news-scroll-inner');
  if (!container || !inner) return;
  const clone = document.createElement('div');
  clone.setAttribute('aria-hidden', 'true'); clone.inert = true;
  clone.innerHTML = inner.innerHTML; inner.appendChild(clone);
  let paused = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const button = document.getElementById('news-pause');
  function update() { button.setAttribute('aria-pressed', String(paused)); button.textContent = paused ? 'Play news' : 'Pause news'; }
  update(); button.addEventListener('click', () => { paused = !paused; update(); });
  let last = 0, position = container.scrollTop;
  function frame(time) {
    const elapsed = Math.min(50, time - (last || time)); last = time;
    if (!paused && !document.hidden && !container.matches(':hover, :focus-within')) {
      if (position >= inner.scrollHeight / 2) position = 0;
      position += elapsed * 0.018;
      container.scrollTop = position;
    } else position = container.scrollTop;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

// Native scrolling keeps touch, keyboard focus and no-JavaScript content working.
function initCarousel() {
  const viewport = document.querySelector('.carousel-viewport');
  const track = document.getElementById('carousel-track');
  const section = track?.closest('.carousel-section');
  if (!viewport || !track || !section) return;
  const cards = [...track.children];
  const dots = document.getElementById('carousel-dots');
  dots.innerHTML = cards.map((_, i) => `<button class="dot${i === 0 ? ' active' : ''}" type="button" data-i="${i}" aria-label="Show paper ${i + 1} of ${cards.length}"${i === 0 ? ' aria-current="true"' : ''}></button>`).join('');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let paused = reduced.matches, timer, dragging, suppressClick = false;
  const pause = document.getElementById('carousel-pause');
  function step() { return cards[0].getBoundingClientRect().width + parseFloat(getComputedStyle(track).gap); }
  function current() { return Math.round(viewport.scrollLeft / step()); }
  function updateDots() {
    [...dots.children].forEach((dot, i) => { const active = i === current(); dot.classList.toggle('active', active); if (active) dot.setAttribute('aria-current', 'true'); else dot.removeAttribute('aria-current'); });
  }
  function go(index) {
    const max = viewport.scrollWidth - viewport.clientWidth;
    viewport.scrollTo({ left: Math.min(max, Math.max(0, index * step())), behavior: reduced.matches ? 'instant' : 'smooth' });
  }
  function advance(delta) {
    const max = viewport.scrollWidth - viewport.clientWidth;
    if (delta > 0 && viewport.scrollLeft >= max - 2) go(0);
    else if (delta < 0 && viewport.scrollLeft <= 2) viewport.scrollTo({ left: max, behavior: reduced.matches ? 'instant' : 'smooth' });
    else go(current() + delta);
  }
  function stop() { clearTimeout(timer); }
  function start() {
    stop();
    if (paused || document.hidden || section.matches(':hover, :focus-within') || dragging) return;
    timer = setTimeout(() => { advance(1); start(); }, 5000);
  }
  function updatePause() { pause.setAttribute('aria-pressed', String(paused)); pause.textContent = paused ? 'Play papers' : 'Pause papers'; }
  updatePause();
  pause.addEventListener('click', () => { paused = !paused; updatePause(); start(); });
  reduced.addEventListener('change', () => { paused = reduced.matches; updatePause(); start(); });
  document.getElementById('carousel-prev').addEventListener('click', () => { advance(-1); start(); });
  document.getElementById('carousel-next').addEventListener('click', () => { advance(1); start(); });
  dots.addEventListener('click', event => { const dot = event.target.closest('.dot'); if (dot) { go(Number(dot.dataset.i)); start(); } });
  viewport.addEventListener('scroll', updateDots, { passive: true });
  viewport.addEventListener('keydown', event => { if (event.target === viewport && ['ArrowLeft', 'ArrowRight'].includes(event.key)) { event.preventDefault(); advance(event.key === 'ArrowRight' ? 1 : -1); } });
  viewport.addEventListener('pointerdown', event => {
    if (event.pointerType !== 'mouse' || event.button !== 0) return;
    dragging = { x: event.clientX, scroll: viewport.scrollLeft }; suppressClick = false; stop();
  });
  window.addEventListener('pointermove', event => {
    if (!dragging) return;
    const dx = event.clientX - dragging.x;
    if (Math.abs(dx) > 8) { suppressClick = true; viewport.scrollLeft = dragging.scroll - dx; }
  });
  window.addEventListener('pointerup', () => { dragging = null; start(); });
  window.addEventListener('pointercancel', () => { dragging = null; start(); });
  viewport.addEventListener('click', event => { if (suppressClick) { event.preventDefault(); suppressClick = false; } }, true);
  viewport.addEventListener('dragstart', event => event.preventDefault());
  section.addEventListener('mouseenter', stop); section.addEventListener('mouseleave', start);
  section.addEventListener('focusin', stop); section.addEventListener('focusout', () => setTimeout(start, 0));
  document.addEventListener('visibilitychange', start);
  window.addEventListener('resize', updateDots);
  start();
}

function switchTab(tab) {
  document.querySelectorAll('.pub-tab-btn').forEach(button => {
    const selected = button.dataset.tab === tab;
    button.classList.toggle('active', selected); button.setAttribute('aria-pressed', String(selected));
  });
  const publications = document.getElementById('tab-publications');
  const conferences = document.getElementById('tab-conferences');
  if (publications) publications.style.display = tab === 'publications' ? '' : 'none';
  if (conferences) conferences.style.display = tab === 'conferences' ? '' : 'none';
}
document.addEventListener('click', event => { const button = event.target.closest('.pub-tab-btn'); if (button) switchTab(button.dataset.tab); });

// ── EASTER EGG: Retro Mode (Konami Code: ↑↑↓↓←→←→BA) ────────────────────
// Sequence can be entered via keyboard, or by clicking the ↑↓←→ buttons
// in the carousel header (↑↓ appear decorative; ← → also scroll papers).
(function () {
  const KONAMI = ['ArrowUp','ArrowUp','ArrowDown','ArrowDown',
                  'ArrowLeft','ArrowRight','ArrowLeft','ArrowRight','b','a'];
  let seq = 0;

  function feedKonami(key) {
    if (key === KONAMI[seq]) {
      seq++;
      if (seq === KONAMI.length) {
        seq = 0;
        document.body.classList.contains('retro-mode') ? exitRetro() : enterRetro();
      }
    } else {
      seq = (key === KONAMI[0]) ? 1 : 0;
    }
  }

  // Keyboard input (full sequence still works)
  document.addEventListener('keydown', (e) => feedKonami(e.key));

  // Wire up carousel buttons after DOM is ready so they feed the sequence.
  // ↑ ↓ are purely for the code — they have no other effect.
  // ← → also advance the carousel (normal behaviour) AND feed the sequence.
  document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('carousel-up')
      ?.addEventListener('click', () => feedKonami('ArrowUp'));
    document.getElementById('carousel-down')
      ?.addEventListener('click', () => feedKonami('ArrowDown'));
    // Wrap the existing carousel buttons so their clicks also feed the sequence
    document.getElementById('carousel-prev')
      ?.addEventListener('click', () => feedKonami('ArrowLeft'));
    document.getElementById('carousel-next')
      ?.addEventListener('click', () => feedKonami('ArrowRight'));
  });

  // ── Chiptune generator ───────────────────────────────────────────────────
  function chiptune(notes) {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      let t = ctx.currentTime + 0.05;
      notes.forEach(([freq, dur, type = 'square']) => {
        const osc  = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain); gain.connect(ctx.destination);
        osc.type = type;
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.12, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + dur - 0.01);
        osc.start(t); osc.stop(t + dur);
        t += dur;
      });
      setTimeout(() => ctx.close().catch(() => {}), (t - ctx.currentTime + 0.1) * 1000);
    } catch (e) {}
  }

  const JINGLE_ON  = [[330,0.08],[392,0.08],[523,0.08],[659,0.12],
                       [784,0.08],[1047,0.08],[1319,0.25],[1047,0.12],[1319,0.35]];
  const JINGLE_OFF = [[523,0.1],[392,0.1],[330,0.1],[262,0.3]];

  // ── Boot screen ──────────────────────────────────────────────────────────
  function loadRetroFont() {
    if (!document.getElementById('retro-font')) {
      const l = document.createElement('link');
      l.id   = 'retro-font';
      l.rel  = 'stylesheet';
      l.href = 'https://fonts.googleapis.com/css2?family=Press+Start+2P&display=swap';
      document.head.appendChild(l);
    }
  }

  function enterRetro() {
    loadRetroFont();
    writePreference('retro_mode', '1');
    chiptune(JINGLE_ON);

    const numPubs = Number(document.documentElement.dataset.publicationCount) || (typeof PUBLICATIONS === 'undefined' ? 0 : PUBLICATIONS.length + PREPRINTS.length);

    const boot = document.createElement('div');
    boot.id = 'retro-boot';
    boot.innerHTML = `
      <div class="rb-inner">
        <div class="rb-stars">★ ★ ★ ★ ★ ★ ★ ★ ★ ★ ★</div>
        <div class="rb-title">
          <div class="rb-t1">ARCARO LAB</div>
          <div class="rb-t2">Visual Neuroscience</div>
          <div class="rb-t3">UNIVERSITY OF PENNSYLVANIA</div>
        </div>
        <div class="rb-divider">▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓</div>
        <div class="rb-stats">
          <div><span class="rb-stat-label">PUBLICATIONS</span><span class="rb-dots">............</span><span class="rb-stat-val">${numPubs}</span></div>
          <div><span class="rb-stat-label">SPECIES</span><span class="rb-dots">................</span><span class="rb-stat-val">3</span></div>
          <div><span class="rb-stat-label">BRAIN AREAS</span><span class="rb-dots">.........</span><span class="rb-stat-val">100+</span></div>
          <div><span class="rb-stat-label">LIVES</span><span class="rb-dots">..................</span><span class="rb-stat-val">∞</span></div>
        </div>
        <div class="rb-divider">▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓</div>
        <div class="rb-press">▸ PRESS ANY KEY ◂</div>
        <div class="rb-hint">↑↑↓↓←→←→BA  TO EXIT</div>
      </div>`;
    document.body.appendChild(boot);

    function dismiss() {
      document.removeEventListener('keydown', dismiss);
      boot.removeEventListener('click', dismiss);
      boot.style.opacity = '0';
      setTimeout(() => {
        boot.remove();
        document.body.classList.add('retro-mode');
        swapToEightBit();
        pixelateImages();
      }, 400);
    }

    setTimeout(() => {
      document.addEventListener('keydown', dismiss, { once: true });
      boot.addEventListener('click', dismiss, { once: true });
    }, 900);
  }

  function exitRetro() {
    chiptune(JINGLE_OFF);
    document.body.classList.remove('retro-mode');
    document.documentElement.classList.remove('retro-pending');
    restoreImages();
    restoreEightBit();
    removePreference('retro_mode');
  }

  // ── 8-bit image swap — use hand-made *_8bit variants where they exist ─────
  // For the people photos and the rainbowbrain hero we have pre-made 8-bit
  // versions (filename + "_8bit"). In retro mode we swap the <img> src to the
  // _8bit file; on exit we restore the original. These images are excluded
  // from the CSS pixelation below so the hand-made art shows as-is.
  const EIGHTBIT_BASENAMES = [
    'Arcaro', 'xingyu', 'DianaKing', 'MeyerE', 'Monami', 'Reyansh',
    'Romero_Camila', 'rainbowbrain',
    'human', 'macaque', 'treeshrew'
  ];

  function eightBitVariant(src) {
    if (!src) return null;
    // Split off any query/hash, operate on the path only.
    const m = src.match(/^([^?#]*?)(\.[a-zA-Z0-9]+)([?#].*)?$/);
    if (!m) return null;
    const [, pathNoExt, ext, tail = ''] = m;
    if (/_8bit$/.test(pathNoExt)) return null; // already 8-bit
    const base = pathNoExt.split('/').pop();
    if (!EIGHTBIT_BASENAMES.includes(base)) return null;
    if (base === 'rainbowbrain') return assetUrl('img/people-img/rainbowbrain_8bit.png');
    return pathNoExt + '_8bit' + ext + tail;
  }

  function swapToEightBit() {
    // Regular <img> elements use src.
    document.querySelectorAll('img').forEach(img => {
      if (img.dataset.eightbitSwapped) return;
      const orig = img.getAttribute('src');
      const variant = eightBitVariant(orig);
      if (!variant) return;
      img.dataset.eightbitSwapped = '1';
      img.dataset.eightbitOrigSrc = orig;
      img.dataset.eightbitOrigSrcset = img.getAttribute('srcset') || '';
      img.removeAttribute('srcset');
      img.setAttribute('src', variant);
    });
    // SVG <image> elements use href (and/or legacy xlink:href).
    document.querySelectorAll('image').forEach(el => {
      if (el.dataset.eightbitSwapped) return;
      const attr = el.hasAttribute('href') ? 'href' : 'xlink:href';
      const orig = el.getAttribute('href') || el.getAttribute('xlink:href');
      const variant = eightBitVariant(orig);
      if (!variant) return;
      el.dataset.eightbitSwapped = '1';
      el.dataset.eightbitOrigSrc = orig;
      el.dataset.eightbitAttr = attr;
      el.setAttribute(attr, variant);
    });
  }

  function restoreEightBit() {
    document.querySelectorAll('[data-eightbit-swapped]').forEach(el => {
      if (el.dataset.eightbitOrigSrc != null) {
        const attr = el.dataset.eightbitAttr || 'src';
        el.setAttribute(attr, el.dataset.eightbitOrigSrc);
        if (el.dataset.eightbitOrigSrcset) el.setAttribute('srcset', el.dataset.eightbitOrigSrcset);
      }
      delete el.dataset.eightbitSwapped;
      delete el.dataset.eightbitOrigSrc;
      delete el.dataset.eightbitOrigSrcset;
      delete el.dataset.eightbitAttr;
    });
  }

  // ── Image pixelation — pure CSS transform, no canvas, no CORS ─────────────
  // Technique: shrink <img> to 1/FACTOR of container size so the browser
  // downsamples with nearest-neighbour (image-rendering: pixelated applies
  // to downscaling too), then CSS transform: scale(FACTOR) enlarges the
  // blocky result. Each "game pixel" is FACTOR×FACTOR screen pixels.
  const PIX_FACTOR = 8;

  function pixelateImages() {
    const sel = '.carousel-card-img img, .person-photo img, ' +
                '.research-media-wrap img, .project-media img';
    document.querySelectorAll(sel).forEach(img => {
      if (img.dataset.retroPixelated) return;
      // Hand-made 8-bit versions are swapped in directly; don't CSS-pixelate them.
      if (img.dataset.eightbitSwapped) return;

      const box = img.parentElement;
      const cw  = box.clientWidth;
      const ch  = box.clientHeight;
      if (!cw || !ch) return;

      const pw = Math.max(2, Math.floor(cw / PIX_FACTOR));
      const ph = Math.max(2, Math.floor(ch / PIX_FACTOR));

      // Save original inline style and parent state
      img.dataset.retroPixelated  = '1';
      img.dataset.retroOrigStyle  = img.getAttribute('style') || '';
      box.dataset.retroOrigOver   = box.style.overflow || '';
      box.dataset.retroOrigHeight = box.style.height   || '';
      // Pin the container height BEFORE removing img from flow (position:absolute
      // takes it out of the document flow, collapsing auto-height containers).
      box.style.height   = ch + 'px';
      box.style.overflow = 'hidden';

      // Small size → nearest-neighbour downsample → scale back up
      img.style.cssText = (img.dataset.retroOrigStyle ? img.dataset.retroOrigStyle + ';' : '') +
        `position:absolute!important;top:0!important;left:0!important;` +
        `width:${pw}px!important;height:${ph}px!important;` +
        `max-width:none!important;min-width:0!important;` +
        `object-fit:cover!important;` +
        `transform:scale(${PIX_FACTOR})!important;transform-origin:0 0!important;` +
        `image-rendering:pixelated!important;image-rendering:crisp-edges!important;` +
        `transition:none!important;`;
    });
  }

  function restoreImages() {
    document.querySelectorAll('img[data-retro-pixelated]').forEach(img => {
      img.setAttribute('style', img.dataset.retroOrigStyle || '');
      const box = img.parentElement;
      if (box) {
        box.style.overflow = box.dataset.retroOrigOver   || '';
        box.style.height   = box.dataset.retroOrigHeight || '';
        delete box.dataset.retroOrigOver;
        delete box.dataset.retroOrigHeight;
      }
      delete img.dataset.retroPixelated;
      delete img.dataset.retroOrigStyle;
    });
  }

  // ── Persist retro mode across page navigation ────────────────────────────
  if (readPreference('retro_mode')) {
    loadRetroFont();
    document.addEventListener('DOMContentLoaded', () => {
      document.body.classList.add('retro-mode');
    });
    // Pixelate after images are loaded (no boot screen, no jingle on navigation)
    window.addEventListener('load', () => setTimeout(() => {
      swapToEightBit();
      pixelateImages();
    }, 200));
  }
})();
