/* What you have seen and what you have captured. Both live in this browser, keyed by catalogue number. */
(function (NG) {
  'use strict';
  const U = NG.util, T = NG.targets, P = NG.progress = {};
  const seen = () => U.store.get('seen', {}), shots = () => U.store.get('shots', {});
  P.seen = id => seen()[id] || null;
  P.mark = (id, key) => { const s = seen(); s[id] = key || NG.night; U.store.set('seen', s); };
  P.unmark = id => { const s = seen(); delete s[id]; U.store.set('seen', s); };
  P.LISTS = { m: ['Messier', o => o.m], c: ['Caldwell', o => o.c], ds: ['double stars', o => o.type === 'ds'] };
  P.count = k => { const s = seen(), l = T.all.filter(P.LISTS[k][1]); return [l.filter(o => s[o.id]).length, l.length]; };
  P.any = () => Object.keys(seen()).length > 0;
  // "M 42, NGC 869 and Jupiter" -> the catalogue objects in it, exact names only
  P.parse = text => { const out = []; for (const bit of String(text || '').split(/[,;\n&+]|\band\b/i)) { const q = bit.trim(); if (q.length < 2) continue; const o = T.exact(q); if (o && !out.includes(o)) out.push(o); } return out; };

  // imaging time: shots[id] = {goal: hours, s: [{k: night, f: filter, sec, n}]}
  P.FILTERS = ['L', 'R', 'G', 'B', 'Ha', 'OIII', 'SII', 'Colour', 'Dual band'];
  P.shots = id => shots()[id] || { goal: null, s: [] };
  P.save = (id, v) => { const a = shots(); if (!v.s.length && !v.goal) delete a[id]; else a[id] = v; U.store.set('shots', a); };
  P.hours = v => v.s.reduce((t, e) => t + e.sec * e.n / 3600, 0);
  P.byFilter = v => { const m = {}; for (const e of v.s) m[e.f] = (m[e.f] || 0) + e.sec * e.n / 3600; return Object.entries(m).sort((a, b) => b[1] - a[1]); };
  P.projects = () => Object.entries(shots()).map(([id, v]) => ({ id, o: T.byId(id), v, h: P.hours(v), last: v.s.reduce((a, e) => e.k > a ? e.k : a, '') })).sort((a, b) => b.last < a.last ? -1 : b.last > a.last ? 1 : 0);
})(window.NG);
