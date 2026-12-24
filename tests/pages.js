/* Opens every page in a real browser with made-up weather and checks that things work. Never touches the real services.
   Needs Playwright (npm install --no-save playwright && npx playwright install chromium), then:  node tests/pages.js */
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), { chromium } = require('playwright'), root = path.join(__dirname, '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const GRIB = Buffer.from(require('./grib.json').globe.b64, 'base64'), HOUR = 36e5, EVENING = '2027-01-08T20:00:00-07:00', SITE = { id: 's1', name: 'Test site', lat: 35.2, lon: -111.6, tz: 'America/Phoenix', tzOk: true, elev: 2100, sqm: 21.6 };
const PAGES = ['forecast', 'targets', 'targets/NGC 1976', 'targets/planets', 'targets/plan', 'sky', 'map', 'calendar', 'passes', 'tools', 'tools/exposure', 'tools/eyepieces', 'tools/polar', 'tools/mount', 'tools/trails', 'tools/sky', 'tools/packing', 'log', 'log/seen', 'log/hours', 'sites', 'field'];
let bad = 0, browser, base, hang = false; const ok = (c, m, x) => { if (!c) bad++; console.log((c ? 'ok    ' : 'FAIL  ') + m + (c || x === undefined ? '' : '   got ' + JSON.stringify(x))); };

// ---------- made-up weather ----------
const LEVELS = [1000, 925, 850, 700, 600, 500, 400, 300, 250, 200, 150, 100], HEIGHT = [100, 760, 1450, 3000, 4200, 5600, 7200, 9200, 10400, 11800, 13600, 16200];
function answer(kind, now, cloud) {
  const h0 = Math.floor(now / 864e5) * 24 - 24, t = Array.from({ length: 288 }, (_, i) => (h0 + i) * 3600), H = { time: t }, fill = v => t.map((_, i) => typeof v === 'function' ? v(i) : v);
  if (kind === 'metno') return { properties: { timeseries: t.map((x, i) => ({ time: new Date(x * 1000).toISOString(), data: { instant: { details: { cloud_area_fraction: cloud(i), cloud_area_fraction_low: 5, cloud_area_fraction_medium: 5, cloud_area_fraction_high: cloud(i) } } } })) } };
  if (kind === 'om') for (const m of ['gfs_global', 'ecmwf_ifs', 'icon_seamless']) { const v = { cloud_cover: cloud, cloud_cover_low: 5, cloud_cover_mid: 5, cloud_cover_high: cloud, temperature_2m: 5, dew_point_2m: -8, relative_humidity_2m: 40, wind_speed_10m: 1, wind_gusts_10m: 2, precipitation: 0 }; for (const k in v) H[k + '_' + m] = fill(v[k]); }
  if (kind === 'extra') Object.assign(H, { precipitation_probability: fill(5), visibility: fill(3e4), total_column_integrated_water_vapour: fill(6), weather_code: fill(0), surface_pressure: fill(790) });
  if (kind === 'air') Object.assign(H, { aerosol_optical_depth: fill(0.06), dust: fill(1), pm2_5: fill(2) });
  if (kind === 'upper') for (const m of ['gfs_global', 'ecmwf_ifs025', 'icon_seamless', 'gem_seamless']) LEVELS.forEach((l, k) => { H['temperature_' + l + 'hPa_' + m] = fill(Math.max(-58, 15 - 6.5 * HEIGHT[k] / 1000)); H['wind_speed_' + l + 'hPa_' + m] = fill(3 + k * 3); H['wind_direction_' + l + 'hPa_' + m] = fill(270 - k * 3); H['geopotential_height_' + l + 'hPa_' + m] = fill(HEIGHT[k]); });
  return { elevation: SITE.elev, hourly: H };
}
const kindOf = u => u.hostname === 'api.met.no' ? 'metno' : u.hostname.startsWith('air-quality') ? 'air' : u.hostname !== 'api.open-meteo.com' || u.search.includes('%2C-') ? null : u.search.includes('hPa') ? 'upper' : u.search.includes('cloud_cover') ? 'om' : u.search.includes('precipitation_probability') ? 'extra' : null;
async function open(o = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'en-US', serviceWorkers: 'block', ...o.ctx }), errors = [], w = { missing: o.missing || [], cloud: o.cloud || (() => 5) };
  if (!o.fresh) await ctx.addInitScript(x => { if (localStorage.getItem('ng:sites')) return; for (const k in x) localStorage.setItem('ng:' + k, JSON.stringify(x[k])); }, { sites: [SITE], siteId: 's1', ...o.store });
  const p = await ctx.newPage(); p.on('pageerror', e => errors.push(e.stack.split('\n').slice(0, 2).join(' '))); p.on('console', m => { if (m.type() === 'error' && !/Failed to load|ERR_/.test(m.text())) errors.push(m.text()); });
  // the map's model files: every hour of every run is the same small worldwide cloud field
  await ctx.route(u => u.hostname.endsWith('.amazonaws.com'), r => { const u = r.request().url(), cors = { 'access-control-allow-origin': '*' }; if (w.missing.includes('noaa')) return r.abort(); w.files = (w.files || 0) + 1; if (w.late && u.includes(w.late)) return r.fulfill({ status: 404, headers: cors, body: '' }); const f = +/f(\d+)/.exec(u.split('/').pop().replace('sfcf', 'f').replace(/^.*0p25/, ''))[1], when = f ? f + ' hour fcst' : 'anl'; if (u.endsWith('.idx')) return r.fulfill({ headers: cors, body: ['TCDC:entire atmosphere', 'TCDC:surface', 'UGRD:250 mb', 'VGRD:250 mb', 'TMP:2 m above ground', 'DPT:2 m above ground', 'GUST:surface'].map((l, i) => (i + 1) + ':' + i * GRIB.length + ':d=1:' + l + ':' + when + ':').join('\n') + '\n' }); r.fulfill({ status: 206, headers: cors, body: GRIB }); });
  // and its fallback, a list of points
  await ctx.route(u => u.hostname === 'api.open-meteo.com' && /latitude=[^&]*,/.test(decodeURIComponent(u.search)), async r => { const q = new URL(r.request().url()).searchParams, n = q.get('latitude').split(',').length, cors = { 'access-control-allow-origin': '*' }; w.points = (w.points || 0) + n; if (w.busy) return r.fulfill({ status: 429, headers: cors, json: { reason: 'Minutely API request limit exceeded. Please try again in one minute.' } }); const a = Date.parse(q.get('start_hour') + 'Z') / 1000, z = Date.parse(q.get('end_hour') + 'Z') / 1000, time = []; for (let t = a; t <= z; t += 3600) time.push(t); const hourly = { time }; for (const v of q.get('hourly').split(',')) for (const m of (q.get('models') || '').split(',')) hourly[v + '_' + m] = time.map(() => 40); r.fulfill({ headers: cors, json: Array(n).fill({ elevation: 100, hourly }) }); });
  await ctx.route(u => u.hostname !== 'localhost' && !u.hostname.endsWith('.amazonaws.com') && !(u.hostname === 'api.open-meteo.com' && /latitude=[^&]*,/.test(decodeURIComponent(u.search))), async r => { const kind = kindOf(new URL(r.request().url())); if (!kind || w.missing.includes(kind)) return r.abort(); r.fulfill({ json: answer(kind, await p.evaluate(() => Date.now()), w.cloud), headers: { 'access-control-allow-origin': '*' } }); });
  const settle = async (ms = 1500) => { await p.waitForTimeout(250); await p.clock.runFor(ms); await p.waitForTimeout(150); };
  await p.clock.install({ time: new Date(o.now || EVENING) }); await p.goto(base + (o.hash || '')); await settle(2500); await settle();
  return { p, ctx, w, errors, settle, go: async v => { await p.evaluate(x => { location.hash = x; }, v); await settle(700); }, text: s => p.evaluate(q => document.querySelector(q).innerText, s || '.view:not([hidden])'), run: (f, a) => p.evaluate(f, a), close: () => ctx.close() };
}
const junk = s => (s.match(/.{0,30}(NaN|undefined|\bnull\b|Infinity|\[object).{0,30}/) || [])[0];

// ---------- the checks ----------
const checks = [
  ...[['desktop', {}], ['phone', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }]].map(([name, ctx]) => async () => {
    const x = await open({ ctx }), odd = [], wide = []; for (const v of PAGES) { await x.go(v); const t = await x.text(); if (junk(t) || t.length < 20) odd.push(v + ': ' + (junk(t) || 'empty')); if (await x.run(() => document.documentElement.scrollWidth > innerWidth)) wide.push(v); }
    ok(!x.errors.length, name + ': every page opens without an error', x.errors); ok(!odd.length, name + ': and has sensible text', odd); ok(!wide.length, name + ': and fits the width', wide); await x.close();
  }),
  ...['upper', 'extra', 'air', 'metno', 'om'].map(miss => async () => {
    const x = await open({ missing: [miss] }), odd = []; for (const v of ['forecast', 'targets/NGC 1976', 'tools/packing', 'field', 'log', 'sites']) { await x.go(v); const j = junk(await x.text()); if (j) odd.push(v + ': ' + j); } ok(!odd.length && !x.errors.length, 'works with the "' + miss + '" feed missing', odd.concat(x.errors));
    if (miss === 'om') { await x.go('forecast'); ok(/MET Norway/.test(await x.text('#notice')) && await x.run(() => NG.fc.nights.length > 5), 'falls back to other sources when the main service is down'); } await x.close();
  }),
  async () => { const x = await open({ missing: ['om', 'metno'] }); ok(/not available/.test(await x.text()), 'says so when there is no forecast at all'); await x.go('targets'); ok(/M 4/.test(await x.text()) && !x.errors.length, 'and targets still work', x.errors); await x.close(); },
  async () => { // left open overnight
    const x = await open(); await x.p.clock.fastForward(20 * HOUR); await x.settle(61e3); await x.settle(); const r = await x.run(() => [NG.night, NG.astro.tonight(NG.site), NG.fc.nights[0].key, document.querySelector('#nights').innerText]);
    ok(r[0] === '2027-01-09' && r[1] === r[0] && r[2] === r[0] && /^Tonight/.test(r[3]), 'an app left open moves on to the next night', r); ok(/Tonight, Saturday/.test(await x.text()) && !x.errors.length, 'and so does the headline', x.errors);
    await x.go('log'); ok(/Log last night/.test(await x.text()), 'offers to log the night before'); await x.p.click('text=Log last night'); await x.p.selectOption('#dlg select', 'Clear'); await x.p.click('text=Save entry'); await x.settle(300); const e = await x.run(() => NG.util.store.get('log', [])[0]);
    ok(e.key === '2027-01-08' && e.a.cloud === 5 && Object.keys(e.a.src).length === 4, 'and keeps what the forecast had said', e); ok(!/Log last night/.test(await x.text()), 'once'); await x.close();
  },
  async () => { // a night picked ahead is left alone when the day turns
    const x = await open(); await x.run(() => NG.setNight('2027-01-12')); await x.settle(1500); await x.p.waitForTimeout(700); await x.p.clock.fastForward(20 * HOUR); await x.settle(61e3); ok(await x.run(() => NG.night) === '2027-01-12', 'a night you picked stays picked'); await x.close();
  },
  async () => { const x = await open({ hash: '#field' }); await x.p.click('.flist .btn >> nth=0'); await x.settle(300); ok(!x.errors.length && /left, until/.test(await x.text()), 'Start works before the targets page has been opened', x.errors); await x.close(); },
  async () => { // planner
    const x = await open({ cloud: i => i % 24 === 7 || i % 24 === 8 ? 100 : 5 }), r = await x.run(() => {
      const T = NG.targets, V = NG.views.targets, id = n => T.exact(n), key = NG.site.id + '|' + NG.night, from = NG.fc.nights[0].windows[0].from; NG.go('targets'); V.targets; V.add(id('M 42'), from + 36e5, from + 72e5); for (const n of ['M 45', 'M 31', 'M 81', 'M 44']) V.add(id(n)); return { p: NG.util.store.get('plans')[key], w: NG.fc.nights[0].windows, lock: from + 36e5 };
    }), t = r.p.filter(i => i.from).sort((a, b) => a.from - b.from); ok(r.w.length === 2 && t.length >= 4 && t.every((i, k) => i.to - i.from >= 6e5 && (!k || t[k - 1].to <= i.from)), 'planned targets never overlap', t.map(i => [i.id, new Date(i.from).toISOString(), new Date(i.to).toISOString()]));
    ok(t.find(i => i.lock).from === r.lock && t.every(i => i.lock || r.w.some(w => i.from >= w.from && i.to <= w.to)), 'times you set are kept, and the rest stay in clear spells'); await x.close();
  },
  async () => { // best night for a target: clear from the third night on
    const x = await open({ cloud: i => i < 80 ? 90 : 5, hash: '#targets/NGC 1976' }), t = await x.text('.detail'); ok(/Best night for it\s+(Sunday|Monday), January 1[01], about \d/.test(t), 'names the best night for a target', t.slice(0, 300)); await x.p.click('.tens button >> nth=4'); await x.settle(400); ok(await x.run(() => NG.night) === '2027-01-12' && !x.errors.length, 'and goes to the night you tap', x.errors); await x.close();
  },
  ...[['desktop', {}], ['phone', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }]].map(([name, ctx]) => async () => { // forecast cloud map
    const x = await open({ ctx, store: { maplayer: 'cloud' }, hash: '#map' }), sheet = () => x.run(() => { const c = document.querySelector('canvas.leaflet-image-layer'); if (!c) return null; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, s = new Set(); let empty = 0; for (let i = 0; i < d.length; i += 4) { if (!d[i + 3]) empty++; s.add(d[i]); } const b = c.getBoundingClientRect(), m = document.getElementById('wxmap').getBoundingClientRect(); return { empty, shades: s.size, covers: b.left <= m.left && b.right >= m.right && b.top <= m.top && b.bottom >= m.bottom }; });
    await x.settle(); let s = await sheet(); ok(s && !s.empty && s.shades > 20 && s.covers, name + ': the cloud map shows real detail over the whole view', s); ok(/^HRRR, 3 km/.test(await x.text('#wxmap + p')), name + ': from the sharpest model', await x.text('#wxmap + p'));
    for (let i = 0; i < 2; i++) { await x.p.click('.leaflet-control-zoom-out'); await x.settle(900); } s = await sheet(); ok(s && !s.empty && s.covers, name + ': and still does after zooming out', s);
    const t = () => x.text('.mapbar .time'), was = await t(); await x.p.click('.mapbar >> text=Play'); await x.settle(1500); await x.settle(1500); ok(await t() !== was && !x.errors.length, name + ': Play moves through the night', [was, x.errors]);
    await x.run(() => NG.setNight('2027-01-13')); await x.settle(); ok(/^National Blend/.test(await x.text('#wxmap + p')), name + ': later nights use the blend', await x.text('#wxmap + p')); ok(!x.w.points, name + ': without using the limited service', x.w.points); await x.close();
  }),
  async () => { const x = await open({ store: { maplayer: 'cloud', sites: [{ ...SITE, lat: 51.5, lon: -0.1, tz: 'Europe/London' }] }, hash: '#map', now: '2027-01-08T20:00:00Z' }); await x.settle(); ok(/^GFS/.test(await x.text('#wxmap + p')), 'outside the US the map uses GFS', await x.text('#wxmap + p')); for (const l of ['jet', 'dew', 'wind', 'temp']) { await x.p.selectOption('[aria-label="Map layer"]', l); await x.settle(); ok(/^GFS/.test(await x.text('#wxmap + p')) && !x.errors.length, 'and for the ' + l + ' layer', [await x.text('#wxmap + p'), x.errors]); } await x.close(); },
  async () => { // model files unreachable
    const x = await open({ missing: ['noaa'], store: { maplayer: 'cloud' }, hash: '#map' }); await x.settle(); ok(/coarse one/.test(await x.text('#wxmap + p')) && x.w.points <= 150, 'the cloud map falls back to a coarse one', [await x.text('#wxmap + p'), x.w.points]); const c = await x.run(() => { const b = document.querySelector('img.leaflet-image-layer').getBoundingClientRect(), m = document.getElementById('wxmap').getBoundingClientRect(); return b.left <= m.left && b.right >= m.right && b.top <= m.top && b.bottom >= m.bottom; }); ok(c, 'which also covers the whole view');
    x.w.busy = true; await x.run(() => NG.setNight('2027-01-10')); await x.settle(); ok(/Trying again in a minute/.test(await x.text('#wxmap + p')), 'says so when it has to wait', await x.text('#wxmap + p')); x.w.busy = false; await x.settle(62e3); await x.settle(); ok(/coarse one/.test(await x.text('#wxmap + p')) && !x.errors.length, 'and then loads by itself', x.errors); await x.close();
  },
  async () => { const x = await open({ now: '2027-01-09T04:30:00-07:00', hash: '#targets' }); ok(await x.run(() => { const T = NG.targets, c = T.context(NG.site, NG.night, NG.fc), s = T.rank(c, {}, null); return s.length > 50 && s.every(r => r.best >= Date.now()); }), 'late at night, only what is still up is ranked'); await x.close(); },
  async () => { // editing a site
    const x = await open(), edit = async save => { await x.run(() => NG.openSites()); await x.p.click('.siterow >> text=Edit'); await x.p.fill('#dlg input[type=number] >> nth=0', '40'); await x.p.press('#dlg input[type=number] >> nth=0', 'Tab'); await x.p.click(save ? '#dlg >> text="Save"' : '#dlg >> text="Close"'); await x.settle(300); return x.run(() => NG.site.lat); };
    ok(await edit(false) === 35.2, 'closing the site editor without Save changes nothing'); ok(await edit(true) === 40, 'Save does'); ok(!x.errors.length, 'without errors', x.errors); await x.close();
  },
  async () => { const x = await open(), d = () => x.run(async () => (await NG.events.year(NG.site, 2027)).find(e => e.title === 'Full Moon').detail), a = await d(); await x.run(() => { NG.settings.clock = NG.settings.clock === '24' ? '12' : '24'; NG.saveSettings(); }); ok(a !== await d(), 'calendar times follow the clock setting', a); await x.close(); },
  async () => { const x = await open({ store: { log: Array.from({ length: 6 }, (_, i) => ({ id: 'l' + i, key: '2027-01-0' + (i + 1), site: 'Test site', siteId: 's1', what: 'M 42', a: null, notes: '' })) }, hash: '#log' }); ok(/not backed them up/.test(await x.text()), 'reminds you to back up a log worth keeping'); await x.p.click('.notice >> text=Save a backup >> visible=true'); await x.settle(200); ok(!/not backed them up/.test(await x.text()), 'until you do'); await x.close(); },
  async () => { // alerts, from a tab in the background
    const x = await open({ missing: ['om', 'metno'], store: { settings: { notify: true } } }); await x.run(() => { window.sent = []; window.Notification = class { constructor(t, o) { sent.push([t, o.body]); } static get permission() { return 'granted'; } }; Object.defineProperty(document, 'hidden', { get: () => true }); });
    x.w.missing = []; await x.p.clock.fastForward(HOUR); await x.settle(61e3); await x.settle(); const s = await x.run(() => sent); ok(s.length === 1 && s[0][0] === 'Test site' && !junk(s[0][1]) && !x.errors.length, 'alerts arrive once, even in a background tab', [s, x.errors]); await x.close();
  },
  async () => { const x = await open({ fresh: true }); await x.p.fill('#v-start input', '35.2, -111.6'); await x.settle(400); await x.p.click('.results button'); await x.p.click('.ways button >> nth=0'); await x.settle(); ok(/Tonight/.test(await x.text('#v-forecast')) && !x.errors.length, 'first run ends on a forecast', x.errors); await x.close(); }
];
async function weakSignal() { // the saved copy opens when the connection hangs. Real clock, real service worker
  const ctx = await browser.newContext(), p = await ctx.newPage(); await ctx.route(u => u.hostname !== 'localhost', r => r.abort()); await p.goto(base); await p.evaluate(() => navigator.serviceWorker.ready); await p.waitForFunction(() => navigator.serviceWorker.controller); hang = true;
  const t = Date.now(); try { await p.goto(base, { waitUntil: 'domcontentloaded', timeout: 15000 }); await p.waitForSelector('#v-start h1', { timeout: 5000 }); ok(Date.now() - t < 9000, 'opens from the saved copy when the signal is too weak', Date.now() - t); } catch (e) { ok(false, 'opens from the saved copy when the signal is too weak', e.message.split('\n')[0]); } hang = false; await ctx.close();
}
(async () => {
  const srv = http.createServer((q, r) => { if (hang) return; let f = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith(path.sep)) f += 'index.html'; fs.readFile(f, (e, b) => { r.writeHead(e ? 404 : 200, { 'content-type': MIME[path.extname(f)] || 'text/plain' }); r.end(b || ''); }); }); await new Promise(r => srv.listen(0, r)); base = 'http://localhost:' + srv.address().port + '/index.html'; browser = await chromium.launch();
  const todo = checks.slice(), work = async () => { while (todo.length) { const f = todo.shift(); try { await f(); } catch (e) { ok(false, 'a check stopped', e.message.split('\n').slice(0, 3).join(' ') + ' in ' + String(f).slice(0, 90)); } } }; await Promise.all([work(), work(), work()]); await weakSignal();
  await browser.close(); srv.closeAllConnections(); srv.close(); console.log(bad ? '\n' + bad + ' failed' : '\nAll good'); process.exitCode = bad ? 1 : 0;
})();
