/* Shared helpers: DOM, storage, time zones, units. Everything hangs off the global NG object so the
   app runs by double-clicking index.html, with no build step and no server. */
window.NG = window.NG || {};
(function (NG) {
  'use strict';
  const U = NG.util = {};

  // ---------- DOM ----------
  U.$ = (sel, root) => (root || document).querySelector(sel);
  U.$$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  U.esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  U.h = function (tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const k in attrs || {}) {
      const v = attrs[k];
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'html') e.innerHTML = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
      else e.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(c));
    return e;
  };
  U.small = () => window.innerWidth <= 760; // a phone held upright: the layout in the phone part of app.css
  // Line icons, drawn on a 24 by 24 grid. Phones use them where there is no room for words, always with the word as a label
  const ICONS = {
    cloud: 'M7 18.5a4 4 0 0 1-.4-8 5.6 5.6 0 0 1 10.8 1.2A3.5 3.5 0 0 1 17 18.5z', forecast: 'M6.5 20a3.6 3.6 0 0 1-.3-7.2 5 5 0 0 1 9.6 1A3.2 3.2 0 0 1 15.5 20zM12.5 5.5a5 5 0 0 0 8 5.7 5 5 0 0 1-2.6 3.3M12.5 5.5a6 6 0 0 1 1.7-2.3 5.6 5.6 0 0 0 6.3 8',
    haze: 'M5 6.5 19 3v14.5L5 21zM8.5 13l4-5M9.5 16.5l6-7.5', seeing: 'M12 12h.01M12 8.5h.01M12 15.5h.01M8.5 12h.01M15.5 12h.01M9.5 9.5h.01M14.5 14.5h.01M9.5 14.5h.01M14.5 9.5h.01M12 4.5h.01M12 19.5h.01M4.5 12h.01M19.5 12h.01M6.7 6.7h.01M17.3 17.3h.01M6.7 17.3h.01M17.3 6.7h.01',
    sunmoon: 'M3 17h18M7 17a5 5 0 0 1 10 0M12 5.5v3M4.8 9.8l1.9 1.9M19.2 9.8l-1.9 1.9M8 20.5h8', wind: 'M3 9.5h10.5a2.7 2.7 0 1 0-2.6-3.5M3 13.5h15a2.7 2.7 0 1 1-2.6 3.5M3 17.5h7.5', temp: 'M9.5 14.2V5.5a2.5 2.5 0 0 1 5 0v8.7a4.3 4.3 0 1 1-5 0zM12 9v8.5', drop: 'M12 3.5c3.5 4.3 5.5 7.3 5.5 10.2a5.5 5.5 0 0 1-11 0c0-2.9 2-5.9 5.5-10.2z', rain: 'M7 14.5a3.8 3.8 0 0 1-.3-7.6 5.4 5.4 0 0 1 10.5 1.2 3.3 3.3 0 0 1-.4 6.4zM8.5 17.5l-1 3M12.5 17.5l-1 3M16.5 17.5l-1 3',
    satellite: 'M9.3 9.3l5.4 5.4-3 3-5.4-5.4zM13 7.5l3.5-3.5 3.5 3.5-3.5 3.5M4 16.5l3.5-3.5M11 20l-3.5 0M4 20c0-2 .8-3.5 2-4.5', infrared: 'M12 3.5c.5 3.5 5.5 5.5 5.5 10.5a5.5 5.5 0 0 1-11 0c0-2.5 1.5-4 2.5-5 .3 1.8 1 2.5 2 3 .8-3-.5-5.5 1-8.5z', radar: 'M12 12l6-6M20.5 12A8.5 8.5 0 1 1 12 3.5M16.5 12A4.5 4.5 0 1 1 12 7.5', bulb: 'M9 17.5h6M10 20.5h4M9.2 17.5c0-2.5-2.7-3.7-2.7-7.3a5.5 5.5 0 0 1 11 0c0 3.6-2.7 4.8-2.7 7.3', aurora: 'M4 19c1.5-2 1.5-10 4-13 1 3.5 2.5 6 4 6s2-5 4-8c.5 6 4 9 4 15M8 19v-4M12 19v-3M16 19v-6',
    targets: 'M12 5.5a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13zM12 2.5v5M12 16.5v5M2.5 12h5M16.5 12h5', sky: 'M4 16.5l5.5-9 6 3.5 5-6.5M9.5 7.5l1.5 11 4.5-7.5M4 16.5h.01M9.5 7.5h.01M15.5 11h.01M20.5 4.5h.01M11 18.5h.01', map: 'M3.5 6.5l5.5-2.5 6 2.5 5.5-2.5v13.5L15 20l-6-2.5L3.5 20zM9 4v13.5M15 6.5V20', menu: 'M4 6.5h16M4 12h16M4 17.5h16',
    search: 'M10.5 4a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13zM15.3 15.3l5.2 5.2', torch: 'M8 3.5h8v3.5l-2 3v10h-4V10L8 7zM8 7h8M12 12.5v2', clock: 'M12 3.5a8.5 8.5 0 1 1 0 17 8.5 8.5 0 0 1 0-17zM12 7v5l3.5 2', layers: 'M12 3.5l9 4.7-9 4.7-9-4.7zM3.5 12.3l8.5 4.4 8.5-4.4M3.5 16.2l8.5 4.4 8.5-4.4', moon: 'M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z',
    point: 'M20 4L4 10.8l7 2.2 2.2 7z', play: 'M8 5l11 7-11 7z', pause: 'M8.5 5v14M15.5 5v14', expand: 'M14 4h6v6M20 4l-6.5 6.5M10 20H4v-6M4 20l6.5-6.5', sliders: 'M4 7h9M17 7h3M15 5v4M4 12h3M11 12h9M9 10v4M4 17h8M16 17h4M14 15v4',
    events: 'M12 3.5l2.5 5.6 6 .6-4.5 4 1.3 6L12 16.6 6.7 19.7l1.3-6-4.5-4 6-.6z', calendar: 'M4 6h16v14H4zM4 10h16M8 3.5V7M16 3.5V7', passes: 'M9.5 9.5h5v5h-5zM9.5 12H3.5M20.5 12h-6M3.5 9.5v5M20.5 9.5v5M6.5 9.5v5M17.5 9.5v5M12 9.5V6', tools: 'M14.5 6.5a4 4 0 0 1 5-2.5l-2.5 2.5.5 2 2 .5L22 6.5a4 4 0 0 1-5.5 5L8 20a2 2 0 0 1-3-3l8.5-8.5z', log: 'M6 3.5h12v17H6zM9 8h6M9 12h6M9 16h3', field: 'M3.5 11.5l12-6 2 4-12 6zM15.5 5.5l2.5-1.3 2 4-2.5 1.3M10 13.5l-3 7M11 13l4 7.5', settings: 'M12 9a3 3 0 1 1 0 6 3 3 0 0 1 0-6zM12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1', words: 'M4.5 4.5h15v12h-8l-4 3.5v-3.5h-3zM8 8.5h8M8 12.5h5', site: 'M12 21c-4-5-6.5-8-6.5-11.5a6.5 6.5 0 0 1 13 0C18.5 13 16 16 12 21zM12 7.5a2 2 0 1 1 0 4 2 2 0 0 1 0-4z'
  };
  U.icon = function (name) { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS(s.namespaceURI, 'path'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'ico'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', ICONS[name]); s.append(p); return s; };
  U.debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
  U.raf = fn => { let q = false; return (...a) => { if (q) return; q = true; requestAnimationFrame(() => { q = false; fn(...a); }); }; };

  // Canvas that is crisp on high-density screens. Returns a context already scaled to CSS pixels.
  U.canvas = function (cv, w, h) {
    const d = Math.min(window.devicePixelRatio || 1, 2.5);
    const W = Math.round(w * d), H = Math.round(h * d);
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    cv.style.width = w + 'px'; cv.style.height = h + 'px';
    const c = cv.getContext('2d');
    c.setTransform(d, 0, 0, d, 0, 0);
    c.clearRect(0, 0, w, h);
    return c;
  };

  // ---------- numbers ----------
  U.clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  U.lerp = (a, b, t) => a + (b - a) * t;
  U.mod = (x, m) => ((x % m) + m) % m;
  U.ok = x => x != null && !Number.isNaN(x);
  U.D2R = Math.PI / 180; U.R2D = 180 / Math.PI;
  U.round = (x, d) => { const p = Math.pow(10, d || 0); return Math.round(x * p) / p; };

  // ---------- storage: localStorage for settings, IndexedDB for forecasts, memory if both are blocked ----------
  const mem = {}, stuck = new Set(), copy = (k, dflt) => k in mem ? JSON.parse(mem[k]) : dflt; let warned = false; // stuck: changed here, but the browser would not save it
  U.store = {
    get(k, dflt) { if (stuck.has(k)) return copy(k, dflt); try { const v = localStorage.getItem('ng:' + k); return v == null ? copy(k, dflt) : JSON.parse(v); } catch (e) { return copy(k, dflt); } },
    set(k, v) {
      mem[k] = JSON.stringify(v); try { localStorage.setItem('ng:' + k, mem[k]); stuck.delete(k); if (!stuck.size) warned = false; return true; } catch (e) { stuck.add(k); }
      if (!warned) { warned = true; U.toast('This browser would not save your changes, so they last only until you close this page. A backup keeps them.', { label: 'Save a backup', run: () => NG.backup() }); } return false;
    },
    del(k) { delete mem[k]; stuck.delete(k); try { localStorage.removeItem('ng:' + k); } catch (e) { /* storage blocked */ } }
  };
  let dbp;
  const db = () => dbp || (dbp = new Promise(res => {
    try {
      const r = indexedDB.open('nightglass', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('c');
      r.onsuccess = () => res(r.result);
      r.onerror = r.onblocked = () => res(null);
    } catch (e) { res(null); }
  }));
  const cmem = {};
  U.cache = {
    async get(k) {
      if (cmem[k]) return cmem[k];
      const d = await db(); if (!d) return null;
      return new Promise(res => { try { const q = d.transaction('c').objectStore('c').get(k); q.onsuccess = () => { if (q.result) cmem[k] = q.result; res(q.result || null); }; q.onerror = () => res(null); } catch (e) { res(null); } });
    },
    async set(k, v) {
      const rec = { at: Date.now(), v }; cmem[k] = rec;
      const d = await db(); if (!d) return false; // answers whether it is on disk
      return new Promise(res => { try { const t = d.transaction('c', 'readwrite'); t.oncomplete = () => res(true); t.onabort = () => res(false); t.objectStore('c').put(rec, k); } catch (e) { res(false); /* quota or private mode: memory copy still works */ } });
    },
    async prune(maxAge) {
      const d = await db(); if (!d) return;
      try {
        const st = d.transaction('c', 'readwrite').objectStore('c'), q = st.openCursor();
        q.onsuccess = () => { const c = q.result; if (!c) return; if (Date.now() - c.value.at > maxAge) c.delete(); c.continue(); };
      } catch (e) { /* nothing to prune */ }
    }
  };

  // ---------- events ----------
  const bus = {};
  NG.on = (n, f) => { (bus[n] = bus[n] || []).push(f); };
  NG.emit = (n, d) => { (bus[n] || []).forEach(f => { try { f(d); } catch (e) { console.error(n, e); } }); };

  // ---------- time. All instants are epoch milliseconds; zones are only applied when showing or picking dates ----------
  const fmtCache = {};
  const fmt = (tz, o) => { const k = tz + JSON.stringify(o); return fmtCache[k] || (fmtCache[k] = new Intl.DateTimeFormat('en-US', Object.assign({ timeZone: tz }, o))); };
  U.validTz = tz => { try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true; } catch (e) { return false; } };
  U.parts = function (ms, tz) {
    const o = {};
    for (const p of fmt(tz, { hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(ms)) if (p.type !== 'literal') o[p.type] = +p.value;
    return o;
  };
  U.tzOffset = function (ms, tz) { // ms to add to UTC to get local wall time
    const p = U.parts(ms, tz);
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000;
  };
  U.fromLocal = function (y, m, d, hh, mm, tz) {
    const guess = Date.UTC(y, m - 1, d, hh, mm || 0);
    let t = guess - U.tzOffset(guess, tz);
    t = guess - U.tzOffset(t, tz);
    return t;
  };
  const p2 = n => String(n).padStart(2, '0');
  U.dateKey = (ms, tz) => { const p = U.parts(ms, tz); return p.year + '-' + p2(p.month) + '-' + p2(p.day); };
  U.keyAdd = (key, n) => { const [y, m, d] = key.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };
  U.realKey = key => /^(19|20|21)\d\d-\d\d-\d\d$/.test(key) && !isNaN(Date.parse(key)) && U.keyAdd(key, 0) === key; // a date that exists, in years the sums are good for
  U.keyNoon = (key, tz) => { const [y, m, d] = key.split('-').map(Number); return U.fromLocal(y, m, d, 12, 0, tz); };
  U.nightKey = (ms, tz) => { const p = U.parts(ms, tz); const k = U.dateKey(ms, tz); return p.hour < 12 ? U.keyAdd(k, -1) : k; }; // a night is named for the evening it starts
  U.time = function (ms, tz, opt) {
    if (!U.ok(ms)) return '–';
    const p = U.parts(Math.round(ms / 60000) * 60000, tz);
    if (NG.settings && NG.settings.clock === '24') return p2(p.hour) + ':' + p2(p.minute);
    const h = p.hour % 12 || 12, ap = p.hour < 12 ? 'am' : 'pm';
    if (opt === 'short') return p.minute ? h + ':' + p2(p.minute) + ' ' + ap : h + ' ' + ap;
    return h + ':' + p2(p.minute) + ' ' + ap;
  };
  U.hourLabel = function (ms, tz) { const p = U.parts(ms, tz); return NG.settings.clock === '24' ? p2(p.hour) : String(p.hour % 12 || 12); };
  U.day = (ms, tz, o) => fmt(tz, o || { weekday: 'short', month: 'short', day: 'numeric' }).format(ms);
  U.keyLabel = (key, o) => { const [y, m, d] = key.split('-').map(Number); return fmt('UTC', o || { weekday: 'long', month: 'long', day: 'numeric' }).format(Date.UTC(y, m - 1, d)); };
  U.dur = function (hours) { if (!U.ok(hours)) return '–'; const m = Math.round(hours * 60); if (m < 60) return m + ' min'; const h = Math.floor(m / 60), r = m % 60; return h + ' h' + (r ? ' ' + r + ' min' : ''); };
  U.ago = function (ms) { const m = Math.round((Date.now() - ms) / 60000); if (m < 1) return 'just now'; if (m < 60) return m + ' min ago'; const h = Math.round(m / 60); return h < 36 ? h + ' h ago' : Math.round(h / 24) + ' days ago'; };

  // ---------- units. Internally: °C, m/s, km, metres ----------
  const S = () => NG.settings || {};
  U.temp = (c, u) => U.ok(c) ? Math.round(S().temp === 'F' ? c * 9 / 5 + 32 : c) + (u === false ? '' : '°') : '–';
  U.dTemp = c => U.ok(c) ? Math.round(S().temp === 'F' ? c * 9 / 5 : c) + '°' : '–';
  U.windUnits = { mph: ['mph', 2.23694], kmh: ['km/h', 3.6], ms: ['m/s', 1], kn: ['kn', 1.94384] };
  U.wind = (ms, u) => { if (!U.ok(ms)) return '–'; const w = U.windUnits[S().wind || 'kmh']; return Math.round(ms * w[1]) + (u === false ? '' : ' ' + w[0]); };
  U.dist = km => { if (!U.ok(km)) return '–'; const mi = S().dist === 'mi', v = mi ? km * 0.621371 : km; return (v < 10 ? v.toFixed(1) : Math.round(v)) + (mi ? ' mi' : ' km'); };
  U.elev = m => U.ok(m) ? (S().dist === 'mi' ? Math.round(m * 3.28084).toLocaleString('en-US') + ' ft' : Math.round(m).toLocaleString('en-US') + ' m') : '–';
  U.compass = az => ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'][Math.round(U.mod(az, 360) / 22.5) % 16];
  U.ra = function (deg, sec) { // RA degrees to h m s, carrying rounding properly
    let t = Math.round(U.mod(deg, 360) / 15 * 36000) / 10; if (!sec) t = Math.round(t / 6) * 6; if (t >= 86400) t -= 86400;
    const h = Math.floor(t / 3600), m = Math.floor((t - h * 3600) / 60), s = t - h * 3600 - m * 60;
    return p2(h) + 'h ' + (sec ? p2(m) + 'm ' + (s < 10 ? '0' : '') + s.toFixed(1) + 's' : (m + s / 60 < 10 ? '0' : '') + (m + s / 60).toFixed(1) + 'm');
  };
  U.dec = function (deg, sec) {
    const sg = deg < 0 ? '−' : '+'; let t = Math.abs(deg) * 3600; t = sec ? Math.round(t) : Math.round(t / 60) * 60;
    const d = Math.floor(t / 3600), m = Math.floor((t - d * 3600) / 60), s = t - d * 3600 - m * 60;
    return sg + p2(d) + '° ' + p2(m) + '′' + (sec ? ' ' + p2(s) + '″' : '');
  };
  U.dms = function (deg, pos, neg) { const t = Math.round(Math.abs(deg) * 3600), d = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60); return d + '° ' + p2(m) + '′ ' + p2(t % 60) + '″ ' + (deg < 0 ? neg : pos); };
  U.parseAngle = function (s, isRa) { // "05h 35m 17s", "5:35:17", "83.82", "-5 23 28"
    s = String(s).trim().replace(/−/g, '-'); if (!s) return NaN;
    const neg = /^-/.test(s), n = (s.match(/\d+(\.\d+)?/g) || []).map(Number); if (!n.length) return NaN;
    const v = n[0] + (n[1] || 0) / 60 + (n[2] || 0) / 3600; const hours = isRa && (n.length > 1 || /h/i.test(s));
    return (neg ? -1 : 1) * v * (hours ? 15 : 1);
  };
  U.km = function (a, b) { // great-circle distance
    const r = U.D2R, s = Math.sin((b.lat - a.lat) * r / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lon - a.lon) * r / 2) ** 2;
    return 12742 * Math.asin(Math.min(1, Math.sqrt(s)));
  };
  U.bearing = function (a, b) { const r = U.D2R, dl = (b.lon - a.lon) * r; return U.mod(Math.atan2(Math.sin(dl) * Math.cos(b.lat * r), Math.cos(a.lat * r) * Math.sin(b.lat * r) - Math.sin(a.lat * r) * Math.cos(b.lat * r) * Math.cos(dl)) * U.R2D, 360); };

  // ---------- small UI services ----------
  U.toast = function (msg, action) {
    const box = U.$('#toasts'), t = U.h('div', { class: 'toast', role: 'status' }, msg);
    if (action) t.append(U.h('button', { class: 'link', onclick: () => { action.run(); t.remove(); } }, action.label));
    box.append(t); if (box.showPopover) { if (!box.hasAttribute('popover')) box.setAttribute('popover', 'manual'); if (box.matches(':popover-open')) box.hidePopover(); box.showPopover(); } // the top layer, so messages are not lost behind an open dialog
    setTimeout(() => t.classList.add('out'), action ? 7000 : 3600); setTimeout(() => { t.remove(); if (!box.children.length && box.hidePopover && box.matches(':popover-open')) box.hidePopover(); }, action ? 7400 : 4000);
  };
  U.copy = async function (text, what) {
    try { await navigator.clipboard.writeText(text); }
    catch (e) { const a = U.h('textarea', { style: { position: 'fixed', opacity: 0 } }); a.value = text; document.body.append(a); a.select(); try { document.execCommand('copy'); } catch (e2) { /* clipboard unavailable */ } a.remove(); }
    U.toast((what || 'Text') + ' copied');
  };
  U.download = function (name, text, type) {
    const a = U.h('a', { href: URL.createObjectURL(new Blob([text], { type: type || 'text/plain' })), download: name });
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
})(window.NG);
