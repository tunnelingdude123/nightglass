/* Only used when Nightglass is hosted on a website: keeps the app itself available offline.
   Opened straight from a folder, the files are already on your disk and this does nothing. */
const V = 'nightglass-11', FILES = ['./', 'index.html', 'css/app.css', 'css/fonts.css', 'icon.svg', 'manifest.webmanifest', 'lib/leaflet.css', 'lib/leaflet.js', 'lib/astronomy.browser.min.js', 'lib/satellite.min.js', 'lib/fonts/encode-sans-latin-wdth-normal.woff2', 'lib/fonts/encode-sans-latin-ext-wdth-normal.woff2', 'data/dso.js', 'data/stars.js', 'data/stars-deep.js', 'data/figures.js', 'data/doubles.js', 'icon-192.png', 'icon-512.png',
  ...['util', 'astro', 'skyglow', 'seeing', 'sources', 'forecast', 'targets', 'score', 'progress', 'solar', 'explain', 'search', 'sats', 'events', 'events-soon', 'draw', 'models', 'chart', 'sections', 'view-forecast', 'view-targets', 'sky-gl', 'view-sky', 'view-map', 'view-calendar', 'view-events', 'view-passes', 'view-tools', 'view-log', 'view-sites', 'view-field', 'settings', 'main'].map(f => 'js/' + f + '.js')];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('nightglass-') && n !== V).map(n => caches.delete(n)))).then(() => self.clients.claim())));
// Own files: network first, saved copy if that fails or takes too long, which it does on one bar of signal in a dark field.
// If the page itself had to come from the saved copy, so does the rest of it. Weather and map requests are left alone.
const WAIT = 4000, saved = new Set();
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  const page = e.request.mode === 'navigate', copy = () => caches.match(e.request, { ignoreSearch: true }).then(r => r || (page ? caches.match('index.html') : undefined));
  const net = () => fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); caches.open(V).then(k => k.put(e.request, c)).catch(() => {}); } return r; });
  e.respondWith((async () => {
    if (!page && saved.has(e.clientId)) { const r = await copy(); if (r) return r; }
    const live = net(), slow = new Promise(res => setTimeout(res, WAIT)), first = await Promise.race([live.catch(() => null), slow]); if (first) return first;
    const r = await copy(); if (!r) return live; if (page) saved.add(e.resultingClientId); live.catch(() => {}); return r;
  })());
});
self.addEventListener('notificationclick', e => { e.notification.close(); e.waitUntil(self.clients.matchAll({ type: 'window' }).then(l => l.length ? l[0].focus() : self.clients.openWindow('./'))); });
