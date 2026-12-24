/* Forecast maps straight from the weather models. NOAA publishes every run of its models as open files on Amazon's servers,
   with an index that says where in the file each field starts. So one field for one hour is a download of about half a
   megabyte, at the model's full detail, with no key and no request limit. This finds the newest run that reaches the hours
   wanted, fetches just those pieces and unpacks them (GRIB2, the format weather services use). */
(function (NG) {
  'use strict';
  const M = NG.models = {}, U = NG.util, HOUR = 36e5, RAD = Math.PI / 180, two = n => String(n).padStart(2, '0'), three = n => String(n).padStart(3, '0');

  // ---------- reading GRIB2 ----------
  // whole numbers in GRIB2 keep their sign in the top bit
  const signed = (v, bits) => { const top = 2 ** (bits - 1); return v >= top ? top - v : v; };
  // where a place falls on the model's grid, in columns and rows from the first point
  function latlon(g) { return (lat, lon) => { const x = U.mod(lon - g.lon1, 360) / g.dx, y = (lat - g.lat1) / g.dy; return [x, y]; }; }
  function lambert(g) {
    const s1 = g.sp1 * RAD, s2 = g.sp2 * RAD, T = a => Math.tan(Math.PI / 4 + a / 2), n = Math.abs(s1 - s2) < 1e-9 ? Math.sin(s1) : Math.log(Math.cos(s1) / Math.cos(s2)) / Math.log(T(s2) / T(s1)), F = Math.cos(s1) * T(s1) ** n / n;
    const at = (lat, lon) => { const r = g.R * F / T(lat * RAD) ** n, a = n * (U.mod(lon - g.lov + 180, 360) - 180) * RAD; return [r * Math.sin(a), -r * Math.cos(a)]; }, [x0, y0] = at(g.lat1, g.lon1);
    return (lat, lon) => { const p = at(lat, lon); return [(p[0] - x0) / g.dx, (p[1] - y0) / g.dy]; };
  }
  function gridOf(d, p) {
    const u4 = o => d.getUint32(p + o), s4 = o => signed(u4(o), 32) / 1e6, type = d.getUint16(p + 12), shape = d.getUint8(p + 14);
    if (type === 0) { const scan = d.getUint8(p + 71), g = { nx: u4(30), ny: u4(34), lat1: s4(46), lon1: s4(50), dx: u4(63) / 1e6, dy: u4(67) / 1e6 * (scan & 64 ? 1 : -1) }; if (scan & 0xBF) throw new Error('unknown grid order'); g.wrap = Math.abs(g.nx * g.dx - 360) < 0.01; g.xy = latlon(g); return g; }
    if (type === 30) { const scan = d.getUint8(p + 64), g = { nx: u4(30), ny: u4(34), lat1: s4(38), lon1: s4(42), lov: s4(51), dx: u4(55) / 1e3, dy: u4(59) / 1e3, sp1: s4(65), sp2: s4(69), R: shape === 1 ? u4(16) / 10 ** d.getUint8(p + 15) : 6371229 }; if ((scan & ~16) !== 64) throw new Error('unknown grid order'); g.weave = scan & 16; g.xy = lambert(g); return g; }
    throw new Error('unknown grid');
  }
  function unpack(d, bytes, p5, p7) { // -> Float32Array, NaN where the model has nothing
    const N = d.getUint32(p5 + 5), type = d.getUint16(p5 + 9), R = d.getFloat32(p5 + 11), E = 2 ** signed(d.getUint16(p5 + 15), 16), D = 10 ** -signed(d.getUint16(p5 + 17), 16), bits = d.getUint8(p5 + 19), out = new Float32Array(N); let pos = (p7 + 5) * 8;
    const take = n => { let v = 0; while (n > 0) { const free = 8 - (pos & 7), k = n < free ? n : free; v = v * (1 << k) + ((bytes[pos >> 3] >> (free - k)) & ((1 << k) - 1)); pos += k; n -= k; } return v; }, align = () => { pos = (pos + 7) & ~7; };
    if (type === 0) { for (let i = 0; i < N; i++) out[i] = (R + take(bits) * E) * D; return out; }
    if (type !== 2 && type !== 3) throw new Error('unknown packing');
    const gaps = d.getUint8(p5 + 22), G = d.getUint32(p5 + 31), w0 = d.getUint8(p5 + 35), wBits = d.getUint8(p5 + 36), l0 = d.getUint32(p5 + 37), lStep = d.getUint8(p5 + 41), lLast = d.getUint32(p5 + 42), lBits = d.getUint8(p5 + 46), order = type === 3 ? d.getUint8(p5 + 47) : 0, wide = type === 3 ? d.getUint8(p5 + 48) * 8 : 0;
    if (gaps > 1 || order > 2) throw new Error('unknown packing');
    const first = []; for (let i = 0; i < order; i++) first.push(signed(take(wide), wide)); const least = order ? signed(take(wide), wide) : 0;
    const refs = new Float64Array(G), widths = new Uint8Array(G), lens = new Uint32Array(G); for (let i = 0; i < G; i++) refs[i] = take(bits); align(); for (let i = 0; i < G; i++) widths[i] = w0 + take(wBits); align(); for (let i = 0; i < G; i++) lens[i] = l0 + take(lBits) * lStep; align(); lens[G - 1] = lLast;
    let i = 0, seen = 0, a = 0, b = 0; const hole = 2 ** bits - 1;
    for (let g = 0; g < G; g++) {
      const w = widths[g], ref = refs[g], none = 2 ** w - 1; if (i + lens[g] > N) throw new Error('damaged file');
      for (let k = lens[g]; k > 0; k--) {
        const raw = w ? take(w) : 0; if (gaps && (w ? raw === none : ref === hole)) { out[i++] = NaN; continue; }
        let v = ref + raw; if (order) { if (seen < order) v = first[seen]; else { v += least; v += order === 1 ? a : 2 * a - b; } seen++; b = a; a = v; } out[i++] = (R + v * E) * D;
      }
    }
    if (i !== N) throw new Error('damaged file'); return out;
  }
  M.decode = function (buf) { // one GRIB2 message -> { g, v }
    const d = new DataView(buf), bytes = new Uint8Array(buf), at = {}; if (buf.byteLength < 20 || d.getUint32(0) !== 0x47524942 || d.getUint8(7) !== 2) throw new Error('not a forecast file');
    for (let p = 16; p + 5 <= buf.byteLength && d.getUint32(p) !== 0x37373737; p += d.getUint32(p)) { at[d.getUint8(p + 4)] = p; if (!d.getUint32(p)) throw new Error('damaged file'); } if (!at[3] || !at[5] || !at[6] || !at[7] || d.getUint8(at[6] + 5) !== 255) throw new Error('damaged file');
    const g = gridOf(d, at[3]), v = unpack(d, bytes, at[5], at[7]); if (v.length !== g.nx * g.ny) throw new Error('damaged file');
    if (g.weave) for (let j = 1; j < g.ny; j += 2) v.subarray(j * g.nx, (j + 1) * g.nx).reverse(); /* every other row written backwards */ return { g, v };
  };

  // ---------- the models ----------
  // lag: hours after a run starts until hour f of it is out. has: is there a file for hour f of the run at c o'clock.
  const day = t => { const d = new Date(t); return d.getUTCFullYear() + two(d.getUTCMonth() + 1) + two(d.getUTCDate()); }, hr = t => two(new Date(t).getUTCHours());
  M.SRC = {
    hrrr: { name: 'HRRR', grid: '3 km', every: 1, tries: 5, lag: f => 0.85 + f / 55, has: (f, c) => f >= 0 && f <= (c % 6 ? 18 : 48), url: (r, f) => 'https://noaa-hrrr-bdp-pds.s3.amazonaws.com/hrrr.' + day(r) + '/conus/hrrr.t' + hr(r) + 'z.wrfsfcf' + two(f) + '.grib2', level: { cloud: ['TCDC:entire atmosphere'] }, area: Object.assign({ nx: 1799, ny: 1059, lat1: 21.138123, lon1: 237.280472, lov: 262.5, dx: 3000, dy: 3000, sp1: 38.5, sp2: 38.5, R: 6371229 }) },
    nbm: { name: 'National Blend', grid: '2.5 km', every: 6, tries: 3, lag: () => 1.2, has: f => f >= 1 && (f <= 48 || (f <= 192 ? f % 3 === 0 : f <= 264 && f % 6 === 0)), url: (r, f) => 'https://noaa-nbm-grib2-pds.s3.amazonaws.com/blend.' + day(r) + '/' + hr(r) + '/core/blend.t' + hr(r) + 'z.core.f' + three(f) + '.co.grib2', level: { cloud: ['TCDC:surface'] }, area: { nx: 2345, ny: 1597, lat1: 19.229, lon1: 233.723448, lov: 265, dx: 2539.703, dy: 2539.703, sp1: 25, sp2: 25, R: 6371200 } },
    gfs: { name: 'GFS', grid: '25 km', every: 6, tries: 3, lag: f => 3.6 + f / 220, has: f => f >= 0 && (f <= 120 || f <= 384 && f % 3 === 0), url: (r, f) => 'https://noaa-gfs-bdp-pds.s3.amazonaws.com/gfs.' + day(r) + '/' + hr(r) + '/atmos/gfs.t' + hr(r) + 'z.pgrb2.0p25.f' + three(f), level: { cloud: ['TCDC:entire atmosphere'], jet: ['UGRD:250 mb', 'VGRD:250 mb'], dew: ['TMP:2 m above ground', 'DPT:2 m above ground'], temp: ['TMP:2 m above ground'], wind: ['GUST:surface'] } }
  };
  const JOIN = { cloud: v => v, jet: (u, v) => Math.hypot(u, v), dew: (t, d) => Math.max(0, t - d), temp: t => t - 273.15, wind: v => v };
  for (const k in M.SRC) { const s = M.SRC[k]; s.id = k; if (s.area) s.area.xy = lambert(s.area); }
  const inside = (g, x, y) => y >= 0 && y <= g.ny - 1 && (g.wrap || x >= 0 && x <= g.nx - 1);
  M.covers = (id, lat, lon) => { const g = M.SRC[id].area; return !g || inside(g, ...g.xy(lat, U.mod(lon + 180, 360) - 180)); };

  const idx = new Map(); function index(url) { if (!idx.has(url)) { if (idx.size > 400) idx.clear(); const p = NG.sources.get(url + '.idx', 'text', 15000); idx.set(url, p); p.catch(() => idx.delete(url)); } return idx.get(url); }
  // the bytes a field takes up. Averages over several hours and spreads between models are listed too, so match the line exactly
  M.range = function (text, level) { const L = text.split('\n'), i = L.findIndex(l => { const p = l.split(':'); return p[3] + ':' + p[4] === level && /^(anl|\d+ hour fcst)$/.test(p[5]) && !p[6]; }); if (i < 0) return null; const from = +L[i].split(':')[1]; let to = ''; for (let k = i + 1; k < L.length; k++) { const n = +L[k].split(':')[1]; if (n > from) { to = n - 1; break; } } return [from, to]; };

  // the newest run that has every hour from t0 to t1. A run that started after t0 is fine: those hours have passed
  const runs = new Map();
  M.plan = async function (id, t0, t1) {
    const s = M.SRC[id], now = Date.now(), key = [id, t0, t1].join('|'), hit = runs.get(key); if (hit && now - hit.at < 20 * 60e3) return hit; let tries = 0, err = null;
    for (let r = Math.floor(now / (s.every * HOUR)) * s.every * HOUR; now - r < 30 * HOUR && tries < s.tries; r -= s.every * HOUR) {
      const c = new Date(r).getUTCHours(), hours = []; for (let t = t0; t <= t1; t += HOUR) { const f = Math.round((t - r) / HOUR); if (s.has(f, c)) hours.push(f); } const last = hours[hours.length - 1];
      if (last == null || now - r < s.lag(last) * HOUR || t1 - (r + last * HOUR) >= 6 * HOUR || s.every === 1 && r + last * HOUR < t1) continue; tries++;
      try { await index(s.url(r, last)); const p = { id, run: r, hours, times: hours.map(f => r + f * HOUR), at: now }; runs.set(key, p); return p; } catch (e) { err = e; if (!e.status) break; }
    }
    if (err) throw err; return null;
  };

  // ---------- fetching ----------
  const kept = new Map(), busy = new Map(), LIMIT = 140e6; let held = 0;
  async function piece(url, level) {
    const r = M.range(await index(url), level); if (!r) throw new Error('that hour is missing'); const c = new AbortController(), t = setTimeout(() => c.abort(), 45000);
    try { const q = await fetch(url, { headers: { Range: 'bytes=' + r[0] + '-' + r[1] }, signal: c.signal }); if (q.status !== 206) { c.abort(); throw new Error('HTTP ' + q.status); } return M.decode(await q.arrayBuffer()); } catch (e) { throw e.name === 'AbortError' ? new Error('timed out') : e; } finally { clearTimeout(t); }
  }
  // cloud is kept as whole percent in a byte each, since a night of it at full detail is a lot of numbers. 255 is no data
  M.grid = function (id, run, f, what) {
    const s = M.SRC[id], key = [id, run, f, what].join('|'); if (kept.has(key)) { const g = kept.get(key); kept.delete(key); kept.set(key, g); return Promise.resolve(g); } if (busy.has(key)) return busy.get(key);
    const p = (async () => {
      if (!s.level[what] || !s.has(f, new Date(run).getUTCHours())) throw new Error('that hour is missing'); const part = await Promise.all(s.level[what].map(l => piece(s.url(run, f), l))), a = part[0].v, b = part[1] && part[1].v, n = a.length, byte = what === 'cloud', v = byte ? new Uint8Array(n) : a, join = JOIN[what];
      for (let i = 0; i < n; i++) { const x = join(a[i], b ? b[i] : 0); v[i] = byte ? (x >= 0 ? Math.min(100, Math.round(x)) : 255) : x; }
      const out = { g: part[0].g, v, none: byte ? 255 : NaN }; kept.set(key, out); held += v.byteLength; for (const [k, o] of kept) { if (held <= LIMIT || k === key) break; kept.delete(k); held -= o.v.byteLength; } return out;
    })(); busy.set(key, p); const done = () => busy.delete(key); p.then(done, done); return p;
  };
  // value at a grid position, blended from the four points around it. null off the edge or where the model has nothing
  M.sample = function (o, x, y) {
    const g = o.g; if (!inside(g, x, y)) return null; const i = Math.floor(x), j = Math.min(Math.floor(y), g.ny - 2), i0 = g.wrap ? i % g.nx : Math.min(i, g.nx - 2), i1 = g.wrap ? (i0 + 1) % g.nx : i0 + 1, u = x - (g.wrap ? i : i0), w = y - j, r = j * g.nx, a = o.v[r + i0], b = o.v[r + i1], c = o.v[r + g.nx + i0], d = o.v[r + g.nx + i1];
    if (o.none === 255 ? a === 255 || b === 255 || c === 255 || d === 255 : !(a + b + c + d === a + b + c + d)) return null; return (a * (1 - u) + b * u) * (1 - w) + (c * (1 - u) + d * u) * w;
  };
  M.at = (o, lat, lon) => M.sample(o, ...o.g.xy(lat, lon));
})(window.NG);
