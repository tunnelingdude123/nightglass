/* Forecast page: tonight in a sentence, what it is good for, the facts, the chart, and the night laid out in order. */
(function (NG) {
  'use strict';
  const U = NG.util, A = NG.astro, C = NG.score, h = U.h, V = NG.views = NG.views || {}, H = 3600e3; let el, chart, box = {};
  const seg = (label, opts, get, set) => { const s = h('div', { class: 'seg', role: 'group', 'aria-label': label }, ...opts.map(([l, v]) => h('button', { 'aria-pressed': String(get() === v), onclick: () => { set(v); s.sync(); } }, l))); s.sync = () => U.$$('button', s).forEach((b, i) => b.setAttribute('aria-pressed', String(get() === opts[i][1]))); return s; };
  V.forecast = {
    title: 'Forecast',
    init(root) {
      el = root; box.intro = h('div'); box.v = h('div', { class: 'verdict' }); box.good = h('div', { class: 'goodfor' }); box.wrap = h('div'); box.fc = h('div', { class: 'fc' }); box.also = h('div', { class: 'also' });
      const redo = () => { NG.saveSettings(true); chart.set(NG.fc); chart.goto(NG.night); };
      box.hours = seg('Hours shown', [['Nights', true], ['All hours', false]], () => NG.settings.nightsOnly, v => { NG.settings.nightsOnly = v; redo(); }); box.depth = seg('How much detail', [['Simple', true], ['Detailed', false]], () => !!NG.settings.simple, v => { NG.settings.simple = v; redo(); });
      box.bar = h('div', { class: 'chartbar' }, box.depth, box.hours, h('button', { class: 'btn', onclick: () => { NG.setNight(A.tonight(NG.site)); chart.goto(NG.night, true); } }, 'Tonight'), h('div', { class: 'legend' }, 'Good', h('i'), 'Bad'));
      box.wrap.append(box.bar, box.fc); root.append(box.intro, box.v, box.good, box.wrap, box.also); chart = new NG.Chart(box.fc); V.forecast.chart = chart;
    },
    update(why) {
      const f = NG.fc, far = !!f && !f.nights.some(x => x.key === NG.night) && NG.night > f.nights[f.nights.length - 1].key; box.wrap.hidden = !f || far; box.depth.sync(); box.hours.sync(); intro(); verdict(); good();
      if (far) chart.placed = false; else if (f && why !== 'night-chart') { if (why !== 'night') chart.set(f, why === 'forecast'); if (why !== 'forecast' || !chart.placed) { chart.goto(NG.night, why === 'night'); chart.placed = true; } }
      if (why === 'night-chart' || why === 'forecast' && box.alsoFor === NG.night + NG.site.id) later(); else also(); // forecasts arrive in seven pieces, so wait for them to settle before ranking everything again
    },
    repaint() { chart.repaint(); this.update('settings'); }
  };
  const later = U.debounce(() => { if (el && !el.hidden) also(); }, 450);

  function intro() {
    if (!U.store.get('intro') || !NG.site) return box.intro.replaceChildren(); if (box.intro.children.length) return; const done = () => { U.store.del('intro'); box.intro.replaceChildren(); }, st = NG.settings;
    box.intro.append(h('div', { class: 'tips' }, h('ol', null, h('li', null, h('b', null, 'Pick a night'), 'The strip at the top is the next ten nights. Bold means clear hours are likely.'), h('li', null, h('b', null, 'Bluer is better'), 'On every row of the chart, deep blue is good and pale is bad.'), h('li', null, h('b', null, 'Tap what you don\'t know'), 'Any word with a dotted line explains itself. ' + (st.simple ? 'The chart is on Simple; switch to Detailed for every source.' : '')), st.interest === 'deep' && !NG.targets.gear() ? h('li', null, h('b', null, 'Add your telescope'), h('button', { class: 'link', onclick: () => { done(); NG.go('tools', 'equipment'); } }, 'Choose it from a list'), ' and targets are ranked by how well they fit your frame.') : null), h('button', { class: 'btn', onclick: done }, 'Got it')));
  }

  // ---------- the headline ----------
  function verdict() {
    const f = NG.fc, s = NG.site, n = A.night(s, NG.night), T = t => U.time(t, s.tz), x = NG.nightX(), tonight = NG.night === A.tonight(s), left = h('div');
    left.append(h('p', { class: 'when' }, tonight ? 'Tonight, ' + U.keyLabel(NG.night) : U.keyLabel(NG.night)));
    if (!f) left.append(h('h1', null, NG.loadErr ? 'Forecast not available' : 'Checking the sky'), NG.loadErr ? h('p', { class: 'body' }, NG.loadErr) : h('p', { class: 'wait' }, 'Asking the weather services'));
    else {
      const v = NG.forecast.verdict(f, x), w = x && x.best, bt = C.best(f), what = C.FOR[NG.settings.interest] || C.FOR.deep; left.append(h('h1', null, v.head), h('p', { class: 'body' }, v.body));
      if (bt && bt.x.key !== NG.night) left.append(h('p', { class: 'bestline' }, 'Best night ahead for ' + what + ': ', h('button', { class: 'link', onclick: () => NG.setNight(bt.x.key) }, bt.x.key === A.tonight(s) ? 'tonight' : U.keyLabel(bt.x.key)), bt.x.total >= 0.75 ? ', ' + U.dur(U.round(bt.x.total * 2) / 2) + ' clear.' : '.')); else if (bt) left.append(h('p', { class: 'bestline' }, 'The best of the next ten nights for ' + what + '.')); else if (x && !x.over) left.append(h('p', { class: 'bestline' }, 'No good night for ' + what + ' in the next ten.'));
      const b = h('div', { class: 'row noprint' }); if (w) b.append(h('button', { class: 'btn main', onclick: () => NG.go('targets') }, 'Choose targets')); if (tonight) b.append(h('button', { class: 'btn', onclick: () => NG.go('field') }, 'At the telescope'));
      if (w) b.append(h('button', { class: 'btn', onclick: () => { U.download('nightglass-' + NG.night + '.ics', NG.events.ics([{ from: w.from, to: w.to, title: v.head + ' at ' + s.name, detail: v.body, where: s.lat.toFixed(4) + ', ' + s.lon.toFixed(4), alarm: 90 }]), 'text/calendar'); } }, 'Add to calendar')); b.append(h('button', { class: 'btn', onclick: () => share(v) }, 'Share')); left.append(b);
      if (tonight && box.obs && Date.now() - box.obs.at < 3 * H) left.append(h('p', { class: 'dim small', style: { marginTop: '14px' } }, obsText(box.obs)));
    }
    const dl = h('dl', { class: 'facts' }), add = (k, ...v) => dl.append(h('dt', null, k), h('dd', null, ...v)), sub = t => h('span', null, t), Q = (id, l) => NG.term(id, l);
    add('Sun down', n.sunset ? T(n.sunset) + ' to ' + T(n.sunrise) : n.minSun > -0.8 ? 'Never sets' : 'All day'); const d = n.dark;
    add(Q('dark'), d ? T(d[0]) + ' to ' + T(d[1]) + ' ' : 'Never ', sub(d ? '(' + U.dur(n.darkHours) + ')' : n.naut ? '(nautical ' + T(n.naut[0]) + ' to ' + T(n.naut[1]) + ')' : ''));
    const mv = h('dd', { style: { display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' } }, NG.draw.moonEl(n.phase, 17, s.lat < 0), A.phaseName(n.phase) + ', ' + Math.round(n.illum * 100) + '% lit'); dl.append(h('dt', null, 'Moon'), mv);
    const up = A.body('Moon', n.t0, s).alt > 0, ev = [[n.moonrise, 'rises'], [n.moonset, 'sets']].filter(e => e[0]).sort((a, b) => a[0] - b[0]).map(e => e[1] + ' ' + T(e[0])); add('', ev.length ? ev.join(', ').replace(/^./, c => c.toUpperCase()) : up ? 'Up all night' : 'Down all night'); add(Q('moonless'), n.moonless > 0.05 ? U.dur(n.moonless) : 'None');
    if (x && U.ok(x.seeing)) add(Q('seeing'), x.seeing.toFixed(1) + '″ ', sub(NG.seeing.word(x.seeing).toLowerCase())); if (x && U.ok(x.ext)) add(Q('trans'), NG.forecast.transWord(x.ext)); if (x && U.ok(x.temp)) add('Temperature', U.temp(x.temp) + ' ', sub(x.minGap < 2 ? 'dew likely' : x.minGap < 4 ? 'dew possible' : 'dew unlikely'));
    const tr = C.trend(f, NG.night); if (tr) add(Q('trend', 'Forecast'), tr.word + ' ', sub(tr.text), spark(tr.pts));
    add(Q('bortle', 'Site sky'), s.sqm ? 'Bortle ' + NG.glow.bortle(s.sqm) + ' ' : s.sqmNone ? 'Not mapped this far north or south' : 'Looking up', s.sqm ? sub(s.sqm.toFixed(1) + ' mag/arcsec²') : '');
    box.v.replaceChildren(left, dl);
  }
  function spark(pts) { // how the cloud forecast for this night has moved; low is clear
    const cv = h('canvas', { class: 'spark', 'aria-hidden': 'true' }), W = 92, Hh = 18, c = U.canvas(cv, W, Hh), a = pts[0][0], b = pts[pts.length - 1][0], X = t => 3 + (t - a) / Math.max(1, b - a) * (W - 6), Y = v => Hh - 3 - v / 100 * (Hh - 6);
    c.strokeStyle = NG.draw.css('--ink2'); c.lineWidth = 1.5; c.lineJoin = 'round'; c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(X(p[0]), Y(p[1])) : c.moveTo(X(p[0]), Y(p[1]))); c.stroke(); const l = pts[pts.length - 1]; c.fillStyle = NG.draw.css('--ink'); c.beginPath(); c.arc(X(l[0]), Y(l[1]), 2.4, 0, 7); c.fill(); return cv;
  }
  function good() { // four kinds of observing, marked for this night
    const f = NG.fc, x = NG.nightX(), m = C.night(f, x); box.good.hidden = !m; if (!m) return; const to = { deep: ['targets'], planets: ['targets', 'planets'], moon: ['targets', 'planets'], eyes: ['sky'] };
    box.good.replaceChildren(...C.ORDER.map(k => h('button', { class: 'gf', onclick: () => NG.go(...to[k]) }, h('span', { class: 'k' }, C.KINDS[k]), h('b', null, m[k].word), h('span', { class: 'meter', role: 'img', 'aria-label': Math.round(m[k].v * 100) + ' out of 100' }, h('i', { style: { width: Math.max(3, m[k].v * 100) + '%', background: NG.draw.ramp(1 - m[k].v) } })), h('span', { class: 'y' }, m[k].why))));
  }
  function obsText(o) { const W = { CLR: 'clear', SKC: 'clear', FEW: 'a few clouds', SCT: 'scattered cloud', BKN: 'broken cloud', OVC: 'overcast', VV: 'sky obscured' }, r = ['CLR', 'SKC', 'FEW', 'SCT', 'BKN', 'OVC', 'VV'], l = o.layers.reduce((a, b) => r.indexOf(b.a) > r.indexOf(a.a) ? b : a); const clr = l.a === 'CLR' || l.a === 'SKC'; return 'Reported at ' + o.name + ' (' + U.dist(U.km(NG.site, o)) + ' away) at ' + U.time(o.at, NG.site.tz) + ': ' + (W[l.a] || l.a) + (!clr && l.m ? ' at ' + U.elev(l.m) : '') + (clr ? ' below 12,000 ft' : '') + '.'; }
  V.forecast.obs = o => { box.obs = o; if (el && !el.hidden) verdict(); };
  function share(v) {
    const s = NG.site, n = A.night(s, NG.night), x = NG.nightX(), m = C.night(NG.fc, x), T = t => U.time(t, s.tz), text = s.name + ', ' + U.keyLabel(NG.night) + '\n' + v.head + '. ' + v.body + '\nDark ' + (n.dark ? T(n.dark[0]) + ' to ' + T(n.dark[1]) : 'never') + '. Moon ' + Math.round(n.illum * 100) + '% lit.' + (m ? '\n' + C.ORDER.map(k => C.KINDS[k] + ': ' + m[k].word.toLowerCase()).join('. ') + '.' : '') + (x && U.ok(x.cloud) ? '\nAverage cloud ' + Math.round(x.cloud) + '% across ' + x.all + ' sources.' : '');
    if (navigator.share && matchMedia('(pointer: coarse)').matches) navigator.share({ title: 'Nightglass', text }).catch(e => { if (e.name !== 'AbortError') U.copy(text, 'Summary'); }); else U.copy(text, 'Summary');
  }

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
    return [h('h2', null, tonight ? 'Tonight, in order' : 'The night, in order'), l.length ? ul : h('p', { class: 'empty' }, 'The Sun stays up all day.')];
  }

  function also() {
    const s = NG.site, key = NG.night, f = NG.fc, c = NG.targets.context(s, key, f), fov = NG.targets.fov(NG.targets.gear()), top = NG.targets.rank(c, {}, fov).slice(0, 5), T = t => U.time(t, s.tz), same = () => NG.night === key && NG.site === s; box.alsoFor = key + s.id; let passes = box.p && box.p.k === s.id ? box.p.v : null, year = box.y && box.y.k === s.id + key.slice(0, 4) ? box.y.v : null;
    const N = h('div', null, orderEl(s, key, passes, year)), redraw = () => { if (same()) N.replaceChildren(...orderEl(s, key, passes, year)); };
    const A1 = h('div', null, h('h2', null, 'Worth pointing at'), top.length ? h('ul', { class: 'list' }, top.map(r => h('li', null, h('button', { class: 't', onclick: () => NG.go('targets', r.o.id) }, NG.targets.label(r.o) + (r.o.name ? ' ' + r.o.name : '')), h('span', { class: 'dim' }, Math.round(r.bestAlt) + '° at ' + U.time(r.best, s.tz, 'short')), h('span', null, NG.targets.TYPES[r.o.type] + (r.known ? ', ' + U.dur(U.round(r.clear * 2) / 2) + ' up in clear dark sky' : ', up for ' + U.dur(U.round(r.hours * 2) / 2)))))) : h('p', { class: 'empty' }, 'Nothing clears your minimum altitude in darkness.'), h('a', { class: 'more', href: '#targets' }, 'All targets'));
    const old = box.also.children, keep = old.length === 4 && box.also._k === key + s.id, P = keep ? old[2] : h('div', null, h('h2', null, 'Passing over'), h('p', { class: 'wait' }, 'Working out passes')), E = keep ? old[3] : h('div', null, h('h2', null, 'Coming up'), h('p', { class: 'wait' }, 'Checking the calendar')); box.also.replaceChildren(N, A1, P, E); box.also._k = key + s.id;
    NG.getPasses().then(r => { box.p = { k: s.id, v: r.passes }; if (!same()) return; passes = r.passes; redraw(); const n = A.night(s, key), l = r.passes.filter(p => p.start.t >= n.t0 && p.start.t < n.t1 && p.end.t > Date.now()).slice(0, 5); P.replaceChildren(h('h2', null, 'Passing over'), l.length ? h('ul', { class: 'list' }, l.map(p => h('li', null, h('button', { class: 't', onclick: () => NG.go('sky', String(p.top.t)) }, p.sat), h('span', { class: 'dim' }, T(p.start.t)), h('span', null, 'Climbs to ' + Math.round(p.top.alt) + '° in the ' + U.compass(p.top.az) + ', magnitude ' + p.mag.toFixed(1))))) : h('p', { class: 'empty' }, n.t0 > Date.now() + 8 * 86400e3 ? 'Orbits are only predictable about a week ahead.' : key === A.tonight(s) ? 'No bright station or Hubble passes left tonight.' : 'No bright station or Hubble passes this night.'), h('a', { class: 'more', href: '#passes' }, 'All passes and aurora')); }).catch(e => { if (same()) P.replaceChildren(h('h2', null, 'Passing over'), h('p', { class: 'empty' }, 'Orbit data did not load: ' + e.message + '.')); });
    const y = +key.slice(0, 4), t0 = U.keyNoon(key, s.tz) - 12 * H; Promise.all([NG.events.year(s, y), NG.events.year(s, y + 1)]).then(a => { box.y = { k: s.id + key.slice(0, 4), v: a.flat() }; if (!same()) return; year = a.flat(); redraw(); const l = a.flat().concat(NG.events.mine().map(m => ({ kind: 'mine', t: m.t, key: U.dateKey(m.t, s.tz), title: m.title, detail: m.detail || '' }))).filter(e => e.t >= t0 && !e.hidden && (e.kind !== 'moon' || e.q % 2 === 0)).sort((p, q) => p.t - q.t).slice(0, 5); E.replaceChildren(h('h2', null, 'Coming up'), h('ul', { class: 'list' }, l.map(e => h('li', null, h('a', { class: 't', href: '#calendar/' + e.key }, e.title), h('span', { class: 'dim' }, U.day(e.t, s.tz, { month: 'short', day: 'numeric' })), h('span', null, e.detail.split('. ')[0].replace(/\.$/, '') + '.')))), h('a', { class: 'more', href: '#calendar' }, 'Full calendar')); });
  }
})(window.NG);
