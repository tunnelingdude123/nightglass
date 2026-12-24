/* Forecast page: tonight in a sentence, the facts, the chart, and a short list of what to look at. */
(function (NG) {
  'use strict';
  const U = NG.util, A = NG.astro, h = U.h, V = NG.views = NG.views || {}; let el, chart, box = {};
  V.forecast = {
    title: 'Forecast',
    init(root) {
      el = root; box.v = h('div', { class: 'verdict' }); box.wrap = h('div'); box.fc = h('div', { class: 'fc' }); box.also = h('div', { class: 'also' });
      const seg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Hours shown' }, ...[['Nights', true], ['All hours', false]].map(([l, v]) => h('button', { 'aria-pressed': String(NG.settings.nightsOnly === v), onclick: e => { NG.settings.nightsOnly = v; NG.saveSettings(true); U.$$('button', seg).forEach(b => b.setAttribute('aria-pressed', String(b === e.currentTarget))); chart.set(NG.fc); chart.goto(NG.night); } }, l)));
      box.bar = h('div', { class: 'chartbar' }, seg, h('button', { class: 'btn', onclick: () => { NG.setNight(A.tonight(NG.site)); chart.goto(NG.night, true); } }, 'Tonight'), h('div', { class: 'legend' }, 'Good', h('i'), 'Bad'));
      box.wrap.append(box.bar, box.fc); root.append(box.v, box.wrap, box.also); chart = new NG.Chart(box.fc); V.forecast.chart = chart;
    },
    update(why) {
      const f = NG.fc, far = !!f && !f.nights.some(x => x.key === NG.night) && NG.night > f.nights[f.nights.length - 1].key; box.wrap.hidden = !f || far; verdict(); if (far) { chart.placed = false; also(); return; } if (f && why !== 'night-chart') { if (why !== 'night') chart.set(f, why === 'forecast'); if (why !== 'forecast' || !chart.placed) { chart.goto(NG.night, why === 'night'); chart.placed = true; } } if (why === 'night-chart' && f) { /* the chart moved itself */ } also();
    },
    repaint() { chart.repaint(); this.update('settings'); }
  };
  function verdict() {
    const f = NG.fc, s = NG.site, n = A.night(s, NG.night), T = t => U.time(t, s.tz), x = NG.nightX(), tonight = NG.night === A.tonight(s), left = h('div');
    left.append(h('p', { class: 'when' }, tonight ? 'Tonight, ' + U.keyLabel(NG.night) : U.keyLabel(NG.night)));
    if (!f) left.append(h('h1', null, NG.loadErr ? 'Forecast not available' : 'Checking the sky'), NG.loadErr ? h('p', { class: 'body' }, NG.loadErr) : h('p', { class: 'wait' }, 'Asking the weather services'));
    else {
      const v = NG.forecast.verdict(f, x); left.append(h('h1', null, v.head), h('p', { class: 'body' }, v.body)); const w = x && x.best;
      const b = h('div', { class: 'row noprint' }); if (w) b.append(h('button', { class: 'btn main', onclick: () => NG.go('targets') }, 'Choose targets')); if (w) b.append(h('button', { class: 'btn', onclick: () => { U.download('nightglass-' + NG.night + '.ics', NG.events.ics([{ from: w.from, to: w.to, title: v.head + ' at ' + s.name, detail: v.body, where: s.lat.toFixed(4) + ', ' + s.lon.toFixed(4), alarm: 90 }]), 'text/calendar'); } }, 'Add to calendar')); b.append(h('button', { class: 'btn', onclick: () => share(v) }, 'Copy summary')); left.append(b);
      if (tonight && box.obs !== undefined && box.obs) left.append(h('p', { class: 'dim small', style: { marginTop: '14px' } }, obsText(box.obs)));
    }
    const dl = h('dl', { class: 'facts' }), add = (k, ...v) => dl.append(h('dt', null, k), h('dd', null, ...v)), sub = t => h('span', null, t);
    add('Sun down', n.sunset ? T(n.sunset) + ' to ' + T(n.sunrise) : n.minSun > -0.8 ? 'Never sets' : 'All day'); const d = n.dark;
    add('Fully dark', d ? T(d[0]) + ' to ' + T(d[1]) + ' ' : 'Never ', sub(d ? '(' + U.dur(n.darkHours) + ')' : n.naut ? '(nautical ' + T(n.naut[0]) + ' to ' + T(n.naut[1]) + ')' : ''));
    const mv = h('dd', { style: { display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' } }, NG.draw.moonEl(n.phase, 17, s.lat < 0), A.phaseName(n.phase) + ', ' + Math.round(n.illum * 100) + '% lit'); dl.append(h('dt', null, 'Moon'), mv);
    const up = A.body('Moon', n.t0, s).alt > 0, ev = [[n.moonrise, 'rises'], [n.moonset, 'sets']].filter(e => e[0]).sort((a, b) => a[0] - b[0]).map(e => e[1] + ' ' + T(e[0])); add('', ev.length ? ev.join(', ').replace(/^./, c => c.toUpperCase()) : up ? 'Up all night' : 'Down all night'); add('Dark, no Moon', n.moonless > 0.05 ? U.dur(n.moonless) : 'None');
    if (x && U.ok(x.seeing)) add('Seeing', x.seeing.toFixed(1) + '″ ', sub(NG.seeing.word(x.seeing).toLowerCase())); if (x && U.ok(x.ext)) add('Transparency', NG.forecast.transWord(x.ext)); if (x && U.ok(x.temp)) add('Temperature', U.temp(x.temp) + ' ', sub(x.minGap < 2 ? 'dew likely' : x.minGap < 4 ? 'dew possible' : 'dew unlikely'));
    add('Site sky', s.sqm ? s.sqm.toFixed(1) + ' ' : s.sqmNone ? 'Not mapped this far north or south' : 'Looking up', s.sqm ? sub('mag/arcsec², about Bortle ' + NG.glow.bortle(s.sqm)) : '');
    box.v.replaceChildren(left, dl);
  }
  function obsText(o) { const W = { CLR: 'clear', SKC: 'clear', FEW: 'a few clouds', SCT: 'scattered cloud', BKN: 'broken cloud', OVC: 'overcast', VV: 'sky obscured' }, r = ['CLR', 'SKC', 'FEW', 'SCT', 'BKN', 'OVC', 'VV'], l = o.layers.reduce((a, b) => r.indexOf(b.a) > r.indexOf(a.a) ? b : a); const clr = l.a === 'CLR' || l.a === 'SKC'; return 'Reported at ' + o.name + ' (' + U.dist(U.km(NG.site, o)) + ' away) at ' + U.time(o.at, NG.site.tz) + ': ' + (W[l.a] || l.a) + (!clr && l.m ? ' at ' + U.elev(l.m) : '') + (clr ? ' below 12,000 ft' : '') + '.'; }
  V.forecast.obs = o => { box.obs = o; if (el && !el.hidden) verdict(); };
  function share(v) { const s = NG.site, n = A.night(s, NG.night), x = NG.nightX(), T = t => U.time(t, s.tz); U.copy(s.name + ', ' + U.keyLabel(NG.night) + '\n' + v.head + '. ' + v.body + '\nDark ' + (n.dark ? T(n.dark[0]) + ' to ' + T(n.dark[1]) : 'never') + '. Moon ' + Math.round(n.illum * 100) + '% lit.' + (x && U.ok(x.cloud) ? '\nAverage cloud ' + Math.round(x.cloud) + '% across ' + x.all + ' sources.' : ''), 'Summary'); }

  function also() {
    const s = NG.site, key = NG.night, f = NG.fc, c = NG.targets.context(s, key, f), fov = NG.targets.fov(NG.targets.gear()), top = NG.targets.rank(c, {}, fov).slice(0, 5), T = t => U.time(t, s.tz);
    const A1 = h('div', null, h('h2', null, 'Worth pointing at'), top.length ? h('ul', { class: 'list' }, top.map(r => h('li', null, h('button', { class: 't', onclick: () => NG.go('targets', r.o.id) }, NG.targets.label(r.o) + (r.o.name ? ' ' + r.o.name : '')), h('span', { class: 'dim' }, Math.round(r.bestAlt) + '° at ' + U.time(r.best, s.tz, 'short')), h('span', null, NG.targets.TYPES[r.o.type] + (r.known ? ', ' + U.dur(U.round(r.clear * 2) / 2) + ' up in clear dark sky' : ', up for ' + U.dur(U.round(r.hours * 2) / 2)))))) : h('p', { class: 'empty' }, 'Nothing clears your minimum altitude in darkness.'), h('a', { class: 'more', href: '#targets' }, 'All targets'));
    const P = h('div', null, h('h2', null, 'Passing over'), h('p', { class: 'wait' }, 'Working out passes')), E = h('div', null, h('h2', null, 'Coming up'), h('p', { class: 'wait' }, 'Checking the calendar')); box.also.replaceChildren(A1, P, E);
    NG.getPasses().then(r => { const n = A.night(s, key), l = r.passes.filter(p => p.start.t >= n.t0 && p.start.t < n.t1).slice(0, 5); if (NG.night !== key || NG.site !== s) return; P.replaceChildren(h('h2', null, 'Passing over'), l.length ? h('ul', { class: 'list' }, l.map(p => h('li', null, h('a', { class: 't', href: '#passes' }, p.sat), h('span', { class: 'dim' }, T(p.start.t)), h('span', null, 'Climbs to ' + Math.round(p.top.alt) + '° in the ' + U.compass(p.top.az) + ', magnitude ' + p.mag.toFixed(1))))) : h('p', { class: 'empty' }, n.t0 > Date.now() + 8 * 86400e3 ? 'Orbits are only predictable about a week ahead.' : 'No bright station or Hubble passes this night.'), h('a', { class: 'more', href: '#passes' }, 'All passes and aurora')); }).catch(e => P.replaceChildren(h('h2', null, 'Passing over'), h('p', { class: 'empty' }, 'Orbit data did not load: ' + e.message + '.')));
    const y = +key.slice(0, 4), t0 = U.keyNoon(key, s.tz) - 12 * 3600e3; Promise.all([NG.events.year(s, y), NG.events.year(s, y + 1)]).then(a => { if (NG.night !== key || NG.site !== s) return; const l = a.flat().concat(NG.events.mine().map(m => ({ kind: 'mine', t: m.t, key: U.dateKey(m.t, s.tz), title: m.title, detail: m.detail || '' }))).filter(e => e.t >= t0 && !e.hidden && (e.kind !== 'moon' || e.q % 2 === 0)).sort((p, q) => p.t - q.t).slice(0, 5); E.replaceChildren(h('h2', null, 'Coming up'), h('ul', { class: 'list' }, l.map(e => h('li', null, h('a', { class: 't', href: '#calendar/' + e.key }, e.title), h('span', { class: 'dim' }, U.day(e.t, s.tz, { month: 'short', day: 'numeric' })), h('span', null, e.detail.split('. ')[0].replace(/\.$/, '') + '.')))), h('a', { class: 'more', href: '#calendar' }, 'Full calendar')); });
  }
})(window.NG);
