/* Visible passes of ISS, Tiangong and Hubble, with SGP4 (satellite.js). A pass counts when the satellite is above 10°,
   in sunlight, and the observer's sky is dark. */
(function (NG) {
  'use strict';
  const U = NG.util, A = NG.astro, L = window.satellite, E = window.Astronomy, P = NG.sats = {}, r = U.D2R;
  function sunDir(ms) { const v = E.RotateVector(E.Rotation_EQJ_EQD(new Date(ms)), E.GeoVector('Sun', new Date(ms), true)), d = Math.hypot(v.x, v.y, v.z); return [v.x / d, v.y / d, v.z / d, d * 149597870.7]; }
  P.at = function (rec, ms, site, sun) {
    const d = new Date(ms), pv = L.propagate(rec, d); if (!pv || !pv.position || Number.isNaN(pv.position.x)) return null;
    const p = pv.position, look = L.ecfToLookAngles({ longitude: site.lon * r, latitude: site.lat * r, height: (site.elev || 0) / 1000 }, L.eciToEcf(p, L.gstime(d)));
    const s = sun || sunDir(ms), dot = p.x * s[0] + p.y * s[1] + p.z * s[2], perp = Math.hypot(p.x - dot * s[0], p.y - dot * s[1], p.z - dot * s[2]);
    return { t: ms, alt: look.elevation / r, az: U.mod(look.azimuth / r, 360), range: look.rangeSat, lit: dot > 0 || perp > 6378, p, s };
  };
  function mag(q, std, site, ms) { // phase angle at the satellite between Sun and observer
    const g = L.gstime(new Date(ms)), o = L.ecfToEci(L.geodeticToEcf({ longitude: site.lon * r, latitude: site.lat * r, height: (site.elev || 0) / 1000 }), g);
    const a = [q.s[0], q.s[1], q.s[2]], b = [(o.x - q.p.x) / q.range, (o.y - q.p.y) / q.range, (o.z - q.p.z) / q.range], ph = Math.acos(U.clamp(a[0] * b[0] + a[1] * b[1] + a[2] * b[2], -1, 1));
    return std - 15 + 5 * Math.log10(q.range) - 2.5 * Math.log10(Math.sin(ph) + (Math.PI - ph) * Math.cos(ph));
  }
  P.passes = function (sat, tle, site, from, to) {
    const rec = L.twoline2satrec(tle[0], tle[1]), out = [], coarse = 60e3; let up = false, start = 0;
    const alt = t => { const q = P.at(rec, t, site, [1, 0, 0]); return q ? q.alt : -90; };
    for (let t = from; t <= to; t += coarse) {
      const a = alt(t) > 0; if (a && !up) { up = true; start = t - coarse; }
      if (!a && up) {
        up = false; const path = []; for (let s = start; s <= t; s += 10e3) { const q = P.at(rec, s, site); if (q && q.alt > 0) path.push(q); }
        const mid = path[Math.floor(path.length / 2)]; if (!mid) continue; const sky = A.body('Sun', mid.t, site).alt; if (sky > -4) continue;
        const vis = path.filter(q => q.lit && q.alt >= 10); if (vis.length < 3) continue;
        const top = vis.reduce((m, q) => q.alt > m.alt ? q : m), last = vis[vis.length - 1], next = path[path.indexOf(last) + 1];
        out.push({ sat: sat.name, id: sat.id, start: vis[0], top, end: last, mag: mag(top, sat.std, site, top.t), fades: !!(next && !next.lit && last.alt > 12), sunAlt: sky, path: path.filter(q => q.alt > 0).map(q => ({ t: q.t, alt: q.alt, az: q.az, lit: q.lit })) });
      }
    }
    return out;
  };
  P.epoch = tle => { const y = +tle[0].slice(18, 20), d = +tle[0].slice(20, 32); return Date.UTC(y < 57 ? 2000 + y : 1900 + y, 0, 1) + (d - 1) * 86400e3; };
  P.all = async function (site, days) {
    const tle = await NG.sources.tle(), from = Date.now() - 600e3, out = [];
    for (const s of NG.sources.SATS) if (tle[s.id]) { out.push(...P.passes(s, tle[s.id], site, from, from + days * 86400e3)); await new Promise(res => setTimeout(res)); }
    return { passes: out.sort((a, b) => a.start.t - b.start.t), age: Math.max(...Object.values(tle).map(t => Date.now() - P.epoch(t))) };
  };
})(window.NG);
