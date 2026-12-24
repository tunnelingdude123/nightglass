/* Asks every live service once and checks that what the app reads from it is still there. The other tests use made-up weather, so
   they cannot notice when a real service changes. Needs Node and a connection:  node tests/feeds.js
   GitHub runs it once a week. A failure means a service has changed, not that the code broke. One that is only busy or out of reach is
   marked "missed" instead: GitHub's machines share their addresses, so free services often turn them away. */
'use strict';
const fs = require('fs'), vm = require('vm'), path = require('path'), root = path.join(__dirname, '..'), AGENT = 'nightglass-feed-check', pause = ms => new Promise(r => setTimeout(r, ms));
const live = (url, o) => fetch(url, Object.assign({}, o, { headers: Object.assign({ 'User-Agent': AGENT }, o && o.headers) })), mem = {}, g = { console, Date, Math, Intl, setTimeout, clearTimeout, TextEncoder, AbortController, Promise, Response, Blob, DecompressionStream, fetch: live, navigator: { language: 'en-US' }, localStorage: { getItem: k => k in mem ? mem[k] : null, setItem: (k, v) => { mem[k] = v; }, removeItem: k => { delete mem[k]; } } }; g.window = g; vm.createContext(g);
for (const f of ['lib/astronomy.browser.min.js', 'js/util.js', 'js/astro.js', 'js/skyglow.js', 'js/seeing.js', 'js/sources.js', 'js/models.js']) vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), g, { filename: f });
const NG = g.NG, S = NG.sources, M = NG.models, HOUR = 36e5, site = { lat: 31.96, lon: -111.6, elev: 2096 }; NG.settings = { weights: {} }; // Kitt Peak, inside every US service

const some = a => Array.isArray(a) && a.some(v => typeof v === 'number' && !isNaN(v)), need = (o, keys, what) => { const l = keys.filter(k => !some(o[k])); if (l.length) throw new Error((what ? what + ' has' : 'has') + ' no ' + l.join(', ')); }, must = (c, m) => { if (!c) throw new Error(m); };
const picture = async url => { const r = await live(url), b = await r.arrayBuffer(); must(r.ok && /^image\//.test(r.headers.get('content-type')) && b.byteLength > 100, 'HTTP ' + r.status + ', ' + r.headers.get('content-type')); }, MAP = 'https://services.arcgisonline.com/ArcGIS/rest/services/', GIBS = 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/', then = (min, step) => new Date(Math.floor((Date.now() - min * 6e4) / (step * 6e4)) * step * 6e4).toISOString().slice(0, 19) + 'Z';
const grid = (id, what) => async () => { const t = Math.floor(Date.now() / HOUR) * HOUR + 6 * HOUR, p = await M.plan(id, t, t); must(p, 'no run found'); const v = M.at(await M.grid(id, p.run, p.hours[0], what), 39, -95); must(v != null && !isNaN(v), 'no value over Kansas'); };
const FEEDS = {
  'Open-Meteo, cloud and ground': async () => { const r = await S.clouds(site), ids = S.MODELS.filter(m => m.kind === 'om').map(m => m.id); must(!r.gone.length, 'no longer knows ' + r.gone.join(', ')); const none = ids.filter(m => !r.m[m]); must(!none.length, 'nothing from ' + none.join(', ')); need(r.m.gfs_global, ['cloud_cover', 'cloud_cover_low', 'cloud_cover_mid', 'cloud_cover_high', 'temperature_2m', 'dew_point_2m', 'relative_humidity_2m', 'wind_speed_10m', 'wind_gusts_10m', 'precipitation'], 'GFS'); },
  'Open-Meteo, how it refuses a model': async () => { const e = await S.get('https://api.open-meteo.com/v1/forecast?latitude=32&longitude=-111&hourly=cloud_cover&models=gfs_global,not_a_model').then(() => null, x => x); if (e && e.status !== 400) throw e; must(e && e.status === 400 && e.message.split(/\W+/).includes('not_a_model'), 'expected HTTP 400 naming the model, got ' + (e ? e.status + ' ' + e.message : 'an answer')); },
  'Open-Meteo, rain chance and vapour': async () => need(await S.extras(site), ['pop', 'vis', 'pwv', 'wx', 'pres']),
  'Open-Meteo, upper air': async () => { const r = await S.upper(site); for (const [id, n] of S.UPPER) { must(some(r.J[id]), 'no turbulence from ' + n); must(some(r.jet[id]), 'no jet stream from ' + n); } },
  'Open-Meteo, smoke and haze': async () => need(await S.air(site), ['aod', 'dust', 'pm']),
  'Open-Meteo, time zone and elevation': async () => { const r = await S.place(site.lat, site.lon); must(NG.util.validTz(r.tz) && r.elev > 500, JSON.stringify(r)); },
  'Open-Meteo, place search': async () => { const r = (await S.search('Flagstaff'))[0]; must(r && r.name && r.region && NG.util.validTz(r.tz) && some([r.lat]) && some([r.lon]), JSON.stringify(r)); },
  'MET Norway': async () => need(await S.metno(site), ['t', 'c', 'lo', 'mi', 'hi', 'ws', 'temp', 'dew', 'rh', 'rain']),
  'MET Norway, gusts near home': async () => need(await S.metno({ lat: 59.91, lon: 10.75 }), ['gust']), // not every region has them
  'National Weather Service, sky cover': async () => { const r = await S.nws(site); need(r, ['t', 'c']); must(r.office, 'no office'); },
  'National Weather Service, airport reports': async () => { const p = (await S.get('https://api.weather.gov/points/' + site.lat + ',' + site.lon)).properties, f = (await S.get(p.observationStations)).features; must(f.length && f[0].properties.stationIdentifier && f[0].geometry.coordinates.length === 2, 'no stations'); const o = (await S.get(f[0].id + '/observations/latest')).properties; must(o.timestamp && 'cloudLayers' in o && 'temperature' in o && 'windSpeed' in o, 'report has lost a field'); },
  'NOAA, Kp forecast': async () => { const r = await S.kp(); must(r.length > 10 && some(r.map(o => o.kp)), 'no Kp values'); },
  'NOAA, 27-day outlook': async () => { const r = await S.kp27(); must(r.length > 20 && r.every(o => o.t && some([o.kp])), 'not understood'); },
  'NOAA, aurora': async () => { const r = await S.aurora(); must(r.at > Date.now() - 864e5 && some(r.g) && r.g.some(v => v > 0), 'empty map'); },
  'NOAA, solar wind': async () => { const r = await S.solar(), t = JSON.stringify(r); must(r.w && r.m && r.f, t); must('proton_speed' in r.w && 'bz_gsm' in r.m && 'flux' in r.f, t); },
  'CelesTrak orbits': async () => { const t = await S.get('https://celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=TLE', 'text'); must(/^1 25544/m.test(t) && /^2 25544/m.test(t), t.slice(0, 80)); },
  'The spare orbit service': async () => { const r = await S.get('https://tle.ivanstanojevic.me/api/tle/25544'); must(/^1 25544/.test(r.line1) && /^2 25544/.test(r.line2), JSON.stringify(r).slice(0, 80)); },
  'Minor Planet Center comets': async () => { const r = await S.comets(); must(r.length > 100 && r.every(c => c.name && c.q > 0 && c.T > 2.4e6), 'not understood'); },
  'Object names (Sesame)': async () => { const r = await S.resolve('M 31'); must(r && Math.abs(r.ra - 10.685) < 0.05 && Math.abs(r.dec - 41.269) < 0.05, JSON.stringify(r)); },
  'Light pollution atlas': async () => { const v = await S.sqm(site.lat, site.lon); must(v > 19 && v < 22.1, 'read ' + v); }, 'Light pollution map': () => picture(S.lpTileUrl.replace('{z}', 3).replace('{x}', 1).replace('{y}', 3)),
  'HRRR cloud map': grid('hrrr', 'cloud'), 'National Blend cloud map': grid('nbm', 'cloud'), ...Object.fromEntries(['cloud', 'jet', 'dew', 'wind'].map(w => ['GFS ' + w + ' map', grid('gfs', w)])),
  'RainViewer radar': async () => { const r = await S.get('https://api.rainviewer.com/public/weather-maps.json'), p = r.radar.past; must(p.length > 5 && p[0].time && p[0].path && r.host, 'no frames'); await picture(r.host + p[p.length - 1].path + '/256/3/2/3/2/1_1.png'); },
  'NASA satellite pictures': () => picture(GIBS + 'GOES-East_ABI_Band13_Clean_Infrared/default/' + then(120, 10) + '/GoogleMapsCompatible_Level6/3/3/2.png'),
  'EUMETSAT pictures': () => picture('https://view.eumetsat.int/geoserver/wms?service=WMS&request=GetMap&version=1.3.0&layers=mtg_fd:ir105_hrfi&styles=&format=image/png&transparent=true&crs=EPSG:3857&width=256&height=256&bbox=0,0,5009377,5009377&time=' + then(120, 10)),
  'Sky photos': () => picture('https://alasky.cds.unistra.fr/hips-image-services/hips2fits?hips=CDS%2FP%2FDSS2%2Fcolor&width=200&height=150&fov=1&projection=TAN&coordsys=icrs&rotation_angle=0&ra=10.68&dec=41.27&format=jpg'),
  'Base maps, Esri': async () => { for (const l of ['Canvas/World_Dark_Gray_Base', 'Canvas/World_Light_Gray_Base', 'World_Street_Map', 'World_Topo_Map', 'World_Imagery', 'Reference/World_Boundaries_and_Places', 'Reference/World_Transportation']) await picture(MAP + l + '/MapServer/tile/5/12/8'); },
  'Base map, NASA': () => picture(GIBS + 'BlueMarble_ShadedRelief_Bathymetry/default/GoogleMapsCompatible_Level8/5/12/8.jpeg')
};
const away = e => [408, 429, 500, 502, 503, 504].includes(e.status) || /^timed out|^HTTP (429|5\d\d)/.test(e.message) || /TIMEOUT|ECONNRESET|ECONNREFUSED|EAI_AGAIN|UND_ERR_SOCKET/.test(e.cause && e.cause.code); // busy or out of reach, which says nothing about what it would have answered
(async () => {
  let bad = 0, missed = 0; for (const [name, check] of Object.entries(FEEDS)) {
    let err; for (let i = 0; i < 2; i++) { try { await check(); err = null; break; } catch (e) { err = e; if (!i) await pause(+process.env.WAIT || 20e3); } } // a second go, since any service can stumble once
    const gone = err && away(err), line = name + (err ? ': ' + err.message + (err.cause ? ' (' + (err.cause.code || err.cause.message) + ')' : '') : ''); if (gone) missed++; else if (err) bad++; console.log((!err ? 'ok    ' : gone ? 'missed ' : 'FAIL  ') + line); if (err && process.env.CI) console.log('::' + (gone ? 'warning' : 'error') + '::' + line);
  }
  console.log('\n' + (bad ? bad + ' of ' + Object.keys(FEEDS).length + ' feeds need a look' : missed ? 'Nothing has changed in the ones that answered' : 'All good') + (missed ? ', ' + missed + ' could not be asked' : '')); process.exit(bad ? 1 : 0);
})();
