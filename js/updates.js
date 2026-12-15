/* Check the deployment manifest without caching it or interrupting forms. */
'use strict';
(() => {
  const current = document.querySelector('meta[name="site-version"]')?.content;
  if (!current || current === 'development' || !/^https?:$/.test(location.protocol)) return;
  let pending = false;
  let lastCheck = -Infinity;
  async function checkForUpdate() {
    if (pending || document.hidden || Date.now() - lastCheck < 60000) return;
    pending = true;
    lastCheck = Date.now();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
      const url = new URL('version.json', document.baseURI);
      url.searchParams.set('_check', Date.now() + '-' + Math.random().toString(36).slice(2));
      const response = await fetch(url, { cache: 'no-store', signal: controller.signal });
      if (!response.ok) return;
      const release = await response.json();
      if (!/^[a-f0-9]{16}$/.test(release.version) || release.version === current) return;
      if (document.getElementById('site-update-notice')) return;
      const notice = document.createElement('div');
      notice.id = 'site-update-notice';
      const shadow = notice.attachShadow({ mode: 'open' });
      shadow.innerHTML = `<style>
        aside { position:fixed; bottom:16px; left:16px; right:16px; z-index:100000;
          box-sizing:border-box; max-width:620px; margin:auto; padding:16px;
          background:#fff; color:#101820; border:1px solid #67717c; border-radius:8px;
          box-shadow:0 4px 24px #0003; font:16px/1.5 system-ui,sans-serif;
          display:flex; align-items:center; justify-content:space-between; gap:16px; }
        button { background:#9d1230; color:white; border:0; padding:10px 16px;
          border-radius:4px; cursor:pointer; font:inherit; flex-shrink:0; }
        button:focus-visible { outline:3px solid #2563eb; outline-offset:3px; }
      </style><aside role="status"><span>An updated website is available.</span>
        <button type="button">Update now</button></aside>`;
      shadow.querySelector('button').addEventListener('click', () => {
        const fresh = new URL(location.href);
        fresh.searchParams.set('site-version', release.version);
        location.replace(fresh.href);
      });
      document.body.appendChild(notice);
    } catch { /* Offline, timeouts and invalid manifests leave the page usable. */ }
    finally { clearTimeout(timeout); pending = false; }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', checkForUpdate);
  else checkForUpdate();
  window.addEventListener('pageshow', checkForUpdate);
  window.addEventListener('focus', checkForUpdate);
  window.addEventListener('online', checkForUpdate);
  document.addEventListener('visibilitychange', checkForUpdate);
  setInterval(checkForUpdate, 5 * 60 * 1000);
})();
