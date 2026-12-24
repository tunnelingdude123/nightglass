/* Start-up, navigation, the chosen site and night, and refreshing. */
(function (NG) {
  'use strict';
  const U = NG.util, S = NG.sources, A = NG.astro, h = U.h, $ = U.$, V = NG.views;
  const us = /-(US|LR|MM)$/i.test(navigator.language || ''), uk = /-GB$/i.test(navigator.language || '');
  const DEF = { theme: 'dusk', red: false, temp: us ? 'F' : 'C', wind: us || uk ? 'mph' : 'kmh', dist: us || uk ? 'mi' : 'km', clock: us || /-(AU|CA|IN|NZ|PH)$/i.test(navigator.language || '') ? '12' : '24', darkAt: -18, maxCloud: 25, maxGust: 9, minHours: 2, minAlt: 25, skipMoon: false, nightsOnly: true, open: { src: true }, weights: {}, notify: false };
  NG.settings = Object.assign({}, DEF, U.store.get('settings', {})); NG.DEFAULTS = DEF;
  NG.saveSettings = quiet => { U.store.set('settings', NG.settings); if (!quiet) NG.emit('settings'); };
  NG.sites = U.store.get('sites', []); NG.site = NG.sites.find(s => s.id === U.store.get('siteId')) || NG.sites[0] || null; NG.night = null; NG.fc = null;
  NG.saveSites = () => U.store.set('sites', NG.sites);
  NG.nightX = key => NG.fc && NG.fc.nights.find(x => x.key === (key || NG.night)) || null;

  // ---------- navigation ----------
  const NAV = [['forecast', 'Forecast'], ['targets', 'Targets'], ['sky', 'Sky'], ['map', 'Map'], ['calendar', 'Calendar'], ['passes', 'Passes'], ['tools', 'Tools'], ['log', 'Log']];
  NAV.forEach(([id, l]) => $('#nav').append(h('a', { href: '#' + id, 'data-v': id }, l)));
  NG.go = (v, arg) => { const t = '#' + v + (arg ? '/' + encodeURIComponent(arg) : ''); if (location.hash === t) route(); else location.hash = t; };
  let current = null; const ready = {};
  function route() {
    let [v, arg] = location.hash.slice(1).split('/'); arg = arg && decodeURIComponent(arg); const m = location.hash.match(/^#at=(-?[\d.]+),(-?[\d.]+)(?:,(.*))?$/);
    if (m) { history.replaceState(null, '', '#forecast'); NG.useSite({ lat: +m[1], lon: +m[2], name: m[3] ? decodeURIComponent(m[3]) : 'Shared site' }, true); return; }
    if (!V[v]) v = 'forecast'; if (!NG.site) v = 'start';
    U.$$('.view').forEach(e => { e.hidden = e.id !== 'v-' + v; }); U.$$('#nav a').forEach(a => a.dataset.v === v ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')); const na = $('#nav [aria-current]'), nb = $('#nav'); if (na && nb.scrollWidth > nb.clientWidth) nb.scrollTo({ left: na.offsetLeft - nb.clientWidth / 2 + na.offsetWidth / 2 });
    const el = $('#v-' + v), changed = current !== v; if (changed && current && V[current].leave) V[current].leave(); current = v; $('#nights').hidden = v === 'start' || v === 'sites'; $('#nav').hidden = v === 'start'; $('.foot').hidden = v === 'start';
    if (!ready[v]) { ready[v] = true; if (V[v].init) V[v].init(el); } document.title = (V[v].title || 'Nightglass') + (NG.site && v !== 'start' ? ', ' + NG.site.name : '') + ' | Nightglass'; V[v].update(changed ? 'show' : 'arg', arg); if (changed) window.scrollTo(0, 0);
  }
  const tell = (why, arg) => { if (current && V[current]) V[current].update(why, arg); };

  // ---------- site ----------
  NG.useSite = function (s, save) {
    if (s.tz) s.tzOk = true; s = Object.assign({ id: 's' + Date.now().toString(36), tz: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' }, s); s.lat = U.round(U.clamp(s.lat, -90, 90), 5); s.lon = U.round(U.mod(s.lon + 180, 360) - 180, 5); if (!U.validTz(s.tz)) s.tz = 'UTC';
    const old = NG.sites.find(x => Math.abs(x.lat - s.lat) < 0.004 && Math.abs(x.lon - s.lon) < 0.004); if (old) s = old; else if (save) { NG.sites.push(s); NG.saveSites(); }
    NG.site = s; U.store.set('siteId', s.id); NG.fc = null; NG.raw = {}; NG.loadErr = null; passes = null; NG.night = A.tonight(s); if (V.forecast.chart) V.forecast.chart.placed = false; V.forecast.obs(null); header(); strip(); if (current) { if (current === 'start') { history.replaceState(null, '', '#forecast'); current = null; } route(); tell('site'); } load();
  };
  NG.editSite = s => { NG.saveSites(); if (s === NG.site) { header(); rebuild(); } };
  async function fillSite(s) { // time zone, elevation and light pollution are looked up once, then kept
    let ch = false; if (!s.tzOk || !U.ok(s.elev)) try { const p = await S.place(s.lat, s.lon); if (!s.tzOk && U.validTz(p.tz)) { if (p.tz !== s.tz) { s.tz = p.tz; if (s === NG.site) NG.night = A.tonight(s); } s.tzOk = true; } if (!U.ok(s.elev)) s.elev = Math.round(p.elev); ch = true; } catch (e) { /* try again next time */ }
    if (!s.sqm && !s.sqmNone) try { const v = await S.sqm(s.lat, s.lon); if (v) { s.sqm = v; s.sqmFrom = 'atlas'; } else s.sqmNone = true; ch = true; } catch (e) { /* try again next time */ }
    if (ch) { NG.saveSites(); if (s === NG.site) { header(); strip(); rebuild(); if (!NG.fc) tell('site'); } }
  }
  function header() { const s = NG.site; $('#siteName').textContent = s ? s.name : 'Choose a site'; $('#siteSky').textContent = s && s.sqm ? 'Bortle ' + NG.glow.bortle(s.sqm) : ''; }

  // ---------- loading ----------
  let token = 0; const rebuild = U.debounce(() => { if (NG.raw && NG.raw.om) { NG.fc = NG.forecast.build(NG.site, NG.raw); strip(); tell('forecast'); foot(); NG.emit('forecast'); } }, 60); NG.rebuild = rebuild;
  async function load(force) {
    const s = NG.site, k = ++token; if (!s) return; $('#updated').textContent = 'Updating'; fillSite(s); NG.loadErr = null;
    S.nowObs(s).then(o => { if (k === token) V.forecast.obs(o); }).catch(() => {});
    const raw = await NG.forecast.load(s, force, (r) => { if (k === token) { NG.raw = r; rebuild(); } }); if (k !== token) return;
    if (!raw.om) { NG.loadErr = navigator.onLine === false ? 'You are offline and there is no saved forecast for this site. Targets, the sky chart, the calendar and the tools still work.' : 'The weather service did not answer (' + raw.omErr + '). Targets, the sky chart and the calendar still work.'; tell('forecast'); foot(); } NG.lastLoad = Date.now(); alerts();
  }
  NG.refresh = () => load(true);
  function foot() {
    const st = S.status.om || {}, e = $('#updated'), used = NG.fc ? NG.fc.used : 0; e.replaceChildren(NG.fc ? used + ' cloud sources, updated ' + U.ago(st.at || Date.now()) + (st.stale ? ' (saved copy, could not refresh)' : '') + '. ' : 'No forecast loaded. ', h('button', { class: 'link', onclick: () => load(true) }, 'Refresh'));
    const n = $('#notice'); n.hidden = !st.stale; if (st.stale) n.replaceChildren('Showing the forecast saved ' + U.ago(st.at) + '. The weather service is not answering.', h('button', { class: 'btn', onclick: () => load(true) }, 'Try again'));
  }
  setInterval(() => { if (document.hidden || !NG.site) return; foot(); if (V.forecast.chart && NG.fc && current === 'forecast') V.forecast.chart.placeNow(); if (Date.now() - (NG.lastLoad || 0) > 45 * 60e3) load(); }, 60e3);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && NG.site && Date.now() - (NG.lastLoad || 0) > 45 * 60e3) load(); });
  window.addEventListener('online', () => load());

  let passes = null; NG.getPasses = () => { if (passes) return passes; const p = NG.sats.all(NG.site, 9); passes = p; p.catch(() => { if (passes === p) passes = null; }); return p; };

  // ---------- nights ----------
  NG.setNight = function (key, from) { if (!key || key === NG.night) return; NG.night = key; strip(true); tell(from === 'chart' ? 'night-chart' : 'night'); };
  function strip(light) {
    const box = $('#nights'), s = NG.site; if (!s) return; const first = A.tonight(s), f = NG.fc, idx = Math.round((Date.parse(NG.night) - Date.parse(first)) / 86400e3);
    if (idx < 0 || idx > 9) { box.className = 'nights far'; box.replaceChildren(h('b', null, 'Planning for ' + U.keyLabel(NG.night, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })), h('span', { class: 'dim' }, 'Too far off for weather. Sun, Moon and targets are exact.'), h('button', { class: 'btn', onclick: () => NG.setNight(first) }, 'Back to tonight')); return; }
    if (light && box.className === 'nights' && box.children.length === 10) { [...box.children].forEach((b, i) => { b.setAttribute('aria-selected', String(i === idx)); b.tabIndex = i === idx ? 0 : -1; }); keepInView(box.children[idx]); return; }
    box.className = 'nights'; const out = [];
    for (let i = 0; i < 10; i++) {
      const key = U.keyAdd(first, i), x = f && f.nights.find(n => n.key === key), n = A.night(s, key), cv = h('canvas'), go = x && x.level, w = x && x.best;
      const b = h('button', { class: 'night', role: 'tab', 'aria-selected': String(key === NG.night), tabindex: key === NG.night ? 0 : -1, title: x ? NG.forecast.verdict(f, x).head : '', onclick: () => NG.setNight(key) }, h('b', null, i === 0 ? 'Tonight' : U.keyLabel(key, { weekday: 'short' }) + ' ' + +key.slice(8)), NG.draw.moonEl(n.phase, 14, s.lat < 0), cv, h('span', { class: 'lv ' + (go || '') }, !x ? '–' : go === 'light' ? 'No darkness' : x.over ? 'Over' : go === 'no' && !w ? { wind: 'Windy', rain: 'Rain', moon: 'Moonlit' }[x.why] || 'Cloudy' : w ? (x.total < 0.75 ? 'Brief gap' : Math.round(x.total * 2) / 2 + ' h clear') : 'Patchy')); out.push(b); b._p = [cv, x];
    }
    box.replaceChildren(...out); requestAnimationFrame(() => out.forEach(b => { const w = Math.max(60, b.clientWidth - 20); NG.draw.nightStrip(b._p[0], f, b._p[1], w, 9); b._p[0].style.width = '100%'; })); keepInView(out[idx]);
  }
  const keepInView = b => { const p = b && b.parentElement; if (p && p.scrollWidth > p.clientWidth) { const l = b.offsetLeft - p.offsetLeft; if (l < p.scrollLeft || l + b.offsetWidth > p.scrollLeft + p.clientWidth) p.scrollTo({ left: l - 40, behavior: 'smooth' }); } };
  $('#nights').addEventListener('keydown', e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); shift(d); const s = U.$('#nights [aria-selected=true]'); if (s) s.focus(); } });
  const shift = d => { const first = A.tonight(NG.site), k = U.keyAdd(NG.night, d); if (k >= first) NG.setNight(k); };
  window.addEventListener('resize', U.debounce(() => { NG.draw.flush(); strip(); if (current && V[current].resize) V[current].resize(); }, 160));

  // ---------- look ----------
  NG.applyLook = function () { const r = document.documentElement; r.dataset.theme = NG.settings.theme; if (NG.settings.red) r.dataset.red = '1'; else delete r.dataset.red; $('#redBtn').setAttribute('aria-pressed', String(!!NG.settings.red)); $('#redlight').style.background = 'rgb(' + Math.round(255 * (NG.settings.redLevel || 1)) + ',0,0)'; $('meta[name=theme-color]').content = NG.settings.red ? '#000000' : NG.settings.theme === 'day' ? '#F2F5F7' : '#17212C'; NG.draw.flush(); };
  NG.toggleRed = () => { NG.settings.red = !NG.settings.red; if (NG.settings.red) { NG.settings.dayTheme = NG.settings.theme; NG.settings.theme = 'dusk'; } else if (NG.settings.dayTheme) { NG.settings.theme = NG.settings.dayTheme; delete NG.settings.dayTheme; } NG.saveSettings(true); NG.applyLook(); strip(); if (current && V[current].repaint) V[current].repaint(); else tell('settings'); };
  $('#redBtn').onclick = NG.toggleRed; $('#setBtn').onclick = () => NG.openSettings(); $('#siteBtn').onclick = () => NG.openSites(); $('#aboutBtn').onclick = () => NG.openAbout();
  NG.on('settings', () => { NG.applyLook(); if (NG.raw && NG.raw.om) NG.fc = NG.forecast.build(NG.site, NG.raw); strip(); foot(); if (current && V[current].repaint) V[current].repaint(); else tell('settings'); });

  // ---------- dialogs ----------
  NG.dialog = function (title, body, onclose) { const d = $('#dlg'); d.replaceChildren(h('div', { class: 'dlg-h' }, h('h2', null, title), h('button', { class: 'btn', onclick: () => d.close() }, 'Close')), h('div', { class: 'dlg-b' }, body), h('div', { class: 'redin' })); d.onclose = () => { if (onclose) onclose(); }; d.onclick = e => { if (e.target === d) d.close(); }; if (!d.open) d.showModal(); return d; };

  NG.ask = function (title, value, fn) { const i = h('input', { type: 'text', value: value || '' }), ok = () => { const v = i.value.trim(); if (!v) return; $('#dlg').close(); fn(v); }; i.onkeydown = e => { if (e.key === 'Enter') ok(); }; NG.dialog(title, h('div', { class: 'row', style: { flexWrap: 'nowrap' } }, i, h('button', { class: 'btn main', onclick: ok }, 'Save'))); setTimeout(() => i.select(), 30); };

  // ---------- alerts: tell the user once when a night starts to qualify ----------
  function alerts() {
    if (!NG.settings.notify || !NG.fc) return; const seen = U.store.get('told', {}), good = NG.fc.nights.filter(x => x.level === 'go' && !x.over).slice(0, 4), fresh = good.filter(x => !seen[NG.site.id + x.key]); if (!fresh.length) return; fresh.forEach(x => { seen[NG.site.id + x.key] = 1; }); U.store.set('told', seen);
    const x = fresh[0], v = NG.forecast.verdict(NG.fc, x), msg = U.keyLabel(x.key, { weekday: 'long' }) + ': ' + v.head.toLowerCase(); try { if ('Notification' in window && Notification.permission === 'granted') { new Notification(NG.site.name, { body: msg + '. ' + v.body, icon: 'icon.svg' }); return; } } catch (e) { /* some browsers only allow this from a service worker */ } U.toast(NG.site.name + ', ' + msg);
  }

  // ---------- keyboard ----------
  document.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey || !NG.site || $('#dlg').open || /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) return; const n = +e.key;
    if (n >= 1 && n <= NAV.length) NG.go(NAV[n - 1][0]); else if (e.key === 'r') NG.toggleRed(); else if (e.key === 'ArrowRight') shift(1); else if (e.key === 'ArrowLeft') shift(-1); else if (e.key === 't') NG.setNight(A.tonight(NG.site)); else if (e.key === 's') NG.openSites(); else if (e.key === ',') NG.openSettings(); else if (e.key === '?') NG.openAbout('keys'); else if (e.key === '/') { NG.go('targets'); setTimeout(() => { const q = $('#tq'); if (q) q.focus(); }, 60); } else return; e.preventDefault();
  });

  NG.applyLook(); header(); if (NG.site) { NG.night = A.tonight(NG.site); strip(); } window.addEventListener('hashchange', route); route(); if (NG.site) load(); U.cache.prune(9 * 86400e3 * 24);
  if ('serviceWorker' in navigator && /^https?:/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(() => {});
})(window.NG);
