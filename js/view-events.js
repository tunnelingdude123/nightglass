/* Events: everything coming up, day by day, cut down with filters to what you care about. */
(function (NG) {
  'use strict';
  const U = NG.util, A = NG.astro, h = U.h, V = NG.views, X = NG.events, DAY = 864e5, HR = 36e5;
  const DEF = { days: 30, seen: true, big: false, gear: 3 }, F = Object.assign({}, DEF, U.store.get('evf', {})); // hide: the kinds switched off, once you have chosen
  if (!Array.isArray(F.hide)) F.hide = X.TYPES.filter(t => !t.on).map(t => t.id);
  let el, side, list, status, parts = {}, run = 0, busy = false, trouble = '', known = '';
  const on = k => !F.hide.includes(k), save = () => U.store.set('evf', F), look = e => e.bestT || e.t;
  V.events = {
    title: 'Events', init(r) {
      el = r; side = h('div'); list = h('div'); status = h('p', { class: 'dim small', role: 'status' });
      const box = h('details', { class: 'evfilter', open: window.innerWidth > 1080 }, h('summary', null, h('h2', null, 'Filters'), status), side);
      r.append(h('div', { class: 'evgrid' }, h('div', { class: 'evside' }, box), list));
    },
    update(why) {
      if (why === 'forecast') { if (keyOf() === known) draw(); else load(); return; }
      if (why === 'night') { const g = U.$$('.evday', list).find(x => x.dataset.key >= NG.night); if (g) g.scrollIntoView({ block: 'start', behavior: 'smooth' }); return; }
      if (why === 'show' && known === keyOf() && !busy) draw(); else load();
    },
    repaint() { load(); }
  };
  // what the list was worked out for: a new day, place, clock setting, stretch or Red Spot reading means starting again
  const jup = () => on('spot') || on('shadow') || on('jmoon'), keyOf = () => [X.key(NG.site, U.dateKey(Date.now(), NG.site.tz)), F.days, jup(), on('comet'), JSON.stringify(U.store.get('redspot') || '')].join('|');
  async function load() {
    const s = NG.site, me = ++run, k = keyOf(); if (k !== known) parts = {}; known = k; busy = true; trouble = ''; draw();
    const said = await X.soon(s, F.days, on, (name, l) => { if (me !== run) return; parts[name] = l; draw(); }, () => me !== run).catch(e => { console.error(e); return 'Some events could not be worked out.'; });
    if (me !== run) return; busy = false; trouble = said || ''; draw();
  }
  const all = () => { const now = Date.now(), to = now + F.days * DAY; return Object.values(parts).flat().concat(X.mine().map(e => Object.assign({ kind: 'mine', detail: '' }, e))).filter(e => (e.end || (e.noTime || e.kind === 'comet' || e.kind === 'dark' ? look(e) + DAY : look(e) + HR)) > now && look(e) < to).sort((a, b) => look(a) - look(b)); };
  const passes = e => e.kind === 'mine' || !(F.seen && e.hidden) && !(F.big && !e.big) && X.gear(e) <= F.gear;
  function draw() {
    if (!el) return; const s = NG.site, pool = all().filter(passes), rows = pool.filter(e => on(e.kind)), count = {}; for (const e of pool) count[e.kind] = (count[e.kind] || 0) + 1;
    filters(count); const off = X.TYPES.filter(t => !on(t.id)).length; status.textContent = rows.length + (rows.length === 1 ? ' event' : ' events') + (off ? ', ' + off + (off === 1 ? ' kind' : ' kinds') + ' hidden' : '');
    const days = []; for (const e of rows) { const key = U.dateKey(look(e), s.tz); if (!days.length || days[days.length - 1].key !== key) days.push({ key, l: [] }); days[days.length - 1].l.push(e); }
    const today = U.dateKey(Date.now(), s.tz), year = today.slice(0, 4), name = k => (k === today ? 'Today, ' : k === U.keyAdd(today, 1) ? 'Tomorrow, ' : '') + U.keyLabel(k, Object.assign({ weekday: 'long', month: 'long', day: 'numeric' }, k.slice(0, 4) !== year ? { year: 'numeric' } : null));
    list.replaceChildren(h('div', { class: 'hd' }, h('h1', null, 'Coming up'), h('span', { class: 'dim' }, 'from ' + s.name), h('button', { class: 'btn end', disabled: !rows.length, onclick: () => { U.download('nightglass-events.ics', X.ics(rows.map(e => ics(e, 720)), 'Sky events, ' + s.name), 'text/calendar'); U.toast(rows.length + (rows.length === 1 ? ' event' : ' events') + ' saved. Open the file to add them to your calendar.'); } }, 'Export these')),
      ...days.map(d => h('section', { class: 'evday', 'data-key': d.key }, h('h3', null, name(d.key)), h('ul', null, d.l.map(row)))),
      !rows.length && !busy ? h('div', { class: 'empty' }, h('p', null, 'Nothing matches these filters in the next ' + F.days + ' days.'), h('button', { class: 'btn', style: { marginTop: '10px' }, onclick: reset }, 'Reset the filters')) : '',
      busy ? h('p', { class: 'wait' }, rows.length ? 'Still working out the rest' : 'Working out what is coming up') : '',
      !busy && jup() && F.days > X.JUPITER_DAYS ? h('p', { class: 'dim small evnote' }, 'Red Spot and Jupiter moon times are listed for the next ' + X.JUPITER_DAYS + ' days only, because the spot drifts.') : '',
      trouble ? h('p', { class: 'dim small evnote' }, trouble) : '', h('p', { class: 'dim small evnote' }, 'Jupiter events are listed only while it is well up in a dark sky here. Red Spot times can be off by 10 to 20 minutes. For space stations and aurora see ', h('a', { href: '#passes' }, 'Passes'), ', and for a month at a glance see the ', h('a', { href: '#calendar' }, 'Calendar'), '.'));
  }
  const ics = (e, alarm) => ({ from: look(e), to: e.end > look(e) ? e.end : 0, title: e.title, detail: e.detail, where: NG.site.name, alarm, often: e.kind === 'spot' || e.kind === 'shadow' || e.kind === 'jmoon', ...X.allDay(e, NG.site.tz) });
  const WATCH = { spot: 1, shadow: 1, jmoon: 1, meteor: 1, close: 1, occult: 1, eclipse: 1, lunarx: 1, algol: 1 }; // happen at a time you have to be outside for
  function row(e) {
    const s = NG.site, t = look(e), f = NG.fc, i = f ? Math.floor((t - f.t[0]) / HR) : -1, c = WATCH[e.kind] && !e.hidden && i >= 0 && f.cloud ? f.cloud[i] : null, nk = U.nightKey(t, s.tz), can = WATCH[e.kind] && !e.hidden && !/solar/.test(e.title) && !e.day && nk >= A.tonight(s), jv = e.kind === 'spot' || e.kind === 'shadow' || e.kind === 'jmoon', g = X.gear(e);
    const time = e.kind === 'dark' ? 'Weekend' : e.kind === 'comet' || e.noTime ? 'All day' : U.time(t, s.tz), text = e.kind === 'moon' || e.kind === 'season' ? e.detail.replace(/^At [^.]*\.\s*/, '') : e.detail; // the time is already in its own column
    return h('li', { class: e.hidden ? 'hid' : '' }, h('time', null, time), h('div', null, h('b', { class: e.big ? 'big' : '' }, e.title), g > 1 ? h('span', { class: 'mark' }, g === 3 ? 'Telescope' : 'Binoculars') : null, text ? h('p', { class: 'dim small' }, text) : null,
      h('div', { class: 'evdo small' }, U.ok(c) ? h('span', { class: 'dim' }, 'Cloud ' + Math.round(c) + '%') : null, can ? h('button', { class: 'link', onclick: () => { NG.setNight(nk); if (jv) NG.go('targets', 'planets'); else NG.go('sky', String(Math.round(t))); } }, jv ? 'Show Jupiter that night' : 'Show in sky') : null, h('button', { class: 'link', 'aria-label': 'Remind me: ' + e.title, onclick: () => U.download('nightglass-event.ics', X.ics([ics(e, 60)]), 'text/calendar') }, 'Remind me'))));
  }
  function set(k, v) { F[k] = v; changed(); }
  function changed() { save(); if (keyOf() !== known) load(); else draw(); }
  const reset = () => { Object.assign(F, DEF, { days: F.days, hide: X.TYPES.filter(t => !t.on).map(t => t.id) }); changed(); };
  function filters(count) {
    const focus = document.activeElement && side.contains(document.activeElement) ? document.activeElement.dataset.f : null; // drawing again must not throw keyboard users back to the top
    const seg = (label, k, opts) => h('div', { class: 'field' }, h('span', null, label), h('div', { class: 'seg', role: 'group', 'aria-label': label }, opts.map(([v, l]) => h('button', { 'data-f': k + v, 'aria-pressed': String(F[k] === v), onclick: () => set(k, v) }, l)))), tick = (k, l) => { const i = h('input', { type: 'checkbox', checked: F[k], 'data-f': k }); i.onchange = () => set(k, i.checked); return h('label', null, i, l); };
    const chip = t => h('button', { class: 'chip', 'data-f': 't' + t.id, title: t.about, 'aria-pressed': String(on(t.id)), onclick: () => { F.hide = on(t.id) ? F.hide.concat(t.id) : F.hide.filter(x => x !== t.id); changed(); } }, t.label, on(t.id) && count[t.id] ? h('small', null, ' ' + count[t.id]) : null), quick = (l, hide) => h('button', { class: 'link small', 'data-f': 'q' + l, onclick: () => { F.hide = hide; changed(); } }, l);
    side.replaceChildren(seg('Show the next', 'days', [[7, '7 days'], [30, '30 days'], [90, '3 months'], [365, 'Year']]), seg('Seen with', 'gear', [[1, 'Just eyes'], [2, 'Binoculars'], [3, 'Telescope']]), h('div', { class: 'evticks' }, tick('seen', 'Only what I can see from here'), tick('big', 'Only the highlights')),
      h('div', { class: 'row tight evquick' }, h('h3', null, 'Kinds'), quick('All', []), quick('None', X.TYPES.map(t => t.id)), quick('Suggested', X.TYPES.filter(t => !t.on).map(t => t.id))),
      ...[...new Set(X.TYPES.map(t => t.group))].map(g => h('div', { class: 'evgroup' }, h('span', { class: 'dim small' }, g), h('div', { class: 'chips' }, X.TYPES.filter(t => t.group === g && (t.id !== 'mine' || X.mine().length)).map(chip)))).filter(g => g.querySelector('.chip')));
    if (focus) { const b = U.$('[data-f="' + focus + '"]', side); if (b) b.focus({ preventScroll: true }); }
  }
})(window.NG);
