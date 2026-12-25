/* Drawing helpers shared by every view: the colour scale, the Moon, altitude plots. */
(function (NG) {
  'use strict';
  const U = NG.util, D = NG.draw = {}, A = NG.astro;
  const css = {}; D.css = n => css[n] || (css[n] = getComputedStyle(document.body).getPropertyValue(n).trim());
  D.flush = () => { for (const k in css) delete css[k]; };
  const STOPS = [[0, 27, 87, 149], [0.25, 78, 134, 181], [0.5, 143, 174, 196], [0.75, 190, 202, 210], [1, 237, 239, 240]];
  D.rgb = function (q) { q = U.clamp(q, 0, 1); for (let i = 1; i < STOPS.length; i++) if (q <= STOPS[i][0]) { const a = STOPS[i - 1], b = STOPS[i], t = (q - a[0]) / (b[0] - a[0]); return [1, 2, 3].map(k => Math.round(U.lerp(a[k], b[k], t))); } return STOPS[4].slice(1); };
  D.ramp = q => 'rgb(' + D.rgb(q).join(',') + ')'; // 0 best (deep blue) to 1 worst (pale)
  D.inkOn = q => q < 0.42 ? '#FFFFFF' : '#14202B';
  const lin = (v, a, b) => U.clamp((v - a) / (b - a), 0, 1);
  // how good or bad a value is on the 0 to 1 scale
  D.q = {
    cloud: v => v / 100, trans: v => lin(v, 0.13, 0.62), aod: v => lin(v, 0.03, 0.6), seeing: v => lin(v, 0.9, 3.1), jet: v => lin(v, 12, 65), sky: v => lin(22 - v, 0, 5), gap: v => 1 - lin(v, 0, 8), rh: v => lin(v, 45, 100),
    wind: v => lin(v, 0, NG.settings.maxGust * 1.25), pop: v => v / 100, spread: v => lin(v, 5, 45)
  };
  D.font = (px, w, st) => (w || 500) + ' ' + px + 'px Encode, "Segoe UI", system-ui, sans-serif';

  // Moon disc. phase in degrees, 0 new to 360. South flips it left to right.
  D.moon = function (c, x, y, r, phase, south, dark, light) {
    const lit = light || '#EEF1F2', p = U.mod(phase, 360), wax = p <= 180, k = Math.cos(p * U.D2R); // k: 1 new, -1 full
    c.save(); c.translate(x, y); if (south) c.scale(-1, 1);
    c.beginPath(); c.arc(0, 0, r, 0, 2 * Math.PI); c.fillStyle = dark || '#3A4A59'; c.fill();
    c.beginPath(); c.arc(0, 0, r, -Math.PI / 2, Math.PI / 2, !wax); c.ellipse(0, 0, Math.abs(k) * r, r, 0, Math.PI / 2, -Math.PI / 2, wax ? k > 0 : k < 0); c.closePath(); c.fillStyle = lit; c.fill(); c.restore();
  };
  D.moonEl = function (phase, size, south) { const cv = document.createElement('canvas'), c = U.canvas(cv, size, size); const day = document.documentElement.dataset.theme === 'day'; D.moon(c, size / 2, size / 2, size / 2 - 1, phase, south, day ? '#5C6E7D' : D.css('--line2'), day ? '#FFFFFF' : D.css('--ink')); if (day) { c.strokeStyle = '#5C6E7D'; c.lineWidth = 1; c.beginPath(); c.arc(size / 2, size / 2, size / 2 - 0.8, 0, 7); c.stroke(); } cv.className = 'mo'; cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', A.phaseName(phase)); return cv; };

  // Thin strip of the dark hours, one block per hour, coloured by average cloud
  D.nightStrip = function (cv, f, x, w, h) {
    const c = U.canvas(cv, w, h); if (!x || !x.hours.length) { c.fillStyle = D.css('--raised'); c.fillRect(0, 0, w, h); return; }
    const a = x.dark[0], b = x.dark[1]; c.fillStyle = D.css('--raised'); c.fillRect(0, 0, w, h);
    for (const o of x.hours) { c.fillStyle = D.ramp(f.cloud[o.i] / 100); const x0 = (o.from - a) / (b - a) * w, x1 = (o.to - a) / (b - a) * w; c.fillRect(x0, 0, x1 - x0 + 0.4, h); }
  };

  // Altitude through the night, with darkness, cloud and horizon behind it. curves: [{pts:[[t,alt,az]], color, width, dash, label}]
  D.altitude = function (cv, o) { // {w,h,n,curves,forecast,site,min,compact,cursor,spans}
    const c = U.canvas(cv, o.w, o.h), n = o.n, t0 = o.t0 || (n.sunset || n.t0) - 1800e3, t1 = o.t1 || (n.sunrise || n.t1) + 1800e3, L = o.compact ? 0 : 26, B = o.compact ? 0 : 20, W = o.w - L, Hh = o.h - B, X = t => L + (t - t0) / (t1 - t0) * W, Y = a => Hh - U.clamp(a, 0, 90) / 90 * Hh;
    c.fillStyle = o.night ? '#263545' : D.css('--raised'); c.fillRect(L, 0, W, Hh);
    const dk = A.darkSpan(n) || n.naut; if (n.naut) { c.fillStyle = 'rgba(9,18,30,.35)'; const p = n.naut; c.fillRect(X(p[0]), 0, X(p[1]) - X(p[0]), Hh); } if (dk) { c.fillStyle = 'rgba(9,18,30,.55)'; c.fillRect(X(dk[0]), 0, X(dk[1]) - X(dk[0]), Hh); }
    const f = o.forecast; if (f) for (let i = 0; i < f.n; i++) { const t = f.t[i]; if (t + 3600e3 < t0 || t > t1 || f.cloud[i] == null) continue; const h = o.compact ? 3 : 6, x0 = Math.max(L, X(t)), x1 = Math.min(o.w, X(t + 3600e3)); c.fillStyle = D.ramp(f.cloud[i] / 100); c.fillRect(x0, 0, x1 - x0 + 0.4, h); }
    if (!o.compact) {
      c.font = D.font(11.5); c.textBaseline = 'middle'; c.textAlign = 'right';
      for (const a of [30, 60]) { c.strokeStyle = 'rgba(170,185,198,.25)'; c.lineWidth = 1; c.beginPath(); c.moveTo(L, Y(a)); c.lineTo(o.w, Y(a)); c.stroke(); c.fillStyle = D.css('--ink2'); c.fillText(a + '°', L - 5, Y(a)); }
      c.textAlign = 'center'; const step = (t1 - t0) / 3600e3 > 14 || o.w < 330 ? 3 : 2; for (let t = Math.ceil(t0 / 3600e3) * 3600e3; t < t1; t += 3600e3) { const h = U.parts(t, o.site.tz).hour; if (h % step === 0 && X(t) > L + 10 && X(t) < o.w - 8) { c.fillStyle = D.css('--ink2'); c.fillText(U.hourLabel(t, o.site.tz), X(t), Hh + 11); } }
    }
    c.save(); c.beginPath(); c.rect(L, 0, W, Hh); c.clip();
    if (o.min) { c.strokeStyle = 'rgba(232,238,243,.5)'; c.setLineDash([2, 4]); c.lineWidth = 1; c.beginPath(); c.moveTo(L, Y(o.min)); c.lineTo(o.w, Y(o.min)); c.stroke(); c.setLineDash([]); }
    for (const s of o.spans || []) { c.fillStyle = 'rgba(242,193,78,.2)'; c.fillRect(X(s[0]), 0, X(s[1]) - X(s[0]), Hh); }
    const taken = []; for (const k of o.curves) { c.beginPath(); let on = false; for (const p of k.pts) { if (p[0] < t0 - 9e5 || p[0] > t1 + 9e5) continue; if (p[1] < -2) { on = false; continue; } const x = X(p[0]), y = Hh - p[1] / 90 * Hh; if (on) c.lineTo(x, y); else c.moveTo(x, y); on = true; } c.strokeStyle = k.color; c.lineWidth = k.width || 2; c.lineJoin = 'round'; c.setLineDash(k.dash || []); c.stroke(); c.setLineDash([]); if (k.label) { const top = k.pts.filter(p => p[0] > t0 && p[0] < t1).reduce((m, p) => p[1] > m[1] ? p : m, [0, -1]); if (top[1] > 3) { c.font = D.font(12, 600); c.fillStyle = k.color; c.textBaseline = 'bottom'; const tw = c.measureText(k.label).width, spot = p => { const x = X(p[0]), al = x > o.w - 60 ? 'right' : x < L + 50 ? 'left' : 'center', y = Math.max(20, Y(p[1]) - 4); return { x, y, al, l: x - (al === 'right' ? tw : al === 'center' ? tw / 2 : 0) }; }, free = q => !taken.some(b => q.l < b.l + b.w + 6 && q.l + tw + 6 > b.l && Math.abs(q.y - b.y) < 14), more = k.pts.filter(p => p[0] > t0 && p[0] < t1 && p[1] > 8).sort((a, b) => b[1] - a[1]), q = [top, ...more].map(spot).find(free) || spot(top); taken.push({ l: q.l, w: tw, y: q.y }); c.textAlign = q.al; if (o.night) { c.strokeStyle = 'rgba(9,18,30,.8)'; c.lineWidth = 3; c.strokeText(k.label, q.x, q.y); } c.fillText(k.label, q.x, q.y); } } }
    const now = Date.now(); if (now > t0 && now < t1) { c.fillStyle = D.css('--pick'); c.fillRect(X(now) - 0.75, 0, 1.5, Hh); }
    if (o.cursor) { c.fillStyle = 'rgba(232,238,243,.8)'; c.fillRect(X(o.cursor) - 0.5, 0, 1, Hh); }
    c.restore(); return { timeAt: x => t0 + (x - L) / W * (t1 - t0) };
  };
  D.moonTrack = function (site, n) { const o = []; for (let t = n.t0; t <= n.t1; t += 1200e3) { const b = A.body('Moon', t, site); o.push([t, b.alt, b.az]); } return o; };
})(window.NG);
