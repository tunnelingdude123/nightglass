/* Plain-language explanations. Tap a dotted term anywhere to open one; the full list is under "Words explained". */
(function (NG) {
  'use strict';
  const U = NG.util, h = U.h, X = NG.terms = {
    cloud: ['Average cloud', 'How much of the sky is covered, averaged over every forecast that is switched on. Under about 25% is a good night. 50% means dodging gaps.'],
    spread: ['Models disagree by', 'How far apart the forecasts are. Under 10% they agree and you can trust the number. Over 28%, treat the night as a coin toss and look again later.'],
    src: ['Cloud sources', 'Each row is one forecast on its own. When one stands out from the rest it is usually, but not always, the one that is wrong. Settings lets you switch sources off or count one double.'],
    lay: ['High, middle and low cloud', 'High cloud is thin and icy. Bright planets shine through it, faint galaxies do not. Low cloud blocks everything.'],
    trans: ['Transparency', 'How clean the air is. Haze, smoke and moisture dim faint things and spread city light around. It matters most for galaxies and nebulae and hardly at all for planets.'],
    aod: ['Smoke and haze', 'Particles in the whole column of air above you. 0.05 is pristine. Above 0.4 the sky turns milky and faint objects vanish.'],
    seeing: ['Seeing', 'How steady the air is. When stars twinkle hard, seeing is poor and fine detail blurs. The number is the width of a star in arcseconds, so smaller is better: 1.5″ is good, 3″ is mush. It matters most for planets, the Moon and close double stars.'],
    jet: ['Jet stream', 'Wind about 10 km up. When a fast jet passes overhead it usually makes stars boil. Under 45 mph (20 m/s) is kind, over 110 mph (50 m/s) is rough.'],
    sky: ['Sky darkness', 'How dark the sky is straight overhead, in magnitudes per square arcsecond. Bigger is darker. 22 is as dark as Earth gets, 20 is a suburb, 18 is a city. Moonlight and twilight are included.'],
    temp: ['Temperature', 'Air temperature at your site. Standing still in the dark feels much colder than the number, so dress for a harder night than it says.'],
    dew: ['Dew point', 'The temperature at which dew forms. Where this line comes close to the air temperature above it, optics fog up.'],
    gap: ['Dew margin', 'How far the air is above the temperature where dew forms. When it falls below about 4 °F (2 °C), lenses and mirrors fog. Use a dew heater or shield.'],
    wind: ['Wind', 'Average wind at ground level. Long telescopes shake in a breeze that you would hardly notice.'],
    gust: ['Gusts', 'The strongest bursts. One gust can ruin a long exposure. You set the limit in Settings.'],
    pop: ['Rain or snow', 'Chance of anything falling in that hour. Keep the covers close above 20%.'],
    rh: ['Humidity', 'High humidity means dew, haze and more glow from town lights.'], pwv: ['Water vapour', 'All the water in the air above you, as if it fell as rain. Drier is clearer.'], dust: ['Dust', 'Desert dust near the ground. It whitens the sky and gets into gear.'], vis: ['Visibility', 'How far you can see along the ground. A rough guide to fog and haze.'],
    kp: ['Kp index', 'How disturbed the Earth\'s magnetic field is, from 0 to 9. Aurora spreads toward the equator as it rises. 5 and over is a storm.'],
    trend: ['Forecast trend', 'What earlier forecasts said about this same night. One that has held steady for days is worth more than one that keeps changing its mind. The history builds up as you use the app.'],
    dark: ['Fully dark', 'When the Sun is at least 18° below the horizon and the last twilight has gone. Before that, faint objects are washed out. In high summer far from the equator it may never happen.'],
    moonless: ['Dark, no Moon', 'Hours that are fully dark with the Moon below the horizon. This is the time for galaxies and nebulae.'],
    bortle: ['Bortle scale', 'A 1 to 9 scale for how dark a place is. 1 is a remote desert, 4 is countryside near a town, 6 is a suburb, 9 is a city centre. Halving your Bortle number helps more than doubling your telescope.'],
    mag: ['Magnitude', 'Brightness, running backwards: smaller is brighter. Venus is −4, the faintest star you can see from the country is about 6, and binoculars reach about 9.'],
    alt: ['Altitude', 'Height above the horizon: 0° is the horizon, 90° is overhead. A fist at arm\'s length is about 10°. Below 25° or so you look through too much murky air.'],
    airmass: ['Airmass', 'How much air you look through compared with straight up. 1 is overhead, 2 is 30° up. Under 2 is good.'],
    meridian: ['Meridian', 'The line from north to south through the point overhead. Objects are highest when they cross it. An equatorial mount may need to flip sides there.'],
    fov: ['Field of view', 'How much sky fits in your picture or eyepiece. The full Moon is about half a degree, or 30 arcminutes.'],
    arcsec: ['Degrees, arcminutes, arcseconds', '1° is 60′ (arcminutes) and 1′ is 60″ (arcseconds). The Moon is 30′ across, Jupiter about 45″.'],
    surface: ['Surface brightness', 'How bright an object is once its light is spread over its size. A big galaxy can have a bright total magnitude and still be hard to see. Compare it with your sky darkness: closer is easier.'],
    sub: ['Sub-exposure', 'One frame in a stack. Many short frames added together act like one long one, and you can throw away the ones a satellite ruined.'],
    terminator: ['Terminator', 'The line between day and night on the Moon. The Sun is low there, so shadows are long and craters stand out. It moves every night, so there is always something new.'],
    spot: ['Great Red Spot', 'A storm wider than Earth. Jupiter turns in under ten hours, so the spot faces us for about two hours at a time. It drifts, so times can be off by 10 to 20 minutes. If you time it yourself, enter the longitude and the forecast follows.'],
    mosaic: ['Mosaic', 'Several overlapping frames joined into one wide picture. Overlap of 15 to 20% gives software enough stars to match the edges.'],
    double: ['Double star', 'Two stars that look like one until magnified. Some orbit each other. Moonlight and city glow do not matter, only steady air.'],
    sidereal: ['Sidereal time', 'Star time. It tells you which right ascension is crossing the meridian right now.']
  };
  let box = null;
  const shut = () => { if (box) { box.remove(); box = null; document.removeEventListener('pointerdown', away, true); } }, away = e => { if (box && !box.contains(e.target) && e.target !== box._a && !(box._a && box._a.contains(e.target))) shut(); };
  NG.explain = function (id, anchor, now) {
    const t = X[id]; if (!t) return; if (box && box._a === anchor) return shut(); shut(); const host = U.$('#dlg').open ? U.$('#dlg') : document.body;
    box = h('div', { class: 'pop', role: 'dialog', 'aria-label': t[0], tabindex: -1 }, h('b', null, t[0]), h('p', null, t[1]), now ? h('p', { class: 'now' }, now) : null, h('div', { class: 'row' }, h('button', { class: 'link', onclick: () => { shut(); NG.openTerms(id); } }, 'All terms'), h('button', { class: 'link', onclick: () => { const a = box._a; shut(); if (a && a.focus) a.focus(); } }, 'Close'))); box._a = anchor; host.append(box);
    const a = anchor.getBoundingClientRect(), b = box.getBoundingClientRect(), vw = document.documentElement.clientWidth, vh = window.innerHeight, foot = window.innerWidth <= 1080 ? 60 : 8, below = a.bottom + 8 + b.height < vh - foot; box.style.left = U.clamp(a.left, 10, Math.max(10, vw - b.width - 10)) + 'px'; box.style.top = Math.max(8, below ? a.bottom + 8 : a.top - b.height - 8) + 'px';
    box.focus({ preventScroll: true }); document.addEventListener('pointerdown', away, true);
  };
  NG.explain.close = () => { const was = !!box, a = box && box._a; shut(); if (was && a && a.focus) a.focus(); return was; };
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && box) { e.preventDefault(); e.stopPropagation(); NG.explain.close(); } }, true); window.addEventListener('scroll', e => { if (box && !box.contains(e.target)) shut(); }, { passive: true, capture: true });
  // a term the reader can tap. now: optional function giving a line about tonight
  NG.term = (id, label, now) => h('button', { class: 'term', type: 'button', 'aria-haspopup': 'dialog', onclick: e => { e.stopPropagation(); NG.explain(id, e.currentTarget, now && now()); } }, label || X[id][0]);
  NG.openTerms = function (id) {
    const q = h('input', { type: 'search', placeholder: 'Find a word', 'aria-label': 'Find a word' }), list = h('dl', { class: 'terms' }), keys = Object.keys(X).sort((a, b) => X[a][0].localeCompare(X[b][0])), draw = () => { const s = q.value.trim().toLowerCase(), l = keys.filter(k => !s || (X[k][0] + ' ' + X[k][1]).toLowerCase().includes(s)); list.replaceChildren(...(l.length ? l.flatMap(k => [h('dt', { id: 'term-' + k }, X[k][0]), h('dd', null, X[k][1])]) : [h('dd', { class: 'dim' }, 'Nothing here by that name.')])); }; q.oninput = draw; draw();
    NG.dialog('Words explained', h('div', null, q, list)); if (id) { const e = U.$('#term-' + id); if (e) { e.scrollIntoView({ block: 'start' }); e.classList.add('hit'); } } else setTimeout(() => q.focus(), 30);
  };
})(window.NG);
