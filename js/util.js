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
