/* Only used when Nightglass is hosted on a website: keeps the app itself available offline.
   Opened straight from a folder, the files are already on your disk and this does nothing. */
const V = 'nightglass-3', FILES = ['./', 'index.html', 'css/app.css', 'css/fonts.css', 'icon.svg', 'manifest.webmanifest', 'lib/leaflet.css', 'lib/leaflet.js', 'lib/astronomy.browser.min.js', 'lib/satellite.min.js', 'lib/fonts/encode-sans-latin-wdth-normal.woff2', 'lib/fonts/encode-sans-latin-ext-wdth-normal.woff2', 'data/dso.js', 'data/stars.js',
  ...['util', 'astro', 'skyglow', 'seeing', 'sources', 'forecast', 'targets', 'sats', 'events', 'draw', 'chart', 'view-forecast', 'view-targets', 'view-sky', 'view-map', 'view-calendar', 'view-passes', 'view-tools', 'view-log', 'view-sites', 'settings', 'main'].map(f => 'js/' + f + '.js')];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n !== V).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => { // own files: network first, saved copy if that fails. Weather and map requests are left alone.
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); caches.open(V).then(k => k.put(e.request, c)); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('index.html'))));
});
