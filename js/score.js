/* What each night is good for. A bright Moon ruins galaxies and does nothing to Jupiter, so one verdict is not enough:
   every dark hour gets a mark from 0 to 1 for four kinds of observing, and the best stretch of the night is what counts.
   Also keeps a short history of each night's forecast, to show whether it is settling, improving or falling apart. */
(function (NG) {
  'use strict';
  const U = NG.util, A = NG.astro, C = NG.score = {}, H = 3600e3;
  C.KINDS = { deep: 'Galaxies and nebulae', planets: 'Planets', moon: 'The Moon', eyes: 'Stargazing by eye' };
  C.ORDER = ['deep', 'planets', 'moon', 'eyes'];
  C.word = v => v == null ? '–' : v >= 0.72 ? 'Great' : v >= 0.52 ? 'Good' : v >= 0.32 ? 'Fair' : v >= 0.12 ? 'Poor' : 'No';
  const down = (v, good, bad) => v == null ? 1 : 1 - U.clamp((v - good) / (bad - good), 0, 1), up = (v, bad, good) => U.clamp((v - bad) / (good - bad), 0, 1);
  const PL = ['Venus', 'Mars', 'Jupiter', 'Saturn'], bodies = new Map();
  // highest bright planet at time t; a planet's place among the stars barely moves in one night, so look it up once
  function planetAt(site, n, t) { const k = site.lat + '|' + site.lon + '|' + n.key; if (!bodies.has(k)) { if (bodies.size > 60) bodies.clear(); bodies.set(k, PL.map(p => { const b = A.body(p, n.mid, site); return [p, b.ra, b.dec]; })); } const l = A.lst(t, site.lon); return bodies.get(k).map(([p, ra, dec]) => [p, A.altaz(ra, dec, l, site.lat)[0]]).reduce((a, b) => b[1] > a[1] ? b : a); }

  // marks for one night: {deep: {v, word, why, from, to}, planets, moon, eyes}, or null when there is no dark or no forecast
  C.night = function (f, x) {
    if (!f || !x || !x.hours || !x.hours.length) return null; if (x.marks) return x.marks;
    const site = f.site, s = NG.settings, now = f.at, base = site.sqm || 21, T = t => U.time(t, site.tz, 'short'), hrs = x.hours.filter(h => h.to > now); if (!hrs.length) return null;
    const rows = hrs.map(h => {
      const i = h.i, t = f.t[i] + H / 2, wet = (f.pop[i] || 0) >= 50 || (f.rain[i] || 0) > 0.1 ? 0 : 1, wind = down(f.gust[i], s.maxGust * 0.8, s.maxGust * 1.7), cl = f.cloud[i], pl = planetAt(site, x.sky, t), ill = (1 - Math.cos(f.phase[i] * U.D2R)) / 2;
      const thin = down(cl, 12, 65) * wet, hole = down(cl, 25, 85) * wet, dark = up(f.sqm[i], Math.min(base, 21.6) - 2.6, Math.min(base, 21.6) - 0.35), clean = 0.35 + 0.65 * down(f.ext[i], 0.25, 0.75), steady = f.seeing[i] == null ? 0.65 : 0.12 + 0.88 * down(f.seeing[i], 1.1, 3.3);
      // half phases show the most relief; full Moon has no shadows at all
      const relief = ill < 0.02 ? 0 : ill > 0.985 ? 0.35 : ill > 0.93 ? 0.6 : 1;
      return { h, pl, ill, cl, deep: { cloud: thin, moon: 0.06 + 0.94 * dark, haze: clean, wind }, planets: { cloud: hole, air: steady, low: up(pl[1], 12, 40), wind }, moon: { cloud: hole, down: up(f.moonAlt[i], 6, 30), full: relief, air: 0.5 + 0.5 * steady, wind }, eyes: { cloud: thin, moon: 0.1 + 0.9 * up(f.nelm[i], 4.2, 6.2), haze: clean, wind: 0.5 + 0.5 * wind } };
    });
    const need = Math.max(1, Math.min(s.minHours, x.len)), out = {}, val = q => Object.values(q).reduce((a, b) => a * b, 1);
    for (const k of C.ORDER) { // best unbroken stretch of the length the user calls a session; a shorter night counts for less
      let best = null; for (let a = 0; a < rows.length; a++) { let w = 0, v = 0, b = a; while (b < rows.length && w < need - 0.01) { w += rows[b].h.len; v += rows[b].h.len * val(rows[b][k]); b++; } const m = v / Math.max(w, need); if (!best || m > best.v + 1e-6) best = { v: m, a, b }; }
      const pick = rows.slice(best.a, best.b), avg = {}; for (const n of Object.keys(pick[0][k])) if (n !== 'air' || pick.some(z => U.ok(f.seeing[z.h.i]))) avg[n] = pick.reduce((q, z) => q + z[k][n], 0) / pick.length; /* steadiness is a guess when there is no seeing forecast, so never blame it */ const weak = Object.entries(avg).sort((p, q) => p[1] - q[1])[0];
      out[k] = { v: best.v, word: C.word(best.v), from: pick[0].h.from, to: pick[pick.length - 1].h.to, why: say(k, weak, pick, f, x, T, best.v) };
    }
    return x.marks = out;
  };
  function say(k, [weak, w], pick, f, x, T, v) { // the one thing that matters most, in a few words
    const mean = a => a.reduce((p, q) => p + q, 0) / a.length, i = pick.map(p => p.h.i), top = pick.reduce((a, b) => b.pl[1] > a.pl[1] ? b : a), ill = Math.round(x.sky.illum * 100), from = T(pick[0].h.from), to = T(pick[pick.length - 1].h.to), hi = pick.reduce((a, b) => f.moonAlt[b.h.i] > f.moonAlt[a.h.i] ? b : a);
    if (k === 'planets' && weak === 'low' && w < 0.3) return 'No bright planet gets high in the dark'; if (k === 'moon' && weak === 'down' && w < 0.3) return x.sky.illum < 0.03 ? 'New Moon, nothing to see' : 'Not up while it is dark';
    if (w < 0.72) {
      if (weak === 'cloud') return Math.round(mean(pick.map(p => p.cl))) + '% cloud at best' + (v >= 0.32 ? ', ' + from + ' to ' + to : ''); if (weak === 'wind') return 'Gusts to ' + U.wind(Math.max(...i.map(n => f.gust[n] || 0))); if (weak === 'haze') return 'Hazy air dims faint things';
      if (weak === 'moon') return x.sky.moonless > 0.3 ? 'Moonlight, ' + ill + '% lit' : 'Moon ' + ill + '% lit and up all night'; if (weak === 'air') return 'Shaky air, about ' + mean(i.map(n => f.seeing[n]).filter(U.ok)).toFixed(1) + '″ stars'; if (weak === 'full') return 'Full, so few shadows to show relief'; if (weak === 'low') return top.pl[0] + ' only gets ' + Math.round(top.pl[1]) + '° up'; if (weak === 'down') return 'Low in the sky, ' + ill + '% lit';
    }
    if (k === 'planets') return top.pl[0] + ' ' + Math.round(top.pl[1]) + '° up at ' + T(f.t[top.h.i]); if (k === 'moon') return A.phaseName(x.sky.phase) + ', ' + Math.round(f.moonAlt[hi.h.i]) + '° up at ' + T(f.t[hi.h.i]);
    if (k === 'eyes') return 'Stars to magnitude ' + mean(i.map(n => f.nelm[n])).toFixed(1) + ', ' + from + ' to ' + to; return 'Dark and clear, ' + from + ' to ' + to;
  }
  // one number for "how good is this night for me", used to pick the best night ahead
  C.mine = function (f, x) { const m = C.night(f, x); if (!m) return 0; const k = NG.settings.interest; return k === 'planets' ? Math.max(m.planets.v, m.moon.v * 0.85) : k === 'eyes' ? m.eyes.v : k === 'all' ? Math.max(m.deep.v, m.planets.v * 0.85, m.eyes.v * 0.95) : m.deep.v; };
  C.FOR = { deep: 'deep sky', planets: 'the Moon and planets', eyes: 'stargazing', all: 'observing' };
  C.best = function (f) { // {x, v}; long clear nights beat short gaps, and earlier nights win near-ties because their forecasts are firmer
    let b = null; (f ? f.nights : []).forEach((x, d) => { if (x.over) return; const long = x.total / Math.max(1, NG.settings.minHours * 2), v = C.mine(f, x) * (1 - d * 0.012) * (0.75 + 0.25 * Math.min(1, long)); if (!b || v > b.v + 0.02) b = { x, v }; }); return b && b.v >= 0.3 ? b : null;
  };

  // What the forecast says about one night, in the form the log keeps
  C.snapshot = function (f, key) {
    const x = f && f.nights.find(n => n.key === key), src = {}; if (!x || !x.hours.length || x.cloud == null) return null; for (const id in f.src) { const v = x.hours.map(o => f.src[id][o.i]).filter(U.ok); if (v.length > x.hours.length / 2) src[id] = Math.round(v.reduce((a, b) => a + b, 0) / v.length); }
    return { cloud: Math.round(x.cloud), seeing: U.ok(x.seeing) ? U.round(x.seeing, 1) : null, trans: U.ok(x.ext) ? NG.forecast.transWord(x.ext) : null, temp: U.ok(x.temp) ? Math.round(x.temp) : null, moon: Math.round(x.sky.illum * 100), src };
  };
  // The last forecast before dark is kept for three weeks, so a night logged the morning after can still be compared with it
  C.keep = function (f) {
    const key = A.tonight(f.site), x = f.nights.find(n => n.key === key), a = C.snapshot(f, key); if (!a || x.over) return; const all = U.store.get('snaps', {}), mine = all[f.site.id] = all[f.site.id] || {}, old = U.keyAdd(key, -21);
    if (!mine[key] || f.at < x.dark[0]) mine[key] = { a, adj: f.site.seeAdj || 1 }; for (const k in mine) if (k < old) delete mine[k]; for (const k in all) if (!NG.sites.some(s => s.id === k)) delete all[k]; U.store.set('snaps', all);
  };
  C.kept = (site, key) => (U.store.get('snaps', {})[site.id] || {})[key] || null;

  // ---------- how the forecast for a night has moved ----------
  const KEY = 'trend';
  C.remember = function (f) {
    if (!f || f.used < 3) return; const all = U.store.get(KEY, {}), id = f.site.id, mine = all[id] || {}, first = f.nights.length ? f.nights[0].key : ''; for (const k in mine) if (k < first) delete mine[k];
    for (const x of f.nights) { if (x.cloud == null || x.over || x.partial) continue; const l = mine[x.key] = mine[x.key] || [], last = l[l.length - 1], p = [Math.round(f.at / 6e4), Math.round(x.cloud)]; if (last && p[0] - last[0] < 170) continue; l.push(p); if (l.length > 48) l.splice(0, l.length - 48); }
    all[id] = mine; for (const k in all) if (!NG.sites.some(s => s.id === k)) delete all[k]; U.store.set(KEY, all);
  };
  C.trend = function (f, key) { // {word, text, pts}; needs at least ten hours of history
    const x = f && f.nights.find(n => n.key === key), l = f && (U.store.get(KEY, {})[f.site.id] || {})[key]; if (!x || !l || !l.length || x.cloud == null) return null; const now = f.at / 6e4, old = l.filter(p => now - p[0] >= 600); if (!old.length) return null;
    const ref = old.reduce((a, b) => Math.abs(now - b[0] - 1440) < Math.abs(now - a[0] - 1440) ? b : a), cur = Math.round(x.cloud), d = cur - ref[1], ago = now - ref[0], when = ago < 1080 ? Math.round(ago / 60) + ' hours ago' : ago < 2160 ? 'yesterday' : Math.round(ago / 1440) + ' days ago', vals = l.map(p => p[1]).concat(cur), swing = Math.max(...vals) - Math.min(...vals);
    const word = d <= -12 ? 'Improving' : d >= 12 ? 'Getting worse' : swing > 35 ? 'Jumping around' : 'Holding steady'; return { word, text: word === 'Holding steady' ? 'near ' + cur + '% cloud since ' + when : word === 'Jumping around' ? 'between ' + Math.min(...vals) + '% and ' + Math.max(...vals) + '% cloud' : 'from ' + ref[1] + '% cloud ' + when + ' to ' + cur + '%', pts: l.concat([[now, cur]]) };
  };
})(window.NG);
