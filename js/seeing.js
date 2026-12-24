/* Seeing from upper-air forecasts.

   For every pair of pressure levels above the site we take the temperature gradient and the wind shear, turn them into
   optical turbulence (Cn²) with Dewan et al.'s 1993 outer-scale model, and integrate to 100 hPa. The jet stream is part
   of that integral. Air near the ground is added from surface wind, because pressure levels are too coarse to resolve it.

   Calibration: 60 nights of GFS profiles (Oct to Dec 2026) at four observatories, matched to their published medians.
     FREE    so that Paranal's free atmosphere is 0.45", the ESO MASS median
     SUMMIT  so that the totals match Paranal 0.75", La Silla 0.79", La Palma 0.76", Mauna Kea 0.75" (each needed 0.53 to 0.59")
     LOWLAND is a judgement, not a measurement: it puts a typical night at a low, flat site near 2"
   Forecast seeing ranks nights better than it predicts arcseconds. A site can carry its own correction factor. */
(function (NG) {
  'use strict';
  const Z = NG.seeing = {}, D = Math.PI / 180;
  Z.LEVELS = [1000, 925, 850, 700, 600, 500, 400, 300, 250, 200, 150, 100];
  const FREE = 0.716, SUMMIT = 0.53, LOWLAND = 1.45, LAPSE = 9.80665e-3;

  // lev: [{p hPa, z m, t °C, ws m/s, wd deg}], low to high. Returns the integral of Cn² (m^1/3), or null.
  Z.integral = function (lev, elev, min) {
    const L = lev.filter(l => l.t != null && l.ws != null && l.wd != null && l.z != null && l.z > elev + 30);
    if (L.length < (min || 6)) return null;
    let sum = 0;
    for (let i = 0; i < L.length - 1; i++) {
      const a = L[i], b = L[i + 1], dz = b.z - a.z; if (dz < 50) continue;
      const T = (a.t + b.t) / 2 + 273.15, P = Math.sqrt(a.p * b.p), dT = (b.t - a.t) / dz;
      const du = b.ws * Math.sin(b.wd * D) - a.ws * Math.sin(a.wd * D), dv = b.ws * Math.cos(b.wd * D) - a.ws * Math.cos(a.wd * D);
      const S = Math.min(0.02, Math.hypot(du, dv) / dz), M = 79e-6 * P / (T * T) * (dT + LAPSE), strat = P < 350 && dT > -0.002;
      sum += 2.8 * M * M * Math.pow(0.1, 4 / 3) * Math.pow(10, strat ? 0.506 + 50 * S : 1.64 + 42 * S) * dz;
    }
    return sum;
  };
  Z.fwhm = J => 0.98 * 5e-7 / Math.pow(0.423 * Math.pow(2 * Math.PI / 5e-7, 2) * J, -0.6) * 206264.806; // arcsec, zenith, 500 nm
  Z.ground = function (wind, elev) {
    const t = Math.min(1, Math.max(0, (elev - 1000) / 1400));
    return (LOWLAND + (SUMMIT - LOWLAND) * t) * Math.pow(1 + Math.pow((wind || 0) / 8, 2), 0.3);
  };
  Z.total = function (J, wind, elev) { // turbulence adds in Cn², so widths add to the 5/3 power
    if (J == null) return null;
    return Math.pow(Math.pow(Z.fwhm(J * FREE), 5 / 3) + Math.pow(Z.ground(wind, elev), 5 / 3), 0.6);
  };
  Z.steps = [1.2, 1.7, 2.1, 2.6];
  Z.word = a => a == null ? '–' : ['Excellent', 'Good', 'Average', 'Poor', 'Bad'][Z.steps.filter(s => a >= s).length];
})(window.NG);
