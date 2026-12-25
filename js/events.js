/* Astronomical calendar. Everything is computed for the chosen site, so it works for any year without updates.
   Meteor showers: International Meteor Organization working list (2027 calendar), timed from solar longitude. */
(function (NG) {
  'use strict';
  const U = NG.util, A = NG.astro, E = window.Astronomy, V = NG.events = {}, DAY = 86400e3;
  // name, solar longitude of peak (J2000), radiant RA/Dec, speed km/s, population index, zenithal hourly rate, active from/to
  V.SHOWERS = [
    ['Quadrantids', 283.15, 230, 49, 41, 2.1, 80, 'Dec 28', 'Jan 12'], ['Alpha Centaurids', 319.4, 211, -58, 58, 2.0, 6, 'Jan 31', 'Feb 20'], ['Lyrids', 32.32, 271, 34, 49, 2.1, 18, 'Apr 14', 'Apr 30'],
    ['Eta Aquariids', 45.5, 338, -1, 66, 2.4, 50, 'Apr 19', 'May 28'], ['Southern Delta Aquariids', 128, 340, -16, 41, 2.5, 25, 'Jul 12', 'Aug 23'], ['Alpha Capricornids', 128, 307, -10, 23, 2.5, 5, 'Jul 3', 'Aug 15'],
    ['Perseids', 140, 48, 58, 59, 2.2, 110, 'Jul 17', 'Aug 24'], ['Aurigids', 158.6, 91, 39, 66, 2.5, 6, 'Aug 28', 'Sep 5'], ['September Epsilon Perseids', 166.7, 48, 40, 64, 2.5, 8, 'Sep 5', 'Sep 21'],
    ['Draconids', 195.4, 263, 56, 20, 2.6, 5, 'Oct 6', 'Oct 10'], ['Orionids', 208, 95, 16, 66, 2.5, 20, 'Oct 2', 'Nov 7'], ['Southern Taurids', 223, 52, 15, 27, 2.3, 7, 'Sep 20', 'Nov 20'],
    ['Northern Taurids', 230, 58, 22, 29, 2.3, 5, 'Oct 20', 'Dec 10'], ['Leonids', 235.27, 152, 22, 71, 2.5, 15, 'Nov 6', 'Nov 30'], ['Puppid-Velids', 255, 123, -45, 44, 2.9, 10, 'Dec 1', 'Dec 15'],
    ['Sigma Hydrids', 257, 125, 2, 58, 3.0, 7, 'Dec 3', 'Dec 20'], ['Geminids', 262.2, 112, 33, 35, 2.6, 150, 'Dec 4', 'Dec 20'], ['Ursids', 270.7, 217, 76, 33, 2.8, 10, 'Dec 17', 'Dec 26']
  ];
  V.KINDS = { moon: 'Moon phases', dark: 'Dark weekends', meteor: 'Meteor showers', eclipse: 'Eclipses', planet: 'Planets', close: 'Close pairings', season: 'Seasons', comet: 'Comets', mine: 'My events' };
  const ms = t => t.date.getTime(), up = (name, site, key, floor) => { // best altitude of a body on a given night while the sky is at least in deep twilight
    const n = A.night(site, key), s = n.naut || n.civilDusk && n.civilDawn && [n.civilDusk, n.civilDawn] || n.down; if (!s) return null; let b = null;
    const q = A.body(name, (s[0] + s[1]) / 2, site), l0 = A.lst(s[0], site.lon);
    for (let t = s[0]; t <= s[1]; t += 15 * 60e3) { const p = A.altaz(q.ra, q.dec, l0 + (t - s[0]) * 360.98564736629 / DAY, site.lat); if (p[0] > (floor || 5) && (!b || p[0] > b.alt)) b = { t, alt: p[0], az: p[1] }; } return b;
  };
  function golden(f, a, b) { const g = 0.6180339887; let c = b - g * (b - a), d = a + g * (b - a), fc = f(c), fd = f(d); while (b - a > 60e3) { if (fc < fd) { b = d; d = c; fd = fc; c = b - g * (b - a); fc = f(c); } else { a = c; c = d; fc = fd; d = a + g * (b - a); fd = f(d); } } return (a + b) / 2; }
  V.best = up; V.golden = golden;
  const vecs = {}; const vec = (n, t, base) => { // planets move slowly enough to average between whole days; the Moon does not
    const k = n + t; if (vecs[k]) return vecs[k]; const half = n !== 'Moon' && Math.abs(U.mod((t - base) / DAY, 1) - 0.5) < 0.01;
    if (half) { const a = vec(n, t - DAY / 2, base), b = vec(n, t + DAY / 2, base); return vecs[k] = new E.Vector((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2, a.t); }
    return vecs[k] = E.GeoVector(n, new Date(t), true);
  };
  const ang = (a, b, t) => E.AngleBetween(E.GeoVector(a, new Date(t), true), E.GeoVector(b, new Date(t), true));

  const memo = new Map();
  // meteor rates depend on how dark the site is, and the text carries clock times
  V.key = (site, year) => [site.lat.toFixed(2), site.lon.toFixed(2), site.tz, site.sqm || '', (NG.settings || {}).clock, year].join('|');
  V.year = async function (site, year) {
    const k = V.key(site, year); if (memo.has(k)) return memo.get(k);
    const p = build(site, year); memo.set(k, p); return p;
  };
  const pause = () => new Promise(r => setTimeout(r));
  async function build(site, year) {
    const t0 = U.fromLocal(year, 1, 1, 0, 0, site.tz), t1 = U.fromLocal(year + 1, 1, 1, 0, 0, site.tz), o = A.obs(site), tz = site.tz, T = t => U.time(t, tz, 'short'), out = [];
    const add = (kind, t, title, detail, extra) => { if (t >= t0 && t < t1) out.push(Object.assign({ kind, t, key: U.dateKey(t, tz), title, detail: detail || '' }, extra)); };
    // Moon phases, with perigee for the big and small full Moons
    let q = E.SearchMoonQuarter(new Date(t0 - 2 * DAY)); const names = ['New Moon', 'First quarter', 'Full Moon', 'Last quarter'];
    while (ms(q.time) < t1) { const t = ms(q.time); let d = 'At ' + T(t) + '.', ti = names[q.quarter]; if (q.quarter === 2 || q.quarter === 0) { const km = E.GeoMoon(q.time).Length() * 149597870.7; if (q.quarter === 2) { d += ' ' + Math.round(km / 1000) + ',000 km away.'; if (km < 360000) d += ' One of the closest full Moons of the year.'; } } add('moon', t, ti, d, { q: q.quarter }); q = E.NextMoonQuarter(q); }
    // the weekend nearest each new Moon, for planning trips
    for (const e of out.filter(e => e.q === 0)) { const k = U.nightKey(e.t, tz), d = U.mod(5 - new Date(k).getUTCDay() + 3, 7) - 3, f = A.night(site, U.keyAdd(k, d)), s = A.night(site, U.keyAdd(k, d + 1)); if (f.moonless + s.moonless > 2) add('dark', (s.dark || [s.mid])[0], 'Dark weekend', 'Dark with no Moon for ' + U.dur(f.moonless) + ' on Friday and ' + U.dur(s.moonless) + ' on Saturday.'); await pause(); }
    await pause();
    const se = E.Seasons(year); add('season', ms(se.mar_equinox), 'March equinox', 'At ' + T(ms(se.mar_equinox)) + '.'); add('season', ms(se.jun_solstice), 'June solstice', site.lat >= 0 ? 'Shortest night of the year.' : 'Longest night of the year.'); add('season', ms(se.sep_equinox), 'September equinox', 'At ' + T(ms(se.sep_equinox)) + '.'); add('season', ms(se.dec_solstice), 'December solstice', site.lat >= 0 ? 'Longest night of the year.' : 'Shortest night of the year.');
    // eclipses
    let le = E.SearchLunarEclipse(new Date(t0 - DAY));
    while (ms(le.peak) < t1) {
      const t = ms(le.peak), half = Math.max(le.sd_partial, le.kind === 'penumbral' ? le.sd_penum : 0) * 60e3, a = [t - half, t, t + half].map(x => A.body('Moon', x, site).alt), seen = a.filter(x => x > 0).length;
      const where = seen === 3 ? 'All of it is visible from here.' : seen ? 'Part of it is visible from here.' : 'Below the horizon here.', nm = le.kind[0].toUpperCase() + le.kind.slice(1);
      add('eclipse', t, nm + ' lunar eclipse', (le.kind === 'total' ? 'Total from ' + T(t - le.sd_total * 60e3) + ' to ' + T(t + le.sd_total * 60e3) + ', partial from ' + T(t - half) + '. ' : le.kind === 'partial' ? 'From ' + T(t - half) + ' to ' + T(t + half) + '. ' : 'A faint shading, deepest at ' + T(t) + '. ') + where, { hidden: !seen, big: le.kind !== 'penumbral' && !!seen }); le = E.NextLunarEclipse(le.peak);
    }
    let gs = E.SearchGlobalSolarEclipse(new Date(t0 - DAY)); const locals = []; let ls = E.SearchLocalSolarEclipse(new Date(t0 - DAY), o); while (ms(ls.peak.time) < t1) { locals.push(ls); ls = E.NextLocalSolarEclipse(ls.partial_end.time, o); }
    while (ms(gs.peak) < t1) {
      const t = ms(gs.peak), l = locals.find(x => Math.abs(ms(x.peak.time) - t) < DAY && Math.max(x.peak.altitude, x.partial_begin.altitude, x.partial_end.altitude) > 0), nm = gs.kind[0].toUpperCase() + gs.kind.slice(1);
      if (l) add('eclipse', ms(l.peak.time), nm + ' solar eclipse', 'From here it is ' + (l.kind === 'total' ? 'total, ' : l.kind === 'annular' ? 'annular, ' : 'partial, covering ') + Math.round(l.obscuration * 100) + '% of the Sun' + (l.kind === 'partial' ? '' : ' covered') + '. ' + T(ms(l.partial_begin.time)) + ' to ' + T(ms(l.partial_end.time)) + '. Use a certified solar filter.', { big: true });
      else add('eclipse', t, nm + ' solar eclipse', (U.ok(gs.latitude) ? 'Greatest near ' + Math.abs(gs.latitude).toFixed(0) + '°' + (gs.latitude < 0 ? 'S ' : 'N ') + Math.abs(gs.longitude).toFixed(0) + '°' + (gs.longitude < 0 ? 'W' : 'E') + '. ' : '') + 'Not visible from here.', { hidden: true }); gs = E.NextGlobalSolarEclipse(gs.peak);
    }
    await pause();
    // meteor showers
    const prec = 0.0139697 * (year - 2000 + 0.5);
    for (const [name, lam, ra, dec, v, pi, zhr, a0, a1] of V.SHOWERS) for (const s0 of [t0 - 5 * DAY]) {
      const st = E.SearchSunLongitude(U.mod(lam + prec, 360), new Date(s0), 375); if (!st) continue; const t = ms(st); if (t < t0 || t >= t1) continue;
      let best = null; for (const dk of [-1, 0]) { const n = A.night(site, U.keyAdd(U.dateKey(t, tz), dk)), d = n.dark || n.naut; if (!d) continue; const pr = A.precessor(n.mid)(ra, dec);
        for (let x = d[0]; x <= d[1]; x += 20 * 60e3) { const al = A.altaz(pr[0], pr[1], A.lst(x, site.lon), site.lat)[0]; if (al < 3) continue; const off = Math.abs(x - t) / DAY, lm = Math.min(6.5, NG.glow.nelm(NG.glow.zenith({ sqm: site.sqm || 21, sunAlt: -30, moonAlt: A.body('Moon', x, site).alt, moonPhase: A.moonPhase(x), k: 0.25 }))), rate = zhr * Math.pow(10, -(zhr > 50 ? 0.4 : 0.15) * off) * Math.sin(al * U.D2R) / Math.pow(pi, 6.5 - lm); if (!best || rate > best.rate) best = { rate, t: x, key: n.key }; } }
      const il = A.moonIllum(t); add('meteor', t, name + ' peak', (best ? 'Best from here around ' + T(best.t) + ' on ' + U.day(best.t, tz) + ', about ' + Math.max(1, Math.round(best.rate)) + ' an hour under your sky. ' : 'The radiant stays below the horizon here. ') + 'Moon ' + Math.round(il * 100) + '% lit. Active ' + a0 + ' to ' + a1 + '.', { hidden: !best, big: zhr >= 50 && !!best, radiant: { ra, dec }, bestT: best && best.t });
    }
    await pause();
    // oppositions, conjunctions and elongations
    for (const p of ['Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune']) { let t = E.SearchRelativeLongitude(p, 0, new Date(t0 - DAY)); if (ms(t) < t1) { const il = E.Illumination(p, t), b = A.body(p, ms(t), site); const size = { Mars: 9.36, Jupiter: 197.14, Saturn: 166.66, Uranus: 70.48, Neptune: 68.29 }[p] / b.dist; add('planet', ms(t), p + ' at opposition', 'Up all night, magnitude ' + il.mag.toFixed(1) + ', ' + size.toFixed(1) + '″ across.', { big: p !== 'Uranus' && p !== 'Neptune' }); } }
    for (const p of ['Mercury', 'Venus']) { let e = E.SearchMaxElongation(p, new Date(t0 - DAY)); while (e && ms(e.time) < t1) { add('planet', ms(e.time), p + ' farthest from the Sun', e.elongation.toFixed(0) + '° out in the ' + e.visibility + ' sky, the best time to catch it' + (e.visibility === 'evening' ? ' after sunset.' : ' before sunrise.')); e = E.SearchMaxElongation(p, new Date(ms(e.time) + 20 * DAY)); } }
    await pause();
    // close pairings: Moon with planets, planets with each other
    const PL = ['Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune'];
    const scan = async (a, b, step, limit, fn) => { let p2 = null, p1 = null; for (let t = t0 - step; t <= t1 + step; t += step) { const s = E.AngleBetween(vec(a, t, t0), vec(b, t, t0)); if (p1 != null && p2 != null && p1 < p2 && p1 <= s && p1 < limit + 14) { const tm = golden(x => ang(a, b, x), t - 2 * step, t), sm = ang(a, b, tm); if (sm < limit) fn(tm, sm); } p2 = p1; p1 = s; } };
    for (const p of PL.slice(0, 5)) { await scan('Moon', p, DAY / 2, 5, (t, s) => { const key = U.nightKey(t, tz), b = up(p, site, key), el = E.AngleFromSun(p, new Date(t)); if (el < 12) return; let near = null; if (b) { const m = A.body('Moon', b.t, site), q = A.body(p, b.t, site); near = A.sep(m.ra, m.dec, q.ra, q.dec); } add('close', t, 'Moon near ' + p, 'Closest at ' + T(t) + ', ' + s.toFixed(1) + '° apart. ' + (b ? 'From here they are ' + near.toFixed(1) + '° apart at ' + T(b.t) + ', ' + Math.round(b.alt) + '° up in the ' + U.compass(b.az) + '.' : 'Not up in a dark sky here that night.'), { hidden: !b || near > 9, bestT: b && b.t }); }); await pause(); }
    for (let i = 0; i < PL.length; i++) for (let j = i + 1; j < PL.length; j++) { await scan(PL[i], PL[j], DAY, 2.5, (t, s) => { if (E.AngleFromSun(PL[i], new Date(t)) < 12) return; const b = up(PL[i], site, U.nightKey(t, tz)); add('close', t, PL[i] + ' and ' + PL[j] + ' ' + (s < 1 ? Math.round(s * 60) + '′' : s.toFixed(1) + '°') + ' apart', b ? 'Best from here at ' + T(b.t) + ', ' + Math.round(b.alt) + '° up in the ' + U.compass(b.az) + '.' : 'Too close to twilight here to see well.', { hidden: !b, big: s < 1 && !!b, bestT: b && b.t }); }); if (j % 3 === 0) await pause(); }
    for (const k in vecs) delete vecs[k];
    return out.sort((a, b) => a.t - b.t);
  }
  // comets nearest the Sun that year, if they are predicted to get brighter than magnitude 11
  V.comets = async (site, year) => (await NG.sources.comets()).filter(c => !/-[A-Z]{1,2}\/|^A\//.test(c.name)).map(c => { const t = (c.T - 2440587.5) * DAY, mag = A.comet(c, t).mag; return mag < 11 && new Date(t).getUTCFullYear() === year ? { kind: 'comet', t, mag, key: U.dateKey(t, site.tz), title: c.name + ' nearest the Sun', detail: 'Predicted magnitude ' + mag.toFixed(1) + ' at ' + c.q.toFixed(2) + ' au from the Sun. Comets often miss their predictions.' } : null; }).filter(Boolean);
  V.mine = () => U.store.get('events', []);

  // ---------- iCalendar export ----------
  const stamp = t => new Date(t).toISOString().replace(/[-:]/g, '').replace(/\.\d+/, ''), escI = s => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
  const fold = l => { const out = []; let s = l; while (new TextEncoder().encode(s).length > 74) { let n = 74; while (new TextEncoder().encode(s.slice(0, n)).length > 73) n--; out.push(s.slice(0, n)); s = ' ' + s.slice(n); } out.push(s); return out.join('\r\n'); };
  // things with no hour of their own: {day, days} for V.ics, or null. A dark weekend is Friday and Saturday night
  V.allDay = (e, tz) => e.kind === 'dark' ? { day: U.keyAdd(U.nightKey(e.t, tz), -1), days: 2 } : e.kind === 'comet' || e.noTime ? { day: U.dateKey(e.t, tz), days: 1 } : null;
  V.ics = function (list, name) { // list: {from, to?, title, detail?, where?, alarm? minutes, often? can happen twice in a day, day? and days? instead of from}
    const l = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Nightglass//EN', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:' + escI(name || 'Nightglass')];
    const used = {}, date = k => k.replace(/-/g, '');
    list.forEach(e => { // the same event has to get the same UID every time, or exporting again fills the calendar with copies
      const id = (e.day ? date(e.day) : e.often ? stamp(Math.round(e.from / 3600e3) * 3600e3).slice(0, 11) : stamp(e.from).slice(0, 8)) + '-' + ([...e.title + '|' + (e.where || '')].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7) >>> 0), n = used[id] = (used[id] || 0) + 1;
      l.push('BEGIN:VEVENT', 'UID:' + id + (n > 1 ? '-' + n : '') + '@nightglass', 'DTSTAMP:' + stamp(Date.now()), ...(e.day ? ['DTSTART;VALUE=DATE:' + date(e.day), 'DTEND;VALUE=DATE:' + date(U.keyAdd(e.day, e.days))] : ['DTSTART:' + stamp(e.from), 'DTEND:' + stamp(e.to || e.from + 3600e3)]), 'SUMMARY:' + escI(e.title)); if (e.detail) l.push('DESCRIPTION:' + escI(e.detail)); if (e.where) l.push('LOCATION:' + escI(e.where)); if (e.alarm) l.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + escI(e.title), 'TRIGGER:-PT' + e.alarm + 'M', 'END:VALARM'); l.push('END:VEVENT'); });
    l.push('END:VCALENDAR'); return l.map(fold).join('\r\n') + '\r\n';
  };
})(window.NG);
