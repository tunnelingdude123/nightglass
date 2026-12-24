/* How bright the sky background is: site light pollution + moonlight + twilight.
   Moonlight: Krisciunas & Schaefer 1991. Twilight: Schaefer 1993. Brightness in nanolamberts, reported as mag/arcsec². */
(function (NG) {
  'use strict';
  const U = NG.util, G = NG.glow = {}, r = U.D2R;
  G.toNL = v => 34.08 * Math.exp(20.7233 - 0.92104 * v);
  G.toMag = b => (20.7233 - Math.log(b / 34.08)) / 0.92104;
  G.moon = function (phaseAngle, sepDeg, zMoon, zSky, k) { // phaseAngle: 0 at full
    if (zMoon >= 90) return 0;
    const a = Math.abs(phaseAngle), I = Math.pow(10, -0.4 * (3.84 + 0.026 * a + 4e-9 * a ** 4)), s = Math.max(sepDeg, 5);
    const f = Math.pow(10, 5.36) * (1.06 + Math.cos(s * r) ** 2) + Math.pow(10, 6.15 - s / 40), Xz = z => 1 / Math.sqrt(1 - 0.96 * Math.sin(z * r) ** 2);
    return f * I * Math.pow(10, -0.4 * k * Xz(zMoon)) * (1 - Math.pow(10, -0.4 * k * Xz(zSky)));
  };
  G.twilight = function (sunAlt, k) { // zenith
    if (sunAlt < -20) return 0;
    const dist = 90 - sunAlt, scat = 1 - Math.pow(10, -0.4 * k);
    const tw = Math.pow(10, -0.4 * (-26.74 + 11.05 + 32.5 - sunAlt)) * (100 / dist) * scat;
    if (sunAlt < -3) return tw / 1.11e-15;
    const c4 = Math.pow(10, -0.4 * k * Math.min(40, 1 / Math.max(0.025, Math.sin(Math.max(sunAlt, 0) * r)))), fs = 6.2e7 / dist ** 2 + Math.pow(10, 6.15 - dist / 40) + Math.pow(10, 5.36) * (1.06 + Math.cos(dist * r) ** 2);
    const day = Math.pow(10, -0.4 * (-26.74 + 11.05 + 43.27)) * scat * (fs * c4 + 440000 * (1 - c4));
    return Math.min(tw, day) / 1.11e-15;
  };
  // Sky brightness overhead in mag/arcsec². With the Moon itself near the zenith, the point 45° away from it is used instead,
  // since nobody aims right beside the Moon.
  G.zenith = function (o) { // {sqm, sunAlt, moonAlt, moonPhase, k}
    const k = o.k || 0.2; let b = G.toNL(o.sqm || 21.5) + G.twilight(o.sunAlt, k);
    if (o.moonAlt > 0) { const zm = 90 - o.moonAlt, zs = zm < 45 ? 45 - zm : 0; b += G.moon(Math.abs(180 - o.moonPhase), zm + zs, zm, zs, k); }
    return G.toMag(b);
  };
  G.nelm = sqm => 7.93 - 5 * Math.log10(Math.pow(10, 4.316 - sqm / 5) + 1); // naked-eye limit, Unihedron's conversion
  G.bortle = q => q >= 21.76 ? 1 : q >= 21.6 ? 2 : q >= 21.3 ? 3 : q >= 20.3 ? 4 : q >= 19.25 ? 5 : q >= 18.5 ? 6 : q >= 18 ? 7 : q >= 17.5 ? 8 : 9;
  // V-band zenith extinction in magnitudes: Rayleigh by altitude, ozone, and aerosol from the measured/forecast optical depth
  G.extinction = (aod, elev) => 0.1066 * Math.exp(-(elev || 0) / 7996) + 0.02 + 1.086 * Math.max(0, aod);
})(window.NG);
