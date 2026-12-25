/* Combines every source onto one hourly grid, averages the clouds, measures how far the models disagree,
   and works out which hours of each night are worth setting up for. */
(function (NG) {
  'use strict';
  const U = NG.util, S = NG.sources, A = NG.astro, F = NG.forecast = {}, H = 3600e3;

  const lookup = (t, a) => { const m = new Map(); if (t && a) for (let i = 0; i < t.length; i++) if (a[i] != null) m.set(t[i], a[i]); return m; };
  function onGrid(g, t, a, maxGap) { // exact hour if there is one, else straight line across gaps up to maxGap hours
    const m = lookup(t, a), keys = [...m.keys()].sort((x, y) => x - y), out = new Array(g.length).fill(null); let k = 0;
    for (let i = 0; i < g.length; i++) {
      if (m.has(g[i])) { out[i] = m.get(g[i]); continue; } if (!maxGap) continue;
      while (k < keys.length - 1 && keys[k + 1] < g[i]) k++;
      const a0 = keys[k], a1 = keys[k + 1]; if (a0 < g[i] && a1 > g[i] && a1 - a0 <= maxGap * H) out[i] = U.lerp(m.get(a0), m.get(a1), (g[i] - a0) / (a1 - a0));
    }
    return out;
  }
  function average(list, n) { // list: [[weight, array]]; weighted mean and weighted spread
    const avg = new Array(n).fill(null), sd = new Array(n).fill(null), cnt = new Array(n).fill(0);
    for (let i = 0; i < n; i++) {
      let w = 0, s = 0, c = 0; for (const [k, a] of list) if (a[i] != null) { w += k; s += k * a[i]; c++; }
      if (!w) continue; const m = s / w; let v = 0; for (const [k, a] of list) if (a[i] != null) v += k * (a[i] - m) ** 2;
      avg[i] = m; sd[i] = Math.sqrt(v / w); cnt[i] = c;
    }
    return { avg, sd, cnt };
  }
  F.average = average; F.onGrid = onGrid;

  // Sun and Moon for each hour. The forecast is rebuilt as every source arrives, but the sky does not change in between.
  const skies = new Map();
  function skyHours(site, t) {
    const k = [site.lat, site.lon, site.elev, t[0], t.length].join('|'); if (skies.has(k)) return skies.get(k); const s = { sun: [], moon: [], phase: [] };
    for (const h of t) { const m = h + H / 2; s.sun.push(A.body('Sun', m, site).alt); s.moon.push(A.body('Moon', m, site).alt); s.phase.push(A.moonPhase(m)); }
    if (skies.size > 12) skies.clear(); skies.set(k, s); return s;
  }
  // raw: {om, extra, upper, air, metno, nws, kp}; any of them may be missing
  F.build = function (site, raw) {
    const now = Date.now(), tonight = A.tonight(site), first = Math.floor(Math.min(U.keyNoon(tonight, site.tz), now) / H) * H, t = [], om = raw.om;
    const end = om ? om.t[om.t.length - 1] : first + 10 * 24 * H; for (let x = first; x <= end; x += H) t.push(x);
    const n = t.length, f = { site, t, n, src: {}, at: now }, use = [];
    const layer = { cloud_cover_low: [], cloud_cover_mid: [], cloud_cover_high: [] }, ground = { temperature_2m: [], dew_point_2m: [], relative_humidity_2m: [], wind_speed_10m: [], wind_gusts_10m: [], precipitation: [] };
    for (const m of S.MODELS) {
      let c = null; const w = S.weight(m.id);
      if (m.kind === 'om' && om && om.m[m.id]) {
        const o = om.m[m.id]; c = onGrid(t, om.t, o.cloud_cover, 0);
        if (w) for (const set of [layer, ground]) for (const v in set) if (o[v]) set[v].push([w, onGrid(t, om.t, o[v], 0)]);
      } else if (m.kind === 'met' && raw.metno) {
        c = onGrid(t, raw.metno.t, raw.metno.c, 6);
        if (w) { layer.cloud_cover_low.push([w, onGrid(t, raw.metno.t, raw.metno.lo, 6)]); layer.cloud_cover_mid.push([w, onGrid(t, raw.metno.t, raw.metno.mi, 6)]); layer.cloud_cover_high.push([w, onGrid(t, raw.metno.t, raw.metno.hi, 6)]); }
        if (w && !om) for (const [v, k, gap] of [['temperature_2m', 'temp', 6], ['dew_point_2m', 'dew', 6], ['relative_humidity_2m', 'rh', 6], ['wind_speed_10m', 'ws', 6], ['wind_gusts_10m', 'gust', 0], ['precipitation', 'rain', 0]]) ground[v].push([w, onGrid(t, raw.metno.t, raw.metno[k], gap)]); // only as a stand-in, so the usual averages do not shift
      } else if (m.kind === 'nws' && raw.nws) c = onGrid(t, raw.nws.t, raw.nws.c, 0);
      if (c && c.some(x => x != null)) { f.src[m.id] = c; if (w) use.push([w, c]); }
    }
    const cl = average(use, n); f.cloud = cl.avg; f.spread = cl.sd; f.count = cl.cnt; f.used = use.length;
    f.low = average(layer.cloud_cover_low, n).avg; f.mid = average(layer.cloud_cover_mid, n).avg; f.high = average(layer.cloud_cover_high, n).avg;
    f.temp = average(ground.temperature_2m, n).avg; f.dew = average(ground.dew_point_2m, n).avg; f.rh = average(ground.relative_humidity_2m, n).avg;
    f.wind = average(ground.wind_speed_10m, n).avg; f.gust = average(ground.wind_gusts_10m, n).avg; f.rain = average(ground.precipitation, n).avg;
    const ex = raw.extra || {}; f.pop = onGrid(t, ex.t, ex.pop, 0); f.vis = onGrid(t, ex.t, ex.vis, 0); f.pwv = onGrid(t, ex.t, ex.pwv, 0); f.wx = onGrid(t, ex.t, ex.wx, 0); f.wdir = onGrid(t, ex.t, ex.wdir, 0);
    const air = raw.air || {}; f.aod = onGrid(t, air.t, air.aod, 0); f.dust = onGrid(t, air.t, air.dust, 0); f.pm = onGrid(t, air.t, air.pm, 0);
    // seeing: one estimate per model, then the average
    f.seeSrc = {}; const jets = []; f.elev = U.ok(site.elev) ? site.elev : om ? om.elev : 0;
    if (raw.upper) for (const [id, name] of S.UPPER) { const J = raw.upper.J[id]; if (!J) continue; const g = onGrid(t, raw.upper.t, J, 0); f.seeSrc[name] = g.map((v, i) => v == null ? null : NG.seeing.total(v, f.wind[i], f.elev) * (site.seeAdj || 1)); jets.push([1, onGrid(t, raw.upper.t, raw.upper.jet[id], 0)]); }
    const se = average(Object.values(f.seeSrc).map(a => [1, a]), n); f.seeing = se.avg; f.seeSd = se.sd; f.jet = average(jets, n).avg;
    // Kp is given in three-hour blocks
    f.kp = new Array(n).fill(null); if (raw.kp) for (let i = 0; i < n; i++) { const b = raw.kp.find(k => t[i] >= k.t && t[i] < k.t + 3 * H); if (b) f.kp[i] = b.kp; }
    // sky: transparency and darkness
    const sk = skyHours(site, t); f.sunAlt = sk.sun; f.moonAlt = sk.moon; f.phase = sk.phase; f.ext = []; f.extEst = []; f.sqm = []; f.nelm = [];
    for (let i = 0; i < n; i++) {
      const sun = sk.sun[i], mo = sk.moon[i], ph = sk.phase[i];
      const est = f.aod[i] == null, aod = est ? f.pwv[i] == null ? null : 0.03 + 0.006 * f.pwv[i] : f.aod[i]; // past the aerosol forecast, fall back on water vapour
      f.extEst.push(est); f.ext.push(aod == null ? null : NG.glow.extinction(aod, f.elev));
      const k = f.ext[i] == null ? 0.25 : f.ext[i], b = NG.glow.zenith({ sqm: site.sqm || 21, sunAlt: sun, moonAlt: mo, moonPhase: ph, k }); f.sqm.push(b); f.nelm.push(NG.glow.nelm(b) - (k - 0.2));
    }
    f.nights = []; for (let d = 0; d < 10; d++) { const key = U.keyAdd(tonight, d), x = F.night(f, key); if (x) f.nights.push(x); }
    return f;
  };
  F.TRANS = [0.2, 0.28, 0.38, 0.55]; // zenith extinction, magnitudes
  F.transWord = e => e == null ? '–' : ['Excellent', 'Good', 'Average', 'Poor', 'Bad'][F.TRANS.filter(s => e >= s).length];

  const mean = a => { const b = a.filter(U.ok); return b.length ? b.reduce((x, y) => x + y, 0) / b.length : null; };
  // One night: which hours pass the user's limits, the longest unbroken stretch, and how sure the models are
  F.night = function (f, key) {
    const s = NG.settings, site = f.site, a = A.night(site, key), d = A.darkSpan(a), o = { key, sky: a, dark: d, hours: [], windows: [], level: 'none' };
    const i0 = f.t.findIndex(x => x >= a.t0); if (i0 < 0) return null; let i1 = f.t.findIndex(x => x >= a.t1); if (i1 < 0) i1 = f.n; o.i0 = i0; o.i1 = i1;
    if (!d) { o.level = 'light'; return o; }
    let open = null, sky = null; const now = Date.now(), skies = []; // skies: stretches with little cloud and no rain, whatever the wind or Moon
    for (let i = i0; i < i1; i++) {
      const from = Math.max(f.t[i], d[0]), to = Math.min(f.t[i] + H, d[1]); if (to <= from) continue;
      if (f.cloud[i] == null) { open = sky = null; continue; }
      const why = f.cloud[i] > s.maxCloud ? 'cloud' : (f.pop[i] || 0) >= 50 || (f.rain[i] || 0) > 0.1 ? 'rain' : (U.ok(f.gust[i]) ? f.gust[i] : f.wind[i] || 0) > s.maxGust ? 'wind' : s.skipMoon && f.moonAlt[i] > 0 && a.illum > 0.25 ? 'moon' : null;
      o.hours.push({ i, from, to, why, len: (to - from) / H });
      if (why !== 'cloud' && why !== 'rain' && to > now) { if (sky && Math.abs(sky.to - from) < 60e3) sky.to = to; else { sky = { from: Math.max(from, now), to }; skies.push(sky); } } else sky = null;
      if (!why && to > now) { const st = Math.max(from, now); if (open && Math.abs(open.to - from) < 60e3) open.to = to; else { open = { from: st, to }; o.windows.push(open); } } else open = null;
    }
    if (!o.hours.length) return null;
    o.windows.concat(skies).forEach(w => { w.len = (w.to - w.from) / H; }); o.clearest = skies.sort((x, y) => y.len - x.len)[0] || null; o.best = o.windows.slice().sort((x, y) => y.len - x.len)[0] || null; o.total = o.windows.reduce((x, w) => x + w.len, 0);
    const idx = o.hours.map(h => h.i), pick = (arr, w) => mean(idx.filter(i => !w || (f.t[i] + H > w.from && f.t[i] < w.to)).map(i => arr[i])), w = o.best;
    o.cloud = pick(f.cloud); o.spread = pick(f.spread, w); o.seeing = pick(f.seeing, w); o.ext = pick(f.ext, w); o.gust = pick(f.gust, w); o.temp = pick(f.temp, w); o.len = o.hours.reduce((x, h) => x + h.len, 0);
    o.minGap = Math.min(...idx.map(i => f.temp[i] != null && f.dew[i] != null ? f.temp[i] - f.dew[i] : 99)); o.partial = f.t[i1 - 1] + H < d[1];
    // how many sources, taken alone, call the best stretch (or, failing that, the whole night) clear?
    let yes = 0, all = 0; const span = w ? idx.filter(i => f.t[i] + H > w.from + 6e5 && f.t[i] < w.to - 6e5) : idx; for (const id in f.src) { if (!S.weight(id)) continue; const c = span.map(i => f.src[id][i]).filter(U.ok); if (!c.length || c.length < span.length / 2) continue; all++; if (mean(c) <= s.maxCloud) yes++; } o.yes = yes; o.all = all;
    const why = {}; o.hours.forEach(h => { if (h.why) why[h.why] = (why[h.why] || 0) + 1; }); o.why = Object.keys(why).sort((x, y) => why[y] - why[x])[0] || null;
    o.over = d[1] <= now;
    const need = Math.min(s.minHours, o.len * 0.8), blank = q => !!w && span.some(q); o.missing = [blank(i => f.gust[i] == null) && 'wind gusts', blank(i => f.rain[i] == null && f.pop[i] == null) && 'rain'].filter(Boolean); // no news is not good news
    o.level = w && w.len >= need && o.spread < 28 && !o.missing.length ? 'go' : (w && w.len >= Math.min(1, need)) || (o.cloud < s.maxCloud + 20 && o.why === 'cloud') ? 'maybe' : 'no';
    return o;
  };

  // The night in a sentence or two, written the way you would tell a friend
  F.verdict = function (f, x) {
    const s = NG.settings, tz = f.site.tz, T = m => U.time(m, tz, 'short'), a = x && x.sky;
    if (!x) return { head: 'No forecast this far out', body: 'Weather models reach about ten nights ahead. The Sun and Moon times are still exact.' };
    if (x.level === 'light') return { head: 'It never gets dark', body: 'The Sun only drops to ' + Math.round(-a.minSun) + '° below the horizon tonight.' + (s.darkAt === -18 && a.naut ? ' Switch darkness to nautical in Settings if that is dark enough for you.' : '') };
    if (x.over) return { head: 'Tonight is over', body: 'Darkness ended at ' + T(x.dark[1]) + '.' };
    const w = x.best, whole = w && w.len >= (x.dark[1] - Math.max(x.dark[0], Date.now())) / H * 0.92, seen = [], body = []; let head;
    if (!w) {
      head = x.why === 'wind' ? 'Too windy' : x.why === 'rain' ? 'Rain or snow likely' : x.why === 'moon' ? 'Clear, but the Moon is up' : x.cloud > 85 ? 'Clouded out' : x.cloud > 60 ? 'Mostly cloudy' : 'Cloudy on and off';
      if (x.why !== 'moon' && x.why !== 'wind') body.push('Average cloud through the dark hours is ' + Math.round(x.cloud) + '%.');
    } else {
      head = whole ? (x.level === 'go' ? 'Clear all night' : x.missing.length ? 'Clear all night, but ' + x.missing.join(' and ') + ' unknown' : 'Clear all night, if the average is right') : x.windows.length > 1 && x.total > w.len + 1 ? 'Clear in ' + (x.windows.length === 2 ? 'two spells' : 'spells') + ', best ' + T(w.from) + ' to ' + T(w.to) : 'Clear from ' + T(w.from) + ' to ' + T(w.to);
      if (whole) body.push(U.dur(Math.round(w.len * 6) / 6) + ' of darkness, ' + T(w.from) + ' to ' + T(w.to) + '.'); else body.push(U.dur(Math.round(w.len * 6) / 6) + ' of usable dark sky.');
    }
    const c = x.clearest, lost = {}; if (c && c.len > (w ? w.len : 0) + 0.9) { for (const q of x.hours) if (q.from < c.to && q.to > c.from && q.why) lost[q.why] = 1; const cut = lost.wind ? 'gusts pass your ' + U.wind(s.maxGust) + ' limit' : 'the Moon is up'; body.push(w ? 'The sky itself stays clear from ' + T(c.from) + ' to ' + T(c.to) + ', but ' + cut + ' for the rest.' : 'The sky is clear from ' + T(c.from) + ' to ' + T(c.to) + ', but ' + cut + '.'); }
    if (x.all > 1) {
      if (w) body.push(x.yes === x.all ? 'All ' + x.all + ' sources agree.' : x.yes + ' of ' + x.all + ' sources agree on that' + (x.spread > 28 ? ', and they differ a lot. Check again before you pack.' : '.'));
      else if (x.why === 'cloud') body.push(x.yes ? x.yes + ' of ' + x.all + ' sources still ' + (x.yes === 1 ? 'sees' : 'see') + ' it mostly clear, so check again later.' : 'All ' + x.all + ' sources agree.');
    }
    if (w && x.missing.length) body.push('There is no forecast for ' + x.missing.join(' or ') + ', so check before you go.');
    if (w && U.ok(x.seeing)) seen.push(NG.seeing.word(x.seeing).toLowerCase() + ' seeing'); if (w && U.ok(x.ext)) seen.push(F.transWord(x.ext).toLowerCase() + ' transparency');
    if (seen.length) body.push('Expect ' + seen.join(' and ') + '.');
    if (w && x.minGap < 2) body.push('Dew is likely, so bring heaters.');
    if (w && x.gust > s.maxGust * 0.75 && !lost.wind) body.push('Gusty, near your limit.');
    return { head, body: body.join(' ') };
  };
  F.levelWord = { go: 'Go', maybe: 'Maybe', no: 'No', light: 'No darkness', none: 'No data' };

  // Load everything for a site. Calls back as pieces arrive so the first chart is up fast.
  // Pieces already on screen stay until their replacement is here. One that fails is dropped: the sources hand out their own saved copy while it is still worth showing.
  F.load = async function (site, force, onPart, old) {
    const raw = Object.assign({}, old), part = (k, p) => p.then(v => { raw[k] = v; delete raw[k + 'Err']; onPart(raw, k); }, e => { delete raw[k]; raw[k + 'Err'] = e.message; onPart(raw, k); });
    await Promise.all([part('om', S.clouds(site, force)), part('extra', S.extras(site, force)), part('upper', S.upper(site, force)), part('air', S.air(site, force)), part('metno', S.metno(site, force)), part('nws', S.nws(site, force)), part('kp', S.kp(force))]);
    return raw;
  };
})(window.NG);
