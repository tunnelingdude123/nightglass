/* Every outside data source. Each fetcher caches its answer, so moving around the app never re-downloads anything
   and an earlier forecast still shows when you are offline. */
(function (NG) {
  'use strict';
  const U = NG.util, S = NG.sources = {}, MIN = 60e3;

  // kind: om = Open-Meteo model, met = MET Norway, nws = US National Weather Service
  S.MODELS = [
    { id: 'gfs_hrrr', name: 'HRRR', org: 'NOAA', kind: 'om', about: '3 km, US only, next 48 hours' },
    { id: 'ncep_nbm_conus', name: 'NBM', org: 'NOAA', kind: 'om', about: 'National Blend of Models, 2.5 km, US' },
    { id: 'gfs_global', name: 'GFS', org: 'NOAA', kind: 'om', about: 'Global, 11 km, all ten nights' },
    { id: 'nws', name: 'NWS office', org: 'NOAA', kind: 'nws', about: 'The local US forecast office\'s own sky cover' },
    { id: 'gem_seamless', name: 'GEM', org: 'Canada', kind: 'om', about: 'HRDPS 2.5 km, then RDPS 10 km, then global' },
    { id: 'ecmwf_ifs', name: 'ECMWF', org: 'Europe', kind: 'om', about: 'IFS, global, 9 km' },
    { id: 'icon_seamless', name: 'ICON', org: 'Germany', kind: 'om', about: 'DWD, 2 km in central Europe, 11 km elsewhere' },
    { id: 'ukmo_seamless', name: 'UKMO', org: 'UK', kind: 'om', about: 'Met Office, 2 km in the UK, 10 km elsewhere' },
    { id: 'meteofrance_seamless', name: 'ARPEGE', org: 'France', kind: 'om', about: 'Météo-France, next four nights' },
    { id: 'metno', name: 'MET Norway', org: 'Norway', kind: 'met', w: 0.5, about: 'Own model in the Nordics, ECMWF elsewhere, so it counts half' },
    { id: 'ecmwf_aifs025_single', name: 'AIFS', org: 'Europe', kind: 'om', w: 0, about: 'ECMWF\'s AI model, 25 km' },
    { id: 'jma_seamless', name: 'JMA', org: 'Japan', kind: 'om', w: 0, about: '5 km in Japan, 55 km elsewhere' },
    { id: 'cma_grapes_global', name: 'CMA', org: 'China', kind: 'om', w: 0, about: 'Global, 15 km' }
  ];
  S.UPPER = [['gfs_global', 'GFS'], ['ecmwf_ifs025', 'ECMWF'], ['icon_seamless', 'ICON'], ['gem_seamless', 'GEM']];
  S.weight = id => { const w = (NG.settings.weights || {})[id], m = S.MODELS.find(x => x.id === id); return w != null ? w : m.w != null ? m.w : 1; };
  S.status = {}; // id -> {ok, at, stale, err}

  async function get(url, type, ms) {
    const c = new AbortController(), t = setTimeout(() => c.abort(), ms || 25000);
    try {
      const r = await fetch(url, { signal: c.signal });
      if (!r.ok) {
        let why = 'HTTP ' + r.status; try { const j = await r.json(); why = j.reason || j.detail || why; } catch (e) { /* not JSON */ }
        const err = new Error(why); err.status = r.status; throw err;
      }
      return type === 'text' ? await r.text() : type === 'buffer' ? await r.arrayBuffer() : await r.json();
    } catch (e) { throw e.name === 'AbortError' ? new Error('timed out') : e; } finally { clearTimeout(t); }
  }
  S.get = get;
  // cached(key, max age, loader): fresh copy if we have one, otherwise load, otherwise the old copy marked stale
  const inflight = {};
  async function cached(key, age, load, force) {
    const hit = await U.cache.get(key), id = key.split('|')[0];
    if (hit && !force && Date.now() - hit.at < age) { S.status[id] = { ok: true, at: hit.at }; return hit.v; }
    if (inflight[key]) return inflight[key];
    inflight[key] = (async () => {
      try { const v = await load(); await U.cache.set(key, v); S.status[id] = { ok: true, at: Date.now() }; return v; }
      catch (e) {
        S.status[id] = { ok: false, at: hit && hit.at, err: e.message, gone: e.status === 404 };
        if (hit && Date.now() - hit.at < 72 * 3600e3 && e.status !== 404) { S.status[id].stale = true; return hit.v; }
        throw e;
      } finally { delete inflight[key]; }
    })();
    return inflight[key];
  }
  S.cached = cached;
  const at = s => s.lat.toFixed(3) + ',' + s.lon.toFixed(3), q = s => 'latitude=' + s.lat.toFixed(4) + '&longitude=' + s.lon.toFixed(4);
  const OM = 'https://api.open-meteo.com/v1/forecast?';
  const r1 = a => a && a.map(v => v == null ? null : Math.round(v * 10) / 10);

  // ---------- weather. Always asked for in GMT, so hours line up between services even in half-hour time zones ----------
  const SURF = ['cloud_cover', 'cloud_cover_low', 'cloud_cover_mid', 'cloud_cover_high', 'temperature_2m', 'dew_point_2m', 'relative_humidity_2m', 'wind_speed_10m', 'wind_gusts_10m', 'precipitation'];
  S.clouds = (site, force) => cached('om|' + at(site), 45 * MIN, async () => {
    const all = S.MODELS.filter(m => m.kind === 'om').map(m => m.id); let ids = all, j;
    while (!j) try { j = await get(OM + q(site) + '&hourly=' + SURF.join(',') + '&models=' + ids.join(',') + '&past_days=1&forecast_days=11&wind_speed_unit=ms&timeformat=unixtime&timezone=GMT'); }
    catch (e) { // one model it no longer knows makes it refuse all of them. The error names it, so ask again without; failing that, ask for the three that matter most
      if (e.status !== 400) throw e; const named = e.message.split(/\W+/), left = ids.filter(m => !named.includes(m)), core = ['gfs_global', 'ecmwf_ifs', 'icon_seamless']; if (left.length < ids.length && left.length) ids = left; else if (ids.length > core.length) ids = core; else throw e;
    }
    const out = { t: j.hourly.time.map(t => t * 1000), elev: j.elevation, m: {}, gone: all.filter(m => !ids.includes(m)) };
    for (const id of ids) { const o = {}; let any = false; for (const v of SURF) { const a = j.hourly[v + '_' + id]; if (a && a.some(x => x != null)) { o[v] = r1(a); any = true; } } if (any && o.cloud_cover) out.m[id] = o; }
    return out;
  }, force);
  S.extras = (site, force) => cached('extra|' + at(site), 45 * MIN, async () => {
    const V = ['precipitation_probability', 'visibility', 'total_column_integrated_water_vapour', 'weather_code', 'surface_pressure', 'wind_direction_10m'];
    const j = await get(OM + q(site) + '&hourly=' + V.join(',') + '&past_days=1&forecast_days=11&timeformat=unixtime&timezone=GMT');
    return { t: j.hourly.time.map(t => t * 1000), wdir: j.hourly.wind_direction_10m || [], pop: j.hourly.precipitation_probability, vis: j.hourly.visibility, pwv: r1(j.hourly.total_column_integrated_water_vapour || []), wx: j.hourly.weather_code, pres: r1(j.hourly.surface_pressure || []) };
  }, force);
  S.upper = (site, force) => cached('upper|' + at(site), 2 * 60 * MIN, async () => {
    const V = NG.seeing.LEVELS.flatMap(l => ['temperature_', 'wind_speed_', 'wind_direction_', 'geopotential_height_'].map(v => v + l + 'hPa'));
    const j = await get(OM + q(site) + '&hourly=' + V.join(',') + '&models=' + S.UPPER.map(m => m[0]).join(',') + '&past_days=1&forecast_days=10&wind_speed_unit=ms&timeformat=unixtime&timezone=GMT', 'json', 40000);
    // boil 190 series down to what we use: the turbulence integral and jet-stream wind for each model
    const H = j.hourly, n = H.time.length, out = { t: H.time.map(t => t * 1000), J: {}, jet: {} }, elev = U.ok(site.elev) ? site.elev : j.elevation || 0;
    for (const [id] of S.UPPER) {
      const col = (v, l) => H[v + l + 'hPa_' + id], J = [], jet = [];
      const cols = NG.seeing.LEVELS.map(p => ({ p, t: col('temperature_', p), ws: col('wind_speed_', p), wd: col('wind_direction_', p), z: col('geopotential_height_', p) }));
      if (!cols[5].t) continue;
      for (let i = 0; i < n; i++) {
        const v = NG.seeing.integral(cols.map(c => ({ p: c.p, t: c.t ? c.t[i] : null, ws: c.ws ? c.ws[i] : null, wd: c.wd ? c.wd[i] : null, z: c.z ? c.z[i] : null })), elev);
        J.push(v == null ? null : +v.toExponential(3));
        const w = [cols[7], cols[8], cols[9]].map(c => c.ws && c.ws[i]).filter(x => x != null); jet.push(w.length ? Math.round(Math.max(...w) * 10) / 10 : null);
      }
      out.J[id] = J; out.jet[id] = jet;
    }
    return out;
  }, force);
  S.air = (site, force) => cached('air|' + at(site), 3 * 60 * MIN, async () => {
    const j = await get('https://air-quality-api.open-meteo.com/v1/air-quality?' + q(site) + '&hourly=aerosol_optical_depth,dust,pm2_5&past_days=1&forecast_days=6&timeformat=unixtime&timezone=GMT');
    return { t: j.hourly.time.map(t => t * 1000), aod: j.hourly.aerosol_optical_depth.map(v => v == null ? null : Math.round(v * 1000) / 1000), dust: r1(j.hourly.dust), pm: r1(j.hourly.pm2_5) };
  }, force);
  S.metno = (site, force) => cached('metno|' + at(site), 60 * MIN, async () => {
    const j = await get('https://api.met.no/weatherapi/locationforecast/2.0/complete?lat=' + site.lat.toFixed(4) + '&lon=' + site.lon.toFixed(4));
    const d = j.properties.timeseries, g = (o, k) => { const v = o.data.instant.details[k]; return v == null ? null : v; };
    const all = k => d.map(o => g(o, k)); return { t: d.map(o => Date.parse(o.time)), c: all('cloud_area_fraction'), lo: all('cloud_area_fraction_low'), mi: all('cloud_area_fraction_medium'), hi: all('cloud_area_fraction_high'),
      ws: all('wind_speed'), gust: all('wind_speed_of_gust'), temp: all('air_temperature'), dew: all('dew_point_temperature'), rh: all('relative_humidity'), rain: d.map(o => { const n = o.data.next_1_hours, v = n && n.details && n.details.precipitation_amount; return v == null ? null : v; }) }; // gusts and hourly rain stop after about 60 hours
  }, force);
  const inUS = s => (s.lat > 24 && s.lat < 50 && s.lon > -125.5 && s.lon < -66) || (s.lat > 51 && s.lon < -129) || (s.lat > 18 && s.lat < 23 && s.lon > -161 && s.lon < -154) || (s.lat > 17.5 && s.lat < 18.7 && s.lon > -68 && s.lon < -64);
  S.inUS = inUS;
  const nwsPoint = site => cached('nwspt|' + at(site), 14 * 86400e3, async () => {
    const p = (await get('https://api.weather.gov/points/' + site.lat.toFixed(4) + ',' + site.lon.toFixed(4))).properties;
    return { grid: p.forecastGridData, stations: p.observationStations, cwa: p.cwa };
  });
  S.nws = (site, force) => !inUS(site) ? Promise.reject(Object.assign(new Error('US only'), { status: 404 })) : cached('nws|' + at(site), 60 * MIN, async () => {
    const pt = await nwsPoint(site), g = await get(pt.grid), v = g.properties.skyCover.values, t = [], c = [];
    for (const o of v) { // "2026-12-24T12:00:00+00:00/PT6H": one value held for a period
      const [a, d] = o.validTime.split('/'), m = d.match(/P(?:(\d+)D)?(?:T(?:(\d+)H)?)?/), h = (+(m[1] || 0)) * 24 + (+(m[2] || 0)), s = Date.parse(a);
      for (let k = 0; k < h; k++) { t.push(s + k * 3600e3); c.push(o.value); }
    }
    return { t, c, office: pt.cwa, updated: Date.parse(g.properties.updateTime) };
  }, force);
  S.nowObs = site => !inUS(site) ? Promise.resolve(null) : cached('obs|' + at(site), 10 * MIN, async () => { // nearest airport's cloud report: a check on the forecast
    const pt = await nwsPoint(site), f = (await get(pt.stations)).features.slice(0, 4);
    for (const s of f) {
      try {
        const o = (await get(s.id + '/observations/latest')).properties; if (!o.cloudLayers || !o.cloudLayers.length || Date.now() - Date.parse(o.timestamp) > 3 * 3600e3) continue;
        const c = s.geometry.coordinates;
        return { at: Date.parse(o.timestamp), id: s.properties.stationIdentifier, name: s.properties.name, lat: c[1], lon: c[0], layers: o.cloudLayers.map(l => ({ a: l.amount, m: l.base && l.base.value })), temp: o.temperature && o.temperature.value, wind: o.windSpeed && o.windSpeed.value };
      } catch (e) { /* try the next station */ }
    }
    return null;
  });

  // ---------- space weather ----------
  S.kp = force => cached('kp', 30 * MIN, async () => {
    const j = await get('https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json');
    const rows = Array.isArray(j[0]) ? j.slice(1).map(a => ({ time_tag: a[0], kp: a[1], observed: a[2] })) : j;
    return rows.map(o => ({ t: Date.parse(String(o.time_tag).replace(' ', 'T').replace(/Z?$/, 'Z')), kp: +o.kp, obs: o.observed === 'observed' })).filter(o => o.t && !isNaN(o.kp));
  }, force);
  S.kp27 = () => cached('kp27', 12 * 60 * MIN, async () => {
    const s = await get('https://services.swpc.noaa.gov/text/27-day-outlook.txt', 'text');
    return s.split('\n').map(l => l.trim().match(/^(\d{4}) (\w{3}) (\d{2})\s+(\d+)\s+(\d+)\s+(\d+)/)).filter(Boolean).map(m => ({ t: Date.parse(m[2] + ' ' + m[3] + ', ' + m[1] + ' 00:00 UTC'), flux: +m[4], kp: +m[6] }));
  });
  S.aurora = force => cached('aurora', 10 * MIN, async () => {
    const j = await get('https://services.swpc.noaa.gov/json/ovation_aurora_latest.json'), g = new Array(360 * 181).fill(0);
    for (const [lo, la, v] of j.coordinates) g[U.mod(lo, 360) * 181 + (la + 90)] = v;
    return { at: Date.parse(j['Forecast Time']), g };
  }, force);
  S.solar = () => cached('solar', 15 * MIN, async () => {
    const [w, m, f] = await Promise.all(['solar-wind-speed', 'solar-wind-mag-field', '10cm-flux'].map(n => get('https://services.swpc.noaa.gov/products/summary/' + n + '.json').catch(() => null)));
    const v = o => Array.isArray(o) ? o[0] : o; return { w: v(w), m: v(m), f: v(f) };
  });

  // ---------- satellites, comets ----------
  S.SATS = [{ id: 25544, name: 'ISS', std: -1.8 }, { id: 48274, name: 'Tiangong', std: 0.3 }, { id: 20580, name: 'Hubble', std: 2.0 }];
  S.tle = () => cached('tle', 6 * 60 * MIN, async () => { // CelesTrak asks for no more than one request every two hours
    const out = {};
    await Promise.all(S.SATS.map(async s => {
      try {
        const l = (await get('https://celestrak.org/NORAD/elements/gp.php?CATNR=' + s.id + '&FORMAT=TLE', 'text')).trim().split(/\r?\n/); if (l.length < 3) throw 0;
        out[s.id] = [l[1], l[2]];
      } catch (e) { try { const j = await get('https://tle.ivanstanojevic.me/api/tle/' + s.id); out[s.id] = [j.line1, j.line2]; } catch (e2) { /* skip this one */ } }
    }));
    if (!Object.keys(out).length) throw new Error('orbit data unavailable'); return out;
  });
  S.comets = () => cached('comets', 24 * 60 * MIN, async () => {
    const s = await get('https://www.minorplanetcenter.net/iau/MPCORB/CometEls.txt', 'text', 40000), out = [];
    for (const l of s.split('\n')) { // fixed columns, see minorplanetcenter.net/iau/info/CometOrbitFormat.html
      const f = (a, b) => l.slice(a - 1, b).trim(), y = +f(15, 18), m = +f(20, 21), d = +f(23, 29), q = +f(31, 39), e = +f(42, 49), H = f(92, 95), G = f(97, 100);
      if (!y || !m || !d || !q || !H) continue;
      out.push({ name: f(103, 158), T: Date.UTC(y, m - 1, 1) / 86400e3 + 2440587.5 + d - 1, q, e, w: +f(52, 59), node: +f(62, 69), i: +f(72, 79), H: +H, G: +(G || 4) });
    }
    if (out.length < 20) throw new Error('comet file not understood'); return out;
  });

  // ---------- places ----------
  S.search = async name => ((await get('https://geocoding-api.open-meteo.com/v1/search?count=8&name=' + encodeURIComponent(name))).results || []).map(r => ({ name: r.name, region: [r.admin1, r.country].filter(Boolean).join(', '), lat: r.latitude, lon: r.longitude, elev: r.elevation, tz: r.timezone }));
  S.place = async (lat, lon) => { const j = await get(OM + 'latitude=' + lat + '&longitude=' + lon + '&current=is_day&timezone=auto'); return { tz: j.timezone, elev: j.elevation }; };
  S.resolve = async function (name) { // any object name known to SIMBAD, NED or VizieR
    const t = await get('https://cds.unistra.fr/cgi-bin/nph-sesame/-oI/SNV?' + encodeURIComponent(name), 'text'), m = t.match(/%J\s+([\d.]+)\s+([+-][\d.]+)/); if (!m) return null;
    const ty = t.match(/%C(?:\.0)?\s+(\S+)/); return { ra: +m[1], dec: +m[2], type: ty && ty[1] };
  };

  // ---------- light pollution: David Lorenz's atlas, 5-degree tiles of 600 x 600 points stored as running differences ----------
  const LP = 'https://djlorenz.github.io/astronomy/'; S.LP_YEAR = 2025; const lpTiles = {};
  S.lpTileUrl = LP + 'image_tiles/tiles' + S.LP_YEAR + '/tile_{z}_{x}_{y}.png';
  async function gunzip(buf) {
    if (typeof DecompressionStream === 'undefined') throw new Error('this browser is too old to read the light pollution atlas');
    return new Uint8Array(await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  }
  S.lpTile = function (tx, ty) {
    const k = tx + '_' + ty;
    return lpTiles[k] || (lpTiles[k] = (async () => {
      const raw = await cached('lp|' + S.LP_YEAR + '|' + k, 200 * 86400e3, async () => { const b = await get(LP + 'binary_tiles/' + S.LP_YEAR + '/binary_tile_' + k + '.dat.gz', 'buffer'); return b[0] === 0x1f || new Uint8Array(b)[0] === 0x1f ? gunzip(b) : new Uint8Array(b); });
      const d = new Int8Array(raw.buffer || raw), g = new Float32Array(360000); let row = 128 * d[0] + d[1];
      for (let y = 0; y < 600; y++) { if (y) row += d[600 * y + 1]; let v = row; g[y * 600] = v; for (let x = 1; x < 600; x++) { v += d[600 * y + 1 + x]; g[y * 600 + x] = v; } }
      for (let i = 0; i < g.length; i++) g[i] = 22 - 2.5 * Math.log10(1 + 5 / 195 * (Math.exp(0.0195 * g[i]) - 1)); // artificial/natural ratio to mag/arcsec²
      return g;
    })().catch(e => { delete lpTiles[k]; throw e; }));
  };
  S.lpIndex = function (lat, lon) {
    const L = U.mod(lon + 180, 360), B = lat + 65, tx = Math.floor(L / 5) + 1, ty = Math.floor(B / 5) + 1; if (ty < 1 || ty > 28) return null;
    return { tx, ty, x: U.clamp(Math.round(120 * (L - 5 * (tx - 1)) + 0.5) - 1, 0, 599), y: U.clamp(Math.round(120 * (B - 5 * (ty - 1)) + 0.5) - 1, 0, 599) };
  };
  S.sqm = async function (lat, lon) { const i = S.lpIndex(lat, lon); if (!i) return null; const g = await S.lpTile(i.tx, i.ty); return Math.round(g[i.y * 600 + i.x] * 100) / 100; };
})(window.NG);
