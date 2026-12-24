/* The Moon and Jupiter up close: where sunlight is grazing the Moon tonight and which craters stand out in it,
   what Jupiter's moons and their shadows are doing, and when the Great Red Spot faces us. */
(function (NG) {
  'use strict';
  const U = NG.util, A = NG.astro, E = window.Astronomy, O = NG.solar = {}, r = U.D2R, MIN = 60e3, DAY = 864e5;
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit = a => { const d = Math.hypot(...a); return a.map(v => v / d); }, vec = v => [v.x, v.y, v.z];
  const wrap = d => U.mod(d + 180, 360) - 180;

  // Where a direction falls on a turning body: [latitude, angle east along the equator from the node], degrees
  function onBody(pole, dir) { const q = unit([-pole[1], pole[0], 0]), e = cross(pole, q); return [Math.asin(U.clamp(dot(dir, pole), -1, 1)) / r, Math.atan2(dot(dir, e), dot(dir, q)) / r]; }

  // ---------- the Moon ----------
  // Point on the Moon with the Sun overhead, and the point facing us, as [latitude, longitude east]
  O.moonLight = function (ms) {
    const t = new Date(ms), ax = E.RotationAxis('Moon', t), p = vec(ax.north), m = vec(E.GeoMoon(t)), s = vec(E.GeoVector('Sun', t, true)), W = ax.spin;
    const sun = onBody(p, unit([s[0] - m[0], s[1] - m[1], s[2] - m[2]])), us = onBody(p, unit(m.map(v => -v)));
    return { sun: [sun[0], wrap(sun[1] - W)], us: [us[0], wrap(us[1] - W)] };
  };
  // name, latitude, longitude east, how much people like it (1 to 3), what to look for
  O.FEATURES = [
    ['Copernicus', 9.6, -20.1, 3, 'Terraced walls and central peaks'], ['Tycho', -43.3, -11.4, 3, 'Young and sharp, source of the great rays'], ['Plato', 51.6, -9.4, 3, 'Dark, flat floor in a bright rim'],
    ['Clavius', -58.8, -14.1, 3, 'A huge crater with an arc of smaller ones inside'], ['Ptolemaeus', -9.3, -1.9, 2, 'A walled plain wider than 150 km'], ['Alphonsus', -13.4, -2.8, 2, 'Central peak and dark patches'], ['Arzachel', -18.2, -1.9, 2, 'Deep, with a sharp central peak'],
    ['Theophilus', -11.4, 26.4, 3, 'Big central mountain, overlapping Cyrillus'], ['Catharina', -18.1, 23.4, 1, 'The oldest of the Theophilus trio'], ['Eratosthenes', 14.5, -11.3, 2, 'At the end of the Apennines'], ['Archimedes', 29.7, -4.0, 2, 'Flooded floor beside two smaller craters'],
    ['Aristoteles', 50.2, 17.4, 2, 'Paired with Eudoxus'], ['Posidonius', 31.8, 29.9, 2, 'Cracked floor on the edge of Serenitatis'], ['Atlas and Hercules', 46.7, 41.8, 2, 'A fine pair in the northeast'], ['Langrenus', -8.9, 61.0, 2, 'Bright terraces near the edge'], ['Petavius', -25.4, 60.8, 2, 'A straight crack runs from its peak to the wall'],
    ['Messier', -1.9, 47.6, 2, 'Twin craters with a comet-like pair of rays'], ['Gassendi', -17.6, -40.1, 3, 'A maze of cracks on the shore of Humorum'], ['Kepler', 8.1, -38.0, 1, 'Small with a big splash of rays'], ['Aristarchus', 23.7, -47.5, 3, 'The brightest crater, beside a winding valley'],
    ['Schickard', -44.4, -55.1, 1, 'Two-toned floor in the southwest'], ['Grimaldi', -5.4, -68.4, 1, 'Very dark floor near the edge'], ['Bay of Rainbows', 44.1, -31.5, 3, 'A golden arc of mountains when dawn reaches it'], ['Straight Wall', -21.8, -7.8, 3, 'A 110 km fault. Black line at dawn, white at dusk'],
    ['Alpine Valley', 48.5, 3.2, 3, 'A straight gash through the Alps'], ['Hadley Rille', 25.7, 3.2, 2, 'Winding channel where Apollo 15 landed'], ['Hyginus Rille', 7.8, 6.3, 2, 'A crack strung with small pits'], ['Apennine Mountains', 19.0, -3.5, 3, 'Peaks up to 5 km, throwing long shadows'],
    ['Maurolycus', -42.0, 14.0, 2, 'Craters on craters in the southern highlands'], ['Albategnius', -11.2, 4.1, 1, 'Walled plain just past the meridian'], ['Walther', -33.1, 1.0, 1, 'Old, with an off-centre peak'], ['Pitatus', -29.9, -13.5, 1, 'Half-drowned on the shore of Nubium'],
    ['Bullialdus', -20.7, -22.2, 2, 'A miniature Copernicus'], ['Marius Hills', 12.5, -54.0, 1, 'Volcanic domes. Needs low Sun and steady air'], ['Mons Piton', 40.6, -1.1, 2, 'A lone peak casting a long spire of shadow'], ['Janssen', -45.0, 40.8, 1, 'A vast battered ruin'],
    ['Fracastorius', -21.4, 33.1, 1, 'A bay with its north wall missing'], ['Proclus', 16.1, 46.9, 1, 'Bright, with a lopsided fan of rays'], ['Cleomedes', 27.6, 55.5, 1, 'Just north of the Sea of Crises'], ['Taurus-Littrow', 20.2, 30.8, 1, 'Where Apollo 17 landed'], ['Sea of Tranquillity landing site', 0.7, 23.5, 1, 'Where Apollo 11 landed'], ['Rima Ariadaeus', 6.4, 14.0, 2, 'A 300 km trench'], ['Schröter\'s Valley', 26.2, -50.8, 2, 'The widest winding valley on the Moon']
  ];
  O.sunAltOn = (lat, lon, L) => Math.asin(U.clamp(Math.sin(lat * r) * Math.sin(L.sun[0] * r) + Math.cos(lat * r) * Math.cos(L.sun[0] * r) * Math.cos((lon - L.sun[1]) * r), -1, 1)) / r;
  O.moonFeatures = function (ms, max) { // low Sun throws long shadows, so features just inside the lit side look best
    const L = O.moonLight(ms), out = [];
    for (const [name, lat, lon, w, note] of O.FEATURES) {
      const h = O.sunAltOn(lat, lon, L), c = Math.acos(U.clamp(Math.sin(lat * r) * Math.sin(L.us[0] * r) + Math.cos(lat * r) * Math.cos(L.us[0] * r) * Math.cos((lon - L.us[1]) * r), -1, 1)) / r;
      if (h < 0.5 || h > 17 || c > 76) continue; out.push({ name, lat, lon, note, sun: h, dawn: wrap(L.sun[1] - lon) > 0, rank: w * (1 - Math.abs(h - 6) / 14) });
    }
    return out.sort((a, b) => b.rank - a.rank).slice(0, max || 8);
  };
  // maria as soft discs: latitude, longitude, radius in degrees, darkness
  const MARIA = [[33, -16, 18, 0.95], [44, -31, 5, 0.9], [27.5, 18, 11, 1], [10, 28, 10, 1], [5, 35, 10, 1], [14, 36, 8, 0.95], [1, 26, 6, 0.9], [8, 21, 7, 0.95], [17, 59, 8.2, 1], [-4, 50, 9, 0.85], [-12, 53, 8, 0.8], [3, 47, 6, 0.8], [-15, 35, 6.6, 0.85], [13, 4, 6, 0.75], [2, 1, 5, 0.55], [11, -9, 5.5, 0.7], [6, -30, 9, 0.75], [2, -19, 7, 0.65], [-10, -23, 8.5, 0.8], [-20, -14, 10.5, 0.8], [-17, -7, 6, 0.6], [-27, -21, 6.5, 0.7], [-24, -39, 7.6, 1],
    [22, -57, 13, 0.9], [8, -52, 14, 0.85], [15, -42, 9, 0.75], [-3, -44, 11, 0.8], [-11, -40, 7, 0.65], [34, -59, 11, 0.85], [46, -57, 8, 0.75], [54, -50, 6, 0.65], [57, -38, 5.5, 0.6], [59, -26, 5.5, 0.6], [59, -13, 5.5, 0.6], [57, 0, 5.5, 0.6], [56, 12, 5.5, 0.6], [55, 24, 5.5, 0.55], [54, 35, 5, 0.45], [-5.4, -68.4, 3.3, 1.1], [2, 86, 6, 0.6], [13, 86, 6, 0.6], [44, 28, 4.5, 0.4]];
  const RAYS = [[-43.3, -11.4, 3.2, 0.24], [-43.3, -11.4, 13, 0.08], [9.6, -20.1, 5, 0.2], [8.1, -38, 3.6, 0.2], [23.7, -47.5, 2.6, 0.32], [16.1, 46.9, 2.2, 0.2], [-8.9, 61, 3, 0.1], [-32.5, 54, 3.5, 0.14]];
  const ball = ([a, o]) => [Math.cos(a * r) * Math.cos(o * r), Math.cos(a * r) * Math.sin(o * r), Math.sin(a * r)];
  const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); }, sm = t => t * t * (3 - 2 * t);
  const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), a = sm(x - i), b = sm(y - j); return U.lerp(U.lerp(hash(i, j), hash(i + 1, j), a), U.lerp(hash(i, j + 1), hash(i + 1, j + 1), a), b); };
  // Draws the Moon as lit at that moment. view: eye (north up, Crisium right), mirror (star diagonal), turned (Newtonian)
  O.drawMoon = function (cv, size, ms, o) {
    o = o || {}; const c = U.canvas(cv, size, size), L = O.moonLight(ms), R = size / 2 - 3, px = Math.min(2, window.devicePixelRatio || 1), N = Math.round(size * px), im = new ImageData(N, N), sun = ball(L.sun), seas = MARIA.map(m => [ball(m), Math.cos(m[2] * 1.25 * r), Math.cos(m[2] * 0.75 * r), m[3]]), rays = RAYS.map(m => [ball(m), Math.cos(m[2] * r), m[3]]);
    const fx = o.view === 'mirror' || o.view === 'turned' ? -1 : 1, fy = o.view === 'turned' ? -1 : 1, la = L.us[0] * r, lo = L.us[1] * r;
    const ex = [-Math.sin(lo), Math.cos(lo), 0], ey = [-Math.sin(la) * Math.cos(lo), -Math.sin(la) * Math.sin(lo), Math.cos(la)], ez = ball(L.us);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const X = ((x + 0.5) / px - size / 2) / R * fx, Y = -((y + 0.5) / px - size / 2) / R * fy, d2 = X * X + Y * Y; if (d2 > 1.02) continue; const z = Math.sqrt(Math.max(0, 1 - d2)), p = [0, 1, 2].map(k => ex[k] * X + ey[k] * Y + ez[k] * z);
      // ragged shores: look the seas up at a point nudged by two sizes of noise
      const A1 = p[0] * 5 + 31, A2 = p[1] * 5 + 57, A3 = p[2] * 5 + 83, w = [noise(A2, A3) - 0.5 + (noise(A2 * 3.3, A3 * 3.3) - 0.5) * 0.5, noise(A3 + 9, A1) - 0.5 + (noise(A3 * 3.3, A1 * 3.3 + 7) - 0.5) * 0.5, noise(A1 + 5, A2 + 3) - 0.5 + (noise(A1 * 3.3 + 2, A2 * 3.3) - 0.5) * 0.5], pw = unit([p[0] + w[0] * 0.13, p[1] + w[1] * 0.13, p[2] + w[2] * 0.13]);
      let open = 1; for (const [q, c0, c1, k] of seas) { const v = dot(pw, q); if (v > c0) open *= 1 - Math.min(1, k) * sm(U.clamp((v - c0) / (c1 - c0), 0, 1)); } let alb = 0.9 - 0.39 * sm(U.clamp((1 - open - 0.3) / 0.45, 0, 1)) * (0.8 + 0.2 * (1 - open)); for (const [q, c0, k] of rays) { const v = dot(p, q); if (v > c0) alb += k * sm((v - c0) / (1 - c0)); }
      const lon = Math.atan2(p[1], p[0]) / r, lat = Math.asin(U.clamp(p[2], -1, 1)) / r, rough = noise(lon * 0.55 + 90, lat * 0.55 + 40) * 0.6 + noise(lon * 1.7, lat * 1.7 + 200) * 0.4, h = dot(p, sun) + (rough - 0.5) * 0.07;
      alb *= 0.9 + rough * 0.2; const lit = h <= 0 ? 0 : Math.min(1, h * 7) * (0.62 + 0.38 * Math.sqrt(h)), v = (lit * alb + 0.055) * 255, edge = U.clamp((1 - Math.sqrt(d2)) * R * px, 0, 1), k = (y * N + x) * 4;
      im.data[k] = v; im.data[k + 1] = v * 0.985; im.data[k + 2] = v * 0.95 + 4; im.data[k + 3] = edge * 255;
    }
    const tmp = document.createElement('canvas'); tmp.width = tmp.height = N; tmp.getContext('2d').putImageData(im, 0, 0); c.drawImage(tmp, 0, 0, size, size);
    O._xy = (lat, lon) => { const q = ball([lat, lon]); return [size / 2 + dot(q, ex) * R * fx, size / 2 - dot(q, ey) * R * fy]; };
    c.textBaseline = 'middle'; (o.marks || []).forEach((f, i) => { const [x, y] = O._xy(f.lat, f.lon); for (const [col, lw] of [['rgba(9,18,30,.75)', 4.5], ['#F2C14E', 2]]) { c.strokeStyle = col; c.lineWidth = lw; c.beginPath(); c.arc(x, y, 5.5, 0, 7); c.stroke(); } const right = x < size / 2, tx = x + (right ? 11 : -11); c.font = NG.draw.font(12, 700); c.textAlign = right ? 'left' : 'right'; c.lineWidth = 4; c.lineJoin = 'round'; c.strokeStyle = 'rgba(9,18,30,.85)'; c.strokeText(i + 1, tx, y); c.fillStyle = '#F2C14E'; c.fillText(i + 1, tx, y); });
  };

  // ---------- Jupiter ----------
  const MOONS = ['io', 'europa', 'ganymede', 'callisto'], RJ = 71492 / 149597870.7, FLAT = 0.93513;
  // offsets of the four moons from Jupiter's centre in Jupiter radii, seen from here or from the Sun, equator level
  // Jupiter's own place and tilt change slowly, so they are worked out every three hours and joined up in between, which is five times quicker
  const NODE = 3 * 36e5, nodes = new Map(), slow = k => { let v = nodes.get(k); if (!v) { const t = k * NODE, g = vec(E.GeoVector('Jupiter', new Date(t), true)), back = new Date(t - Math.hypot(...g) * 499.004784e3); v = [g, vec(E.HelioVector('Jupiter', back)), vec(E.RotationAxis('Jupiter', back).north)]; if (nodes.size > 4000) nodes.clear(); nodes.set(k, v); } return v; };
  let lastMoons = null; const moonsAt = back => { if (!lastMoons || lastMoons[0] !== back) lastMoons = [back, E.JupiterMoons(new Date(back))]; return lastMoons[1]; };
  function frameOf(ms, fromSun) {
    const k = Math.floor(ms / NODE), f = ms / NODE - k, p = slow(k), q = slow(k + 1), [g, sun, pole] = p.map((v, i) => v.map((x, j) => U.lerp(x, q[i][j], f))), back = ms - Math.hypot(...g) * 499.004784e3, u = unit(fromSun ? sun : g);
    const north = unit(pole.map((v, k) => v - dot(pole, u) * u[k])), east = cross(north, u); // both square to the line of sight
    const m = moonsAt(back), l = MOONS.map(k => { const v = vec(m[k]); return { x: dot(v, east) / RJ, y: dot(v, north) / RJ, z: dot(v, u) / RJ }; }); return Object.assign(l, { east, north, u });
  }
  O.jupState = function (ms) { // for each moon: t in front of the disc, o behind it, s shadow on the disc, e in Jupiter's shadow
    const a = frameOf(ms), b = frameOf(ms, true), on = q => q.x * q.x + (q.y / FLAT) ** 2 < 1; return a.map((q, i) => ({ t: on(q) && q.z < 0, o: on(q) && q.z > 0, s: on(b[i]) && b[i].z < 0, e: on(b[i]) && b[i].z > 0 }));
  };
  // the four moons in Jupiter radii from its centre, east and north as Jupiter's equator lies, and whether each can be seen; and the way its north points (J2000)
  O.jupMoons = ms => { const a = frameOf(ms), st = O.jupState(ms); return { north: a.north, moons: a.map((q, i) => ({ name: MOONS[i][0].toUpperCase() + MOONS[i].slice(1), x: q.x, y: q.y, seen: !st[i].o && !st[i].e })) }; };
  O.shadowSpots = function (ms) { // where each moon's shadow falls on the disc, as we see it
    const a = frameOf(ms), b = frameOf(ms, true); return b.map((q, i) => { const d = q.x * q.x + (q.y / FLAT) ** 2; if (d >= 1 || q.z > 0) return null; const z = -Math.sqrt(1 - d), p = [0, 1, 2].map(k => q.x * b.east[k] + q.y * b.north[k] + z * b.u[k]); return dot(p, a.u) < 0 ? { i, x: dot(p, a.east), y: dot(p, a.north) } : null; }).filter(Boolean);
  };
  // Jupiter as a small telescope shows it, north up and east left: belts, the Red Spot, moons in transit and their shadows
  O.drawJupiter = function (cv, size, ms) {
    const c = U.canvas(cv, size, size), R = size * 0.4, m = size / 2, a = frameOf(ms), belts = [[90, 52, '#B9A88F'], [52, 38, '#CDBBA0'], [38, 28, '#C2A98A'], [28, 20, '#E6D8BF'], [20, 7, '#A9805F'], [7, -7, '#EFE4CE'], [-7, -21, '#A47A5A'], [-21, -33, '#E2D3B9'], [-33, -42, '#BFA788'], [-42, -90, '#B4A48D']];
    c.fillStyle = '#0B1420'; c.fillRect(0, 0, size, size); c.save(); c.beginPath(); c.ellipse(m, m, R, R * FLAT, 0, 0, 7); c.clip(); for (const [n, s, col] of belts) { const y0 = m - Math.sin(n * r) * R * FLAT, y1 = m - Math.sin(s * r) * R * FLAT; c.fillStyle = col; c.fillRect(0, y0, size, y1 - y0 + 0.6); }
    const d = wrap(O.spotLon(ms) - O.jupiterCM(ms)); if (Math.abs(d) < 88) { const k = Math.cos(22 * r) * R; c.fillStyle = '#C4694A'; c.beginPath(); c.ellipse(m - Math.sin(d * r) * k, m + Math.sin(22 * r) * R * FLAT, Math.max(0.6, R * 0.13 * Math.cos(d * r)), R * 0.075, 0, 0, 7); c.fill(); }
    const g = c.createRadialGradient(m, m, R * 0.5, m, m, R); g.addColorStop(0, 'rgba(11,20,32,0)'); g.addColorStop(1, 'rgba(11,20,32,.55)'); c.fillStyle = g; c.fillRect(0, 0, size, size); for (const s of O.shadowSpots(ms)) { c.fillStyle = '#0A0705'; c.beginPath(); c.arc(m - s.x * R, m - s.y * R, R * [0.032, 0.03, 0.045, 0.042][s.i] + 0.6, 0, 7); c.fill(); } c.restore();
    a.forEach((q, i) => { const x = m - q.x * R, y = m - q.y * R; if (x < 3 || x > size - 3 || (q.z > 0 && q.x * q.x + (q.y / FLAT) ** 2 < 1)) return; c.fillStyle = '#FFFDF4'; c.beginPath(); c.arc(x, y, R * [0.026, 0.022, 0.037, 0.034][i] + 0.6, 0, 7); c.fill(); c.strokeStyle = 'rgba(11,20,32,.6)'; c.lineWidth = 0.8; c.stroke(); });
  };
  O.SHOWS = { t: 'crosses in front of Jupiter', s: 'shadow crosses Jupiter', o: 'goes behind Jupiter', e: 'fades into Jupiter\'s shadow' };
  O.jupiterEvents = function (from, to) { // [{moon, kind, a, b, startCut, endCut}] with edges good to half a minute
    const step = 4 * MIN, out = [], open = {}, at = O.jupState; let prev = null, pt = from;
    const edge = (lo, hi, i, k, was) => { while (hi - lo > 20e3) { const m = (lo + hi) / 2; if (at(m)[i][k] === was) lo = m; else hi = m; } return (lo + hi) / 2; };
    for (let t = from; ; t = Math.min(to, t + step)) {
      const s = at(t); for (let i = 0; i < 4; i++) for (const k of ['t', 's', 'o', 'e']) { const id = i + k, now = s[i][k], was = prev ? prev[i][k] : null; if (was === null) { if (now) open[id] = { moon: i, kind: k, a: from, startCut: true }; } else if (now !== was) { const x = edge(pt, t, i, k, was); if (now) open[id] = { moon: i, kind: k, a: x }; else if (open[id]) { open[id].b = x; out.push(open[id]); delete open[id]; } } }
      if (t >= to) break; prev = s; pt = t;
    }
    for (const id in open) out.push(Object.assign(open[id], { b: to, endCut: true })); return out.sort((a, b) => a.a - b.a).map(e => Object.assign(e, { name: ['Io', 'Europa', 'Ganymede', 'Callisto'][e.moon] }));
  };
  // System II longitude in the middle of the disc as seen from here (IAU rotation, light time allowed for)
  O.jupiterCM = function (ms) {
    const g = vec(E.GeoVector('Jupiter', new Date(ms), true)), back = ms - Math.hypot(...g) * 499.004784e3, p = vec(E.RotationAxis('Jupiter', new Date(back)).north), d = E.MakeTime(new Date(back)).tt;
    return U.mod(43.3 + 870.270 * d - onBody(p, unit(g.map(v => -v)))[1], 360);
  };
  // The spot drifts. Sky & Telescope's figure for 1 June 2026 was 91° with 1.75° a month; a reading you enter replaces it.
  O.spotLon = function (ms) { const own = U.store.get('redspot'), b = own || { lon: 91, at: Date.UTC(2026, 5, 1) }; return U.mod(b.lon + 1.75 * (ms - b.at) / (30.44 * DAY), 360); };
  O.spotTransits = function (from, to) { const out = [], rate = 870.27 / DAY; let t = from + U.mod(O.spotLon(from) - O.jupiterCM(from), 360) / rate; while (t <= to) { for (let k = 0; k < 3; k++) t += wrap(O.spotLon(t) - O.jupiterCM(t)) / rate; if (t >= from && t <= to) out.push(t); t += 360 / rate; } return out; };
})(window.NG);
