/* Start-up, navigation, the chosen site and night, and refreshing. */
(function (NG) {
  'use strict';
  const U = NG.util, S = NG.sources, A = NG.astro, h = U.h, $ = U.$, V = NG.views;
  const us = /-(US|LR|MM)$/i.test(navigator.language || ''), uk = /-GB$/i.test(navigator.language || '');
  const DEF = { theme: 'dusk', red: false, temp: us ? 'F' : 'C', wind: us || uk ? 'mph' : 'kmh', dist: us || uk ? 'mi' : 'km', clock: us || /-(AU|CA|IN|NZ|PH)$/i.test(navigator.language || '') ? '12' : '24', darkAt: -18, maxCloud: 25, maxGust: 9, minHours: 2, minAlt: 25, skipMoon: false, nightsOnly: true, simple: false, interest: 'deep', autoRed: false, open: { src: true }, simplePhone: true, openPhone: {}, weights: {}, notify: false };
  NG.settings = Object.assign({}, DEF, U.store.get('settings', {})); NG.DEFAULTS = DEF;
  NG.saveSettings = quiet => { U.store.set('settings', NG.settings); if (!quiet) NG.emit('settings'); };
  NG.simple = () => U.small() ? NG.settings.simplePhone : NG.settings.simple; // phones start on Simple, and remember their own choice
  NG.sites = U.store.get('sites', []); NG.site = NG.sites.find(s => s.id === U.store.get('siteId')) || NG.sites[0] || null; NG.night = null; NG.fc = null;
  NG.saveSites = () => U.store.set('sites', NG.sites);
  NG.nightX = key => NG.fc && NG.fc.nights.find(x => x.key === (key || NG.night)) || null;

  // ---------- navigation ----------
  const NAV = [['forecast', 'Forecast'], ['targets', 'Targets'], ['sky', 'Sky'], ['map', 'Map'], ['events', 'Events'], ['calendar', 'Calendar'], ['passes', 'Passes'], ['tools', 'Tools'], ['log', 'Log']];
  NAV.forEach(([id, l], i) => $('#nav').append(h('a', { href: '#' + id, 'data-v': id, class: i > 3 ? 'extra' : null }, U.icon(id), h('span', null, l))));
  // on phones, four pages and a menu. The sky chart hides the header and the tabs, so there the menu holds everything
  NG.openMenu = function (all) {
    const tile = (icon, l, run) => h('button', { onclick: () => { $('#dlg').close(); run(); } }, U.icon(icon), h('b', null, l));
    NG.dialog(all ? 'Menu' : 'More', h('div', { class: 'menu' }, NAV.filter((n, i) => i > 3 || all && n[0] !== current).map(([id, l]) => tile(id, l, () => NG.go(id))), tile('field', 'At the telescope', () => NG.go('field')), all ? [tile('site', 'Change site', () => NG.openSites()), tile('torch', NG.settings.red ? 'Red light off' : 'Red light on', () => NG.toggleRed())] : null, tile('settings', 'Settings', () => NG.openSettings()), tile('words', 'Words explained', () => NG.openTerms())));
  };
  const more = h('button', { class: 'more4', 'aria-haspopup': 'dialog', onclick: () => NG.openMenu() }, U.icon('menu'), h('span', null, 'More')); $('#nav').append(more);
  for (const [id, icon] of [['#findBtn', 'search'], ['#redBtn', 'torch']]) { const b = $(id); b.replaceChildren(U.icon(icon), h('span', null, b.textContent)); }
  NG.go = (v, arg) => { const t = '#' + v + (arg ? '/' + encodeURIComponent(arg) : ''); if (location.hash === t) route(); else location.hash = t; };
  let current = null; const ready = {};
  function route() {
    let [v, arg] = location.hash.slice(1).split('/'); try { arg = arg && decodeURIComponent(arg); } catch (e) { arg = null; } const m = location.hash.match(/^#at=(-?[\d.]+),(-?[\d.]+)(?:,(.*))?$/);
    if (m && Math.abs(m[1]) <= 90 && Math.abs(m[2]) <= 180) { let nm = ''; try { nm = decodeURIComponent(m[3] || ''); } catch (e) { /* mangled link: the place still works */ } history.replaceState(null, '', '#forecast'); const p = { lat: +m[1], lon: +m[2], name: nm.slice(0, 60) || 'Shared site' }, was = NG.site; if (next(p)) NG.addSite(p); else { NG.useSite(p, true); undoLink(NG.site, was); } if (current) return; /* opened by the link: carry on and show the page */ }
    if (!V[v]) v = 'forecast'; if (!NG.site) v = 'start';
    U.$$('.view').forEach(e => { e.hidden = e.id !== 'v-' + v; }); U.$$('#nav a').forEach(a => a.dataset.v === v ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')); const na = $('#nav [aria-current]'), nb = $('#nav'); if (na && nb.scrollWidth > nb.clientWidth) nb.scrollTo({ left: na.offsetLeft - nb.clientWidth / 2 + na.offsetWidth / 2 });
    const el = $('#v-' + v), changed = current !== v; if (changed && current && V[current].leave) V[current].leave(); current = v; document.body.dataset.view = v; more.classList.toggle('on', NAV.slice(4).some(n => n[0] === v)); $('#nights').hidden = v === 'start' || v === 'sites' || v === 'field'; $('#nav').hidden = v === 'start'; $('.foot').hidden = v === 'start';
    if (!ready[v]) { ready[v] = true; if (V[v].init) V[v].init(el); } document.title = (V[v].title || 'Nightglass') + (NG.site && v !== 'start' ? ', ' + NG.site.name : '') + ' | Nightglass'; V[v].update(changed ? 'show' : 'arg', arg); if (changed) window.scrollTo(0, 0);
  }
  const tell = (why, arg) => { if (current && V[current]) V[current].update(why, arg); };

  // ---------- site ----------
  const next = s => NG.sites.find(x => Math.abs(x.lat - s.lat) < 0.004 && Math.abs(x.lon - s.lon) < 0.004); // within about 450 m
  // save: true keeps a new place unless there is a saved one next to it, which is opened instead; 'anyway' keeps it regardless
  NG.useSite = function (s, save) {
    if (s.tz && !s.id) s.tzOk = s.tzSeen = true; /* only a place fresh from search brings a zone that can be trusted */ s = Object.assign({ id: 's' + Date.now().toString(36), tz: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' }, s); s.lat = U.round(U.clamp(s.lat, -90, 90), 5); s.lon = U.round(U.mod(s.lon + 180, 360) - 180, 5); if (!U.validTz(s.tz)) s.tz = 'UTC';
    const old = NG.sites.find(x => x.id === s.id) || save !== 'anyway' && next(s); if (old) s = old; else if (save) { NG.sites.push(s); NG.saveSites(); }
    NG.site = s; U.store.set('siteId', s.id); NG.fc = null; NG.raw = {}; NG.loadErr = null; passes = null; NG.night = A.tonight(s); if (V.forecast.chart) V.forecast.chart.placed = false; V.forecast.obs(null); header(); strip(); if (current) { if (current === 'start') { history.replaceState(null, '', '#forecast'); current = null; } route(); tell('site'); } load();
  };
  NG.addSite = p => { const old = next(p), name = p.name; NG.useSite(p, true); if (old) U.toast(name + ' is right next to ' + old.name + ', so that one is open.', { label: 'Add it anyway', run: () => NG.useSite(p, 'anyway') }); else U.toast(name + ' saved'); };
  function undoLink(s, was) { // a link adds its site to your list, so say so
    U.toast(s.name + ' came with the link and is now one of your sites', { label: 'Undo', run: () => { NG.sites = NG.sites.filter(x => x.id !== s.id); NG.saveSites(); if (NG.site !== s) return; if (was) NG.useSite(NG.sites.find(x => x.id === was.id) || NG.sites[0]); else { U.store.del('siteId'); location.reload(); } } });
  }
  NG.editSite = s => { NG.saveSites(); if (s === NG.site) { header(); rebuild(); } };
  async function fillSite(s) { // time zone, elevation and light pollution are looked up once, then kept
    let ch = false; if (!s.tzOk || !U.ok(s.elev)) try { const p = await S.place(s.lat, s.lon); if (!s.tzOk && U.validTz(p.tz)) { if (p.tz !== s.tz) { s.tz = p.tz; if (s === NG.site) NG.night = A.tonight(s); } s.tzOk = s.tzSeen = true; } if (!U.ok(s.elev)) s.elev = Math.round(p.elev); ch = true; } catch (e) { /* try again next time */ }
    if (!s.sqm && !s.sqmNone) try { const v = await S.sqm(s.lat, s.lon); if (v) { s.sqm = v; s.sqmFrom = 'atlas'; } else s.sqmNone = true; ch = true; } catch (e) { /* try again next time */ }
    if (ch) { NG.saveSites(); if (s === NG.site) { header(); strip(); rebuild(); if (!NG.fc) tell('site'); } }
  }
  // Moving a site used to keep its old time zone. Check each saved zone once, and ask, because it may have been typed in on purpose
  async function checkZones() {
    const yr = new Date().getUTCFullYear(), same = (a, b) => Array.from({ length: 12 }, (_, m) => Date.UTC(yr, m, 15)).every(t => U.tzOffset(t, a) === U.tzOffset(t, b));
    for (const { id } of NG.sites.filter(s => s.tzOk && !s.tzSeen)) {
      const find = () => NG.sites.find(x => x.id === id), s = find(); if (!s) continue; let p; try { p = await S.place(s.lat, s.lon); } catch (e) { continue; /* try again next time */ }
      const was = s.tz, done = tz => { const x = find(); if (!x || x.tz !== was) return; x.tz = tz; x.tzSeen = true; NG.saveSites(); if (tz !== was && x === NG.site) { NG.night = A.tonight(x); strip(); rebuild(); tell('site'); } }; if (!U.validTz(p.tz)) continue; if (same(p.tz, was)) { done(was); continue; }
      const n = h('div', { class: 'notice zonenote' }, 'Times for ' + s.name + ' are shown in ' + was + ', but its coordinates are in ' + p.tz + '.', h('button', { class: 'btn', onclick: () => { n.remove(); done(p.tz); } }, 'Change to ' + p.tz), h('button', { class: 'btn', onclick: () => { n.remove(); done(was); } }, 'Keep ' + was)); $('#notice').after(n);
    }
  }
  function header() { const s = NG.site; $('#siteName').textContent = s ? s.name : 'Choose a site'; $('#siteSky').textContent = s && s.sqm ? 'Bortle ' + NG.glow.bortle(s.sqm) : ''; }

  // Another tab saved something: take it in, or the next save here would write over it. Objects are kept, since forms and lookups may be holding them
  const refill = (o, v) => { for (const k in o) if (!(k in v)) delete o[k]; return Object.assign(o, v); };
  window.addEventListener('storage', e => {
    if (e.key === 'ng:settings') { refill(NG.settings, Object.assign({}, DEF, U.store.get('settings', {}))); NG.emit('settings'); }
    if (e.key !== 'ng:sites') return; const s = NG.site, was = s && [s.lat, s.lon, s.tz].join(); NG.sites = U.store.get('sites', []).map(n => { const o = NG.sites.find(x => x.id === n.id); return o ? refill(o, n) : n; }); if (!s) return;
    if (!NG.sites.length) location.reload(); else if (!NG.sites.includes(s)) { NG.useSite(NG.sites[0]); U.toast(s.name + ' was removed in another tab'); } else if ([s.lat, s.lon, s.tz].join() !== was) NG.useSite(s); else { header(); rebuild(); if (current === 'sites') tell('site'); }
  });

  // ---------- loading ----------
  // the main service normally carries the forecast; if it fails outright, the two that come from elsewhere will do
  const usable = r => !!r && (!!r.om || !!r.omErr && !!(r.metno || r.nws));
  let token = 0; const rebuild = U.debounce(() => { if (usable(NG.raw)) { NG.fc = NG.forecast.build(NG.site, NG.raw); strip(); tell('forecast'); foot(); NG.emit('forecast'); } }, 60); NG.rebuild = rebuild;
  async function load(force) {
    const s = NG.site, k = ++token; if (!s) return; $('#updated').textContent = 'Updating'; fillSite(s); NG.loadErr = null;
    S.nowObs(s).then(o => { if (k === token) V.forecast.obs(o); }).catch(() => {});
    const raw = await NG.forecast.load(s, force, (r) => { if (k === token) { NG.raw = r; rebuild(); } }, NG.raw); if (k !== token) return;
    if (!usable(raw)) { NG.loadErr = navigator.onLine === false ? 'You are offline and there is no saved forecast for this site. Targets, the sky chart, the calendar and the tools still work.' : 'The weather service did not answer (' + raw.omErr + '). Targets, the sky chart and the calendar still work.'; tell('forecast'); foot(); } NG.lastLoad = Date.now(); setTimeout(() => { if (k === token && NG.fc) { NG.score.remember(NG.fc); NG.score.keep(NG.fc); alerts(); } }, 400); // after the last piece has been worked in
  }
  NG.refresh = () => load(true);
  function foot() {
    const st = S.status.om || {}, e = $('#updated'), used = NG.fc ? NG.fc.used : 0, spare = !!NG.fc && !!NG.raw && !NG.raw.om && !!NG.raw.omErr; e.replaceChildren(NG.fc ? used + (used === 1 ? ' cloud source' : ' cloud sources') + ', updated ' + U.ago(st.at || Date.now()) + (st.stale ? ' (saved copy, could not refresh)' : '') + '. ' : 'No forecast loaded. ', h('button', { class: 'link', onclick: () => load(true) }, 'Refresh'));
    const n = $('#notice'); n.hidden = !st.stale && !spare; if (spare) n.replaceChildren('The main weather service is not answering, so for now cloud comes only from ' + S.MODELS.filter(m => NG.fc.src[m.id]).map(m => m.name).join(' and ') + '.', h('button', { class: 'btn', onclick: () => load(true) }, 'Try again')); else if (st.stale) n.replaceChildren('Showing the forecast saved ' + U.ago(st.at) + '. The weather service is not answering.', h('button', { class: 'btn', onclick: () => load(true) }, 'Try again'));
  }
  setInterval(() => { if (!NG.site) return; autoRed(); if (document.hidden && !NG.settings.notify) return; newDay(); foot(); if (V.forecast.chart && NG.fc && current === 'forecast') V.forecast.chart.placeNow(); if (Date.now() - (NG.lastLoad || 0) > 45 * 60e3) load(); }, 60e3);
  document.addEventListener('visibilitychange', () => { if (document.hidden || !NG.site) return; newDay(); if (Date.now() - (NG.lastLoad || 0) > 45 * 60e3) load(); });
  window.addEventListener('online', () => load());

  // An app left open overnight moves on to the coming night by itself once the Sun is up
  let today = null; function newDay() {
    const s = NG.site, k = A.tonight(s), turned = !!today && today.id === s.id && today.k !== k; today = { id: s.id, k }; if (!turned && NG.night >= k) return;
    if (NG.night < k) NG.night = k; passes = null; if (V.forecast.chart) V.forecast.chart.placed = false; if (NG.fc && usable(NG.raw)) NG.fc = NG.forecast.build(s, NG.raw); strip(); if (current !== 'tools') tell('day'); // the tools hold half-filled forms and do not depend on the date
  }

  let passes = null, passesAt = 0; NG.getPasses = () => { if (passes && Date.now() - passesAt < 3 * 3600e3) return passes; const p = NG.sats.all(NG.site, 9); passes = p; passesAt = Date.now(); p.catch(() => { if (passes === p) passes = null; }); return p; };

  // ---------- nights ----------
  NG.setNight = function (key, from) { if (!key || key === NG.night) return; NG.night = key; strip(true); tell(from === 'chart' ? 'night-chart' : 'night'); };
  function strip(light) {
    const box = $('#nights'), s = NG.site; if (!s) return; const first = A.tonight(s), f = NG.fc, idx = Math.round((Date.parse(NG.night) - Date.parse(first)) / 86400e3);
    if (idx < 0 || idx > 9) { box.className = 'nights far'; box.replaceChildren(h('b', null, 'Planning for ' + U.keyLabel(NG.night, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })), h('span', { class: 'dim' }, 'Too far off for weather. Sun, Moon and targets are exact.'), h('button', { class: 'btn', onclick: () => NG.setNight(first) }, 'Back to tonight')); return; }
    if (light && box.className === 'nights' && box.children.length === 10) { [...box.children].forEach((b, i) => { b.setAttribute('aria-selected', String(i === idx)); b.tabIndex = i === idx ? 0 : -1; }); keepInView(box.children[idx]); return; }
    box.className = 'nights'; const out = [], best = f && NG.score.best(f);
    for (let i = 0; i < 10; i++) {
      const key = U.keyAdd(first, i), x = f && f.nights.find(n => n.key === key), n = A.night(s, key), cv = h('canvas'), go = x && x.level, w = x && x.best;
      const b = h('button', { class: 'night', role: 'tab', 'aria-selected': String(key === NG.night), tabindex: key === NG.night ? 0 : -1, title: x ? NG.forecast.verdict(f, x).head : '', onclick: () => NG.setNight(key) }, h('b', null, i === 0 ? 'Tonight' : U.keyLabel(key, { weekday: 'short' }) + ' ' + +key.slice(8)), NG.draw.moonEl(n.phase, 14, s.lat < 0), cv, h('span', { class: 'lv ' + (go || '') }, !x ? '–' : go === 'light' ? 'No darkness' : x.over ? 'Over' : go === 'no' && !w ? { wind: 'Windy', rain: 'Rain', moon: 'Moonlit' }[x.why] || 'Cloudy' : w ? (x.total < 0.75 ? 'Brief gap' : Math.round(x.total * 2) / 2 + ' h clear') : 'Patchy'), best && best.x.key === key ? h('span', { class: 'tag', title: 'Best of the ten for ' + NG.score.FOR[NG.settings.interest] }, 'Best') : null); out.push(b); b._p = [cv, x];
    }
    box.replaceChildren(...out); requestAnimationFrame(() => out.forEach(b => { const w = Math.max(60, b.clientWidth - 20); NG.draw.nightStrip(b._p[0], f, b._p[1], w, 9); b._p[0].style.width = '100%'; })); keepInView(out[idx]);
  }
  const keepInView = b => { const p = b && b.parentElement; if (p && p.scrollWidth > p.clientWidth) { const l = b.offsetLeft - p.offsetLeft; if (l < p.scrollLeft || l + b.offsetWidth > p.scrollLeft + p.clientWidth) p.scrollTo({ left: l - 40, behavior: 'smooth' }); } };
  $('#nights').addEventListener('keydown', e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); shift(d); const s = U.$('#nights [aria-selected=true]'); if (s) s.focus(); } });
  const shift = NG.shiftNight = d => { const first = A.tonight(NG.site), k = U.keyAdd(NG.night, d); if (k >= first) NG.setNight(k); };
  window.addEventListener('resize', U.debounce(() => { NG.draw.flush(); strip(); if (current && V[current].resize) V[current].resize(); }, 160));

  // ---------- look ----------
  NG.applyLook = function () { const r = document.documentElement; r.dataset.theme = NG.settings.theme; if (NG.settings.red) r.dataset.red = '1'; else delete r.dataset.red; $('#redBtn').setAttribute('aria-pressed', String(!!NG.settings.red)); $('#redlight').style.background = 'rgb(' + Math.round(255 * (NG.settings.redLevel || 1)) + ',0,0)'; $('meta[name=theme-color]').content = NG.settings.red ? '#000000' : NG.settings.theme === 'day' ? '#F2F5F7' : '#17212C'; NG.draw.flush(); };
  NG.toggleRed = () => { NG.settings.red = !NG.settings.red; if (NG.settings.red) { NG.settings.dayTheme = NG.settings.theme; NG.settings.theme = 'dusk'; } else if (NG.settings.dayTheme) { NG.settings.theme = NG.settings.dayTheme; delete NG.settings.dayTheme; } NG.saveSettings(true); NG.applyLook(); strip(); if (current && V[current].repaint) V[current].repaint(); else tell('settings'); };
  // follow the Sun if asked to, once each way, so a hand on the switch always wins
  let redDark = null; function autoRed() { if (!NG.settings.autoRed) { redDark = null; return; } const dark = A.body('Sun', Date.now(), NG.site).alt < -12; if (dark === redDark) return; const first = redDark === null; redDark = dark; if (dark !== !!NG.settings.red && (dark || !first)) NG.toggleRed(); }
  $('#redBtn').onclick = () => NG.toggleRed(); $('#findBtn').onclick = () => NG.openSearch(); $('#setBtn').onclick = () => NG.openSettings(); $('#siteBtn').onclick = () => NG.openSites(); $('#aboutBtn').onclick = () => NG.openAbout();
  NG.on('settings', () => { NG.applyLook(); if (NG.site) autoRed(); if (usable(NG.raw)) NG.fc = NG.forecast.build(NG.site, NG.raw); strip(); foot(); if (current && V[current].repaint) V[current].repaint(); else tell('settings'); });

  // ---------- dialogs ----------
  NG.dialog = function (title, body, onclose) { const d = $('#dlg'); d.replaceChildren(h('div', { class: 'dlg-h' }, h('h2', null, title), h('button', { class: 'btn', onclick: () => d.close() }, 'Close')), h('div', { class: 'dlg-b' }, body), h('div', { class: 'redin' })); d.onclose = () => { if (onclose) onclose(); }; let own = false; d.onpointerdown = e => { own = e.target === d; }; d.onclick = e => { if (own && e.target === d) d.close(); }; NG.explain.close(); if (!d.open) d.showModal(); return d; };

  NG.ask = function (title, value, fn) { const i = h('input', { type: 'text', value: value || '' }), ok = () => { const v = i.value.trim(); if (!v) return; $('#dlg').close(); fn(v); }; i.onkeydown = e => { if (e.key === 'Enter') ok(); }; NG.dialog(title, h('div', { class: 'row', style: { flexWrap: 'nowrap' } }, i, h('button', { class: 'btn main', onclick: ok }, 'Save'))); setTimeout(() => i.select(), 30); };

  // ---------- alerts: tell the user once when a night starts to qualify ----------
  function alerts() {
    if (!NG.settings.notify || !NG.fc) return; const seen = U.store.get('told', {}), good = NG.fc.nights.filter(x => x.level === 'go' && !x.over).slice(0, 4), fresh = good.filter(x => !seen[NG.site.id + x.key]); if (!fresh.length) return; fresh.forEach(x => { seen[NG.site.id + x.key] = 1; }); U.store.set('told', seen);
    const x = fresh[0], v = NG.forecast.verdict(NG.fc, x), msg = U.keyLabel(x.key, { weekday: 'long' }) + ': ' + v.head.toLowerCase(); const name = NG.site.name; notify(name, { body: msg + '. ' + v.body, icon: 'icon-192.png', tag: 'night-' + x.key }).then(ok => { if (!ok) U.toast(name + ', ' + msg); });
  }
  async function notify(title, opt) { // Android only allows this through the service worker, a page opened from disk only without it
    try { if (!('Notification' in window) || Notification.permission !== 'granted') return false; const r = 'serviceWorker' in navigator && /^https?:/.test(location.protocol) ? await navigator.serviceWorker.getRegistration() : null; if (r && r.active) await r.showNotification(title, opt); else new Notification(title, opt); return true; } catch (e) { return false; }
  }

  // ---------- keyboard ----------
  document.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k' && NG.site) { e.preventDefault(); if (!$('#dlg').open) NG.openSearch(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey || !NG.site || $('#dlg').open || /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) return; const n = +e.key, k = e.key.toLowerCase();
    if (n >= 1 && n <= NAV.length) NG.go(NAV[n - 1][0]); else if (k === 'r') NG.toggleRed(); else if (k === 'f') NG.go('field'); else if (e.key === 'ArrowRight') shift(1); else if (e.key === 'ArrowLeft') shift(-1); else if (k === 't') NG.setNight(A.tonight(NG.site)); else if (k === 's') NG.openSites(); else if (e.key === ',') NG.openSettings(); else if (e.key === '?') NG.openAbout('keys'); else if (e.key === '/') NG.openSearch(); else return; e.preventDefault();
  });

  NG.applyLook(); header(); if (NG.site) { NG.night = A.tonight(NG.site); strip(); } window.addEventListener('hashchange', route); route(); if (NG.site) { load(); autoRed(); checkZones(); } U.cache.prune(9 * 86400e3 * 24);
  if ('serviceWorker' in navigator && /^https?:/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(() => {});
})(window.NG);
