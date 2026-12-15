/* Small, synchronous bootstrap: preferences must never prevent rendering. */
'use strict';
function readPreference(key, kind = 'local') {
  try { return window[kind + 'Storage'].getItem(key); } catch { return null; }
}
function writePreference(key, value, kind = 'local') {
  try { window[kind + 'Storage'].setItem(key, value); } catch { /* Private/blocked storage. */ }
}
function removePreference(key) {
  try { window.localStorage.removeItem(key); } catch { /* Private/blocked storage. */ }
}
function preferredTheme() {
  const saved = readPreference('arcarolab-theme');
  return saved === 'dark' || saved === 'light' ? saved
    : (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
}
function assetUrl(value) {
  const version = document.querySelector('meta[name="site-version"]')?.content;
  if (!value || !version || version === 'development' || !/^(img|pdf)\//.test(value)) return value;
  const url = new URL(value, document.baseURI);
  url.searchParams.set('v', version);
  return url.pathname + url.search + url.hash;
}
document.documentElement.classList.add('js-enabled');
document.documentElement.setAttribute('data-theme', preferredTheme());
if (readPreference('retro_mode')) {
  document.documentElement.classList.add('retro-pending');
  const font = document.createElement('link');
  font.id = 'retro-font';
  font.rel = 'stylesheet';
  font.href = 'https://fonts.googleapis.com/css2?family=Press+Start+2P&display=swap';
  document.head.appendChild(font);
}
