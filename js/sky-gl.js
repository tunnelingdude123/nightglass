/* Paints the sky itself on the graphics card: air glow, twilight and daylight, the Milky Way, constellation drawings,
   stars and the ground. view-sky.js decides where to look and draws lines, names and markers on top.
   Directions are unit vectors [north, east, up] once they reach the site, [x, y, z] of J2000 before that. */
(function (NG) {
  'use strict';
  const COMMON = `#version 300 es
  precision highp float; precision highp sampler2D;
  uniform vec2 uSize, uMid; uniform float uF; uniform mat3 uCam, uSky; uniform vec3 uAb; uniform sampler2D uEdge; uniform float uGround;
  const float D = 0.017453292519943295;
  float edge(float az) { float x = mod(az / D + 360., 360.) * 2.; int i = int(x); vec4 a = texelFetch(uEdge, ivec2(i % 720, 0), 0), b = texelFetch(uEdge, ivec2((i + 1) % 720, 0), 0); return mix((a.r * 255. * 256. + a.g * 255.), (b.r * 255. * 256. + b.g * 255.), fract(x)) / 65535. * 90.; }
  // the air lifts what is near the horizon, by the same formula the library uses for the planets
  vec3 lift(vec3 e) { float c = max(1e-4, sqrt(max(0., 1. - e.z * e.z))), a = asin(clamp(e.z, -1., 1.)) / D, h = max(a, -1.), R = 1.02 / tan((h + 10.3 / (h + 5.11)) * D) / 60. * D; if (a < -1.) R *= (a + 90.) / 89.; vec3 t = (vec3(0., 0., 1.) - e.z * e) / c; return normalize(e * cos(R) + t * sin(R)); }
  vec4 flat_(vec3 e) { vec3 v = e * uCam; float q = 1. + v.z; vec2 p = uMid + vec2(v.x, -v.y) * uF / max(q, 1e-4); return vec4(p.x / uSize.x * 2. - 1., 1. - p.y / uSize.y * 2., 0., q); }`;
  const SKY_V = `#version 300 es
  in vec2 p; void main() { gl_Position = vec4(p, 0., 1.); }`;
  const SKY_F = COMMON + `
  uniform float uDpr, uSunAlt, uGlow, uMw, uMoonUp; uniform vec3 uSun, uMoon; uniform sampler2D uMilk; out vec4 o;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  void main() {
    vec2 s = vec2(gl_FragCoord.x, uSize.y * uDpr - gl_FragCoord.y) / uDpr, P = vec2(s.x - uMid.x, uMid.y - s.y) / uF; float n = dot(P, P);
    vec3 e = normalize(uCam * (vec3(2. * P, 1. - n) / (1. + n))); float alt = asin(clamp(e.z, -1., 1.)) / D, up = max(alt, 0.);
    float day = smoothstep(-5., 7., uSunAlt), dusk = smoothstep(-17., -1., uSunAlt), near = dot(e, uSun), side = 0.5 + 0.5 * dot(normalize(e.xy + 1e-5), normalize(uSun.xy + 1e-5));
    float L = pow(uGlow, 0.36); vec3 c = vec3(0.012, 0.021, 0.042) * (0.55 + 0.45 * L) + vec3(0.024, 0.026, 0.031) * L * exp(-up / 11.) ;
    c += dusk * dusk * (vec3(0.035, 0.085, 0.20) + vec3(0.22, 0.30, 0.40) * exp(-up / 20.) * (0.25 + 0.75 * side));
    c = mix(c, mix(vec3(0.80, 0.36, 0.16), vec3(1., 0.72, 0.42), dusk * dusk), min(1., dusk * exp(-up / (3. + 9. * dusk)) * pow(side, 4.) * 0.95));
    vec3 noon = mix(vec3(0.17, 0.37, 0.68), vec3(0.62, 0.77, 0.90), exp(-up / 16.)); noon += vec3(1., 0.95, 0.85) * (pow(max(near, 0.), 12.) * 0.14 + pow(max(near, 0.), 900.) * 0.8); c = mix(c, noon, day);
    float m = max(dot(e, uMoon), 0.); c += vec3(0.72, 0.82, 1.) * uMoonUp * (1. - day) * (pow(m, 700.) * 0.22 + pow(m, 40.) * 0.05);
    if (uMw > 0.) { vec3 j = e * uSky; float v = texture(uMilk, vec2(atan(j.y, j.x) / 6.283185307 + 0.5, 0.5 - asin(clamp(j.z, -1., 1.)) / 3.14159265)).r; v = pow(v, 0.85); c += mix(vec3(0.62, 0.74, 1.), vec3(1., 0.9, 0.76), smoothstep(0.25, 0.9, v)) * v * uMw * (0.35 + 0.65 * smoothstep(0., 25., alt)); }
    if (uGround > 0.) { float h = edge(atan(e.y, e.x)), px = 2. / uF / D * (1. + n) / 2. * 2.; float g = smoothstep(px * 0.5, -px * 0.5, alt - h), deep = smoothstep(0., 28., h - alt); vec3 land = mix(vec3(0.020, 0.026, 0.028) + 0.010 * L, vec3(0.20, 0.235, 0.20), max(day, dusk * dusk * 0.35)); c = mix(c, land * (1. - 0.55 * deep), g); }
    else if (alt < 0.) c *= 0.72;
    o = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 255. * 1.5, 1.);
  }`;
  const STAR_V = COMMON + `
  in vec3 pos; in float mag; in vec3 tint; uniform float uLim, uDpr, uRaw; out vec3 vTint; out float vR, vA, vHalo;
  void main() {
    vec3 e = uRaw > 0. ? pos : lift(normalize(uSky * normalize(pos + uAb))); float alt = asin(clamp(e.z, -1., 1.)) / D, d = uLim - mag; gl_Position = vec4(2., 2., 2., 1.); gl_PointSize = 1.; vTint = tint; vR = 1.; vA = 0.; vHalo = 0.;
    if (uGround > 0. && alt < edge(atan(e.y, e.x))) return;
    if (uRaw == 0.) { float a = max(alt, 0.5); d -= 0.16 * (1. / sin((a + 244. / (165. + 47. * pow(a, 1.1))) * D) - 1.); } if (d <= 0.) return; // low stars dim, as they do outdoors
    vec4 f = flat_(e); if (f.w < 0.02) return; vR = min(0.74 * pow(1.26, d), 7.5); vA = clamp(d * 0.6, 0., 1.); vHalo = smoothstep(2.5, 6.5, d); gl_Position = vec4(f.xy, 0., 1.); gl_PointSize = (vR * (2.4 + 5.2 * vHalo) + 2.) * uDpr;
  }`;
  const STAR_F = COMMON + `
  uniform float uDpr, uFade; in vec3 vTint; in float vR, vA, vHalo; out vec4 o;
  void main() { float w = vR * (2.4 + 5.2 * vHalo) + 2., r = length(gl_PointCoord - 0.5) * w, core = smoothstep(vR + 0.55, max(vR - 0.75, 0.), r), glow = exp(-r * r / (vR * vR * 2.6)) * 0.42 + vHalo * 0.16 * exp(-r / (vR * 1.25)) * smoothstep(w * 0.5, w * 0.3, r); vec3 c = mix(vTint, vec3(1.), 0.35 * core) * core + vTint * glow; o = vec4(c * vA * uFade, 1.); }`;
  const ART_V = COMMON + `
  in vec3 pos; in vec2 uv; out vec2 vUv; out vec3 vE; out float vQ; void main() { vE = lift(normalize(uSky * pos)); vec4 f = flat_(vE); vUv = uv; vQ = f.w; gl_Position = vec4(f.xy, 0., 1.); }`;
  const ART_F = COMMON + `
  uniform sampler2D uTex; uniform float uFade; in vec2 vUv; in vec3 vE; in float vQ; out vec4 o;
  void main() { vec3 e = normalize(vE); if (vQ < 0.3 || uGround > 0. && asin(clamp(e.z, -1., 1.)) / D < edge(atan(e.y, e.x))) discard; o = vec4(texture(uTex, vUv).rgb * vec3(0.55, 0.74, 1.) * uFade, 1.); }`;

  NG.skyGL = function (cv, changed) {
    const gl = cv.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'low-power' }); if (!gl) return null; let P = {}, B = {}, arts, stars = null, edge = null, milk = null, dead = false;
    const shader = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const program = (v, f) => { const p = gl.createProgram(); gl.attachShader(p, shader(gl.VERTEX_SHADER, v)); gl.attachShader(p, shader(gl.FRAGMENT_SHADER, f)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p)); const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0; for (let i = 0; i < n; i++) { const k = gl.getActiveUniform(p, i).name; u[k] = gl.getUniformLocation(p, k); } return { p, u }; };
    const layout = (p, parts, stride) => { const a = gl.createVertexArray(), b = gl.createBuffer(); gl.bindVertexArray(a); gl.bindBuffer(gl.ARRAY_BUFFER, b); for (const [name, n, at] of parts) { const l = gl.getAttribLocation(p.p, name); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, stride * 4, at * 4); } return { a, b, n: 0 }; };
    const texture = (img, wrap) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img); if (!wrap) gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, wrap ? gl.LINEAR : gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap ? gl.REPEAT : gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); return t; };
    const picture = (src, done) => { const i = new Image(); i.onload = () => { if (!gl.isContextLost()) { done(i); changed(); } }; i.src = src; };
    const fill = (b, data, n) => { gl.bindBuffer(gl.ARRAY_BUFFER, b.b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW); b.n = n; };
    function build() {
      P = { sky: program(SKY_V, SKY_F), star: program(STAR_V, STAR_F), art: program(ART_V, ART_F) }; B = { quad: layout(P.sky, [['p', 2, 0]], 2), star: layout(P.star, [['pos', 3, 0], ['mag', 1, 3], ['tint', 3, 4]], 7), body: layout(P.star, [['pos', 3, 0], ['mag', 1, 3], ['tint', 3, 4]], 7) }; fill(B.quad, new Float32Array([-1, -1, 3, -1, -1, 3]), 3);
      arts = new Map(); milk = null; B.edge = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, B.edge); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST); if (stars) fill(B.star, stars, stars.length / 7); if (edge) land(edge);
    }
    function land(h) { edge = h; const d = new Uint8Array(720 * 4); h.forEach((v, i) => { const k = Math.round(Math.min(1, Math.max(0, v / 90)) * 65535); d[i * 4] = k >> 8; d[i * 4 + 1] = k & 255; }); gl.bindTexture(gl.TEXTURE_2D, B.edge); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 720, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, d); }
    // a drawing is pinned to the sky by three stars. Any other point of it follows from those, a little curved so that it lies on the sphere
    function drape(f) {
      const vec = (ra, de) => { const a = ra * NG.util.D2R, d = de * NG.util.D2R; return [Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)]; }, [a, b, c] = f.art.at, [W, H] = f.art.size, S = [a, b, c].map(p => vec(p[2], p[3])), det = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]), N = 12, v = [];
      const at = (x, y) => { const u = ((x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1])) / det, w = ((b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1])) / det, p = [0, 1, 2].map(k => S[0][k] * (1 - u - w) + S[1][k] * u + S[2][k] * w), n = Math.hypot(...p); v.push(p[0] / n, p[1] / n, p[2] / n, x / W, y / H); };
      for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) for (const [p, q] of [[0, 0], [1, 0], [0, 1], [1, 0], [1, 1], [0, 1]]) at((i + p) / N * W, (j + q) / N * H); const e = layout(P.art, [['pos', 3, 0], ['uv', 2, 3]], 5); fill(e, new Float32Array(v), v.length / 5); return e;
    }
    const use = (p, s) => { gl.useProgram(p.p); const u = p.u; gl.uniform2f(u.uSize, s.W, s.H); gl.uniform2f(u.uMid, s.mx, s.my); gl.uniform1f(u.uF, s.F); gl.uniformMatrix3fv(u.uCam, false, s.cam); if (u.uSky) gl.uniformMatrix3fv(u.uSky, true, s.sky); if (u.uAb) gl.uniform3fv(u.uAb, s.ab); if (u.uDpr) gl.uniform1f(u.uDpr, s.dpr); if (u.uFade) gl.uniform1f(u.uFade, s.fade); gl.uniform1f(u.uGround, s.ground ? 1 : 0); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, B.edge); gl.uniform1i(u.uEdge, 1); gl.activeTexture(gl.TEXTURE0); return u; };
    cv.addEventListener('webglcontextlost', e => { e.preventDefault(); dead = true; }); cv.addEventListener('webglcontextrestored', () => { dead = false; build(); changed(); });
    try { build(); } catch (e) { console.warn('Sky: ' + e.message); return null; }
    return {
      stars(data) { stars = data; if (!dead) fill(B.star, data, data.length / 7); }, land(h) { if (dead) edge = h; else land(h); },
      // s.count: how many stars are bright enough to bother with. s.bodies: planets as [north, east, up, magnitude, r, g, b]. s.art: figures to draw
      draw(s) {
        if (dead) return; const w = Math.round(s.W * s.dpr), h = Math.round(s.H * s.dpr); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } gl.viewport(0, 0, w, h); gl.disable(gl.BLEND);
        if (s.milk && !milk && NG.data.milkyWayImage) { milk = 1; picture(NG.data.milkyWayImage, i => { milk = texture(i, true); }); }
        const ready = milk && milk !== 1, u = use(P.sky, s); if (ready) gl.bindTexture(gl.TEXTURE_2D, milk); gl.uniform1i(u.uMilk, 0); gl.uniform1f(u.uMw, ready ? s.milk : 0); gl.uniform1f(u.uSunAlt, s.sunAlt); gl.uniform1f(u.uGlow, s.glow); gl.uniform3fv(u.uSun, s.sun); gl.uniform3fv(u.uMoon, s.moon); gl.uniform1f(u.uMoonUp, s.moonUp); gl.bindVertexArray(B.quad.a); gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); if (s.fade <= 0) return;
        if (s.art.length) { const a = use(P.art, s); gl.uniform1i(a.uTex, 0); for (const [f, k] of s.art) { let e = arts.get(f); if (!e) { arts.set(f, e = drape(f)); picture(f.art.src, i => { e.t = texture(i); }); gl.useProgram(P.art.p); } if (!e.t) continue; gl.uniform1f(a.uFade, s.fade * k); gl.bindTexture(gl.TEXTURE_2D, e.t); gl.bindVertexArray(e.a); gl.drawArrays(gl.TRIANGLES, 0, e.n); } }
        const q = use(P.star, s); gl.uniform1f(q.uLim, s.lim); gl.uniform1f(q.uRaw, 0); gl.bindVertexArray(B.star.a); gl.drawArrays(gl.POINTS, 0, Math.min(s.count, B.star.n));
        if (s.bodies.length) { fill(B.body, new Float32Array(s.bodies.flat()), s.bodies.length); gl.uniform1f(q.uRaw, 1); gl.uniform1f(q.uLim, Math.max(s.lim, 5)); gl.bindVertexArray(B.body.a); gl.drawArrays(gl.POINTS, 0, B.body.n); }
      }
    };
  };
})(window.NG);
