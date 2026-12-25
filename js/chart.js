/* The forecast chart: one column per hour, one block per night. The top band paints the sky itself (daylight, twilight,
   moonlight, and cloud at three heights); each row below is one measurement. Move across it and the labels on the left read out the hour.
   On a phone it is drawn differently: a whole night always fits across the screen, a thin column of icons stands in for the labels,
   and one line above the chart reads out the hour. The sky band gives way to a row with the Sun and Moon. */
(function (NG) {
  'use strict';
  const U = NG.util, D = NG.draw, A = NG.astro, S = NG.sources, H = 3600e3, GAP = 12; let SKY = 128, AXIS = 21; // room for the sky band (on a phone, only the date) and the hours
  const noise = (() => { // smooth 2-D value noise, fixed seed so clouds do not shimmer between redraws
    const p = new Float32Array(65536); let s = 1234567; for (let i = 0; i < p.length; i++) { s = (s * 1103515245 + 12345) & 0x7fffffff; p[i] = s / 0x7fffffff; }
    const at = (x, y) => p[((y & 255) << 8) | (x & 255)], sm = t => t * t * (3 - 2 * t);
    const v = (x, y) => { const i = Math.floor(x), j = Math.floor(y), a = sm(x - i), b = sm(y - j); return U.lerp(U.lerp(at(i, j), at(i + 1, j), a), U.lerp(at(i, j + 1), at(i + 1, j + 1), a), b); };
    return (x, y) => U.clamp((v(x, y) * 0.55 + v(x * 2.1 + 7, y * 2.1 + 3) * 0.29 + v(x * 4.3 + 1, y * 4.3 + 9) * 0.16 - 0.2) / 0.6, 0, 1);
  })();
  const SKYC = [[-18, [9, 20, 36], [18, 34, 55]], [-12, [16, 34, 60], [40, 56, 84]], [-6, [30, 58, 97], [128, 108, 122]], [-1, [58, 100, 150], [226, 176, 138]], [6, [86, 142, 190], [168, 203, 227]], [90, [84, 142, 192], [176, 209, 231]]];
  function skyAt(alt) { if (alt <= -18) return [SKYC[0][1], SKYC[0][2]]; for (let i = 1; i < SKYC.length; i++) if (alt <= SKYC[i][0]) { const a = SKYC[i - 1], b = SKYC[i], t = (alt - a[0]) / (b[0] - a[0]); return [1, 2].map(k => a[k].map((v, j) => U.lerp(v, b[k][j], t))); } return [SKYC[5][1], SKYC[5][2]]; }

  const Chart = NG.Chart = function (root) { this.root = root; this.cell = 31; this.cursor = null; this.blocks = []; this.build(); };
  const P = Chart.prototype;
  P.build = function () {
    this.labels = U.h('div', { class: 'fc-labels' }); this.track = U.h('div', { class: 'fc-track' }); this.scroll = U.h('div', { class: 'fc-scroll', tabindex: 0, role: 'group', 'aria-label': 'Hourly forecast. Left and right arrows move by an hour, Enter shows that hour on the map.' }, this.track);
    this.cur = U.h('div', { class: 'fc-cur' }); this.now = U.h('div', { class: 'fc-now', hidden: true }); this.root.replaceChildren(this.labels, this.scroll);
    const paint = U.raf(() => this.paintVisible()), sc = this.scroll; sc.addEventListener('scroll', () => { paint(); this.follow(); }, { passive: true });
    for (const ev of ['pointerdown', 'wheel', 'touchstart']) sc.addEventListener(ev, () => { this.aim = null; }, { passive: true });
    let drag = null;
    sc.addEventListener('pointermove', e => { if (drag) { const dx = e.clientX - drag.x; if (Math.abs(dx) > 4) { drag.moved = true; sc.classList.add('drag'); } if (drag.moved) { sc.scrollLeft = drag.s - dx; return; } } if (e.pointerType === 'mouse') this.hover(e); });
    sc.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && e.button === 0) { drag = { x: e.clientX, s: sc.scrollLeft }; sc.setPointerCapture(e.pointerId); } });
    const end = e => { const m = drag && drag.moved; drag = null; sc.classList.remove('drag'); if (!m && e.type === 'pointerup') { this.hover(e); this.pick(); } }; sc.addEventListener('pointerup', end); sc.addEventListener('pointercancel', end);
    sc.addEventListener('pointerleave', e => { if (!drag && e.pointerType === 'mouse') this.setCursor(this.home()); });
    sc.addEventListener('keydown', e => { const d = { ArrowRight: 1, ArrowLeft: -1, PageDown: 24, PageUp: -24 }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); this.step(d); } else if (e.key === 'Enter') { e.preventDefault(); this.pick(); } });
    new ResizeObserver(U.debounce(() => { this.paintVisible(); }, 80)).observe(sc);
  };
  // ---------- size ----------
  // The night in view has to be seen whole on a phone, so the longest of the ten sets how wide an hour is
  P.fit = function (longest) { return this.small ? U.clamp(Math.floor((this.scroll.clientWidth || window.innerWidth - 44) / longest * 100) / 100, 12, 30) : 31; };
  P.refit = function () { if (!this.f || U.small() === this.small && this.fit(this.longest) === this.cell) return false; this.set(this.f); return true; };
  // ---------- rows ----------
  P.rows = function () {
    const f = this.f, st = NG.settings, W = n => U.windUnits[st.wind][1] * n, open = (this.small ? st.openPhone : st.open) || {}, small = this.small, full = small || !st.simple, R = [], row = o => R.push(Object.assign({ h: 22 }, o)), pct = v => Math.round(v) + '%';
    const grp = (id, label) => row({ grp: id, label, h: 27, open: !!open[id] });
    row({ id: 'cloud', label: small ? 'Cloud' : 'Cloud, average', a: f.cloud, q: D.q.cloud, t: v => Math.round(v), show: pct, h: 40, lead: true });
    if (full) { row({ id: 'spread', label: small ? 'Spread' : 'Models disagree by', a: f.spread, bar: v => U.clamp(v / 45, 0, 1), show: v => '±' + Math.round(v) + '%', h: 24 });
    grp('src', f.used + (small ? ' sources' : ' cloud sources')); if (open.src) for (const m of S.MODELS) if (f.src[m.id] && (S.weight(m.id) || open.off)) row({ id: m.id, label: m.name, title: m.about, a: f.src[m.id], q: D.q.cloud, show: pct, src: true, h: 19 });
    grp('lay', small ? 'By height' : 'High, middle and low cloud'); if (open.lay) { row({ tid: 'lay', label: 'High', a: f.high, q: D.q.cloud, show: pct, src: true }); row({ tid: 'lay', label: 'Middle', a: f.mid, q: D.q.cloud, show: pct, src: true }); row({ tid: 'lay', label: 'Low', a: f.low, q: D.q.cloud, show: pct, src: true }); } }
    row({ id: 'trans', label: 'Transparency', a: f.ext, q: D.q.trans, show: NG.forecast.transWord, title: 'Light lost overhead to haze, smoke and air, in magnitudes', gap: 6 });
    if (full) row({ id: 'aod', label: small ? 'Smoke' : 'Smoke and haze', a: f.aod, q: D.q.aod, show: v => v.toFixed(2), title: 'Aerosol optical depth at 550 nm from CAMS. 0.05 is pristine, above 0.4 is thick.' });
    row({ id: 'seeing', label: 'Seeing', a: f.seeing, q: D.q.seeing, t: v => v.toFixed(1), show: v => v.toFixed(1) + '″' + (small ? '' : ' ' + NG.seeing.word(v).toLowerCase()), h: 26, title: 'Estimated star size at the zenith, averaged over four models' });
    if (full) row({ id: 'jet', label: 'Jet stream', a: f.jet, q: D.q.jet, show: v => U.wind(v), title: 'Strongest wind between 300 and 200 hPa' });
    row({ id: 'sky', label: 'Sky darkness', a: f.sqm, q: D.q.sky, show: v => v < 10 ? 'daylight' : v.toFixed(1), title: 'Zenith sky brightness in magnitudes per square arcsecond, from site light pollution, Moon and twilight' });
    if (full) row({ id: 'kp', label: 'Kp index', a: f.kp, plain: true, sparse: i => f.t[i] % (3 * H) === H, t: v => v.toFixed(1), show: v => v.toFixed(1) + (v >= 5 ? ' storm' : '') });
    row({ id: 'temp', label: 'Temperature', a: f.temp, lines: [[f.temp, '--ink', -1], [f.dew, '--blue', 1]], span: 68, show: v => U.temp(v), h: 34, gap: 6 }); row({ id: 'dew', label: 'Dew point', a: f.dew, under: true, show: v => U.temp(v), h: 34 });
    row({ id: 'gap', label: 'Dew margin', a: f.temp.map((t, i) => U.ok(t) && U.ok(f.dew[i]) ? Math.max(0, t - f.dew[i]) : null), q: D.q.gap, show: v => U.dTemp(v), title: 'Air temperature minus dew point. Under 2 °C (4 °F), expect dew.' });
    if (full) row({ id: 'wind', label: 'Wind', a: f.wind, q: D.q.wind, t: v => Math.round(W(v)), show: (v, i) => U.wind(v) + (U.ok(f.wdir[i]) ? ' ' + U.compass(f.wdir[i]) : ''), from: f.wdir, h: 40, title: 'The arrow points the way the wind is blowing' });
    row({ id: 'gust', label: 'Gusts', a: f.gust, q: D.q.wind, t: v => Math.round(W(v)), show: v => U.wind(v), h: 26 });
    row({ id: 'pop', label: 'Rain or snow', a: f.pop, q: D.q.pop, skip: v => v < 5, show: pct });
    if (full) grp('more', 'More'); if (full && open.more) { row({ tid: 'rh', label: 'Humidity', a: f.rh, q: D.q.rh, show: pct, src: true }); row({ tid: 'pwv', label: 'Water vapour', a: f.pwv, q: v => U.clamp((v - 3) / 35, 0, 1), show: v => v.toFixed(0) + ' mm', src: true, title: 'Water in the whole column of air. Matters for infrared work.' }); row({ tid: 'dust', label: 'Dust', a: f.dust, q: v => U.clamp(v / 150, 0, 1), show: v => Math.round(v) + ' µg/m³', src: true }); row({ tid: 'vis', label: 'Visibility', a: f.vis, q: v => 1 - U.clamp(v / 30000, 0, 1), show: v => U.dist(v / 1000), src: true }); }
    const L = small ? this.phoneRows(R) : R; let y = SKY + AXIS; for (const r of L) { y += r.gap || 0; if (r.cap) y += r.cap; r.y = y; y += r.h; } this.total = y + (small ? 20 : 6); return L;
  };
  P.phoneRows = function (R) { // the rows that settle a night, as plain bands beside an icon. Detailed adds the rest underneath, each named above its band
    const f = this.f, by = id => R.find(r => r.id === id), out = [], add = (id, icon, h, o) => out.push(Object.assign(by(id), { icon, h, gap: 0, t: null, lead: false }, o));
    add('cloud', 'cloud', 34); add('trans', 'haze', 26); add('seeing', 'seeing', 26); if (f.pop.some((v, i) => v >= 20 && f.sunAlt[i] < 0)) add('pop', 'rain', 22); add('kp', null, 22, { t: v => v.toFixed(1) });
    out.push({ id: 'alt', label: 'Sun and Moon', icon: 'sunmoon', a: f.sunAlt, alt: true, h: 80, gap: 2 }); add('wind', 'wind', 28, { disc: true, gap: 6 }); add('temp', 'temp', 34, { span: 68, gap: 2 }); add('dew', 'drop', 34);
    if (!NG.settings.simplePhone) for (const r of R) if (!out.includes(r)) out.push(Object.assign(r, r.grp ? { h: 32, gap: 4 } : { cap: 17, h: r.bar ? 16 : 14, gap: 5, t: null }));
    return out;
  };
  P.set = function (f, keep) {
    this.f = f; this.small = U.small(); SKY = this.small ? 22 : 128; AXIS = this.small ? 24 : 21; this.root.classList.toggle('phone', this.small); const left = this.scroll.scrollLeft, had = this.blocks.length, nightOnly = NG.settings.nightsOnly; this.R = this.rows();
    // columns, night by night
    this.blocks = []; this.cols = []; let x = 0; const first = A.tonight(f.site), nights = [];
    for (let d = 0; d < 10; d++) {
      const key = U.keyAdd(first, d), n = A.night(f.site, key), ids = []; const lo = d ? n.t0 : f.t[0], a = nightOnly && n.sunset ? n.sunset - 1.6 * H : lo - 1, b = nightOnly && n.sunrise ? n.sunrise + 0.6 * H : n.t1;
      for (let i = 0; i < f.n; i++) if (f.t[i] >= lo && f.t[i] < n.t1 && f.t[i] > a && f.t[i] <= b && (f.cloud[i] != null || f.t[i] < f.at + 7 * 24 * H)) ids.push(i); if (ids.length) nights.push([key, n, ids]);
    }
    this.longest = Math.max(1, ...nights.map(q => nightOnly ? q[2].length : 24)); this.cell = this.fit(this.longest);
    for (const [key, n, ids] of nights) {
      const cv = U.h('canvas', { 'aria-hidden': 'true' }); cv.style.left = x + 'px'; this.blocks.push({ key, n, ids, x, w: ids.length * this.cell, cv, x0: f.nights.find(k => k.key === key) }); ids.forEach((i, k) => this.cols.push({ i, x: x + k * this.cell, key })); x += ids.length * this.cell + GAP;
    }
    this.width = x - GAP; this.track.style.width = this.width + 'px'; this.track.style.height = this.total + 'px'; this.track.replaceChildren(...this.blocks.map(b => b.cv), this.cur, this.now); this.cur.style.width = this.cell + 'px'; this.cur.style.top = SKY + 'px';
    this.buildLabels(); this.placeNow(); if (keep && had) this.scroll.scrollLeft = left; this.setCursor(this.cursor != null && this.cols.some(c => c.i === this.cursor) ? this.cursor : this.home()); this.paintVisible();
  };
  P.placeNow = function () { const t = Date.now(), c = this.cols.find(k => t >= this.f.t[k.i] && t < this.f.t[k.i] + H); this.now.hidden = !c; if (c) { this.now.style.left = c.x + (t - this.f.t[c.i]) / H * this.cell - 1 + 'px'; this.now.style.top = SKY + (this.small ? AXIS : 1) + 'px'; } };
  P.buildLabels = function () {
    const L = []; this.head = U.h('div', { class: 'fl head' }); this.outs = []; for (const e of this.root.querySelectorAll(':scope > .head')) e.remove(); if (this.small) { this.root.prepend(this.head); const e = U.h('div'); e.style.height = SKY + AXIS + 'px'; L.push(e); } else { this.head.style.height = SKY + AXIS + 'px'; L.push(this.head); } let y = SKY + AXIS;
    for (const r of this.R) {
      let e; if (r.grp) { e = U.h('div', { class: 'fl grp' }, U.h('button', { 'aria-expanded': String(r.open), onclick: () => { const k = this.small ? 'openPhone' : 'open'; NG.settings[k] = Object.assign({}, NG.settings[k], { [r.grp]: !r.open }); NG.saveSettings(true); this.set(this.f, true); } }, U.h('i'), r.label)); }
      else if (this.small && !r.cap) { // icons only; the word is there for screen readers, and a tap explains it
        const id = NG.terms[r.id] ? r.id : null, face = r.icon ? U.icon(r.icon) : 'Kp', b = id ? NG.term(id, face, () => this.told(r)) : U.h('span', { role: 'img' }, face); b.setAttribute('aria-label', r.label); e = U.h('div', { class: 'fl ic', title: r.label }, b); }
      else { const o = U.h('output'), id = NG.terms[r.tid] ? r.tid : NG.terms[r.id] ? r.id : null; e = U.h('div', { class: 'fl' + (r.src ? ' src' : '') + (r.lead ? ' lead' : '') + (r.cap ? ' cap' : ''), title: id ? null : r.title }, id ? NG.term(id, r.label, () => this.told(r)) : U.h('span', null, r.label), o); this.outs.push([r, o]); }
      e.style.height = (r.cap || r.h) + 'px'; if (r.cap) e.style.marginBottom = r.h + 'px'; if (r.gap) e.style.marginTop = r.gap + 'px'; L.push(e);
    }
    this.labels.replaceChildren(...L);
  };
  P.told = function (r) { const i = this.cursor, v = r.a[i], tz = this.f.site.tz; return U.ok(v) && r.show ? U.day(this.f.t[i], tz, { weekday: 'short' }) + ' ' + U.time(this.f.t[i], tz, 'short') + ': ' + r.show(v, i) : ''; };
  // ---------- cursor ----------
  P.home = function () { // hour shown when nobody is pointing at anything: the one you clicked, now, or the best moment of the chosen night
    const b = this.blocks.find(k => k.key === NG.night), t = Date.now(); if (!b) return this.cols.length ? this.cols[0].i : null; const own = b.ids.find(i => this.f.t[i] === this.pin); if (own != null) return own;
    const now = b.ids.find(i => t >= this.f.t[i] && t < this.f.t[i] + H); if (now != null) return now; const w = b.x0 && b.x0.best; if (w) { const k = b.ids.find(i => this.f.t[i] + H > w.from); if (k != null) return k; }
    const m = b.ids.find(i => this.f.t[i] >= b.n.mid - H / 2); return m != null ? m : b.ids[0];
  };
  P.hover = function (e) { const x = e.clientX - this.scroll.getBoundingClientRect().left + this.scroll.scrollLeft; let lo = 0, hi = this.cols.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (this.cols[m].x <= x) lo = m; else hi = m - 1; } if (this.cols[lo]) this.setCursor(this.cols[lo].i); };
  P.step = function (d) { const k = this.cols.findIndex(c => c.i === this.cursor), n = this.cols[U.clamp(k + d, 0, this.cols.length - 1)]; if (!n) return; this.setCursor(n.i); const s = this.scroll, vw = s.clientWidth; if (n.x < s.scrollLeft + 20) s.scrollLeft = n.x - vw / 3; else if (n.x + this.cell > s.scrollLeft + vw - 20) s.scrollLeft = n.x - vw * 0.66; };
  // clicking an hour keeps the marker there and tells the rest of the page
  P.pick = function () { const c = this.cols && this.cols.find(k => k.i === this.cursor); if (!c) return; this.pin = this.f.t[c.i]; if (this.onPick) this.onPick(this.pin, c.key); };
  P.showTime = function (t) { // the map is playing: follow it, and bring the hour into view if it is off to one side
    const c = this.cols && this.cols.find(k => t >= this.f.t[k.i] && t < this.f.t[k.i] + H); if (!c) return; this.pin = this.f.t[c.i]; this.setCursor(c.i); const s = this.scroll, vw = s.clientWidth; if (c.x < s.scrollLeft || c.x + this.cell > s.scrollLeft + vw) { this.auto = Date.now() + 200; s.scrollLeft = c.x - vw / 3; } };
  P.setCursor = function (i) {
    if (i == null) return; const c = this.cols.find(k => k.i === i); if (!c) return; this.cursor = i; this.cur.style.transform = 'translateX(' + c.x + 'px)'; const f = this.f, t = f.t[i], tz = f.site.tz;
    for (const [r, o] of this.outs) { const v = r.a[i]; o.textContent = U.ok(v) ? r.show(v, i) : '–'; }
    const sun = f.sunAlt[i], mo = f.moonAlt[i], lines = [U.h('b', null, (this.small ? U.day(t, tz, { weekday: 'short' }) + ' ' + U.parts(t, tz).day : U.day(t, tz)) + ', ' + U.time(t, tz, 'short'))];
    if (this.small) { // one line, the numbers people look for first
      const say = (a, fn) => { if (U.ok(a[i])) lines.push(U.h('span', null, fn(a[i]))); }; this.cur.dataset.h = U.hourLabel(t, tz); say(f.cloud, v => Math.round(v) + '% cloud'); say(f.seeing, v => v.toFixed(1) + '″ seeing'); say(f.temp, v => U.temp(v)); say(f.wind, v => U.wind(v)); this.head.replaceChildren(...lines); if (this.onCursor) this.onCursor(i); return;
    }
    lines.push(U.h('span', null, sun > -0.8 ? 'Sun ' + Math.round(sun) + '° up' : sun > -6 ? 'Civil twilight' : sun > -12 ? 'Nautical twilight' : sun > -18 ? 'Astronomical twilight' : 'Fully dark')); lines.push(U.h('span', null, mo > 0 ? 'Moon ' + Math.round(mo) + '° up, ' + Math.round((1 - Math.cos(f.phase[i] * U.D2R)) * 50) + '% lit' : 'Moon down')); if (sun < -6) lines.push(U.h('span', null, 'Faintest star about mag ' + f.nelm[i].toFixed(1)));
    this.head.replaceChildren(...lines); if (this.onCursor) this.onCursor(i);
  };
  // scroll so a night is in view; scrolling by hand selects the night under the middle
  P.goto = function (key, smooth) { const b = this.blocks.find(k => k.key === key); if (!b) return; const vw = this.scroll.clientWidth, left = Math.max(0, b.w > vw + 1 ? b.x + (b.n.dark ? this.xAt(b, b.n.dark[0]) - b.x - 60 : 0) : b.x - Math.min(this.small ? GAP : 60, Math.max(0, vw - b.w) / 2)); this.auto = Date.now() + (smooth ? 900 : 120); const aim = Math.min(left, this.scroll.scrollWidth - vw); this.aim = Math.abs(this.scroll.scrollLeft - aim) > 1 ? aim : null; this.aimBy = performance.now() + 3000; this.scroll.scrollTo({ left, behavior: smooth && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'auto' }); this.setCursor(this.home()); };
  P.follow = function () { if (this.aim != null && performance.now() < this.aimBy) { if (Math.abs(this.scroll.scrollLeft - this.aim) < 2) this.aim = null; return; } /* still gliding to a chosen night, so the ones it passes are not picks */ if (Date.now() < (this.auto || 0)) return; const m = this.scroll.scrollLeft + this.scroll.clientWidth * 0.4, b = this.blocks.find(k => m >= k.x && m < k.x + k.w + GAP); if (b && b.key !== NG.night) { NG.setNight(b.key, 'chart'); } };
  P.xAt = function (b, t) { const f = this.f, a = f.t[b.ids[0]]; return b.x + (t - a) / H * this.cell; };
  // ---------- painting ----------
  P.paintVisible = function () { if (!this.f) return; const s = this.scroll, a = s.scrollLeft - 500, z = s.scrollLeft + s.clientWidth + 500; for (const b of this.blocks) if (!b.done && b.x < z && b.x + b.w > a) { this.paint(b); b.done = true; } };
  P.repaint = function () { D.flush(); this.blocks.forEach(b => { b.done = false; }); this.paintVisible(); };
  P.paint = function (b) {
    const f = this.f, cw = this.cell, w = b.w, c = U.canvas(b.cv, w, this.total), site = f.site, tz = site.tz, n = b.n, x0 = b.x0, i0 = b.ids[0], tA = f.t[i0], X = t => (t - tA) / H * cw;
    if (this.small) { c.fillStyle = D.css('--chart'); c.fillRect(0, 0, w, this.total); c.font = D.font(13, 600); c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillStyle = D.css('--ink'); c.fillText(U.keyLabel(b.key, { weekday: 'long', month: 'short', day: 'numeric' }), 6, 13); } else this.paintSky(c, b, w);
    // axis: hours, sunset and sunrise, and the usable window as a yellow line
    c.fillStyle = D.css('--chart'); c.fillRect(0, SKY, w, AXIS); c.font = D.font(12, 550); c.textBaseline = 'middle'; c.textAlign = 'center';
    b.ids.forEach((i, k) => { const p = U.parts(f.t[i], tz); if (this.small && (cw < 18 || p.minute) && p.hour % 2) return; const dark = f.sunAlt[i] < -12; c.fillStyle = dark ? D.css('--ink') : D.css('--ink3'); if (p.minute) { c.font = D.font(10, 550); c.fillText((NG.settings.clock === '24' ? p.hour : p.hour % 12 || 12) + ':' + p.minute, k * cw + cw / 2, SKY + 11); } else c.fillText(U.hourLabel(f.t[i], tz), k * cw + cw / 2, SKY + 11); });
    if (x0) for (const o of x0.windows) { c.fillStyle = D.css('--pick'); c.fillRect(X(o.from), SKY + AXIS - 3, X(o.to) - X(o.from), 3); }
    for (const r of this.R) {
      if (r.grp || r.under) continue; if (r.alt) { this.paintAlt(c, b, r); continue; } if (r.lines) { this.paintLines(c, b, r); continue; }
      b.ids.forEach((i, k) => {
        const v = r.a[i], x = k * cw, night = f.sunAlt[i] < -10; c.globalAlpha = 1;
        if (!U.ok(v)) { c.fillStyle = D.css('--raised'); c.globalAlpha = 0.45; c.fillRect(x, r.y, cw, r.h - 1); c.globalAlpha = 1; return; }
        if (r.bar) { const bh = Math.max(1, r.bar(v) * (r.h - 5)); c.fillStyle = D.css('--ink3'); c.globalAlpha = night ? 0.95 : 0.4; c.fillRect(x + 1, r.y + r.h - 3 - bh, cw - 2, bh); c.globalAlpha = 1; return; }
        if (r.plain) { c.fillStyle = D.css('--ink'); c.globalAlpha = night ? 1 : 0.6; c.font = D.font(12, 550); c.textAlign = 'center'; if (!r.sparse || r.sparse(i)) c.fillText(r.t(v), x + cw / 2, r.y + r.h / 2 + 0.5); c.globalAlpha = 1; return; }
        if (r.disc) { const m = r.y + r.h / 2, R = Math.min(cw * 0.43, 11), q = r.q(v), from = f.wdir[i]; c.globalAlpha = night ? 1 : 0.5; c.fillStyle = D.ramp(q); c.beginPath(); c.arc(x + cw / 2, m, R, 0, 7); c.fill(); if (U.ok(from)) { c.save(); c.translate(x + cw / 2, m); c.rotate((from + 180) * U.D2R); c.scale(R / 9.5, R / 9.5); c.fillStyle = D.inkOn(q); c.beginPath(); c.moveTo(0, -7.5); c.lineTo(4.5, 5.5); c.lineTo(0, 3); c.lineTo(-4.5, 5.5); c.closePath(); c.fill(); c.restore(); } c.globalAlpha = 1; return; }
        const q = r.q(v), blank = r.skip && r.skip(v); c.globalAlpha = night ? 1 : 0.42; c.fillStyle = blank ? D.css('--raised') : D.ramp(q); if (blank) c.globalAlpha *= 0.55; c.fillRect(x, r.y, cw + 0.3, r.h - (this.small && !r.cap ? 0 : 1));
        if (r.t && !blank) { c.globalAlpha = night ? 1 : 0.75; c.fillStyle = night ? D.inkOn(q) : D.css('--ink'); c.font = D.font(r.lead ? 13.5 : 12, r.lead ? 650 : 550); c.textAlign = 'center'; const up = r.from && U.ok(r.from[i]); c.fillText(r.t(v), x + cw / 2, r.y + (r.h - 1) / 2 + 0.5 + (up ? 8 : 0)); if (up) arrow(c, x + cw / 2, r.y + 11, r.from[i] + 180); } c.globalAlpha = 1;
      });
    }
    // midnight divider
    b.ids.forEach((i, k) => { if (k && U.parts(f.t[i], tz).hour === 0) { c.fillStyle = D.css('--line2'); c.globalAlpha = 0.7; c.fillRect(k * cw - 0.5, SKY, 1, this.total - SKY); c.globalAlpha = 1; } });
  };
  const arrow = (c, x, y, to) => { c.save(); c.translate(x, y); c.rotate(to * U.D2R); c.beginPath(); c.moveTo(0, -7); c.lineTo(4.5, 6); c.lineTo(0, 3); c.lineTo(-4.5, 6); c.closePath(); c.fill(); c.restore(); };
  P.paintLines = function (c, b, r) { // air temperature and dew point on one scale, so you can see them meet
    const cw = this.cell, f = this.f, all = r.lines.flatMap(l => l[0]).filter(U.ok), lo = Math.min(...all), hi = Math.max(...all), Y = v => r.y + 17 + (hi - v) / Math.max(4, hi - lo) * (r.span - 34); c.lineJoin = 'round'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = D.font(12, 550);
    for (const [a, col, side] of r.lines) {
      c.strokeStyle = c.fillStyle = D.css(col); c.lineWidth = 2; c.beginPath(); let on = false; b.ids.forEach((i, k) => { if (!U.ok(a[i])) { on = false; return; } const x = k * cw + cw / 2, y = Y(a[i]); if (on) c.lineTo(x, y); else c.moveTo(x, y); on = true; }); c.stroke();
      b.ids.forEach((i, k) => { if (k % (cw < 19 ? 3 : 2) === (this.small ? 1 : 0) && U.ok(a[i])) c.fillText(U.temp(a[i]), k * cw + cw / 2 + 2, Y(a[i]) + side * 10); });
    }
  };
  P.paintAlt = function (c, b, r) { // phones: how high the Sun and Moon stand, dotted while they are down, with the times they cross the horizon
    const f = this.f, cw = this.cell, tz = f.site.tz, n = b.n, tA = f.t[b.ids[0]], w = b.w, base = r.y + r.h * 0.62, up = r.h * 0.62 - 6, down = r.h * 0.38 - 4, X = t => (t - tA) / H * cw, Y = a => a > 0 ? base - a / 90 * up : base + -a / 90 * down, day = NG.settings.theme === 'day', ink = D.css('--ink'), gold = day ? '#8A6100' : '#F0D9A6';
    for (const [name, col] of [['Sun', gold], ['Moon', ink]]) {
      const p = []; for (let t = tA; t <= tA + b.ids.length * H; t += 9e5) p.push([X(t), A.body(name, t, f.site).alt]); const area = (fill, side) => { c.fillStyle = fill; c.beginPath(); c.moveTo(p[0][0], base); for (const q of p) c.lineTo(q[0], Y(side > 0 ? Math.max(0, q[1]) : Math.min(0, q[1]))); c.lineTo(p[p.length - 1][0], base); c.closePath(); c.fill(); };
      if (name === 'Sun') area(day ? 'rgba(27,87,149,.22)' : 'rgba(27,87,149,.5)', -1); else { c.globalAlpha = 0.13; area(ink, 1); c.globalAlpha = 1; } c.strokeStyle = col; c.lineWidth = 1.6; c.lineJoin = 'round';
      for (const high of [true, false]) { c.setLineDash(high ? [] : [1.5, 3]); c.globalAlpha = high ? 1 : 0.7; c.beginPath(); for (let k = 1; k < p.length; k++) if ((p[k][1] + p[k - 1][1] > 0) === high) { c.moveTo(p[k - 1][0], Y(p[k - 1][1])); c.lineTo(p[k][0], Y(p[k][1])); } c.stroke(); } c.setLineDash([]); c.globalAlpha = 1;
    }
    c.fillStyle = D.css('--line2'); c.fillRect(0, base - 0.5, w, 1); c.font = D.font(11, 500); c.textBaseline = 'middle';
    for (const [t, l, col, y] of [[n.sunset, 'Sunset ', gold, base - 9], [n.sunrise, 'Sunrise ', gold, base - 9], [n.moonrise, 'Moonrise ', ink, base + 11], [n.moonset, 'Moonset ', ink, base + 11]]) { if (!t) continue; const x = X(t); if (x < 0 || x > w) continue; const s = l + U.time(t, tz), z = c.measureText(s).width, L = U.clamp(l === 'Sunset ' ? x + 5 : x - z - 5 > 0 ? x - z - 5 : x + 5, 2, w - z - 2); c.globalAlpha = 0.75; c.fillStyle = D.css('--chart'); c.fillRect(L - 2, y - 7, z + 4, 14); c.globalAlpha = 1; c.fillStyle = col; c.textAlign = 'left'; c.fillText(s, L, y + 0.5); c.beginPath(); c.arc(x, base, 2.2, 0, 7); c.fill(); }
  };
  P.paintSky = function (c, b, w) {
    const f = this.f, cw = this.cell, site = f.site, sx = 2, W = Math.ceil(w / sx), Hh = SKY / 2, im = new ImageData(W, Hh), n = b.ids.length, nz = b.ids[0], at = (a, u) => { const k = U.clamp(u - 0.5, 0, n - 1), i = Math.floor(k), j = Math.min(n - 1, i + 1), p = a[b.ids[i]], q = a[b.ids[j]]; return p == null ? q || 0 : q == null ? p : U.lerp(p, q, k - i); };
    const tA = f.t[b.ids[0]], bands = [[0.25, 0.17, f.high], [0.53, 0.17, f.mid], [0.8, 0.2, f.low]];
    for (let x = 0; x < W; x++) {
      const u = x * sx / cw, sun = at(f.sunAlt, u), mo = at(f.moonAlt, u), ill = (1 - Math.cos(f.phase[b.ids[Math.min(n - 1, Math.floor(u))]] * U.D2R)) / 2, glow = sun < -4 && mo > 0 ? ill * Math.sin(Math.min(90, mo + 10) * U.D2R) * U.clamp((-4 - sun) / 8, 0, 1) : 0, [top, bot] = skyAt(sun), cov = bands.map(k => at(k[2], u) / 100), day = U.clamp((sun + 7) / 9, 0, 1), cl = [0, 1, 2].map(k => U.lerp([150, 164, 177][k] + glow * 34, [244, 246, 247][k], day));
      for (let y = 0; y < Hh; y++) {
        const v = y / Hh, o = (y * W + x) * 4; let r = U.lerp(top[0], bot[0], v) + glow * 26, g = U.lerp(top[1], bot[1], v) + glow * 34, l = U.lerp(top[2], bot[2], v) + glow * 44, keep = 1;
        for (let k = 0; k < 3; k++) { const cv = cov[k]; if (cv < 0.02) continue; const d = Math.abs(v - bands[k][0]) / bands[k][1]; if (d >= 1.25) continue; const nn = noise((nz + u) * (k === 0 ? 0.55 : 0.9) + k * 37, y * (k === 0 ? 0.16 : 0.11) + k * 19), body = U.clamp((cv * 1.32 - nn * 1.02) / 0.3, 0, 1), edge = U.clamp((1.25 - d) / 0.5, 0, 1); keep *= 1 - body * edge * (k === 0 ? 0.72 : 0.92); }
        const a = 1 - keep, sh = 1 - 0.16 * v; im.data[o] = U.lerp(r, cl[0] * sh, a); im.data[o + 1] = U.lerp(g, cl[1] * sh, a); im.data[o + 2] = U.lerp(l, cl[2] * sh, a); im.data[o + 3] = 255;
      }
    }
    const tmp = document.createElement('canvas'); tmp.width = W; tmp.height = Hh; tmp.getContext('2d').putImageData(im, 0, 0); c.imageSmoothingEnabled = true; c.drawImage(tmp, 0, 0, W * sx, SKY);
    // a few stars where the sky is dark and open
    let seed = nz * 977 + 13; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; for (let k = 0; k < w / 3.4; k++) { const x = rnd() * w, y = rnd() * SKY * 0.96, m = rnd(), u = x / cw, sun = at(f.sunAlt, u); if (sun > -9) continue; const p = (Math.floor(y / 2) * W + Math.min(W - 1, Math.floor(x / sx))) * 4, lum = im.data[p]; if (lum > 62) continue; c.globalAlpha = U.clamp((-9 - sun) / 7, 0, 1) * (0.35 + 0.6 * m * m); c.fillStyle = '#EAF1F6'; const s = m > 0.94 ? 1.7 : 1.05; c.fillRect(x, y, s, s); } c.globalAlpha = 1;
    // Moon and Sun, drawn at their altitude
    const Y = a => SKY - 8 - U.clamp(a, 0, 90) / 90 * (SKY - 24); for (const [name, col] of [['Moon', 'rgba(238,241,242,.62)'], ['Sun', 'rgba(255,236,190,.8)']]) {
      c.beginPath(); let on = false, best = null; for (let t = tA; t <= tA + n * H; t += 900e3) { const p = A.body(name, t, site), x = (t - tA) / H * cw; if (p.alt > -0.3) { if (on) c.lineTo(x, Y(p.alt)); else c.moveTo(x, Y(p.alt)); on = true; if (x > 14 && x < w - 14 && (!best || p.alt > best.alt)) best = { alt: p.alt, x, t }; } else on = false; } c.setLineDash([1, 4]); c.lineCap = 'round'; c.lineWidth = 1.5; c.strokeStyle = col; c.stroke(); c.setLineDash([]);
      if (best) { if (name === 'Moon') D.moon(c, best.x, Y(best.alt), 9, A.moonPhase(best.t), site.lat < 0, 'rgba(70,84,98,.9)', '#F4F6F6'); else { c.beginPath(); c.arc(best.x, Y(best.alt), 7, 0, 7); c.fillStyle = '#FFF1C9'; c.fill(); } }
    }
    c.font = D.font(13, 650); c.textAlign = 'left'; c.textBaseline = 'alphabetic'; const lab = U.keyLabel(b.key, { weekday: 'short', month: 'short', day: 'numeric' }), tw = c.measureText(lab).width; c.fillStyle = 'rgba(9,20,36,.62)'; c.fillRect(0, 0, tw + 14, 21); c.fillStyle = '#fff'; c.fillText(lab, 7, 15);
    // sunset and sunrise
    c.font = D.font(11.5, 550); for (const [t, l] of [[b.n.sunset, 'Sunset '], [b.n.sunrise, 'Sunrise ']]) if (t) { const x = (t - tA) / H * cw; if (x > 2 && x < w - 2) { c.fillStyle = 'rgba(255,255,255,.75)'; c.fillRect(x, SKY - 13, 1, 13); const s = l + U.time(t, site.tz), z = c.measureText(s).width, right = x + z + 8 > w; c.fillStyle = 'rgba(9,20,36,.6)'; c.fillRect(right ? x - z - 7 : x + 1, SKY - 15, z + 6, 15); c.fillStyle = '#fff'; c.textAlign = right ? 'right' : 'left'; c.fillText(s, right ? x - 4 : x + 4, SKY - 4); } }
  };
})(window.NG);
