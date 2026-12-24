/* The target list: turns catalogue rows into objects, works out when each one is up during the dark hours,
   weighs in cloud, Moon, horizon and field of view, and ranks what is worth pointing at. */
(function (NG) {
  'use strict';
  const U = NG.util, A = NG.astro, T = NG.targets = {}, r = U.D2R;
  T.TYPES = { gx: 'Galaxy', nb: 'Emission nebula', rn: 'Reflection nebula', dn: 'Dark nebula', pn: 'Planetary nebula', sn: 'Supernova remnant', oc: 'Open cluster', gc: 'Globular cluster', st: 'Asterism or double', ds: 'Double star', cu: 'Custom' };
  const obj = a => ({ id: a[0], name: a[1] || '', type: a[2], ra: a[3], dec: a[4], mag: a[5], maj: a[6], min: a[7], pa: a[8], con: a[9], m: a[10], c: a[11], alt: a[12] || [] });
  T.all = NG.data.dso.map(obj).concat((NG.data.doubles || []).map(d => ({ id: d[0], name: d[1], type: 'ds', ra: (d[2] + d[3] / 60) * 15, dec: (d[4] < 0 || Object.is(d[4], -0) ? -1 : 1) * (Math.abs(d[4]) + d[5] / 60), mag: d[7], maj: null, min: null, pa: null, con: d[6], alt: [], ds: { a: d[7], b: d[8], sep: d[9], note: d[10] } })));
  T.custom = () => U.store.get('custom', []);
  T.addCustom = o => { const l = T.custom().filter(x => x.id !== o.id); l.push(o); U.store.set('custom', l); };
  T.dropCustom = id => U.store.set('custom', T.custom().filter(x => x.id !== id));
  T.list = () => T.all.concat(T.custom());
  T.byId = id => T.all.find(o => o.id === id) || T.custom().find(o => o.id === id);
  T.label = o => o.m ? 'M ' + o.m : o.id;
  T.full = o => T.label(o) + (o.name ? ', ' + o.name : '');
  const norm = s => s.toLowerCase().replace(/[^a-z0-9+]/g, '').replace(/^messier/, 'm').replace(/^sharpless2?/, 'sh2').replace(/^caldwell/, 'c').replace(/^barnard(?=\d)/, 'b').replace(/^collinder/, 'cr').replace(/^melotte/, 'mel');
  const keys = o => o._k || (o._k = [o.id, o.name, o.m ? 'm' + o.m : '', o.c ? 'c' + o.c : ''].concat(o.alt).filter(Boolean).map(norm));
  T.starts = (q, o) => { const n = norm(String(q)); return !!n && keys(o).some(k => k.startsWith(n)); };
  T.exact = q => { const n = norm(String(q)); return n ? T.list().find(o => keys(o).includes(n)) || null : null; };
  T.find = function (q, max) { // exact designation first, then starts-with, then contains
    const n = norm(q); if (!n) return []; const hit = [];
    for (const o of T.list()) { let s = 0; for (const k of keys(o)) s = Math.max(s, k === n ? 3 : k.startsWith(n) && !/^\d/.test(k.slice(n.length)) ? 2 : k.startsWith(n) ? 1.5 : n.length > 2 && k.includes(n) ? 1 : 0); if (s) hit.push([s + (o.m ? 0.2 : 0) + (o.name ? 0.1 : 0), o]); }
    return hit.sort((a, b) => b[0] - a[0]).slice(0, max || 12).map(h => h[1]);
  };

  // horizon: 36 obstruction heights, one every 10° of azimuth
  T.horizonAt = function (site, az) { const h = site.horizon; if (!h) return 0; const x = U.mod(az, 360) / 10, i = Math.floor(x); return U.lerp(h[i % 36], h[(i + 1) % 36], x - i); };

  // equipment to field of view in arcminutes
  T.fov = function (g) {
    if (!g || !g.focal || !g.sw || !g.sh) return null; const f = g.focal * (g.reducer || 1), a = d => 2 * Math.atan(d / 2 / f) / r * 60;
    return { w: a(g.sw), h: a(g.sh), scale: g.px ? 206.265 * g.px * (g.bin || 1) / f : null, f, ratio: g.aperture ? f / g.aperture : null };
  };
  T.gear = () => { const l = U.store.get('gear', []); return l.find(g => g.id === U.store.get('gearId')) || l[0] || null; };

  const NARROW = { nb: 1, sn: 1, pn: 1 };
  T.moonHit = function (type, sep, moonAlt, illum) { // 1 = no harm, 0 = hopeless; emission targets shrug off moonlight behind a narrowband filter
    if (moonAlt <= 0 || illum < 0.03 || type === 'ds') return 1; const near = 1 / (1 + Math.pow(sep / 45, 2)), glow = illum * Math.sin(Math.min(90, moonAlt + 12) * r) * (0.45 + 0.9 * near), soft = NARROW[type] ? 0.45 : type === 'gc' || type === 'oc' ? 0.6 : 1;
    return U.clamp(1 - glow * soft, 0.08, 1);
  };

  // Shared per-night tables so scoring 2,000 objects takes a few milliseconds
  T.context = function (site, key, forecast) {
    const n = A.night(site, key), dark = A.darkSpan(n) || n.naut || n.civilDusk && n.civilDawn && [n.civilDusk, n.civilDawn] || n.down, steps = []; if (!dark) return { n, dark: null, steps, site };
    const step = 600e3; let l0 = A.lst(dark[0], site.lon);
    const now = Date.now(), gone = now > dark[0] && now < dark[1] - step ? Math.ceil((now - dark[0]) / step) : 0; // part-way through a night only what is left of it counts
    for (let t = dark[0] + gone * step; t <= dark[1]; t += step) {
      const m = A.body('Moon', t, site); let clear = null;
      if (forecast) { const i = Math.floor((t - forecast.t[0]) / 3600e3), c = forecast.cloud[i]; if (i >= 0 && i < forecast.n && c != null) clear = c <= NG.settings.maxCloud && (forecast.pop[i] || 0) < 50 && (forecast.gust[i] || 0) <= NG.settings.maxGust; }
      steps.push({ t, lst: U.mod(l0 + (t - dark[0]) * 360.98564736629 / 86400e3, 360), moon: m, clear });
    }
    return { n, dark, steps, site, step: step / 3600e3, prec: A.precessor(n.mid), illum: n.illum };
  };
  T.score = function (o, c, fov) {
    if (!c.dark) return null; // midnight sun: nothing to score
    const [ra, dec] = c.prec(o.ra, o.dec), min = NG.settings.minAlt, site = c.site, s = { o, ra, dec, hours: 0, clear: 0, good: 0, eff: 0, best: null, bestAlt: -90, from: null, to: null, sep: 180 };
    if (90 - Math.abs(site.lat - dec) < Math.min(min, 10)) return null;
    let known = false, moonAcc = 0, k = 0;
    for (const p of c.steps) {
      const [alt, az] = A.altaz(ra, dec, p.lst, site.lat); if (alt > s.bestAlt) { s.bestAlt = alt; s.best = p.t; s.bestAz = az; }
      if (p.clear !== null) known = true;
      if (alt < min || alt < T.horizonAt(site, az)) continue;
      const sep = A.sep(ra, dec, p.moon.ra, p.moon.dec), mo = T.moonHit(o.type, sep, p.moon.alt, c.illum), q = Math.pow(10, -0.4 * 0.35 * (A.airmass(alt) - 1)) * mo;
      s.hours += c.step; if (s.from == null) s.from = p.t; s.to = p.t + c.step * 3600e3; if (p.moon.alt > 0) s.sep = Math.min(s.sep, sep); moonAcc += mo; k++;
      if (p.clear) s.good += c.step * q;
      if (p.clear !== false) { s.clear += c.step; s.eff += c.step * q; } else s.eff += c.step * q * 0.15;
    }
    if (!s.hours) return null;
    s.known = known; s.moon = k ? moonAcc / k : 1; s.fill = null; let fit = 1;
    if (fov && o.maj) { s.fill = o.maj / Math.min(fov.w, fov.h); fit = s.fill < 0.05 ? 0.35 : s.fill < 0.15 ? 0.7 : s.fill <= 0.9 ? 1 : s.fill < 1.6 ? 0.75 : 0.45; }
    const fame = o.type === 'cu' ? 1.3 : o.m ? 1.25 : o.c ? 1.1 : o.type === 'ds' ? (o.name ? 0.62 : 0.5) * (NG.settings.interest === 'planets' ? 1.5 : 1) : o.name ? 1 : 0.62, bright = o.mag == null ? 0.9 : U.clamp(1.25 - o.mag * 0.045, 0.5, 1.15), size = !o.maj ? 0.75 : o.maj < 2 ? 0.8 : 1;
    s.score = Math.pow(s.eff, 0.8) * fit * fame * bright * size * (s.bestAlt > 80 ? 0.97 : 1); return s;
  };
  T.CLEAN = f => Object.assign({ types: [], q: '', cat: 'all', dir: 'any', minMag: null, minSize: null, sort: 'score', show: 'all' }, f || {});
  T.rank = function (c, flt, fov) {
    if (!c.dark) return []; const f = T.CLEAN(flt), seen = f.show === 'new' || f.show === 'seen' ? U.store.get('seen', {}) : null, shot = f.show === 'shot' ? U.store.get('shots', {}) : null, out = [], pool = f.q ? T.find(f.q, 60) : T.list();
    for (const o of pool) {
      if (!f.q) {
        if (f.types.length && !f.types.includes(o.type)) continue;
        if (f.cat === 'm' && !o.m || f.cat === 'c' && !o.c || f.cat === 'sh2' && !/^Sh2/.test(o.id) && !o.alt.some(a => /^Sh2/.test(a)) || f.cat === 'cu' && o.type !== 'cu') continue;
        if (seen && !!seen[o.id] !== (f.show === 'seen') || shot && !shot[o.id]) continue;
        if (f.minMag != null && (o.mag == null ? !['dn', 'nb', 'sn', 'rn', 'cu'].includes(o.type) : o.mag > f.minMag)) continue;
        if (f.minSize != null && !(o.maj >= f.minSize)) continue;
      }
      let s = T.score(o, c, fov);
      if (!s) { if (!f.q) continue; const [ra, dec] = c.prec(o.ra, o.dec); s = { o, ra, dec, hours: 0, clear: 0, eff: 0, score: 0, bestAlt: 90 - Math.abs(c.site.lat - dec), best: null, sep: 180, moon: 1, fill: null, never: true }; }
      if (!f.q && f.dir !== 'any' && s.bestAz != null) { const d = Math.abs(U.mod(s.bestAz - { n: 0, e: 90, s: 180, w: 270 }[f.dir] + 180, 360) - 180); if (d > 50) continue; }
      out.push(s);
    }
    const by = { score: (a, b) => b.score - a.score, time: (a, b) => (a.best || 9e15) - (b.best || 9e15), alt: (a, b) => b.bestAlt - a.bestAlt, size: (a, b) => (b.o.maj || 0) - (a.o.maj || 0), mag: (a, b) => (a.o.mag == null ? 99 : a.o.mag) - (b.o.mag == null ? 99 : b.o.mag), hours: (a, b) => b.clear - a.clear || b.hours - a.hours };
    return f.q ? out : out.sort(by[f.sort] || by.score);
  };
  // The same object on each of the ten forecast nights: clear hours, marked down for low altitude and moonlight
  const tens = new WeakMap(); T.nights = function (o, f) {
    if (!f) return []; if (!tens.has(f)) tens.set(f, f.nights.filter(x => !x.over && x.hours.length && !x.partial).map(x => T.context(f.site, x.key, f)));
    return tens.get(f).map(c => { const s = T.score(o, c, null); return { key: c.n.key, clear: s ? s.clear : 0, good: s ? s.good : 0, moon: s ? s.moon : 1, best: s ? s.best : null, up: !!s }; });
  };
  // hours above the minimum altitude in darkness for the middle of each month: the object's season
  T.season = function (o, site, year) {
    const out = []; for (let m = 0; m < 12; m++) { const key = year + '-' + String(m + 1).padStart(2, '0') + '-15', n = A.night(site, key), d = A.darkSpan(n); let h = 0; if (d) { const [ra, dec] = A.precessor(n.mid)(o.ra, o.dec), l0 = A.lst(d[0], site.lon); for (let t = d[0]; t < d[1]; t += 900e3) if (A.altaz(ra, dec, l0 + (t - d[0]) * 360.98564736629 / 86400e3, site.lat)[0] >= NG.settings.minAlt) h += 0.25; } out.push(h); } return out;
  };
})(window.NG);
