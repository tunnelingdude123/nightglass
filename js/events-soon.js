/* The finer-grained events, worked out night by night for the Events page: the Great Red Spot, Jupiter's moons and
   their shadows, stars and planets hidden by the Moon, planets passing stars, the Lunar X, Algol and a few more.
   The Calendar page keeps to the yearly ones in events.js. */
(function (NG) {
  'use strict';
  const U = NG.util, A = NG.astro, E = window.Astronomy, O = NG.solar, V = NG.events, MIN = 60e3, HR = 36e5, DAY = 864e5;
  const ms = t => t.date.getTime(), pause = () => new Promise(r => setTimeout(r)), wrap = d => U.mod(d + 180, 360) - 180;

  // id, name, group, shown until you choose otherwise, what it is
  V.TYPES = [
    ['moon', 'Moon phases', 'Moon', true, 'New, first quarter, full and last quarter'], ['dark', 'Dark weekends', 'Moon', true, 'The weekend nearest each new Moon'], ['occult', 'Hidden by the Moon', 'Moon', true, 'Bright stars and planets the Moon passes in front of'], ['lunarx', 'Lunar X', 'Moon', true, 'A few hours a month when crater rims light up as an X'], ['apsis', 'Nearest and farthest', 'Moon', false, 'Perigee and apogee'],
    ['meteor', 'Meteor showers', 'Sky', true, 'The night each shower peaks'], ['eclipse', 'Eclipses', 'Sky', true, 'Of the Sun and Moon'], ['close', 'Close pairings', 'Sky', true, 'The Moon, planets and bright stars near each other'], ['comet', 'Comets', 'Sky', true, 'Brighter comets at their nearest to the Sun'], ['algol', 'Algol fading', 'Sky', false, 'A star that visibly dims for a few hours'], ['season', 'Seasons', 'Sky', true, 'Equinoxes, solstices, and Earth nearest and farthest from the Sun'],
    ['spot', 'Great Red Spot', 'Jupiter', true, 'When it crosses the middle of the disc'], ['shadow', 'Moon shadows', 'Jupiter', true, 'Black dots crossing the disc'], ['jmoon', 'Moons', 'Jupiter', false, 'Moons crossing, hiding and fading into shadow'],
    ['planet', 'Best views', 'Planets', true, 'Oppositions, greatest elongations and Venus at its brightest'], ['station', 'Turning points', 'Planets', false, 'Where a planet starts or stops moving backwards'],
    ['mine', 'My events', 'Yours', true, 'Ones you added yourself']
  ].map(([id, label, group, on, about]) => ({ id, label, group, on, about }));

  // ---------- Jupiter, one night at a time ----------
  const nights = new Map();
  // the stretches of a night with the Sun 6° down and Jupiter at least 12° up
  function jupiterUp(site, n) {
    const s = n.civilDusk && n.civilDawn ? [n.civilDusk, n.civilDawn] : n.minSun < -6 ? [n.civilDusk || n.t0, n.civilDawn || n.t1] : null; if (!s) return [];
    const q = A.body('Jupiter', n.mid, site), l0 = A.lst(s[0], site.lon), out = []; let a = null, t = s[0]; const up = x => A.altaz(q.ra, q.dec, l0 + (x - s[0]) * 360.98564736629 / DAY, site.lat)[0] >= 12;
    for (; t < s[1]; t += 5 * MIN) { if (up(t)) { if (a == null) a = t; } else if (a != null) { out.push([a, t]); a = null; } } if (a != null) out.push([a, s[1]]); return out.filter(x => x[1] - x[0] > 20 * MIN);
  }
  V.jupiterNight = function (site, key) {
    const own = U.store.get('redspot'), id = [V.key(site, key), own ? own.lon + '/' + own.at : ''].join('|'); if (nights.has(id)) return nights.get(id);
    const out = [], tz = site.tz, T = t => U.time(t, tz, 'short'), at = t => { const b = A.body('Jupiter', t, site); return ' Jupiter is ' + Math.round(b.alt) + '° up in the ' + U.compass(b.az) + '.'; };
    for (const [a, b] of jupiterUp(site, A.night(site, key))) {
      for (const t of O.spotTransits(a, b)) out.push({ kind: 'spot', t, end: t + 50 * MIN, title: 'Great Red Spot crosses Jupiter', detail: 'In the middle of the disc then, and good for 50 minutes either side.' + at(t) });
      const ev = O.jupiterEvents(a, b), sh = ev.filter(e => e.kind === 's'), add = (kind, e, title, x) => { if (e.b - e.a < 5 * MIN) return; const m = U.clamp((e.a + e.b) / 2, a, b); out.push(Object.assign({ kind, t: e.a, end: e.b, title, detail: x + at(m) }, e.big ? { big: true } : null)); };
      const span = e => (e.startCut ? 'Already under way by ' + T(e.a) : 'From ' + T(e.a)) + (e.endCut ? ', and still going when Jupiter is lost from view.' : e.startCut ? ', until ' + T(e.b) + '.' : ' to ' + T(e.b) + '.');
      for (const e of sh) add('shadow', e, e.name + '\'s shadow crosses Jupiter', span(e));
      sh.forEach((p, i) => sh.slice(i + 1).forEach(q => { const o = { a: Math.max(p.a, q.a), b: Math.min(p.b, q.b), big: true }; if (o.a < o.b) add('shadow', o, 'Two shadows on Jupiter at once', p.name + ' and ' + q.name + ', together from ' + T(o.a) + ' to ' + T(o.b) + '.'); }));
      for (const e of ev.filter(e => e.kind === 't')) add('jmoon', e, e.name + ' crosses Jupiter', span(e));
      // behind the planet and in its shadow run together, so tell them as one
      const gone = []; for (const e of ev.filter(e => e.kind === 'o' || e.kind === 'e')) { const k = gone.find(q => q.moon === e.moon && q.b >= e.a - MIN); if (k) { if (e.b >= k.b) { k.b = e.b; k.endCut = e.endCut; } } else gone.push(Object.assign({}, e)); }
      for (const e of gone) if (e.startCut) { if (!e.endCut) out.push({ kind: 'jmoon', t: e.b, title: e.name + ' reappears beside Jupiter', detail: 'Back from behind the planet and its shadow.' + at(e.b) }); } else add('jmoon', e, e.name + (e.kind === 'o' ? ' goes behind Jupiter' : ' fades into Jupiter\'s shadow'), 'Gone at ' + T(e.a) + (e.endCut ? ', and not back before Jupiter is lost from view.' : ', back at ' + T(e.b) + '.'));
    }
    if (nights.size > 800) nights.clear(); nights.set(id, out); return out;
  };

  // ---------- the Moon and planets against the stars ----------
  // name, RA hours, Dec, light years, how wide it is in degrees (0 for a single star)
  const STARS = [['Aldebaran', 4.598678, 16.50930, 65, 0], ['Regulus', 10.139531, 11.96721, 79, 0], ['Spica', 13.419883, -11.16132, 250, 0], ['Antares', 16.490128, -26.43200, 550, 0], ['Pollux', 7.755264, 28.02620, 34, 0], ['Elnath', 5.438198, 28.60745, 134, 0], ['the Pleiades', 3.7900, 24.1167, 440, 0.9], ['the Beehive', 8.6733, 19.6667, 580, 0.6]].map(([name, ra, dec, ly, wide], i) => { const body = 'Star' + (i + 1); E.DefineStar(body, ra, dec, ly); return { name, body, wide }; });
  const gsep = (a, b, t) => { const d = new Date(t); return E.AngleBetween(E.GeoVector(a, d, true), E.GeoVector(b, d, true)); };
  const steps = new Map(), spot = (body, t) => { const k = body[0] === 'S' && body.startsWith('Star') ? body : body + t; let v = steps.get(k); if (!v) steps.set(k, v = E.GeoVector(body, new Date(t), true)); return v; }; // the search looks up the same places again and again, and stars stay put well enough
  function meetings(moving, body, from, to, step, limit, fn) { let p2 = null, p1 = null; for (let t = from - step; t <= to + step; t += step) { const s = E.AngleBetween(spot(moving, t), spot(body, t)); if (p2 != null && p1 < p2 && p1 <= s && p1 < limit + step / DAY * 15) { const x = V.golden(q => gsep(moving, body, q), t - 2 * step, t), m = gsep(moving, body, x); if (m < limit) fn(x, m); } p2 = p1; p1 = s; } }
  // when the Moon covers something as seen from the site: [disappears, reappears], or null
  V.occultation = function (site, body, near) {
    const f = t => { const m = A.body('Moon', t, site), q = A.body(body, t, site); return A.sep(m.ra, m.dec, q.ra, q.dec) - Math.asin(1737.4 / (m.dist * 149597870.7)) * U.R2D; };
    let c = near, best = Infinity; for (let t = near - 5 * HR; t <= near + 5 * HR; t += 10 * MIN) { const v = f(t); if (v < best) { best = v; c = t; } } if (best > 0.2) return null; c = V.golden(f, c - 10 * MIN, c + 10 * MIN); if (f(c) >= 0) return null;
    const edge = d => { let a = c, b = c + d * 2 * HR; while (Math.abs(b - a) > 5e3) { const m = (a + b) / 2; if (f(m) < 0) a = m; else b = m; } return (a + b) / 2; }; return [edge(-1), edge(1)];
  };
  function hidden(site, body, name, near, day) {
    const o = V.occultation(site, body, near); if (!o) return null; const T = t => U.time(t, site.tz, 'short'), look = o.map(t => { const m = A.body('Moon', t, site), sun = A.body('Sun', t, site).alt; return { t, up: m.alt > 3, dark: sun < -4, m }; }), seen = look.map(x => x.up && (x.dark || day)); if (!seen[0] && !seen[1]) return { kind: 'occult', t: o[0], end: o[1], hidden: true, title: 'Moon hides ' + name, detail: look.some(x => x.up) ? 'It happens in daylight here, from ' + T(o[0]) + ' to ' + T(o[1]) + '.' : 'The Moon is down here when it happens.' };
    const wax = A.moonPhase(near) < 180, say = [seen[0] && 'Disappears at ' + T(o[0]) + ' behind the ' + (wax ? 'dark' : 'bright') + ' edge', seen[1] && 'Reappears at ' + T(o[1]) + ' from the ' + (wax ? 'bright' : 'dark') + ' edge'].filter(Boolean).join('. '), v = seen[0] ? look[0] : look[1];
    return { kind: 'occult', t: o[0], end: o[1], bestT: v.t, big: true, day: !v.dark, title: 'Moon hides ' + name, detail: say + '. The Moon is ' + Math.round(v.m.alt) + '° up in the ' + U.compass(v.m.az) + '.' + (v.dark ? '' : ' This is in daylight, so use a telescope and keep it well away from the Sun.') };
  }
  const meets = new Map();
  V.sky = async function (site, from, to) { // everything here is cheap enough to do for the whole stretch at once
    const id = V.key(site, U.dateKey(from, site.tz) + U.dateKey(to, site.tz)); if (meets.has(id)) return meets.get(id);
    const out = [], tz = site.tz, T = t => U.time(t, tz, 'short'), push = e => { if (e) out.push(e); };
    const pair = (a, b, name, t, m, far) => { const v = V.best(a, site, U.nightKey(t, tz)); let d = m; if (v) { const p = A.body(a, v.t, site), q = A.body(b, v.t, site); d = A.sep(p.ra, p.dec, q.ra, q.dec); } return { kind: 'close', t, bestT: v && v.t, hidden: !v || d > far, title: a + (d < 0.9 && name.startsWith('the ') ? ' in ' : ' near ') + name, detail: v ? d.toFixed(1) + '° apart at ' + T(v.t) + ', ' + Math.round(v.alt) + '° up in the ' + U.compass(v.az) + '.' : 'Not up in a dark sky here that night.' }; };
    for (const s of STARS) { const l = []; meetings('Moon', s.body, from, to, DAY / 4, 5, (t, m) => l.push([t, m])); for (const [t, m] of l) { if (E.AngleFromSun(s.body, new Date(t)) < 14) continue; const o = !s.wide && m < 1.6 && hidden(site, s.body, s.name, t); if (o) push(o); if (!o || o.hidden) { const e = s.name !== 'Elnath' && pair('Moon', s.body, s.name, t, m, 4.5); if (e && !(e.hidden && e.bestT)) push(e); }; } await pause(); }
    for (const p of A.planets.slice(0, 5)) { const l = []; meetings('Moon', p, from, to, DAY / 4, 1.6, t => l.push(t)); for (const t of l) if (E.AngleFromSun(p, new Date(t)) > 10) push(hidden(site, p, p, t, p === 'Venus')); await pause(); }
    for (const p of A.planets.slice(0, 5)) { for (const s of STARS) meetings(p, s.body, from, to, DAY, 2.5, (t, m) => { if (E.AngleFromSun(p, new Date(t)) > 12) push(pair(p, s.body, s.name, t, m, 4)); }); await pause(); }
    // the X: sunrise on the rims of Blanchinus, La Caille and Purbach, which starts with the Sun just under their horizon. Set to match published start times
    { const f = t => O.sunAltOn(-25.5, 0.87, O.moonLight(t)) + 0.9; let p = null; for (let t = from - 6 * HR; t <= to; t += 6 * HR) { const v = f(t); if (p != null && p < 0 && v >= 0) { let a = t - 6 * HR, b = t; while (b - a > MIN) { const m = (a + b) / 2; if (f(m) < 0) a = m; else b = m; } let see = null; for (let x = a; x <= a + 4 * HR; x += 10 * MIN) { const m = A.body('Moon', x, site); if (m.alt > 10 && A.body('Sun', x, site).alt < -2) { see = see || [x, x, m]; see[1] = x; } }
      push({ kind: 'lunarx', t: a, end: a + 4 * HR, bestT: see && see[0], hidden: !see, title: 'Lunar X', detail: 'Lit for about four hours from ' + T(a) + '. ' + (see ? 'Look just south of the middle of the Moon, on the line between light and dark. The Moon is ' + Math.round(see[2].alt) + '° up in the ' + U.compass(see[2].az) + ' at ' + T(see[0]) + '.' : 'The Moon is down or the sky is bright here at the time.') }); } p = v; } await pause(); }
    let ap = E.SearchLunarApsis(new Date(from)); while (ms(ap.time) < to) { push({ kind: 'apsis', t: ms(ap.time), title: ap.kind ? 'Moon at its farthest' : 'Moon at its nearest', detail: Math.round(ap.dist_km).toLocaleString('en-US') + ' km away.' }); ap = E.NextLunarApsis(ap); }
    let pa = E.SearchPlanetApsis('Earth', new Date(from)); while (ms(pa.time) < to) { push({ kind: 'season', t: ms(pa.time), title: pa.kind ? 'Earth farthest from the Sun' : 'Earth nearest the Sun', detail: (pa.dist_au * 149.5978707).toFixed(1) + ' million km. It makes no difference you could notice.' }); pa = E.NextPlanetApsis('Earth', pa); }
    let vm = E.SearchPeakMagnitude('Venus', new Date(from)); while (ms(vm.time) < to) { push({ kind: 'planet', t: ms(vm.time), noTime: true, title: 'Venus at its brightest', detail: 'Magnitude ' + vm.mag.toFixed(1) + ', in the ' + E.Elongation('Venus', vm.time).visibility + ' sky.' }); vm = E.SearchPeakMagnitude('Venus', new Date(ms(vm.time) + 30 * DAY)); }
    for (const p of A.planets) { const lon = t => E.Ecliptic(E.GeoVector(p, new Date(t), true)).elon, v = t => wrap(lon(t + DAY / 4) - lon(t - DAY / 4)); let a = v(from); for (let t = from + 2 * DAY; t <= to + 2 * DAY; t += 2 * DAY) { const b = v(t); if (a * b < 0) { let lo = t - 2 * DAY, hi = t; while (hi - lo > HR) { const m = (lo + hi) / 2; if (v(m) * a > 0) lo = m; else hi = m; } if (lo >= from && lo < to) push({ kind: 'station', t: lo, noTime: true, title: p + (a > 0 ? ' starts moving backwards' : ' moves forwards again'), detail: a > 0 ? 'It stops against the stars and turns west for a while, as Earth overtakes it or is overtaken.' : 'It stops against the stars and turns east, its usual way.' }); } a = b; } await pause(); }
    // Algol: Sky & Telescope's minimum of 23 December 2026, 0:39 UT, and the period that joins it to their 2022 times
    { const P = 2.867338 * DAY, t0 = Date.UTC(2026, 11, 23, 0, 39), q = [47.0422, 40.9556]; for (let t = t0 + Math.ceil((from - t0) / P) * P; t < to; t += P) { const d = A.precessor(t)(q[0], q[1]), a = A.altaz(d[0], d[1], A.lst(t, site.lon), site.lat), dark = A.body('Sun', t, site).alt < -10, see = dark && a[0] > 15; push({ kind: 'algol', t, hidden: !see, title: 'Algol at its faintest', detail: 'Magnitude 3.4 instead of 2.1 for about two hours around ' + T(t) + '. ' + (see ? 'It is ' + Math.round(a[0]) + '° up in the ' + U.compass(a[1]) + '. Compare it with its neighbours in Perseus.' : dark ? 'Too low here.' : 'It happens in daylight here.') }); } }
    steps.clear(); const l = out.filter(e => (e.end || e.t) >= from && e.t < to); if (meets.size > 12) meets.clear(); meets.set(id, l); return l;
  };

  // what you need to see it: 1 eyes, 2 binoculars, 3 a telescope
  V.gear = e => e.kind === 'spot' || e.kind === 'shadow' || e.kind === 'jmoon' || e.kind === 'lunarx' || e.day || /Neptune/.test(e.title) ? 3 : e.kind === 'occult' || /Uranus|Beehive/.test(e.title) ? 2 : e.kind === 'comet' ? (e.mag < 5 ? 1 : e.mag < 9 ? 2 : 3) : 1;
  // Jupiter's nights are the bulk of the work and the list, and the Red Spot's drift makes far-off times doubtful
  V.JUPITER_DAYS = 90;
  // Everything from now for that many days, handed over in pieces as it is worked out. want(kind) says what is asked for, stop() ends it early.
  V.soon = async function (site, days, want, give, stop) {
    const now = Date.now(), today = U.dateKey(now, site.tz), t0 = U.keyNoon(today, site.tz) - 12 * HR, to = now + days * DAY, jup = want('spot') || want('shadow') || want('jmoon');
    if (jup) { let l = []; for (let i = -1; i < Math.min(days, V.JUPITER_DAYS); i++) { l = l.concat(V.jupiterNight(site, U.keyAdd(today, i))); await pause(); if (stop()) return; if (i === 6 || i % 30 === 29) give('jupiter', l); } give('jupiter', l); }
    const y0 = +today.slice(0, 4), y1 = U.parts(to, site.tz).year, far = await V.sky(site, t0, U.keyNoon(U.keyAdd(today, days + 1), site.tz)); if (stop()) return; give('sky', far);
    for (let y = y0; y <= y1; y++) { const l = await V.year(site, y); if (stop()) return; give('year' + y, l); }
    if (want('comet')) for (let y = y0; y <= y1; y++) try { const l = await V.comets(site, y); if (stop()) return; give('comet' + y, l); } catch (e) { return 'Comets did not load.'; }
  };
})(window.NG);
