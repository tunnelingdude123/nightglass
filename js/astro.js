/* Sun, Moon, planets, comets and coordinates. Positions come from Astronomy Engine (Don Cross, MIT),
   which is good to about one arcminute; anything that needs thousands of evaluations uses plain spherical trig. */
(function (NG) {
  'use strict';
  const U = NG.util, E = window.Astronomy, X = NG.astro = {}, r = U.D2R, H = 3600e3;
  X.obs = s => new E.Observer(s.lat, s.lon, s.elev || 0);

  // Apparent sidereal time at the site, in degrees
  X.lst = (ms, lon) => U.mod(E.SiderealTime(new Date(ms)) * 15 + lon, 360);

  // Turns J2000 catalogue coordinates into coordinates of date, for one instant, reusable across many objects
  X.precessor = function (ms) {
    const m = E.Rotation_EQJ_EQD(new Date(ms)).rot;
    return function (ra, dec) {
      const cd = Math.cos(dec * r), x = cd * Math.cos(ra * r), y = cd * Math.sin(ra * r), z = Math.sin(dec * r);
      const X1 = m[0][0] * x + m[1][0] * y + m[2][0] * z, Y1 = m[0][1] * x + m[1][1] * y + m[2][1] * z, Z1 = m[0][2] * x + m[1][2] * y + m[2][2] * z;
      return [U.mod(Math.atan2(Y1, X1) / r, 360), Math.asin(U.clamp(Z1, -1, 1)) / r];
    };
  };
  // Altitude/azimuth from coordinates of date. No refraction.
  X.altaz = function (ra, dec, lst, lat) {
    const ha = (lst - ra) * r, d = dec * r, p = lat * r, sd = Math.sin(d), cd = Math.cos(d), sp = Math.sin(p), cp = Math.cos(p);
    const sa = sd * sp + cd * cp * Math.cos(ha);
    return [Math.asin(U.clamp(sa, -1, 1)) / r, U.mod(Math.atan2(-cd * Math.sin(ha), sd * cp - cd * sp * Math.cos(ha)) / r, 360)];
  };
  X.sep = (ra1, d1, ra2, d2) => { const s = Math.sin((d2 - d1) * r / 2) ** 2 + Math.cos(d1 * r) * Math.cos(d2 * r) * Math.sin((ra2 - ra1) * r / 2) ** 2; return 2 * Math.asin(Math.min(1, Math.sqrt(s))) / r; };
  X.airmass = a => a < 0 ? Infinity : 1 / Math.sin((a + 244 / (165 + 47 * Math.pow(a, 1.1))) * r); // Pickering 2002
  X.refraction = a => a < -1 ? 0 : 1.02 / Math.tan((a + 10.3 / (a + 5.11)) * r) / 60; // Saemundsson, degrees to add to a true altitude

  X.body = function (name, ms, site) { // RA/Dec of date, altitude (refracted), azimuth
    const t = new Date(ms), o = X.obs(site), q = E.Equator(name, t, o, true, true), h = E.Horizon(t, o, q.ra, q.dec, 'normal');
    return { ra: q.ra * 15, dec: q.dec, dist: q.dist, alt: h.altitude, az: h.azimuth };
  };
  X.moonPhase = ms => E.MoonPhase(new Date(ms)); // 0 new, 90 first quarter, 180 full
  X.moonIllum = ms => E.Illumination('Moon', new Date(ms)).phase_fraction;
  X.phaseName = function (p) {
    if (p < 6 || p > 354) return 'New Moon'; if (p < 84) return 'Waxing crescent'; if (p <= 96) return 'First quarter'; if (p < 174) return 'Waxing gibbous';
    if (p <= 186) return 'Full Moon'; if (p < 264) return 'Waning gibbous'; if (p <= 276) return 'Last quarter'; return 'Waning crescent';
  };

  // Everything about one night at one site. The night runs from local noon to the next local noon.
  const nightCache = new Map();
  X.night = function (site, key) {
    const ck = [site.lat, site.lon, site.elev, site.tz, key].join('|');
    if (nightCache.has(ck)) return nightCache.get(ck);
    const o = X.obs(site), t0 = U.keyNoon(key, site.tz), t1 = U.keyNoon(U.keyAdd(key, 1), site.tz), days = (t1 - t0) / 86400e3;
    const inside = t => { const v = t ? t.date.getTime() : null; return v != null && v >= t0 && v < t1 ? v : null; };
    const alt = (dir, a, from) => inside(E.SearchAltitude('Sun', o, dir, new Date(from || t0), days, a));
    const n = { key, t0, t1 };
    n.sunset = inside(E.SearchRiseSet('Sun', o, -1, new Date(t0), days));
    n.sunrise = inside(E.SearchRiseSet('Sun', o, +1, new Date(n.sunset || t0), days));
    n.civilDusk = alt(-1, -6); n.civilDawn = alt(1, -6, n.civilDusk);
    n.nautDusk = alt(-1, -12); n.nautDawn = alt(1, -12, n.nautDusk);
    n.astroDusk = alt(-1, -18); n.astroDawn = alt(1, -18, n.astroDusk);
    // lowest point of the Sun, for nights when it never reaches a threshold
    const am = E.SearchHourAngle('Sun', o, 12, new Date(t0)), lo = am.time.date.getTime(), best = am.hor.altitude;
    n.mid = lo; n.minSun = best;
    const span = (a, dusk, dawn) => dusk && dawn ? [dusk, dawn] : best < a ? [dusk || t0, dawn || t1] : null;
    n.dark = span(-18, n.astroDusk, n.astroDawn); n.naut = span(-12, n.nautDusk, n.nautDawn); n.down = span(-0.8, n.sunset, n.sunrise);
    n.moonrise = inside(E.SearchRiseSet('Moon', o, +1, new Date(t0), days)); n.moonset = inside(E.SearchRiseSet('Moon', o, -1, new Date(t0), days));
    n.phase = X.moonPhase(lo); n.illum = X.moonIllum(lo);
    n.moonless = 0; // hours of full darkness with the Moon down
    if (n.dark) {
      const up = X.body('Moon', n.dark[0], site).alt > 0; let isUp = up, cur = n.dark[0];
      const ev = [[n.moonrise, true], [n.moonset, false]].filter(e => e[0] && e[0] > n.dark[0] && e[0] < n.dark[1]).sort((a, b) => a[0] - b[0]);
      for (const [t, rise] of ev) { if (!isUp) n.moonless += t - cur; isUp = rise; cur = t; }
      if (!isUp) n.moonless += n.dark[1] - cur; n.moonless /= H; n.darkHours = (n.dark[1] - n.dark[0]) / H;
    } else n.darkHours = 0;
    if (nightCache.size > 500) nightCache.clear();
    nightCache.set(ck, n); return n;
  };
  // "Tonight" moves on to the coming evening as soon as the Sun is up
  X.tonight = function (site) { const now = Date.now(), k = U.nightKey(now, site.tz), n = X.night(site, k); return n.sunrise && now > n.sunrise ? U.keyAdd(k, 1) : k; };
  // The part of a night that counts as dark enough under the user's own setting
  X.darkSpan = (n) => (NG.settings.darkAt === -12 ? n.naut : n.dark) || null;

  // Rise, highest point and set of a fixed object during a night
  X.track = function (raJ, decJ, site, n, step) {
    const [ra, dec] = X.precessor(n.mid)(raJ, decJ), l0 = X.lst(n.t0, site.lon), rate = 360.98564736629 / 86400e3, out = [];
    for (let t = n.t0; t <= n.t1; t += step || 600e3) { const a = X.altaz(ra, dec, l0 + (t - n.t0) * rate, site.lat); out.push([t, a[0], a[1]]); }
    let tr = n.t0 + U.mod(ra - l0, 360) / rate; if (tr > n.t1) tr -= 360 / rate;
    return { ra, dec, pts: out, transit: tr, maxAlt: 90 - Math.abs(site.lat - dec) };
  };

  // ---------- planets ----------
  X.planets = ['Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune'];
  const DIAM = { Mercury: 6.74, Venus: 16.92, Mars: 9.36, Jupiter: 197.14, Saturn: 166.66, Uranus: 70.48, Neptune: 68.29 }; // equatorial diameter in arcsec at 1 au
  X.planetTonight = function (name, site, n) {
    const o = X.obs(site), g = (d, from) => { const t = E.SearchRiseSet(name, o, d, new Date(from), 1.1); return t ? t.date.getTime() : null; };
    const tr = E.SearchHourAngle(name, o, 0, new Date(n.t0)), il = E.Illumination(name, new Date(n.mid)), mid = X.body(name, n.mid, site), e = E.Elongation(name, new Date(n.mid));
    const span = n.naut || n.down || [n.t0, n.t1]; let bestAlt = -90, bestT = null, up = 0;
    for (let t = span[0]; t <= span[1]; t += 600e3) { const b = X.body(name, t, site); if (b.alt > bestAlt) { bestAlt = b.alt; bestT = t; } if (b.alt > 10) up += 1 / 6; }
    return { name, rise: g(1, n.t0), set: g(-1, n.t0), transit: tr.time.date.getTime(), transitAlt: tr.hor.altitude, mag: il.mag, size: DIAM[name] / mid.dist, frac: il.phase_fraction, ringTilt: il.ring_tilt, elong: e.elongation, side: e.visibility, bestAlt, bestT, hours: up, ra: mid.ra, dec: mid.dec, dist: mid.dist, con: E.Constellation(...j2000(name, n.mid)).name };
  };
  function j2000(name, ms) { const q = E.EquatorFromVector(E.GeoVector(name, new Date(ms), true)); return [q.ra, q.dec]; }
  X.j2000 = (name, ms) => { const q = j2000(name, ms); return [q[0] * 15, q[1]]; };
  X.constellation = (raDeg, dec) => E.Constellation(raDeg / 15, dec);
  X.jupiterMoons = function (ms) { // offsets from Jupiter in Jupiter equatorial radii: x + is east on the sky, y + is north
    const t = new Date(ms), J = E.GeoVector('Jupiter', t, true), jd = Math.hypot(J.x, J.y, J.z), back = new Date(ms - jd * 499.004784 * 1000), m = E.JupiterMoons(back), RJ = 71492 / 149597870.7;
    const u = [J.x / jd, J.y / jd, J.z / jd], e = [-u[1], u[0], 0], el = Math.hypot(e[0], e[1]); e[0] /= el; e[1] /= el;
    const nn = [u[1] * e[2] - u[2] * e[1], u[2] * e[0] - u[0] * e[2], u[0] * e[1] - u[1] * e[0]];
    // turn the view so Jupiter's equator lies flat, which is how observers draw it
    const ax = E.RotationAxis('Jupiter', back).north, a = Math.atan2(ax.x * e[0] + ax.y * e[1] + ax.z * e[2], ax.x * nn[0] + ax.y * nn[1] + ax.z * nn[2]);
    return ['io', 'europa', 'ganymede', 'callisto'].map(k => { const v = m[k], x = (v.x * e[0] + v.y * e[1] + v.z * e[2]) / RJ, y = (v.x * nn[0] + v.y * nn[1] + v.z * nn[2]) / RJ, z = (v.x * u[0] + v.y * u[1] + v.z * u[2]) / RJ;
      return { name: k[0].toUpperCase() + k.slice(1), x: x * Math.cos(a) - y * Math.sin(a), y: x * Math.sin(a) + y * Math.cos(a), behind: z > 0 }; });
  };

  // ---------- comets: two-body motion from Minor Planet Center elements, solved in universal variables so any eccentricity works ----------
  const GM = 0.01720209895 ** 2, OBL = 23.43928 * r;
  function stumpff(z) {
    if (Math.abs(z) < 1e-4) return [0.5 - z / 24 + z * z / 720, 1 / 6 - z / 120 + z * z / 5040];
    if (z > 0) { const s = Math.sqrt(z); return [(1 - Math.cos(s)) / z, (s - Math.sin(s)) / (s * z)]; }
    const s = Math.sqrt(-z); return [(Math.cosh(s) - 1) / -z, (Math.sinh(s) - s) / (s * -z)];
  }
  X.cometHelio = function (c, jd) { // heliocentric J2000 equatorial, au
    const dt = jd - c.T, al = (1 - c.e) / c.q, k = Math.sqrt(GM), M = k * dt; let s = Math.cbrt(6 * M) || 0; if (Math.abs(M / c.q) < Math.abs(s)) s = M / c.q;
    for (let i = 0; i < 60; i++) { const [C, S] = stumpff(al * s * s), f = c.e * s ** 3 * S + c.q * s - M, d = c.q + c.e * s * s * C, ds = f / d; s -= ds; if (Math.abs(ds) < 1e-11) break; }
    const [C, S] = stumpff(al * s * s), x = c.q - s * s * C, v0 = Math.sqrt(GM * (1 + c.e) / c.q), y = (dt - s ** 3 * S / k) * v0;
    const w = c.w * r, N = c.node * r, i = c.i * r, cw = Math.cos(w), sw = Math.sin(w), cN = Math.cos(N), sN = Math.sin(N), ci = Math.cos(i), si = Math.sin(i);
    const ex = (cN * cw - sN * sw * ci) * x + (-cN * sw - sN * cw * ci) * y, ey = (sN * cw + cN * sw * ci) * x + (-sN * sw + cN * cw * ci) * y, ez = sw * si * x + cw * si * y;
    return [ex, ey * Math.cos(OBL) - ez * Math.sin(OBL), ey * Math.sin(OBL) + ez * Math.cos(OBL)];
  };
  X.jd = ms => ms / 86400e3 + 2440587.5;
  X.comet = function (c, ms) { // geocentric astrometric J2000 position with light time, distances, predicted magnitude
    const tt = X.jd(ms) + 69.2 / 86400, e = E.HelioVector('Earth', new Date(ms)); let d = 1, p;
    for (let k = 0; k < 3; k++) { p = X.cometHelio(c, tt - d * 0.0057755183); d = Math.hypot(p[0] - e.x, p[1] - e.y, p[2] - e.z); }
    const g = [p[0] - e.x, p[1] - e.y, p[2] - e.z], R = Math.hypot(...p), re = Math.hypot(e.x, e.y, e.z);
    return { ra: U.mod(Math.atan2(g[1], g[0]) / r, 360), dec: Math.asin(g[2] / d) / r, delta: d, r: R, mag: c.H + 5 * Math.log10(d) + 2.5 * c.G * Math.log10(R), elong: Math.acos(U.clamp((re * re + d * d - R * R) / (2 * re * d), -1, 1)) / r };
  };

  // ---------- pole star and mount setup ----------
  X.poleStar = function (ms, site) {
    const yrs = (X.jd(ms) - 2451545) / 365.25, south = site.lat < 0;
    // Hipparcos positions with proper motion
    const s = south ? { name: 'Sigma Octantis', ra: 317.19517, dec: -88.95650, pr: 26.34, pd: 5.27, mag: 5.5 } : { name: 'Polaris', ra: 37.95456, dec: 89.26411, pr: 44.48, pd: -11.85, mag: 2.0 };
    const dec = s.dec + s.pd * yrs / 3.6e6, ra = s.ra + s.pr * yrs / 3.6e6 / Math.cos(dec * r), d = X.precessor(ms)(ra, dec), lst = X.lst(ms, site.lon);
    return { name: s.name, ra: d[0], dec: d[1], ha: U.mod(lst - d[0], 360), lst, sep: 90 - Math.abs(d[1]), south };
  };
})(window.NG);
