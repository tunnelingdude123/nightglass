/* Checks the sums against published values. Needs Node and nothing else:  node tests/run.js
   Not part of the app; delete this folder if you never plan to change the code. */
'use strict';
const fs = require('fs'), vm = require('vm'), path = require('path'), root = path.join(__dirname, '..'), read = f => fs.readFileSync(path.join(root, f), 'utf8');
const mem = {}, g = { console, Date, Math, Intl, setTimeout, clearTimeout, TextEncoder, Promise, navigator: { language: 'en-US' }, localStorage: { getItem: k => k in mem ? mem[k] : null, setItem: (k, v) => { mem[k] = v; }, removeItem: k => { delete mem[k]; } } }; g.window = g; vm.createContext(g);
for (const f of ['lib/astronomy.browser.min.js', 'lib/satellite.min.js', 'js/util.js', 'data/dso.js', 'data/stars.js', 'data/doubles.js', 'js/astro.js', 'js/skyglow.js', 'js/seeing.js', 'js/sources.js', 'js/forecast.js', 'js/targets.js', 'js/score.js', 'js/progress.js', 'js/solar.js', 'js/sats.js', 'js/events.js', 'js/events-soon.js']) vm.runInContext(read(f), g, { filename: f });
const { NG, Astronomy: E } = g, U = NG.util, A = NG.astro, T = NG.targets, O = NG.solar, C = NG.score; NG.settings = { temp: 'C', wind: 'ms', dist: 'km', clock: '24', darkAt: -18, maxCloud: 25, maxGust: 9, minHours: 2, minAlt: 25, weights: {}, interest: 'deep' }; NG.sites = [{ id: 't' }];
let bad = 0; const ok = (c, m, x) => { if (!c) bad++; console.log((c ? 'ok    ' : 'FAIL  ') + m + (c || x === undefined ? '' : '   got ' + JSON.stringify(x))); }, near = (a, b, d, m) => ok(Math.abs(a - b) <= d, m, a), UTC = Date.UTC;

// Jupiter: Meeus, Astronomical Algorithms, example 43: System II longitude 72.74° on 16 December 1992 at 0h TD
near(O.jupiterCM(UTC(1992, 11, 16) - 59e3), 72.74, 1.5, 'Jupiter\'s central meridian');
{ // triple shadow transit of 24 January 2015
  const s = O.jupiterEvents(UTC(2015, 0, 24, 2), UTC(2015, 0, 24, 12)).filter(e => e.kind === 's'), f = n => s.find(e => e.name === n); near(f('Europa').a, UTC(2015, 0, 24, 6, 28), 2 * 6e4, 'Europa\'s shadow arrives, 2015 triple transit'); near(f('Io').b, UTC(2015, 0, 24, 6, 52), 2 * 6e4, 'Io\'s shadow leaves, 2015 triple transit'); ok(s.length === 3, 'three shadows');
}
{ // Moon: the point facing us must match the library's libration; the Sun must be overhead near 0° at full and 180° at new
  let m = 0; for (let i = 0; i < 40; i++) { const t = UTC(2026, 0, 1) + i * 9.1 * 864e5, l = E.Libration(new Date(t)), u = O.moonLight(t).us; m = Math.max(m, Math.abs(l.elat - u[0]), Math.abs(l.elon - u[1])); } ok(m < 0.05, 'Moon\'s libration', m);
  let q = E.SearchMoonQuarter(new Date(UTC(2026, 11, 1))); for (let i = 0; i < 4; i++) { near(Math.abs(U.mod(O.moonLight(q.time.date.getTime()).sun[1] - (180 - q.quarter * 90) + 180, 360) - 180), 0, 9, 'sunlight on the Moon at ' + ['new', 'first quarter', 'full', 'last quarter'][q.quarter]); q = E.NextMoonQuarter(q); }
}
ok(T.all.filter(o => o.m).length === 110 && T.all.filter(o => o.c).length === 109, 'all 110 Messier and 109 Caldwell objects'); ok(new Set(T.all.map(o => o.id)).size === T.all.length, 'no two objects share a name');
ok(T.all.filter(o => o.ds).every(o => A.constellation(o.ra, o.dec).symbol === o.con && NG.data.stars.some(s => A.sep(o.ra, o.dec, s[0], s[1]) < 0.12)), 'every double star sits on a catalogued star in its constellation');
ok(T.exact('m31').id === 'NGC 224' && T.exact('Caldwell 14') && T.exact('albireo').ds && !T.exact('nonsense'), 'names are understood'); ok(NG.progress.parse('M 42, NGC 869 and Albireo; clouds').length === 3, 'objects are picked out of a sentence');
{ // night scoring on made-up skies
  const site = { id: 't', lat: 35.2, lon: -111.6, tz: 'America/Phoenix', elev: 2100, sqm: 21.6 }, now = Date.now(), fake = (cloud, see) => { const t = [], h0 = Math.floor(now / 36e5) * 36e5; for (let i = -24; i < 264; i++) t.push(h0 + i * 36e5); const H = {}, fill = v => t.map(() => v); for (const m of ['gfs_global', 'ecmwf_ifs', 'icon_seamless']) H[m] = { cloud_cover: fill(cloud), wind_speed_10m: fill(1), wind_gusts_10m: fill(2), temperature_2m: fill(5), dew_point_2m: fill(-8), precipitation: fill(0) }; const f = NG.forecast.build(site, { om: { t, elev: 2100, m: H } }); f.seeing = fill(see).slice(0, f.n); f.nights.forEach(x => { x.marks = null; }); return f; };
  const clear = fake(3, 1.2), wet = fake(98, 1.2), rough = fake(3, 4), dk = f => f.nights.filter(x => !x.over && !x.partial).map(x => [x, C.night(f, x)]).filter(p => p[1]);
  const dark = dk(clear).filter(([x]) => x.sky.moonless > 4), moon = dk(clear).filter(([x]) => x.sky.illum > 0.9 && x.sky.moonless < 0.5); ok(dark.every(([, m]) => m.deep.v > 0.6), 'clear moonless nights suit galaxies'); ok(moon.every(([, m]) => m.deep.v < 0.35), 'full Moon nights do not'); ok(dk(wet).every(([, m]) => C.ORDER.every(k => m[k].v < 0.05)), 'overcast suits nothing'); ok(dk(rough).every(([, m], i) => m.planets.v <= dk(clear)[i][1].planets.v), 'shaky air hurts planets'); ok(C.best(wet) === null && C.best(clear), 'no best night when every night is bad');
}
{ // Great Red Spot, against theskylive.com's table for Christmas 2026
  const l = O.spotTransits(UTC(2026, 11, 24, 12), UTC(2026, 11, 27)), want = [[24, 21, 4], [25, 7, 0], [25, 16, 55], [26, 2, 51], [26, 12, 47], [26, 22, 42]]; ok(l.length === 6 && want.every((w, i) => Math.abs(l[i] - UTC(2026, 11, ...w)) < 5 * 6e4), 'Great Red Spot times', l.map(t => new Date(t)));
}
const soon = (async () => {
  // Lunar X, against published start times for 2025. Greenwich has the Moon up at some of them and not at others, but the times do not depend on that
  const V = NG.events, l = await V.sky({ lat: 51.5, lon: 0, tz: 'UTC', elev: 0, sqm: 18 }, UTC(2025, 0, 1), UTC(2025, 6, 1)), x = l.filter(e => e.kind === 'lunarx').map(e => e.t), want = [[0, 6, 17, 14], [1, 5, 8, 13], [2, 6, 22, 54], [3, 5, 12, 47], [4, 5, 1, 35], [5, 3, 13, 20]]; ok(x.length === 6 && want.every((w, i) => Math.abs(x[i] - UTC(2025, ...w)) < 15 * 6e4), 'Lunar X times', x.map(t => new Date(t)));
  // Moon over Antares on 4 January 2027 from the equator at 100° east: times from PyEphem, a separate library
  const o = V.occultation({ lat: 0, lon: 100, elev: 0 }, 'Star4', UTC(2027, 0, 4, 17)), p = V.occultation({ lat: -35, lon: 20, elev: 0 }, 'Star4', UTC(2027, 0, 4, 17)); near(o && o[0], UTC(2027, 0, 4, 0, 0, 58500), 2e4, 'the Moon covers Antares'); near(o && o[1], UTC(2027, 0, 4, 0, 0, 60800), 2e4, 'and uncovers it'); ok(p === null, 'but not from where it misses');
  // Algol, against Sky & Telescope: 19 December 2026 at 10:50 pm EST and 23 January 2022 at 1:46 UT
  const al = async (a, b) => (await V.sky({ lat: 40, lon: -75, tz: 'UTC', elev: 0 }, a, b)).filter(e => e.kind === 'algol').map(e => e.t); near((await al(UTC(2026, 11, 19), UTC(2026, 11, 21)))[0], UTC(2026, 11, 20, 3, 50), 6 * 6e4, 'Algol\'s minimum'); near((await al(UTC(2022, 0, 22), UTC(2022, 0, 24)))[0], UTC(2022, 0, 23, 1, 46), 6 * 6e4, 'and five years earlier');
  ok(l.every(e => V.TYPES.some(t => t.id === e.kind)) && Object.keys(V.KINDS).every(k => V.TYPES.some(t => t.id === k)), 'every kind of event has a filter');
})();
{ // every script the page loads must be in the offline list, and exist
  const page = [...read('index.html').matchAll(/(?:src|href)="((?:js|lib|data|css)\/[^"]+|icon[^"]+|manifest[^"]+)"/g)].map(m => m[1]), sw = {}; vm.runInNewContext(read('sw.js').replace('const V =', 'var V =').replace(', FILES =', '; var FILES ='), Object.assign(sw, { self: { addEventListener() {} } })); ok(page.every(f => fs.existsSync(path.join(root, f))), 'every file the page asks for exists'); const miss = page.filter(f => !sw.FILES.includes(f)); ok(!miss.length, 'and is kept for offline use', miss); ok(sw.FILES.every(f => f === './' || fs.existsSync(path.join(root, f))), 'nothing stale in the offline list');
}
soon.then(() => NG.events.year({ lat: 35.2, lon: -111.6, tz: 'America/Phoenix', elev: 2100, sqm: 21.6 }, 2027)).then(l => { const n = l.filter(e => e.kind === 'dark'); ok(n.length >= 11 && n.length <= 13 && n.every(e => new Date(e.key + 'T12:00Z').getUTCDay() === 6), 'one dark weekend a month, on a Saturday', n.map(e => e.key)); ok(!l.some(e => /NaN|undefined|null/.test(e.title + e.detail)), 'calendar text is clean'); console.log(bad ? '\n' + bad + ' failed' : '\nAll good'); process.exitCode = bad ? 1 : 0; });
