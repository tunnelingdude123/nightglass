/* Everything under the chart on the forecast page, so the whole night can be read by scrolling: the cloud map, the sky, the Moon,
   what is coming up, passes, aurora and the cloud sources. Each part waits until it is about a screen away before it does any work,
   and is only drawn again when something it depends on has changed. */
(function (NG) {
  'use strict';
  const U = NG.util, A = NG.astro, D = NG.draw, h = U.h, V = NG.views = NG.views || {}, X = NG.sections = {}, H = 36e5, DAY = 864e5; let root, chart, parts = [], opened = {}, watch;

  // ---------- which parts there are, and when they draw ----------
  // tall: room kept for it, so nothing jumps when it fills in. key: what it depends on. fold: tucked away on Simple
  function part(id, title, link, tall, key, draw, fold) {
    const box = h('div', { class: 'sectbox', style: { minHeight: tall + 'px' } }, h('p', { class: 'wait' }, 'Loading')), el = h('section', { class: 'sect', id: 'part-' + id, 'aria-labelledby': 'part-h-' + id }, h('div', { class: 'hd' }, h('h2', { id: 'part-h-' + id }, title), link ? h('span', { class: 'end small' }, link) : null), box);
    const p = { id, el, box, tall, key, draw, fold, near: false, was: null }; parts.push(p); return el;
  }
  const a = (href, text) => h('a', { href }, text), slot = () => Math.floor(Date.now() / 6e5), place = () => JSON.stringify([NG.site, NG.settings, root.clientWidth]), sky = () => [place(), NG.night, NG.fc && NG.fc.at, slot(), JSON.stringify(U.store.get('plans', {})), JSON.stringify(U.store.get('gear', [])), U.store.get('gearId')].join('|');
  X.arrange = at => { const m = parts[0].el; if (U.small() ? m.nextSibling === at : m.parentNode === root) return; if (U.small()) at.before(m); else root.prepend(m); }; // on a phone the map leads, above the chart
  X.init = function (r, c) {
    root = r; chart = c; r.append(
      part('map', 'Cloud map', h('button', { class: 'link', onclick: () => V.map.full() }, 'Open the full map'), 520, () => [NG.site.id, NG.site.lat, NG.site.lon, NG.site.name, NG.night, NG.settings.theme, NG.settings.nightsOnly, NG.settings.clock, NG.settings.dist, U.small(), NG.sites.length, V.map.here(parts[0].box)].join('|'), box => { V.map.dock(box); parts[0].was = parts[0].key(); }),
      part('sky', 'How high things get', a('#sky', 'Open the sky chart'), 620, sky, drawSky),
      h('div', { class: 'sectrow moonsoon' }, part('moon', 'The Moon', a('#targets/planets', 'Moon map'), 380, () => place() + NG.night, drawMoon), part('soon', 'The next three months', a('#events', 'All events, with filters'), 420, () => place() + U.dateKey(Date.now(), NG.site.tz) + JSON.stringify(NG.events.mine()), drawSoon)),
      h('div', { class: 'sectrow' }, part('passes', 'Passing over', a('#passes', 'All passes'), 110, () => place() + NG.night + slot(), drawPasses, true), part('aurora', 'Aurora', a('#passes', 'More on aurora'), 110, () => place() + slot(), box => V.passes.aurora(box, true), true)),
      part('sources', 'Where the cloud numbers come from', h('button', { class: 'link', onclick: () => NG.openSettings() }, 'Change what counts'), 170, sky, drawSources, true));
    watch = new IntersectionObserver(l => { for (const e of l) { const p = parts.find(q => q.el === e.target); p.near = e.isIntersecting; if (!p.near && p.id === 'map') V.map.halt(); } flush(); }, { rootMargin: '100% 0px' }); parts.forEach(p => watch.observe(p.el));
    c.onCursor = () => { if (plot) plot(); }; c.onPick = (t, key) => { V.map.pick(t); NG.setNight(key, 'chart'); }; V.map.onTime = t => c.showTime(t); V.map.chartTime = () => c.f && c.cursor != null ? c.f.t[c.cursor] : null;
  };
  function flush() { // nothing starts before the forecast is up (or known not to be coming): it is what people came for
    if (!NG.site || !NG.fc && !NG.loadErr || root.closest('.view').hidden) return;
    for (const p of parts) {
      const shut = p.fold && NG.simple() && !opened[p.id]; if (shut) { if (p.was !== 'shut') { p.was = 'shut'; p.box.style.minHeight = 0; p.box.replaceChildren(h('button', { class: 'btn', 'aria-label': 'Show ' + p.el.querySelector('h2').textContent, onclick: () => { opened[p.id] = true; flush(); } }, 'Show')); } continue; }
      const k = p.near && p.key(); if (!p.near || k === p.was) continue; if (p.was === 'shut') p.box.style.minHeight = p.tall + 'px'; p.was = k;
      try { p.draw(p.box, () => p.was === k); } catch (e) { console.error(p.id, e); p.box.replaceChildren(h('p', { class: 'empty' }, 'This part could not be worked out.')); }
    }
  }
  const later = U.debounce(flush, 450); X.update = why => why === 'forecast' || why === 'night-chart' ? later() : flush(); // forecasts arrive in seven pieces, and scrolling the chart runs through nights, so wait for either to settle

  // ---------- the sky through the night ----------
  let plot = null;
  function drawSky(box, live) {
    const s = NG.site, key = NG.night, f = NG.fc, n = A.night(s, key), fov = NG.targets.fov(NG.targets.gear()), top = NG.targets.rank(NG.targets.context(s, key, f), {}, fov).slice(0, 5), t0 = (n.sunset || n.t0) - 18e5, t1 = (n.sunrise || n.t1) + 18e5;
    const body = (name, color, dash) => { const pts = []; for (let t = n.t0; t <= n.t1; t += 12e5) { const b = A.body(name, t, s); pts.push([t, b.alt, b.az]); } return { name, pts, color, dash, width: dash ? 1.6 : 2.2, label: name, go: () => NG.go('sky', name) }; }, high = c => c.pts.reduce((m, p) => p[0] > t0 && p[0] < t1 && p[1] > m[1] ? p : m, [0, -90]);
    const rows = [body('Moon', 'rgba(225,232,238,.8)', [2, 4]), ...['Venus', 'Mars', 'Jupiter', 'Saturn'].map(p => body(p, '#FFFFFF')), ...top.map((r, i) => ({ name: NG.targets.label(r.o) + (r.o.name ? ' ' + r.o.name : ''), label: i < 3 ? NG.targets.label(r.o) : null, pts: A.track(r.o.ra, r.o.dec, s, n, 12e5).pts, color: i < 3 ? '#7DB4E6' : 'rgba(125,180,230,.5)', width: 1.5, top: [r.best, r.bestAlt], go: () => NG.go('targets', r.o.id) }))].map(c => Object.assign(c, { top: c.top || high(c) })).filter(c => c.top[1] > 8);
    const cv = h('canvas', { role: 'img', 'aria-label': 'Height of the Moon, planets and best targets through the night. The table below has the numbers.' }), when = h('h3'), tb = h('tbody'); let own = null;
    const cells = rows.map(c => { const now = h('td'), T = c.top; tb.append(h('tr', null, h('td', null, h('button', { class: 'plain', onclick: c.go }, c.name)), now, h('td', { class: 'dim' }, Math.round(T[1]) + '° at ' + U.time(T[0], s.tz, 'short')))); return now; });
    const N = h('div'), order = () => N.replaceChildren(...orderEl(s, key, seen.passes, seen.year)), seen = {};
    box.replaceChildren(cv, h('p', { class: 'dim small', style: { margin: '8px 0 0' } }, 'White lines are planets, blue lines are the targets that suit the night best, and the dotted line is the Moon. The strip along the top is cloud. Move over the plot or the chart above to read heights at that hour.'), h('div', { class: 'also' }, N,
      h('div', null, h('h3', { class: 'big' }, 'Worth pointing at'), top.length ? h('ul', { class: 'list' }, top.map(r => h('li', null, h('button', { class: 't', onclick: () => NG.go('targets', r.o.id) }, NG.targets.label(r.o) + (r.o.name ? ' ' + r.o.name : '')), h('span', { class: 'dim' }, Math.round(r.bestAlt) + '° at ' + U.time(r.best, s.tz, 'short')), h('span', null, NG.targets.TYPES[r.o.type] + (r.known ? ', ' + U.dur(U.round(r.clear * 2) / 2) + ' up in clear dark sky' : ', up for ' + U.dur(U.round(r.hours * 2) / 2)))))) : h('p', { class: 'empty' }, 'Nothing clears your minimum altitude in darkness.'), h('a', { class: 'more', href: '#targets' }, 'All targets')),
      h('div', null, when, rows.length ? h('table', null, h('thead', null, h('tr', null, h('th', null, ''), h('th', null, 'Height'), h('th', null, 'Highest'))), tb) : h('p', { class: 'empty' }, 'None of them clears the horizon by much this night.'))));
    let last = null; let map; const paint = U.raf(() => { if (!live() || !cv.isConnected) return; const c = own || V.map.chartTime(), t = U.clamp(c == null ? n.mid : own ? c : c + H / 2, t0, t1); if (t === last) return; last = t;
      map = D.altitude(cv, { w: Math.max(280, box.clientWidth), h: 250, n, site: s, forecast: f, min: NG.settings.minAlt, curves: rows, cursor: t, night: true }); when.textContent = 'At ' + U.time(t, s.tz);
      rows.forEach((c, i) => { const k = U.clamp((t - c.pts[0][0]) / 12e5, 0, c.pts.length - 1.001), j = Math.floor(k), p = c.pts[j], q = c.pts[j + 1], alt = U.lerp(p[1], q[1], k - j); cells[i].textContent = alt < 0 ? 'Down' : Math.round(alt) + '° ' + U.compass(p[2]) + (q[1] > p[1] ? ', rising' : ', sinking'); }); });
    plot = paint; paint(); order(); cv.style.cursor = 'crosshair'; const move = e => { if (map) { own = U.clamp(map.timeAt(e.clientX - cv.getBoundingClientRect().left), t0, t1); paint(); } }; cv.onpointermove = move; cv.onpointerdown = move; cv.onpointerleave = e => { if (e.pointerType === 'mouse') { own = null; paint(); } };
    NG.getPasses().then(r => { if (live()) { seen.passes = r.passes; order(); } }).catch(() => {}); years(s, key).then(l => { if (live()) { seen.year = l; order(); } });
  }
  const years = (s, key) => { const y = +key.slice(0, 4); return Promise.all([NG.events.year(s, y), NG.events.year(s, y + 1)]).then(r => r.flat()); };

  // ---------- the night in order ----------
  const known = new Map(), planet = (p, s, n) => { const k = [p, s.id, s.lat, s.lon, n.key].join('|'); if (!known.has(k)) { if (known.size > 80) known.clear(); known.set(k, A.planetTonight(p, s, n)); } return known.get(k); };
  function order(s, key, passes, year) {
    const n = A.night(s, key), l = [], T = t => U.time(t, s.tz), add = (t, title, sub, go) => { if (t && t >= n.t0 && t < n.t1) l.push({ t, title, sub, go }); }, x = NG.nightX(key), deep = n.naut || n.down;
    add(n.sunset, 'Sunset'); if (n.dark) { add(n.astroDusk, 'Fully dark', U.dur(n.darkHours) + ' of it'); add(n.astroDawn, 'First light'); } else if (n.naut) { add(n.nautDusk, 'As dark as it gets begins', 'The Sun never drops 18° below the horizon tonight'); add(n.nautDawn, 'Sky brightens'); } add(n.sunrise, 'Sunrise');
    if (n.moonrise > n.sunset && n.moonrise < n.sunrise) add(n.moonrise, 'Moon rises', Math.round(n.illum * 100) + '% lit'); if (n.moonset > n.sunset && n.moonset < n.sunrise) add(n.moonset, 'Moon sets', n.illum > 0.2 ? 'Darker sky from here' : '');
    if (deep) for (const p of ['Venus', 'Mars', 'Jupiter', 'Saturn']) { const q = planet(p, s, n), inD = t => t > deep[0] && t < deep[1], go = ['targets', 'planets']; if (q.bestAlt < 12) continue; if (inD(q.transit)) add(q.transit, p + ' highest', Math.round(q.transitAlt) + '° up, magnitude ' + q.mag.toFixed(1), go); else if (inD(q.rise)) add(q.rise, p + ' rises', 'Magnitude ' + q.mag.toFixed(1), go); else if (inD(q.set)) add(q.set, p + ' sets', 'Look earlier', go); }
    if (x && x.best && x.best.len < x.len * 0.9) { add(x.best.from > n.dark?.[0] + 9e5 ? x.best.from : null, 'Clouds clear', 'By the average forecast'); add(x.best.to < n.dark?.[1] - 9e5 ? x.best.to : null, 'Clouds return', 'By the average forecast'); }
    for (const p of passes || []) if (p.start.t >= n.t0 && p.start.t < n.t1 && (p.mag < 2.5 || p.id === 25544)) add(p.start.t, p.sat + ' passes over', Math.round(p.top.alt) + '° up in the ' + U.compass(p.top.az) + ', magnitude ' + p.mag.toFixed(1), ['sky', String(p.top.t)]);
    for (const e of year || []) if (e.kind === 'meteor' && e.bestT >= n.t0 && e.bestT < n.t1) add(e.bestT, e.title.replace(' peak', '') + ' at their best', (e.detail.match(/about \d+ an hour/) || [''])[0].replace(/^a/, 'A') + ' under your sky'); else if (e.kind === 'eclipse' && !e.hidden && e.t >= n.t0 && e.t < n.t1) add(e.t, e.title, 'Middle of the eclipse');
    for (const p of U.store.get('plans', {})[s.id + '|' + key] || []) if (p.from) { const o = NG.targets.byId(p.id); add(p.from, 'Your plan: ' + (o ? NG.targets.full(o) : p.id), 'Until ' + T(p.to), ['targets', 'plan']); }
    return l.sort((a, b) => a.t - b.t);
  }
  function orderEl(s, key, passes, year) {
    const l = order(s, key, passes, year), now = Date.now(), ul = h('ol', { class: 'order' }), tonight = key === A.tonight(s); let marked = !tonight || !l.length || now < l[0].t || now > l[l.length - 1].t;
    for (const e of l) { if (!marked && e.t > now) { ul.append(h('li', { class: 'nowrow' }, h('time', null, U.time(now, s.tz)), h('span', null, 'Now'))); marked = true; } ul.append(h('li', { class: tonight && e.t < now ? 'past' : '' }, h('time', null, U.time(e.t, s.tz)), h('div', null, e.go ? h('button', { class: 't', onclick: () => NG.go(...e.go) }, e.title) : h('b', null, e.title), e.sub ? h('span', null, e.sub) : null))); }
    return [h('h3', { class: 'big' }, tonight ? 'Tonight, in order' : 'The night, in order'), l.length ? ul : h('p', { class: 'empty' }, 'The Sun stays up all day.')];
  }

  // ---------- the Moon ----------
  function drawMoon(box, live) {
    const s = NG.site, n = A.night(s, NG.night), T = t => U.time(t, s.tz), cv = h('canvas', { role: 'img', 'aria-label': A.phaseName(n.phase) }), up = D.moonTrack(s, n).reduce((m, p) => p[1] > m[1] ? p : m, [0, -90]), dl = h('dl', { class: 'kv' }), add = (k, v) => { if (v) dl.append(h('dt', null, k), h('dd', null, v)); };
    add('Lit', Math.round(n.illum * 100) + '%'); add('Rises', n.moonrise ? T(n.moonrise) : null); add('Sets', n.moonset ? T(n.moonset) : null); add('Highest', up[1] > 0 ? Math.round(up[1]) + '° at ' + T(up[0]) : 'Stays down'); add('Dark, no Moon', n.moonless > 0.05 ? U.dur(n.moonless) : 'None'); NG.solar.drawMoon(cv, 150, n.mid, {});
    const next = h('div', null, h('p', { class: 'wait' }, 'Checking the calendar')); box.replaceChildren(h('div', { class: 'moontop' }, cv, h('div', null, h('h3', null, A.phaseName(n.phase)), dl)), next);
    years(s, U.dateKey(Date.now(), s.tz)).then(l => { if (!live()) return; const now = Date.now(), ph = l.filter(e => e.kind === 'moon' && e.t > now).slice(0, 4), ec = l.find(e => e.kind === 'eclipse' && !e.hidden && e.t > now);
      next.replaceChildren(h('ul', { class: 'phases' }, ph.map(e => h('li', null, D.moonEl(e.q * 90, 26, s.lat < 0), h('b', null, e.title), h('span', { class: 'dim small' }, U.day(e.t, s.tz, { month: 'short', day: 'numeric' }))))), h('h3', null, 'Next eclipse here'), ec ? h('p', null, h('a', { class: 'plain', href: '#calendar/' + ec.key }, ec.title + ', ' + U.day(ec.t, s.tz, { month: 'long', day: 'numeric', year: 'numeric' })), h('span', { class: 'dim small', style: { display: 'block' } }, ec.detail)) : h('p', { class: 'dim' }, 'None before the end of next year.')); });
  }

  // ---------- the next three months ----------
  const SPAN = 90, LANES = 5, RANK = { mine: 0, eclipse: 0, occult: 1, meteor: 1, planet: 1, moon: 1, season: 2, close: 2 };
  async function drawSoon(box, live) {
    if (!box.querySelector('.tline')) box.replaceChildren(h('p', { class: 'wait' }, 'Working out what is coming up'));
    const s = NG.site, got = {}, today = U.dateKey(Date.now(), s.tz), from = U.keyNoon(today, s.tz) - 12 * H, to = from + SPAN * DAY, look = e => e.bestT || e.t; await NG.events.soon(s, SPAN, k => k in RANK, (n, l) => { got[n] = l; }, () => !live()); if (!live()) return;
    const all = Object.values(got).flat().concat(NG.events.mine().map(e => Object.assign({ kind: 'mine', detail: '' }, e))).filter(e => e.kind in RANK && !e.hidden && !(e.kind === 'moon' && e.q % 2) && look(e) >= from && look(e) < to), rank = e => (e.big ? 0 : 1) + RANK[e.kind] * 2;
    // the most notable are placed first, each in the first row with room. What does not fit is on the Events page
    const W = Math.max(box.clientWidth, 920), px = t => (t - from) / (to - from) * (W - 4), c = document.createElement('canvas').getContext('2d'), lanes = Array.from({ length: LANES }, () => []), shown = []; c.font = D.font(13, 600);
    for (const e of all.slice().sort((p, q) => rank(p) - rank(q) || look(p) - look(q))) { const w = Math.min(230, Math.ceil(c.measureText(e.title).width * 1.04) + 20 + (e.kind === 'moon' ? 20 : 0)), x = Math.min(px(look(e)), W - w), row = lanes.findIndex(l => !l.some(b => x < b[1] + 5 && x + w + 5 > b[0])); if (row < 0) continue; lanes[row].push([x, x + w]); shown.push({ e, x, w, row }); }
    const line = h('div', { class: 'tline', style: { width: W + 'px', height: 34 + 46 * (Math.max(0, ...shown.map(q => q.row)) + 1) + 'px' } }), day = (t, o) => U.day(t, s.tz, o || { month: 'short', day: 'numeric' }), key = e => U.dateKey(look(e), s.tz);
    for (let k = today, i = 0; i < SPAN; i++, k = U.keyAdd(k, 1)) if (!i || k.endsWith('-01')) { const x = px(U.keyNoon(k, s.tz) - 12 * H); line.append(h('i', { class: 'mon', style: { left: x + 'px' } }), i && x < 60 ? '' : h('span', { class: 'mlabel', style: { left: x + 6 + 'px' } }, i ? U.keyLabel(k, { month: 'long' }) : 'Today')); }
    shown.sort((p, q) => look(p.e) - look(q.e)).forEach(({ e, x, w, row }) => line.append(h('i', { class: 'stem', style: { left: px(look(e)) + 'px', height: 8 + row * 46 + 'px' } }), h('a', { class: 'tev' + (e.big ? ' big' : ''), href: '#calendar/' + key(e), title: e.detail, style: { left: x + 'px', top: 30 + row * 46 + 'px', width: w + 'px' } }, h('small', null, day(look(e))), h('span', null, e.kind === 'moon' ? D.moonEl(e.q * 90, 13, s.lat < 0) : null, e.title))));
    const soon = all.filter(e => look(e) + H > Date.now()).sort((p, q) => look(p) - look(q)).slice(0, 6), missed = all.length - shown.length; if (missed) line.title = missed + ' smaller events did not fit';
    box.replaceChildren(h('div', { class: 'tscroll', tabindex: 0, role: 'group', 'aria-label': 'Timeline of the next three months' }, line), h('ul', { class: 'list two' }, soon.map(e => h('li', null, h('a', { class: 't', href: '#calendar/' + key(e) }, e.title), h('span', { class: 'dim' }, day(look(e))), h('span', null, e.detail.split('. ')[0].replace(/\.$/, '') + (e.detail ? '.' : ''))))), missed ? h('p', { class: 'dim small' }, missed + ' smaller ' + (missed === 1 ? 'event' : 'events') + ' did not fit on the timeline.') : '');
  }

  // ---------- passes ----------
  function drawPasses(box, live) {
    const s = NG.site, key = NG.night, T = t => U.time(t, s.tz); if (!box.querySelector('.list')) box.replaceChildren(h('p', { class: 'wait' }, 'Working out passes'));
    NG.getPasses().then(r => { if (!live()) return; const n = A.night(s, key), l = r.passes.filter(p => p.start.t >= n.t0 && p.start.t < n.t1 && p.end.t > Date.now()).slice(0, 5); box.replaceChildren(l.length ? h('ul', { class: 'list' }, l.map(p => h('li', null, h('button', { class: 't', onclick: () => NG.go('sky', String(p.top.t)) }, p.sat), h('span', { class: 'dim' }, T(p.start.t)), h('span', null, 'Climbs to ' + Math.round(p.top.alt) + '° in the ' + U.compass(p.top.az) + ', magnitude ' + p.mag.toFixed(1))))) : h('p', { class: 'empty' }, n.t0 > Date.now() + 8 * DAY ? 'Orbits are only predictable about a week ahead.' : key === A.tonight(s) ? 'No bright station or Hubble passes left tonight.' : 'No bright station or Hubble passes this night.')); }).catch(e => { if (live()) box.replaceChildren(h('p', { class: 'empty' }, 'Orbit data did not load: ' + e.message + '.')); });
  }

  // ---------- cloud sources ----------
  function drawSources(box) {
    const S = NG.sources, f = NG.fc, x = NG.nightX(), raw = NG.raw || {}, st = S.status, ago = (id, what) => st[id] && st[id].at ? what + ' ' + U.ago(st[id].at) + (st[id].stale ? ' (saved copy)' : '') : null; if (!f) return box.replaceChildren(h('p', { class: 'empty' }, 'No cloud forecast has loaded.'));
    const mean = a => { const v = x ? x.hours.map(o => a[o.i]).filter(U.ok) : []; return v.length ? v.reduce((p, q) => p + q, 0) / v.length : null; }, times = [ago('om', 'Open-Meteo models downloaded'), ago('metno', 'MET Norway'), raw.nws && raw.nws.updated ? 'NWS office last changed its forecast ' + U.ago(raw.nws.updated) : null].filter(Boolean);
    box.replaceChildren(h('ul', { class: 'srcs' }, S.MODELS.map(m => { const a = f.src[m.id], w = S.weight(m.id), v = a && mean(a); return h('li', { class: w && a ? '' : 'off', title: m.about }, h('b', null, m.name), h('span', { class: 'dim small' }, m.org + (w ? '' : ', not counted')), h('i', { class: 'meter' }, U.ok(v) ? h('i', { style: { width: Math.max(2, v) + '%', background: D.ramp(v / 100) } }) : null), h('span', { class: 'num' }, U.ok(v) ? Math.round(v) + '%' : a ? 'Not this far' : 'No data')); })), h('p', { class: 'dim small', style: { marginTop: '10px' } }, 'Average cloud in the dark hours of ' + U.keyLabel(NG.night, { weekday: 'long' }) + ', source by source. ' + times.join('. ') + (times.length ? '.' : '')));
  }
})(window.NG);
