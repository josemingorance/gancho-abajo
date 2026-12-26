// ---------------------------------------------------------------------------
// The world outside the canopy and the cockpit inside it, in plain WebGL with
// no libraries. Every model and texture is built here from numbers. Positions
// reach the graphics card relative to the eye, so that single precision is
// enough thirty kilometres from the origin.
// ---------------------------------------------------------------------------
const Gfx = (() => {
  'use strict';
  const { clamp, cross, unit, DECK, ISLAND, WIRES, LAND, LENS, CAT, PARKED, REST, AF, ANGLE, fromLand } = Sim;
  let gl = null, W = 1, H = 1, aniso = null, small = false;
  const P = {}, T = {}, M = {}, SH = { ok: false, size: 2048, tex: null, fb: null };

  // ----- shaders -----
  const LIGHT = `
precision highp float;
uniform vec3 uSun, uHor, uZen, uSunCol;
vec3 skyCol(vec3 d) {
  float h = max(d.z, 0.0), s = max(dot(d, uSun), 0.0);
  vec3 c = mix(uHor, uZen, 1.0 - exp(-h * 3.4));
  return c + uSunCol * (0.07 * pow(s, 6.0) + 0.22 * pow(s, 60.0));
}`;
  const SKY_V = `attribute vec2 aP; uniform vec4 uView; varying vec2 vP;
void main() { vP = vec2((aP.x * 0.5 + 0.5) * uView.x - uView.z, (aP.y * 0.5 + 0.5) * uView.y - uView.w); gl_Position = vec4(aP, 1.0, 1.0); }`;
  const SKY_F = LIGHT + `
varying vec2 vP;
uniform vec3 uF, uR, uU;
uniform float uZ, uHaze, uSea, uCloudZ, uCover;
uniform sampler2D uN;
uniform mat2 uM1, uM2, uM3, uM4, uM5;
uniform vec2 uO1, uO2, uO3, uO4, uO5, uC1, uC2, uC3;
uniform vec4 uShip[2];
uniform vec2 uOn;
float wake(vec2 g, vec4 s, float n, float m) {
  vec2 q = g - s.xy;
  float a = dot(q, s.zw), b = dot(q, vec2(s.w, -s.z)), L = -a, x = 318.0 - a, ab = abs(b);
  if (x < -12.0 || L > 3600.0 || ab > 700.0) return 0.0;
  float back = max(L, 0.0), wide = 15.0 + 0.03 * back;
  float core = exp(-b * b / (wide * wide)) * exp(-back / 1250.0) * smoothstep(-4.0, 14.0, L) * (0.35 + 1.1 * n);
  float edge = 20.0 * pow(clamp(x / 80.0, 0.0, 1.0), 0.6);
  float side = step(-2.0, a) * exp(-abs(ab - edge - 2.0) / 3.5) * (0.35 + n) * 0.9;
  float d = (ab - 9.0 - max(x, 0.0) * 0.21) / (3.0 + 0.018 * max(x, 0.0));
  float arm = exp(-d * d) * exp(-max(x, 0.0) / 620.0) * 0.55 * (0.4 + m);
  return clamp(core + side + arm, 0.0, 1.0);
}
// how much a hull shades and mirrors itself in the water close alongside
float hull(vec2 g, vec4 s) {
  vec2 q = g - s.xy;
  float a = dot(q, s.zw), b = abs(dot(q, vec2(s.w, -s.z)));
  return smoothstep(52.0, 17.0, b) * smoothstep(-30.0, 8.0, a) * smoothstep(350.0, 300.0, a);
}
void main() {
  vec3 d = normalize(uF + uR * vP.x + uU * vP.y);
  vec3 c;
  if (d.z < -0.0003) {
    float t = uZ / -d.z, far = smoothstep(150.0, 6000.0, t);
    vec2 g = d.xy * t;
    vec4 a1 = texture2D(uN, uO1 + uM1 * g), a2 = texture2D(uN, uO2 + uM2 * g), a3 = texture2D(uN, uO3 + uM3 * g), a4 = texture2D(uN, uO4 + uM4 * g), a5 = texture2D(uN, uO5 + uM5 * g);
    float k1 = exp(-t / 1500.0), k2 = exp(-t / 620.0), k3 = exp(-t / 210.0);
    vec2 s = ((a1.zw - 0.5) * 1.2 * k1 + (a2.zw - 0.5) * 0.85 * k2 + (a3.zw - 0.5) * 0.55 * k3 + (a4.zw - 0.5) * 0.22 + (a5.zw - 0.5) * 0.16) * uSea;
    vec3 n = normalize(vec3(-s, 1.0));
    vec3 r = reflect(d, n);
    float up = max(dot(-d, n), 0.0), fr = 0.02 + 0.80 * pow(1.0 - up, 5.0);
    fr *= mix(1.0, 0.72, far);
    vec3 rr = normalize(vec3(r.xy, abs(r.z) + 0.10 + 0.10 * far));
    vec3 body = mix(vec3(0.020, 0.115, 0.160), vec3(0.035, 0.200, 0.235), clamp(0.5 + (s.x + s.y) * 1.1 + (a4.x - 0.5) * 0.20 + (a5.y - 0.5) * 0.30, 0.0, 1.0)) * (0.55 + 0.9 * uHor.g);
    c = mix(body, skyCol(rr), fr);
    float gl0 = max(dot(normalize(vec3(r.xy, abs(r.z))), uSun), 0.0);
    c += uSunCol * (pow(gl0, 380.0) * 2.2 * (1.0 - far) + pow(gl0, 46.0) * 0.30 * (0.3 + far) * (0.4 + 1.2 * mix(a5.x, a2.x, k2)));
    c *= 1.0 - 0.46 * max(uOn.x * hull(g, uShip[0]), uOn.y * hull(g, uShip[1]));
    // whitecaps: small and broken, thicker where the wind lies in patches
    float cap = smoothstep(0.83 - 0.22 * uSea, 0.93 - 0.22 * uSea, a2.x * 0.46 + a3.y * 0.30 + a1.y * 0.22 + a4.x * 0.20) * smoothstep(0.38, 0.62, a5.x * 0.55 + a4.y * 0.45) * exp(-t / 1500.0);
    float w = cap * 0.85 * mix(0.6, 0.35 + a3.x, k3);
    if (uOn.x > 0.5) w = max(w, wake(g, uShip[0], a3.x * 0.6 + a2.y * 0.5, a1.x));
    if (uOn.y > 0.5) w = max(w, wake(g, uShip[1], a3.x * 0.6 + a2.y * 0.5, a1.x));
    c = mix(c, vec3(0.82, 0.88, 0.90) * (0.45 + 0.62 * uHor.g), clamp(w, 0.0, 0.92));
    c = mix(c, uHor, 1.0 - exp(-t * uHaze));
  } else {
    c = skyCol(d);
    float s = dot(d, uSun);
    c += uSunCol * smoothstep(0.99985, 0.99995, s) * 3.0;
  }
  float k = (uCloudZ - uZ) / d.z;
  if (k > 0.0 && k < 120000.0) {
    vec2 g = d.xy * k;
    float n = texture2D(uN, uC1 + g / 14000.0).x * 0.62 + texture2D(uN, uC2 + g / 4700.0).y * 0.28 + texture2D(uN, uC3 + g / 1300.0).x * 0.12;
    float a = smoothstep(uCover, uCover + 0.22, n) * exp(-k / 42000.0);
    vec3 cc = mix(vec3(1.0, 0.99, 0.97), vec3(0.66, 0.71, 0.77), smoothstep(uCover + 0.08, uCover + 0.36, n)) * (0.35 + 0.72 * uHor.g) + uSunCol * 0.06;
    c = mix(c, cc, a * 0.88);
  }
  gl_FragColor = vec4(c, 1.0);
}`;
  // One material for everything solid. Colours of 2 and over glow by themselves; a texture coordinate below zero means none.
  const MESH_V = `attribute vec3 aP, aN, aC; attribute vec2 aT;
uniform mat4 uM, uVP; varying vec3 vN, vC, vW, vL; varying vec2 vT;
void main() { vec4 w = uM * vec4(aP, 1.0); vW = w.xyz; vL = aP; vN = (uM * vec4(aN, 0.0)).xyz; vC = aC; vT = aT; gl_Position = uVP * w; }`;
  // What the sun can see of the ship: only how far each point is from it.
  const DEPTH_V = `attribute vec3 aP; uniform mat4 uM, uLVP; void main() { gl_Position = uLVP * (uM * vec4(aP, 1.0)); }`;
  const DEPTH_F = `precision mediump float; void main() { gl_FragColor = vec4(1.0); }`;
  const MESH_F = LIGHT + `
varying vec3 vN, vC, vW, vL; varying vec2 vT;
uniform float uZ, uFloor, uHaze, uGloss, uAlpha, uWear, uShOn;
uniform sampler2D uTex, uN, uSh;
uniform mat4 uLVP;
// 1 in the sun, 0 behind something, by four looks at what the sun saw
float sunlit(float dif) {
  vec4 q = uLVP * vec4(vW, 1.0);
  vec3 s = q.xyz * 0.5 + 0.5;
  if (s.x < 0.003 || s.x > 0.997 || s.y < 0.003 || s.y > 0.997 || s.z > 0.999) return 1.0;
  // the four nearest points of the sun's picture, blended by how close each is: an edge without steps
  float b = 0.0007 + 0.0014 * (1.0 - dif), e = 1.0 / 2048.0;
  vec2 uv = s.xy * 2048.0 - 0.5, f = fract(uv), o = (floor(uv) + 0.5) * e;
  float a0 = step(s.z - b, texture2D(uSh, o).r), a1 = step(s.z - b, texture2D(uSh, o + vec2(e, 0.0)).r), a2 = step(s.z - b, texture2D(uSh, o + vec2(0.0, e)).r), a3 = step(s.z - b, texture2D(uSh, o + vec2(e, e)).r);
  return mix(mix(a0, a1, f.x), mix(a2, a3, f.x), f.y);
}
void main() {
  if (vW.z + uZ < uFloor) discard;
  vec3 n = normalize(vN), v = normalize(vW);
  if (dot(n, v) > 0.0) n = -n;
  float glow = step(1.99, max(vC.r, max(vC.g, vC.b)));
  vec3 base = (vC - glow * 2.0) * mix(vec3(1.0), texture2D(uTex, max(vT, 0.0)).rgb, step(0.0, vT.x));
  base *= mix(1.0, 0.86 + 0.28 * texture2D(uN, vT * vec2(41.0, 12.5)).x, step(0.0, vT.x) * (1.0 - glow));
  // paint is never even: patches and streaks, by where the point is on the thing itself
  if (uWear > 0.0) { vec2 wq = vL.xy * uWear + vL.z * uWear * 0.61; base *= mix(1.0, 0.83 + 0.22 * texture2D(uN, wq).y + 0.12 * texture2D(uN, wq * 5.3).x, step(vT.x, -0.5) * (1.0 - glow)); }
  float dif = max(dot(n, uSun), 0.0), lit = uShOn > 0.5 ? sunlit(dif) : 1.0;
  vec3 c = base * (uSunCol * dif * 0.92 * lit + mix(vec3(0.17, 0.20, 0.22), uHor * 0.62, 0.5 + 0.5 * n.z) * (0.78 + 0.22 * lit));
  vec3 rf = reflect(v, n);
  c += uSunCol * pow(max(dot(rf, uSun), 0.0), 36.0) * uGloss * lit;
  if (uGloss > 0.2) { float e = 1.0 - max(dot(-v, n), 0.0); e *= e; c += skyCol(rf) * e * e * uGloss * 0.5; }      // the sky in whatever is seen edge-on
  c = mix(c, base, glow);
  c = mix(c, uHor, 1.0 - exp(-length(vW) * uHaze));
  gl_FragColor = vec4(c, uAlpha);
}`;
  // Smoke, fire, foam, lights and tracers: soft quads with premultiplied colour, so alpha 0 adds light and alpha 1 covers.
  const SPR_V = `attribute vec3 aP; attribute vec3 aT; attribute vec4 aC; uniform mat4 uVP; varying vec3 vT; varying vec4 vC;
void main() { vT = aT; vC = aC; gl_Position = uVP * vec4(aP, 1.0); }`;
  const SPR_F = `precision highp float; varying vec3 vT; varying vec4 vC; uniform sampler2D uN;
void main() {
  float r = length(vT.xy), a = 1.0 - smoothstep(0.25, 1.0, r);
  if (vT.z > 0.5) { float n = texture2D(uN, vT.xy * 0.16 + vec2(vT.z * 0.37, vT.z * 0.11)).x; a *= smoothstep(0.22, 0.66, n + (1.0 - r) * 0.42); }
  gl_FragColor = vC * a;
}`;

  function program(vs, fs, attrs) {
    const make = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error('shader: ' + gl.getShaderInfoLog(s));
      return s;
    };
    const p = gl.createProgram(), u = {};
    gl.attachShader(p, make(gl.VERTEX_SHADER, vs)); gl.attachShader(p, make(gl.FRAGMENT_SHADER, fs));
    attrs.forEach((a, i) => gl.bindAttribLocation(p, i, a));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error('program: ' + gl.getProgramInfoLog(p));
    for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0; i < n; i++) { const k = gl.getActiveUniform(p, i).name; u[k.replace('[0]', '')] = gl.getUniformLocation(p, k); }
    return { p, u };
  }
  function texture(source, opt) {
    const t = gl.createTexture(), o = opt || {}, mip = o.mip !== false;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    if (source.data) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, source.width, source.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, source.data);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, o.repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, o.repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    if (mip) gl.generateMipmap(gl.TEXTURE_2D);
    if (aniso && mip) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    return t;
  }

  // ----- a tile of noise (red, green) and of wave slopes (blue, alpha) that repeats without seams -----
  function seaTile() {
    const n = 256, d = new Uint8Array(n * n * 4); let seed = 20261;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    const layer = cells => { const g = new Float32Array(cells * cells); for (let i = 0; i < g.length; i++) g[i] = rnd(); return (x, y) => {
      const u = x / n * cells, v = y / n * cells, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, p = a * a * (3 - 2 * a), q = b * b * (3 - 2 * b), at = (k, l) => g[(l % cells) * cells + (k % cells)];
      return (at(i, j) * (1 - p) + at(i + 1, j) * p) * (1 - q) + (at(i, j + 1) * (1 - p) + at(i + 1, j + 1) * p) * q; }; };
    const A = [layer(6), layer(13), layer(27), layer(55)], B = [layer(9), layer(19), layer(41), layer(83)], waves = [];
    for (let i = 0; i < 34; i++) { const k = 3 + Math.floor(Math.pow(rnd(), 1.6) * 34), dir = 0.6 + (rnd() - 0.5) * 2.3, kx = Math.round(Math.cos(dir) * k), ky = Math.round(Math.sin(dir) * k); if (kx || ky) waves.push([kx, ky, rnd() * 6.283, 1 / Math.pow(Math.hypot(kx, ky), 0.85)]); }
    const sx = new Float32Array(n * n), sy = new Float32Array(n * n); let most = 0;
    for (const [kx, ky, ph, amp] of waves) {
      const l = Math.hypot(kx, ky), ax = amp * kx / l, ay = amp * ky / l;
      for (let y = 0, o = 0; y < n; y++) for (let x = 0; x < n; x++, o++) { const c = Math.cos((kx * x + ky * y) * 6.283185 / n + ph); sx[o] += ax * c; sy[o] += ay * c; }
    }
    for (let o = 0; o < sx.length; o++) most = Math.max(most, Math.abs(sx[o]), Math.abs(sy[o]));
    for (let y = 0, o = 0; y < n; y++) for (let x = 0; x < n; x++, o++) {
      const mix = L => L[0](x, y) * 0.5 + L[1](x, y) * 0.27 + L[2](x, y) * 0.15 + L[3](x, y) * 0.08;
      d[o * 4] = clamp(mix(A) * 300 - 22, 0, 255); d[o * 4 + 1] = clamp(mix(B) * 300 - 22, 0, 255);
      d[o * 4 + 2] = 127.5 + 127 * sx[o] / most; d[o * 4 + 3] = 127.5 + 127 * sy[o] / most;
    }
    return { width: n, height: n, data: d };
  }

  // ----- flight deck paint, drawn in metres: s forward from the stern, w to starboard -----
  const DW0 = -57, DWS = 98;
  function deckPaint(look) {
    const k = small ? 0.5 : 1, c = document.createElement('canvas'); c.width = 2048 * k; c.height = 1024 * k;
    const g = c.getContext('2d'), kx = c.width / DECK.len, ky = c.height / DWS; let seed = look.seed;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const metres = () => g.setTransform(kx, 0, 0, ky, 0, -DW0 * ky);
    const landing = () => { metres(); g.translate(LAND.s0, LAND.w0); g.rotate(-ANGLE); };
    metres();
    g.fillStyle = look.deck; g.fillRect(0, DW0, DECK.len, DWS);
    for (let i = 0; i < 900; i++) { g.fillStyle = rnd() < 0.5 ? 'rgba(0,0,0,.045)' : 'rgba(255,255,255,.03)'; g.fillRect(rnd() * 320, DW0 + rnd() * DWS, 2 + rnd() * 14, 1 + rnd() * 5); }
    for (let i = 0; i < 26; i++) { const x = rnd() * 320, y = DW0 + 15 + rnd() * 75, r = 1.5 + rnd() * 4; const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, 'rgba(10,10,10,.28)'); q.addColorStop(1, 'rgba(10,10,10,0)'); g.fillStyle = q; g.fillRect(x - r, y - r, 2 * r, 2 * r); }
    // lifts and blast deflectors
    g.lineWidth = 0.25; g.strokeStyle = 'rgba(12,14,14,.7)';
    for (const [s0, s1, w0, w1] of [[60, 84, 20, 36], [158, 182, 22, 38], [196, 218, 20, 35], [60, 82, -30, -18]]) { g.strokeRect(s0, w0, s1 - s0, w1 - w0); g.fillStyle = 'rgba(0,0,0,.05)'; g.fillRect(s0, w0, s1 - s0, w1 - w0); }
    // the landing area
    landing();
    g.fillStyle = 'rgba(0,0,0,.13)'; g.fillRect(-2, -15, LAND.len + 6, 30);
    for (let i = 0; i < 240; i++) { const side = rnd() < 0.5 ? -1.55 : 1.55, l = 46 + rnd() * rnd() * 120, y = side + (rnd() - 0.5) * 5; g.fillStyle = 'rgba(8,8,8,' + (0.05 + rnd() * 0.12) + ')'; g.fillRect(l, y, 6 + rnd() * 26, 0.3); }
    g.fillStyle = look.line;
    g.fillRect(-2, -15.3, LAND.len + 5, 0.6); g.fillRect(-2, 14.7, LAND.len + 5, 0.6);
    for (let l = 0; l < LAND.len; l += 12) g.fillRect(l, -0.45, 7.5, 0.9);
    g.fillStyle = look.accent; for (let l = 0; l < LAND.len; l += 12) { g.fillRect(l, -0.95, 7.5, 0.28); g.fillRect(l, 0.67, 7.5, 0.28); }
    for (let l = 0; l < 215; l += 5) { g.fillStyle = l % 10 ? '#d8d4c6' : '#b3372a'; g.fillRect(l, 16.6, 5, 0.55); }
    for (const l of WIRES) { g.fillStyle = 'rgba(210,214,208,.35)'; g.fillRect(l - 0.22, -17, 0.12, 34); g.fillStyle = '#0d0f0f'; g.fillRect(l - 0.1, -17, 0.24, 34); for (const y of [-17.6, 17]) g.fillRect(l - 0.8, y, 1.6, 0.8); }
    // waist catapults share the angled deck
    for (const y of [-9.5, 3.5]) { g.fillStyle = 'rgba(16,18,18,.85)'; g.fillRect(140, y - 0.45, 94, 0.9); g.fillStyle = 'rgba(150,154,150,.7)'; g.fillRect(140, y - 0.07, 94, 0.14); }
    // bow catapults
    metres();
    for (const w of [CAT.w, -9]) {
      g.fillStyle = 'rgba(16,18,18,.88)'; g.fillRect(CAT.s - 8, w - 0.55, CAT.end - CAT.s + 14, 1.1);
      g.fillStyle = 'rgba(160,164,160,.75)'; g.fillRect(CAT.s - 8, w - 0.08, CAT.end - CAT.s + 14, 0.16);
      g.fillStyle = look.line; for (let s = CAT.s - 24; s < CAT.end; s += 9) { g.fillRect(s, w - 2.2, 4.5, 0.2); g.fillRect(s, w + 2, 4.5, 0.2); }
      g.strokeStyle = 'rgba(12,14,14,.8)'; g.lineWidth = 0.3; g.strokeRect(CAT.s - 26, w - 6, 6, 12); g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(CAT.s - 26, w - 6, 6, 12);
    }
    g.fillStyle = look.accent; for (let s = 150; s < CAT.s - 26; s += 8) { const w = CAT.w - 6 + 6 * clamp((s - 150) / 40, 0, 1); g.fillRect(s, w - 0.15, 5, 0.3); }
    // edge line, stern ramp, ship number across the bow
    g.beginPath(); DECK.poly.forEach((q, i) => (i ? g.lineTo : g.moveTo).call(g, 160 + (q[0] - 160) * 0.985, 1 + (q[1] - 1) * 0.955)); g.closePath();
    g.strokeStyle = look.line; g.lineWidth = 0.35; g.setLineDash([3, 2]); g.stroke(); g.setLineDash([]);
    for (let w = -20; w < 20; w += 4) { g.fillStyle = (w / 4) % 2 ? look.line : look.accent; g.fillRect(0, w, 1.6, 4); }
    g.save(); g.translate(296, 0); g.rotate(-Math.PI / 2); g.fillStyle = look.line; g.font = '700 17px "Saira Stencil One", "Arial Narrow", Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.globalAlpha = 0.85; g.fillText(look.number, 0, 0); g.restore();
    // shade under the island and the parked aircraft
    const shade = (pts, a) => { g.beginPath(); pts.forEach((q, i) => (i ? g.lineTo : g.moveTo).call(g, q[0], q[1])); g.closePath(); g.fillStyle = 'rgba(0,0,0,' + a + ')'; g.fill(); };
    shade([[ISLAND.s0, ISLAND.w0], [ISLAND.s0, ISLAND.w1], [ISLAND.s1, ISLAND.w1], [ISLAND.s1 + 16, ISLAND.w1 + 6], [ISLAND.s1 + 16, ISLAND.w0 + 6], [ISLAND.s1, ISLAND.w0 - 0.6]], 0.4);
    for (const q of PARKED) { const e = g.createRadialGradient(q[0] + 1, q[1] + 0.6, 0.5, q[0] + 1, q[1] + 0.6, 7); e.addColorStop(0, 'rgba(0,0,0,.45)'); e.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = e; g.fillRect(q[0] - 8, q[1] - 8, 18, 18); }
    // the number for the side of the island lives in a corner of the picture that the deck never shows
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = look.island; g.fillRect(c.width * 0.8, 0, c.width * 0.2, c.height * 0.2);
    g.fillStyle = look.line; g.font = `400 ${c.height * 0.17}px "Saira Stencil One", "Arial Narrow", Impact, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(look.number, c.width * 0.9, c.height * 0.108);
    return c;
  }
  const LOOKS = {
    own: { seed: 71, deck: '#50565a', line: '#dcd9cc', accent: '#c9a13b', number: '31', hull: [0.40, 0.44, 0.47], side: [0.46, 0.50, 0.53], island: '#7c8488', isl: [0.50, 0.54, 0.56], jets: [0.55, 0.59, 0.62] },
    foe: { seed: 911, deck: '#5a4d48', line: '#cfc6b4', accent: '#a83a2a', number: '64', hull: [0.36, 0.31, 0.30], side: [0.42, 0.36, 0.34], island: '#6d5f5a', isl: [0.45, 0.38, 0.36], jets: [0.46, 0.37, 0.33] }
  };

  // ----- model building: lists of triangles with a colour and a normal per corner -----
  class Mesh {
    constructor() { this.v = []; this.map = null; }
    tri(a, b, c, col, ta, tb, tc) {
      if (this.map) { a = this.map(a); b = this.map(b); c = this.map(c); }
      const n = unit(cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]));
      const put = (p, t) => this.v.push(p[0], p[1], p[2], n[0], n[1], n[2], col[0], col[1], col[2], t ? t[0] : -1, t ? t[1] : -1);
      put(a, ta); put(b, tb); put(c, tc);
    }
    quad(a, b, c, d, col, t) { this.tri(a, b, c, col, t && t[0], t && t[1], t && t[2]); this.tri(a, c, d, col, t && t[0], t && t[2], t && t[3]); }
    box(x0, x1, y0, y1, z0, z1, col, top) {
      const q = (x, y, z) => [x, y, z];
      this.quad(q(x0, y0, z0), q(x1, y0, z0), q(x1, y0, z1), q(x0, y0, z1), col); this.quad(q(x0, y1, z0), q(x1, y1, z0), q(x1, y1, z1), q(x0, y1, z1), col);
      this.quad(q(x0, y0, z0), q(x0, y1, z0), q(x0, y1, z1), q(x0, y0, z1), col); this.quad(q(x1, y0, z0), q(x1, y1, z0), q(x1, y1, z1), q(x1, y0, z1), col);
      this.quad(q(x0, y0, z1), q(x1, y0, z1), q(x1, y1, z1), q(x0, y1, z1), top || col); this.quad(q(x0, y0, z0), q(x1, y0, z0), q(x1, y1, z0), q(x0, y1, z0), col);
    }
    // A square bar between two points.
    bar(a, b, r, col) {
      const f = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]), s = unit(cross(f, Math.abs(f[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1])), t = cross(f, s);
      const at = (p, i) => { const x = i === 0 || i === 3 ? -r : r, y = i < 2 ? -r : r; return [p[0] + s[0] * x + t[0] * y, p[1] + s[1] * x + t[1] * y, p[2] + s[2] * x + t[2] * y]; };
      for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; this.quad(at(a, i), at(a, j), at(b, j), at(b, i), col); }
      this.quad(at(a, 0), at(a, 1), at(a, 2), at(a, 3), col); this.quad(at(b, 0), at(b, 1), at(b, 2), at(b, 3), col);
    }
    // A skin stretched over rings of equal length.
    loft(rings, col, close) {
      for (let i = 1; i < rings.length; i++) { const A = rings[i - 1], B = rings[i], n = A.length; for (let j = 0; j < (close === false ? n - 1 : n); j++) { const k = (j + 1) % n; this.quad(A[j], A[k], B[k], B[j], typeof col === 'function' ? col(i, j) : col); } }
    }
    fan(ring, col) { for (let i = 2; i < ring.length; i++) this.tri(ring[0], ring[i - 1], ring[i], col); }
    // A skin over rings of equal length with rounded shading: every corner takes the slope of the surface around it.
    skin(rings, col) {
      const R = this.map ? rings.map(r => r.map(this.map)) : rings, n = R[0].length, last = R.length - 1, N = R.map(() => []);
      const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
      for (let i = 0; i <= last; i++) for (let j = 0; j < n; j++) {
        let round = sub(R[i][(j + 1) % n], R[i][(j + n - 1) % n]); const along = sub(R[Math.min(i + 1, last)][j], R[Math.max(i - 1, 0)][j]);
        if (Math.hypot(round[0], round[1], round[2]) < 1e-7) round = sub(R[i][(j + 2) % n], R[i][(j + n - 2) % n]);
        const c = cross(round, along), l = Math.hypot(c[0], c[1], c[2]); N[i][j] = l > 1e-12 ? [c[0] / l, c[1] / l, c[2] / l] : [0, 0, 1];
      }
      for (let i = 1; i <= last; i++) for (let j = 0; j < n; j++) {
        const k = (j + 1) % n, c = typeof col === 'function' ? col(i, j) : col;
        for (const [a, b] of [[i - 1, j], [i - 1, k], [i, k], [i - 1, j], [i, k], [i, j]]) { const p = R[a][b], q = N[a][b]; this.v.push(p[0], p[1], p[2], q[0], q[1], q[2], c[0], c[1], c[2], -1, -1); }
      }
    }
    // A flat lid on a ring, from its middle.
    cap(ring, col) { const n = ring.length, mid = [0, 1, 2].map(k => ring.reduce((s, p) => s + p[k], 0) / n); for (let i = 0; i < n; i++) this.tri(mid, ring[i], ring[(i + 1) % n], col); }
    // A round rod between two points, closed at both ends.
    rod(a, b, r, col, sides, r2) {
      const f = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]), s = unit(cross(f, Math.abs(f[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1])), t = cross(f, s), n = sides || 8;
      const ring = (p, q) => { const o = []; for (let i = 0; i < n; i++) { const w = i / n * 6.2832, c = Math.cos(w) * q, d = Math.sin(w) * q; o.push([p[0] + s[0] * c + t[0] * d, p[1] + s[1] * c + t[1] * d, p[2] + s[2] * c + t[2] * d]); } return o; };
      const A = ring(a, r), B = ring(b, r2 === undefined ? r : r2); this.skin([A, B], col); this.cap(A, col); this.cap(B, col);
    }
    done() { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(this.v), gl.STATIC_DRAW); return { b, n: this.v.length / 11 }; }
  }
  // An oval ring round the long axis of an aircraft: x, half width, top, bottom, and how square its corners are.
  function oval(x, hw, top, bot, cy, sq, n) {
    const out = [], N = n || 12, k = sq || 0.9, mid = (top + bot) / 2, h = (top - bot) / 2;
    for (let i = 0; i < N; i++) { const a = (i + 0.5) / N * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a); out.push([x, (cy || 0) + hw * Math.sign(c) * Math.pow(Math.abs(c), k), mid + h * Math.sign(s) * Math.pow(Math.abs(s), k)]); }
    return out;
  }
  function wheel(m, x, y, z, r, wide) {
    const ring = d => { const o = []; for (let i = 0; i < 10; i++) { const a = i / 10 * 6.2832; o.push([x + r * Math.cos(a), y + d, z + r * Math.sin(a)]); } return o; }, col = [0.07, 0.07, 0.07];
    m.loft([ring(-wide), ring(wide)], col); m.fan(ring(-wide), [0.22, 0.23, 0.23]); m.fan(ring(wide), [0.22, 0.23, 0.23]);
  }

  // ----- aircraft, in body axes: forward, right, up from the centre of gravity -----
  // Every surface is a closed skin, so that no view shows a hole: the wings and tail have thickness and round leading edges,
  // the intakes and nozzles have insides, and whatever meets the fuselage is sunk into it.
  const lerp = (a, b, k) => a + (b - a) * k;
  const circle = (x, cy, cz, r, n) => oval(x, r, cz + r, cz - r, cy, 1, n || 12);
  // An aerofoil section as a closed ring: over the top from the leading edge to the trailing edge, then back underneath.
  // t is its greatest thickness, n the way "up" points for it, and from..to the part of the chord wanted (a flap is the last fifth).
  const BUBBLE = [[6.78, 0.05, 0.25, 0.05], [6.35, 0.29, 0.70, 0.0], [5.65, 0.40, 1.20, 0.05], [4.85, 0.43, 1.42, 0.12], [4.0, 0.42, 1.36, 0.18], [3.2, 0.37, 1.08, 0.22], [2.5, 0.25, 0.78, 0.26], [1.9, 0.07, 0.60, 0.34]];
  function canopyMesh(m) { const bub = BUBBLE.map(([x, hw, top, bot]) => oval(x, hw, top, bot, 0, 1, 14)), glass = [0.30, 0.42, 0.50]; m.skin(bub.slice(0, 7), glass); m.cap(bub[0], glass); }
  const FOIL = [0, 0.02, 0.07, 0.18, 0.35, 0.55, 0.78, 1];
  function foil(le, te, t, n, from, to) {
    const f0 = from || 0, f1 = to === undefined ? 1 : to, cs = FOIL.map(c => f0 + (f1 - f0) * c), out = [];
    const at = (c, s) => { const h = 5 * t * s * Math.max(0, 0.2969 * Math.sqrt(c) - 0.126 * c - 0.3516 * c * c + 0.2843 * c * c * c - 0.1036 * c * c * c * c); return [le[0] + (te[0] - le[0]) * c + n[0] * h, le[1] + (te[1] - le[1]) * c + n[1] * h, le[2] + (te[2] - le[2]) * c + n[2] * h]; };
    for (const c of cs) out.push(at(c, 1)); for (let i = cs.length - 1; i >= 0; i--) out.push(at(cs[i], -1));
    return out;
  }
  // The wing in plan: where its edges are at the root, inside the fuselage, and at the tip. Everything behind the hinge line moves.
  const WING = { y0: 0.9, y1: 5.7, le: [1.95, -0.5], te: [-2.76, -2.17], z: [0.165, 0.08], t: [0.22, 0.075] }, HINGE_X = -1.85, FOLD_Y = 3.5;
  const wingAt = y => { const k = (y - WING.y0) / (WING.y1 - WING.y0); return { le: lerp(WING.le[0], WING.le[1], k), te: lerp(WING.te[0], WING.te[1], k), z: lerp(WING.z[0], WING.z[1], k), t: lerp(WING.t[0], WING.t[1], k) }; };
  const hingeAt = y => { const w = wingAt(y); return (w.le - HINGE_X) / (w.le - w.te); };
  const wingFoil = (y, s, from, to, H) => { const w = wingAt(y), o = H || [0, 0, 0]; return foil([w.le - o[0], y * s, w.z - o[2]], [w.te - o[0], y * s, w.z - o[2]], w.t, [0, 0, 1], from, to); };
  // parked with the wings folded: the outer panel stands up about the fold line
  const folded = s => q => { const z0 = wingAt(FOLD_Y).z, d = Math.abs(q[1]) - FOLD_Y, h = q[2] - z0, A = 1.66; return [q[0], s * (FOLD_Y + d * Math.cos(A) - h * Math.sin(A)), z0 + d * Math.sin(A) + h * Math.cos(A)]; };
  const TAIL = { y0: 1.0, y1: 3.4, le: [-4.35, -6.4], te: [-6.65, -7.5], z: [-0.05, -0.10], t: [0.11, 0.04] };
  const HINGE = { stab: [-5.9, 0, -0.07], flap: [HINGE_X, 0, wingAt(2.35).z], ail: [HINGE_X, 0, wingAt(4.6).z], hook: [-5.6, 0, -0.74], brake: [-2.7, 0, 0.585], nose: [5.0, 0, -0.8], main: [-0.35, 0, -0.75] };
  const PAINT = [0.58, 0.62, 0.65], SHADE = [0.50, 0.54, 0.575], RADOME = [0.43, 0.46, 0.48], GLARE = [0.17, 0.19, 0.20], STRUT = [0.78, 0.79, 0.78], HOT = [0.20, 0.185, 0.17], SOOT = [0.035, 0.035, 0.04];
  // The parts of the jet that move, each built round its hinge.
  const PARTS = {
    stab: (m, s) => { const H = HINGE.stab, at = k => foil([lerp(TAIL.le[0], TAIL.le[1], k) - H[0], lerp(TAIL.y0, TAIL.y1, k) * s, lerp(TAIL.z[0], TAIL.z[1], k) - H[2]], [lerp(TAIL.te[0], TAIL.te[1], k) - H[0], lerp(TAIL.y0, TAIL.y1, k) * s, lerp(TAIL.z[0], TAIL.z[1], k) - H[2]], lerp(TAIL.t[0], TAIL.t[1], k), [0, 0, 1]); m.skin([at(0), at(0.5), at(1)], PAINT); m.cap(at(1), PAINT); m.cap(at(0), SHADE); },
    flap: (m, s) => { const H = HINGE.flap, at = y => wingFoil(y, s, hingeAt(y), 1, H); m.skin([at(1.22), at(3.46)], SHADE); m.cap(at(1.22), SHADE); m.cap(at(3.46), SHADE); },
    ail: (m, s) => { const H = HINGE.ail, at = y => wingFoil(y, s, hingeAt(y), 1, H); m.skin([at(3.54), at(5.66)], SHADE); m.cap(at(3.54), SHADE); m.cap(at(5.66), SHADE); },
    hook: m => { m.rod([0, 0, 0], [-2.08, 0, 0], 0.045, [0.15, 0.15, 0.16], 8); m.rod([-2.08, 0, 0.02], [-2.27, 0, -0.07], 0.075, [0.86, 0.86, 0.83], 8, 0.05); },
    brake: m => { const q = (x, y, z) => [x, y, z]; m.quad(q(0, -0.42, 0), q(0, 0.42, 0), q(-1.6, 0.34, 0), q(-1.6, -0.34, 0), SHADE); m.quad(q(0, -0.42, -0.03), q(0, 0.42, -0.03), q(-1.6, 0.34, -0.03), q(-1.6, -0.34, -0.03), [0.62, 0.20, 0.16]); },
    nose: m => { m.rod([0, 0, 0.05], [0, 0, -0.9], 0.065, STRUT); m.rod([-0.42, 0, -0.02], [0, 0, -0.62], 0.035, STRUT); m.rod([0, -0.24, -0.92], [0, 0.24, -0.92], 0.04, STRUT); wheel(m, 0, -0.17, -0.92, 0.29, 0.085); wheel(m, 0, 0.17, -0.92, 0.29, 0.085); m.box(-0.03, 0.03, -0.1, 0.1, -0.5, -0.32, [0.9, 0.9, 0.85]); },
    main: (m, s) => { m.rod([0.15, s * 0.95, 0.05], [-0.15, s * 1.42, -0.85], 0.075, STRUT); m.rod([-0.15, s * 1.42, -0.85], [-0.55, s * 1.0, 0], 0.045, STRUT); m.rod([-0.15, s * 1.40, -0.80], [-0.15, s * 1.70, -0.80], 0.05, STRUT); wheel(m, -0.15, s * 1.55, -0.80, 0.37, 0.13); }
  };
  function fighter(m, paint, opt) {
    const o = opt || {}, tint = c => c.map((v, i) => v * paint[i] / PAINT[i]), P = tint(PAINT), S = tint(SHADE), glass = [0.07, 0.10, 0.13];
    const base = m.map, use = f => { m.map = f ? (base ? q => base(f(q)) : f) : base; };      // a parked plane is already being put in its place: whatever is posed here is posed first
    // fuselage: nose cone, forebody, the wide shoulders over the intakes, and the flat tail between the engines
    const body = [[9.32, 0.025, -0.335, -0.375, 1], [9.0, 0.13, -0.17, -0.50, 1], [8.4, 0.27, -0.03, -0.66, 1], [7.5, 0.41, 0.12, -0.80, 0.95], [6.5, 0.51, 0.27, -0.90, 0.9], [5.4, 0.60, 0.40, -0.96, 0.9], [4.2, 0.68, 0.50, -1.00, 0.85], [3.0, 0.79, 0.56, -1.00, 0.8], [1.8, 0.97, 0.58, -1.00, 0.7], [0.5, 1.16, 0.58, -0.98, 0.62], [-1.0, 1.30, 0.56, -0.96, 0.58], [-2.5, 1.34, 0.52, -0.92, 0.58], [-4.0, 1.28, 0.46, -0.84, 0.6], [-5.2, 1.19, 0.38, -0.74, 0.62], [-6.0, 1.10, 0.30, -0.64, 0.65]].map(([x, hw, top, bot, sq]) => oval(x, hw, top, bot, 0, sq, 20));
    m.skin(body, (i, j) => i <= 2 ? tint(RADOME) : i <= 5 && j >= 3 && j <= 6 ? GLARE : j >= 12 && j <= 17 ? S : P);       // the dark panel ahead of the windscreen stops the glare
    m.cap(body[body.length - 1], tint(HOT)); m.cap(body[0], tint(RADOME));
    // canopy: a bubble sunk well into the fuselage, with its bow frame
    if (!o.open) {
      if (!o.live) { const bub = BUBBLE.map(([x, hw, top, bot]) => oval(x, hw, top, bot, 0, 1, 14)); m.skin(bub, (i, j) => i >= 6 ? P : glass); m.cap(bub[0], glass); }
      else {
        // under the glass: the tub, the seat, the coaming, and whoever is flying
        const dark = [0.09, 0.10, 0.10], suit = [0.25, 0.29, 0.20], hel = [0.86, 0.86, 0.82];
        m.box(3.3, 6.25, -0.33, 0.33, 0.30, 0.66, dark); m.box(5.55, 6.2, -0.30, 0.30, 0.6, 0.90, dark); m.box(4.55, 4.82, -0.25, 0.25, 0.5, 1.32, [0.13, 0.14, 0.13]); m.box(4.52, 4.62, -0.14, 0.14, 1.3, 1.46, dark);
        m.box(4.86, 5.16, -0.24, 0.24, 0.6, 1.06, suit); for (const s of [-1, 1]) m.rod([4.98, s * 0.25, 1.0], [5.45, s * 0.2, 0.72], 0.055, suit, 6);
        const head = (x, k) => circle(x, 0, 1.22, 0.135 * k, 10); m.skin([head(4.87, 0.35), head(4.93, 0.85), head(5.02, 1), head(5.11, 0.9), head(5.17, 0.45)], (i, j) => i >= 3 && j < 5 ? [0.08, 0.09, 0.11] : hel); m.cap(head(4.87, 0.35), hel); m.cap(head(5.17, 0.45), [0.08, 0.09, 0.11]);
      }
      m.skin([oval(5.74, 0.415, 1.21, 0.05, 0, 1, 14), oval(5.60, 0.425, 1.255, 0.05, 0, 1, 14), oval(5.46, 0.43, 1.285, 0.05, 0, 1, 14)], S);
    }
    for (const s of [-1, 1]) {
      const P3 = (x, y, z) => [x, y * s, z];
      // intake: a duct with a lip and a dark throat, running back into the shoulder
      const duct = (x, k) => oval(x, 0.33 * k, -0.02 - 0.40 * (1 - k), -0.82 + 0.40 * (1 - k), s * 0.99, 0.42, 14);
      m.skin([duct(2.62, 1), duct(1.6, 1.04), duct(0.3, 1.02), duct(-1.2, 0.9)], P); m.skin([duct(2.62, 1), duct(2.60, 0.86)], S); m.skin([duct(2.60, 0.86), duct(2.1, 0.80)], SOOT); m.cap(duct(2.1, 0.80), SOOT);
      // leading-edge extension: a sharp blade from the cockpit side to the wing
      { const A = P3(6.25, 0.50, 0.23), B = P3(1.55, 1.98, 0.16), top = P3(1.2, 0.80, 0.30), bot = P3(1.2, 0.80, 0.05), mid = P3(3.6, 0.72, 0.36), low = P3(3.6, 0.72, 0.14); m.tri(A, B, mid, P); m.tri(mid, B, top, P); m.tri(A, B, low, S); m.tri(low, B, bot, S); }
      // wing: the fixed part ahead of the hinge line, in two panels so that the outer one can fold
      const fixed = y => wingFoil(y, s, 0, hingeAt(y));
      m.skin([fixed(WING.y0), fixed(2.2), fixed(FOLD_Y)], P);
      if (o.fold) use(folded(s));
      m.skin([fixed(FOLD_Y), fixed(4.6), fixed(WING.y1)], P); m.cap(fixed(WING.y1), S);
      // the rail at the tip and the missile on it
      m.box(-2.3, 0.75, s * 5.74 - 0.045, s * 5.74 + 0.045, 0.03, 0.12, S);
      m.rod(P3(0.95, 5.74, 0.0), P3(-1.95, 5.74, 0.0), 0.065, [0.86, 0.87, 0.86], 8); m.rod(P3(0.95, 5.74, 0.0), P3(1.25, 5.74, 0.0), 0.065, [0.30, 0.31, 0.32], 8, 0.02);
      if (o.live) m.box(0.62, 0.74, s * 5.74 - 0.05, s * 5.74 + 0.05, 0.115, 0.165, s < 0 ? [2.95, 2.12, 2.10] : [2.12, 2.92, 2.35]);       // red to port, green to starboard
      for (const a of [0.78, 2.36]) m.quad(P3(-1.55, 5.74, 0), P3(-1.95, 5.74, 0), P3(-1.95, 5.74 + 0.26 * Math.cos(a), 0.26 * Math.sin(a)), P3(-1.72, 5.74 + 0.26 * Math.cos(a), 0.26 * Math.sin(a)), [0.86, 0.87, 0.86]);
      if (!o.live) { const H = HINGE.ail; use(o.fold ? q => folded(s)([q[0] + H[0], q[1], q[2] + H[2]]) : q => [q[0] + H[0], q[1], q[2] + H[2]]); PARTS.ail(m, s); }
      use(null);
      if (!o.live) { for (const k of ['flap', 'stab']) { const H = HINGE[k]; use(q => [q[0] + H[0], q[1], q[2] + H[2]]); PARTS[k](m, s); } use(null); }
      // fin: canted outwards, thick at the root and sunk into the shoulder, with the squadron colour at its tip
      { const n = [0, -0.936 * s, 0.353], at = k => foil([lerp(-2.55, -4.9, k), s * lerp(0.86, 1.95, k), lerp(0.16, 3.05, k)], [lerp(-5.95, -6.1, k), s * lerp(0.86, 1.95, k), lerp(0.12, 3.05, k)], lerp(0.15, 0.05, k), n);
        m.skin([at(0), at(0.45), at(0.86), at(1)], i => i === 3 ? (o.badge || S) : P); m.cap(at(1), o.badge || S); }
      // engine: the fairing, the nozzle petals and a throat with a bottom
      const noz = (x, r) => circle(x, s * 0.56, -0.17, r, 14);
      m.skin([noz(-5.0, 0.50), noz(-6.0, 0.50), noz(-6.25, 0.485)], S); m.skin([noz(-6.25, 0.485), noz(-6.8, 0.44), noz(-7.2, 0.395)], HOT); m.skin([noz(-7.2, 0.395), noz(-7.18, 0.35), noz(-6.5, 0.30)], SOOT); m.cap(noz(-6.5, 0.30), [0.02, 0.02, 0.02]);
      if (o.stores) {
        // a rocket pod outboard and a bomb inboard, each on its pylon
        for (const [y, r, col, len] of [[3.3, 0.20, [0.80, 0.81, 0.80], 2.5], [2.2, 0.17, [0.30, 0.34, 0.26], 2.1]]) {
          const z = wingAt(y).z - 0.42 - r, x0 = 0.9, ring = (x, k) => circle(x, s * y, z, r * k, 10);
          m.skin([foil([0.75, s * y, wingAt(y).z - 0.02], [-0.95, s * y, wingAt(y).z - 0.02], 0.09, [0, 1, 0]), foil([0.55, s * y, z + r * 0.8], [-0.85, s * y, z + r * 0.8], 0.09, [0, 1, 0])], S);
          m.skin([ring(x0 + 0.02, 0.05), ring(x0 - 0.18, 0.62), ring(x0 - 0.45, 1), ring(x0 - len + 0.4, 1), ring(x0 - len, 0.6)], col); m.cap(ring(x0 - len, 0.6), SOOT); m.cap(ring(x0 + 0.02, 0.05), col);
          if (r < 0.19) for (const a of [0.785, 2.356, 3.927, 5.498]) m.quad([x0 - len + 0.5, s * y, z], [x0 - len, s * y, z], [x0 - len, s * y + 0.3 * Math.cos(a), z + 0.3 * Math.sin(a)], [x0 - len + 0.28, s * y + 0.3 * Math.cos(a), z + 0.3 * Math.sin(a)], col);
        }
      }
    }
    if (o.gear) gearLegs(m);
  }
  function gearLegs(m) {
    const base = m.map;
    for (const [k, s] of [['nose', 0], ['main', -1], ['main', 1]]) { const H = HINGE[k], f = q => [q[0] + H[0], q[1], q[2] + H[2]]; m.map = base ? q => base(f(q)) : f; PARTS[k](m, s); }
    m.map = base;
  }
  function bomber(m) {
    const p = [0.47, 0.35, 0.29], d = [0.33, 0.24, 0.20], red = [0.72, 0.18, 0.12];
    m.loft([oval(11, 0.1, 0.1, -0.1), oval(9, 0.8, 0.7, -0.7), oval(4, 1.15, 1.05, -1.0), oval(-4, 1.2, 1.1, -1.0), oval(-9, 0.8, 0.9, -0.5), oval(-12, 0.25, 0.7, 0.2)], (i, j) => i === 1 ? [0.14, 0.15, 0.16] : j > 5 ? p : d);
    for (const s of [-1, 1]) {
      const q = (x, y, z) => [x, y * s, z];
      m.quad(q(4.5, 1, 0), q(-3.5, 11.5, 0.5), q(-6, 11.5, 0.5), q(-3.5, 1, 0), p); m.quad(q(-8.6, 0.5, 0.5), q(-11.4, 4.6, 0.7), q(-12.8, 4.6, 0.7), q(-11.6, 0.3, 0.5), p);
      m.loft([oval(3.4, 0.62, 0.0, -1.2, s * 3.4, 1), oval(-3.4, 0.55, -0.05, -1.1, s * 3.4, 1)], d); m.quad(q(-2.6, 9.4, 0.42), q(-3.5, 11.5, 0.52), q(-6, 11.5, 0.52), q(-5.6, 9.4, 0.42), red);
    }
    m.quad([-7.5, 0, 0.8], [-11.6, 0, 4.8], [-13.2, 0, 4.8], [-12.2, 0, 0.6], p); m.quad([-11, 0.03, 4], [-11.6, 0.03, 4.8], [-13.2, 0.03, 4.8], [-13, 0.03, 4], red);
  }

  // ----- a carrier, in deck coordinates: metres from the stern, metres to starboard, metres above the sea -----
  function carrier(m, L, own) {
    const z = DECK.z, uv = (s, w) => [s / DECK.len, (w - DW0) / DWS], edge = [];
    DECK.poly.forEach((a, i) => { const b = DECK.poly[(i + 1) % DECK.poly.length], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 14)); for (let k = 0; k < n; k++) edge.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); });
    const wide = s => 19.5 * Math.pow(clamp((318 - s) / 95, 0, 1), 0.62) * clamp(0.78 + s / 90, 0, 1);
    const ring = (h, f) => edge.map(q => { const s = 7 + (q[0] / DECK.len) * (h > 6 ? 309 : 302), lim = wide(s) * (h > 6 ? 1 : 0.92); return [q[0] + (s - q[0]) * f, q[1] + (clamp(q[1], -lim, lim) - q[1]) * f, h]; });
    m.loft([ring(-6, 1), ring(4, 1), ring(12.5, 1), ring(17.4, 0.12), ring(z - 1.1, 0), ring(z, 0)], i => i === 1 ? [0.16, 0.11, 0.10] : i === 2 ? L.hull : i === 3 ? L.side : i === 5 ? [0.16, 0.18, 0.18] : L.hull);
    // the deck itself, cut into strips so that the light and the picture stay even
    for (let i = 0; i < edge.length; i++) { const a = edge[i], b = edge[(i + 1) % edge.length], c = [160, 0]; m.tri([a[0], a[1], z], [b[0], b[1], z], [c[0], c[1], z], [1, 1, 1], uv(a[0], a[1]), uv(b[0], b[1]), uv(c[0], c[1])); }
    // hangar doors and galleries along the sides
    for (const [s0, s1, side] of [[62, 82, 1], [160, 180, 1], [198, 216, 1], [62, 80, -1]]) { const w = side * 20.2; m.quad([s0, w, 6.5], [s1, w, 6.5], [s1, w, 12.4], [s0, w, 12.4], [0.10, 0.11, 0.11]); }
    // island
    const I = ISLAND, g = L.isl, lo = g.map(v => v * 0.86), pane = [0.08, 0.11, 0.13];
    m.box(I.s0, I.s1, I.w0 + 0.6, I.w1, z, 32, g); m.box(I.s0 + 3, I.s1 - 5, I.w0, I.w1 + 0.4, 32, 38, lo); m.box(I.s0 + 5, I.s1 - 12, I.w0 - 0.7, I.w1 + 0.8, 38, 41.5, g); m.box(I.s0 + 9, I.s1 - 18, I.w0 + 1, I.w1 - 1, 41.5, I.top, lo);
    for (const h of [39.1, 35.2]) { const e = h > 38 ? 0.72 : 0.03, a = I.s0 + (h > 38 ? 5 : 3), b = I.s1 - (h > 38 ? 12 : 5); m.quad([a + 1, I.w0 - e, h], [b - 1, I.w0 - e, h], [b - 1, I.w0 - e, h + 1.3], [a + 1, I.w0 - e, h + 1.3], pane); m.quad([b + 0.03, I.w0, h], [b + 0.03, I.w1, h], [b + 0.03, I.w1, h + 1.3], [b + 0.03, I.w0, h + 1.3], pane); m.quad([a - 0.03, I.w0, h], [a - 0.03, I.w1, h], [a - 0.03, I.w1, h + 1.3], [a - 0.03, I.w0, h + 1.3], pane); }
    m.box(I.s1 - 15, I.s1 - 5, I.w0 + 3, I.w1, 38, 47, lo, [0.06, 0.06, 0.06]);
    m.bar([123, 32, I.top], [123, 32, 70], 0.7, g); m.bar([123, 26, 58], [123, 38, 58], 0.25, g); m.bar([123, 28, 64], [123, 36, 64], 0.2, g); m.box(120.5, 125.5, 29, 35, 52, 53, lo); m.box(127, 128, 28, 36, 47, 51.5, [0.30, 0.32, 0.33]); m.bar([118, 34, 46], [118, 34, 55], 0.2, g);
    m.quad([I.s0 + 8, I.w0 + 0.55, 22.5], [I.s0 + 24, I.w0 + 0.55, 22.5], [I.s0 + 24, I.w0 + 0.55, 31], [I.s0 + 8, I.w0 + 0.55, 31], [1, 1, 1], [[0.802, 0.196], [0.998, 0.196], [0.998, 0.004], [0.802, 0.004]]);
    // the four arresting wires, proud of the deck on their leaf springs
    for (const l of WIRES) { const a = fromLand(l, -16.5), b = fromLand(l, 16.5); m.rod([a.s, a.w, z + 0.07], [b.s, b.w, z + 0.07], 0.035, [0.07, 0.07, 0.075], 6); }
    // a walkway slung under the deck edge all the way round, with its outer wall
    { const mid = [160, 0], out = (q, d) => { const n = unit([q[0] - mid[0], (q[1] - mid[1]) * 3.2, 0]); return [q[0] + n[0] * d, q[1] + n[1] * d]; }, n = edge.length;
      for (let i = 0; i < n; i++) { const a = edge[i], b = edge[(i + 1) % n], A = out(a, 1.9), B = out(b, 1.9); m.quad([a[0], a[1], z - 1.25], [b[0], b[1], z - 1.25], [B[0], B[1], z - 1.25], [A[0], A[1], z - 1.25], [0.19, 0.20, 0.21]); m.quad([A[0], A[1], z - 1.25], [B[0], B[1], z - 1.25], [B[0], B[1], z - 0.15], [A[0], A[1], z - 0.15], [0.24, 0.26, 0.27]); m.quad([A[0], A[1], z - 1.25], [B[0], B[1], z - 1.25], [b[0], b[1], z - 2.3], [a[0], a[1], z - 2.3], [0.13, 0.14, 0.15]); } }
    // yellow gear by the island: tow tractors and the crash crane
    { const yel = [0.86, 0.68, 0.12], blk = [0.06, 0.06, 0.06], tractor = (s, w, a) => { const c = Math.cos(a), n = Math.sin(a); m.map = q => [s + q[0] * c - q[1] * n, w + q[0] * n + q[1] * c, z + q[2]]; m.box(-1.5, 1.5, -0.8, 0.8, 0.3, 0.95, yel); m.box(-0.2, 0.9, -0.6, 0.6, 0.95, 1.15, blk); for (const x of [-1, 1]) for (const y of [-0.82, 0.82]) wheel(m, x, y, 0.36, 0.36, 0.14); m.map = null; };
      tractor(150, 22.5, 0.3); tractor(158, 23.5, -0.2); tractor(96, 24.5, 1.4);
      m.map = q => [166 + q[0], 23 + q[1], z + q[2]]; m.box(-3, 3, -1.5, 1.5, 0.5, 2.3, yel); m.box(-2.2, -0.4, -1.1, 1.1, 2.3, 3.6, yel); m.rod([-1.2, 0, 3.4], [6.5, 0, 6.8], 0.3, yel, 6); m.rod([6.5, 0, 6.8], [6.5, 0, 4.6], 0.05, blk, 4); for (const x of [-2.1, 0, 2.1]) for (const y of [-1.55, 1.55]) wheel(m, x, y, 0.55, 0.55, 0.22); m.map = null; }
    // aloft: the big air-search aerial, a dome and whips
    m.box(121.6, 122.2, 28.3, 35.7, 59.2, 62.4, [0.30, 0.32, 0.33]); for (let i = 0; i < 7; i++) m.rod([121.5, 28.6 + i * 1.15, 59.3], [121.5, 28.6 + i * 1.15, 62.3], 0.05, [0.2, 0.21, 0.22], 4);
    { const dome = (zc, r) => { const o = []; for (let i = 0; i < 10; i++) { const a = i / 10 * 6.2832; o.push([132 + r * Math.cos(a), 31 + r * Math.sin(a), zc]); } return o; }; m.skin([dome(I.top, 1.6), dome(I.top + 1.3, 1.6), dome(I.top + 2.3, 1.15), dome(I.top + 2.9, 0.4)], [0.82, 0.83, 0.80]); m.cap(dome(I.top + 2.9, 0.4), [0.82, 0.83, 0.80]); }
    for (const [s, w] of [[I.s0 + 2, I.w1 - 1], [I.s1 - 3, I.w1 - 1], [I.s0 + 12, I.w0 + 1.5], [20, -21], [300, 19], [250, -40]]) m.rod([s, w, s > 100 && s < 160 ? I.top - 8 : z - 1], [s + 0.6, w + (w < 0 ? -1.6 : 1.6) * (s > 100 && s < 160 ? 0 : 1), (s > 100 && s < 160 ? I.top + 7 : z + 7)], 0.05, [0.13, 0.13, 0.14], 4);
    // parked aircraft, wings folded
    for (const q of PARKED) { const c = Math.cos(q[2]), s = Math.sin(q[2]); m.map = b => [q[0] + b[0] * c - b[1] * s, q[1] + b[0] * s + b[1] * c, z + REST + b[2]]; fighter(m, L.jets, { fold: true, gear: true }); }
    m.map = null;
    if (!own) return;
    // the light on the port edge and the signal officers' platform, a step below the deck
    const at = fromLand(LENS.l, LENS.c), box = (s, w, a, b, c0, c1, col) => m.box(s - a, s + a, w - b, w + b, c0, c1, col);
    box(at.s, at.w, 0.3, 2.6, z + 1.35, z + 1.55, [0.12, 0.13, 0.13]); box(at.s, at.w, 0.35, 0.35, z, z + 2.9, [0.12, 0.13, 0.13]);
    const lso = fromLand(38, -21); box(lso.s, lso.w, 3, 1.6, z - 1.2, z - 0.9, [0.2, 0.2, 0.2]);
  }
  // The plate that rises behind the plane on the catapult.
  // ----- the people on deck, in deck coordinates. A figure is built standing at the origin facing the bow, then posed and put in its place -----
  const JERSEY = { yellow: [0.92, 0.76, 0.12], green: [0.15, 0.50, 0.25], white: [0.90, 0.90, 0.87], red: [0.76, 0.15, 0.11], purple: [0.46, 0.25, 0.62], blue: [0.15, 0.30, 0.64], brown: [0.44, 0.29, 0.18] };
  function person(m, s, w, face, col, pose) {
    const o = pose || {}, lean = o.lean || 0, hip = o.kneel ? 0.46 : 0.88, navy = [0.12, 0.14, 0.19], skin = [0.70, 0.53, 0.40], dark = [0.06, 0.06, 0.07];
    const cf = Math.cos(face), sf = Math.sin(face), put = q => [s + q[0] * cf - q[1] * sf, w + q[0] * sf + q[1] * cf, DECK.z + (o.dz || 0) + q[2]];
    const bend = q => { const z = q[2] - hip, c = Math.cos(lean), n = Math.sin(lean); return [q[0] * c + z * n, q[1], hip + z * c - q[0] * n]; };       // above the hips the body leans forward
    const box = (x0, x1, y0, y1, za, zb, c, f) => { m.map = q => put(f ? f(q) : q); m.box(x0, x1, y0, y1, za, zb, c); };
    for (const y of [-0.17, 0.05]) box(-0.09, 0.09, y, y + 0.12, 0, hip, navy);
    box(-0.12, 0.12, -0.21, 0.21, hip, hip + 0.60, col, bend);
    box(-0.128, 0.128, -0.218, 0.218, hip + 0.20, hip + 0.50, col.map(v => v * 0.72), bend);                 // float coat
    box(-0.09, 0.10, -0.09, 0.09, hip + 0.63, hip + 0.86, skin, bend);
    box(-0.105, 0.105, -0.105, 0.105, hip + 0.76, hip + 0.90, col, bend);                                    // cranial
    box(0.09, 0.115, -0.09, 0.09, hip + 0.71, hip + 0.77, dark, bend);                                       // goggles
    for (const [y, a] of [[-0.27, o.armL || 0], [0.27, o.armR || 0]]) {
      // an arm at 0 hangs, at a quarter turn points ahead, at half a turn points straight up
      const sh = hip + 0.56, arm = q => { const z = q[2] - sh, c = Math.cos(a), n = Math.sin(a); return bend([q[0] * c - z * n, q[1], sh + z * c + q[0] * n]); };
      box(-0.05, 0.05, y - 0.05, y + 0.05, -0.52 + sh, sh, col, arm); box(-0.045, 0.045, y - 0.045, y + 0.045, sh - 0.62, sh - 0.52, skin, arm);
    }
    m.map = null;
  }
  // Who stands where when the deck is working: checkers by the catapult, the signal officers on their platform, a director and the hands by the island.
  const SHOOTER = [CAT.s + 20, CAT.w + 8], AFT = Math.PI - ANGLE;
  function crew(m) {
    const J = JERSEY, at = (l, c) => { const q = Sim.fromLand(l, c); return [q.s, q.w]; };
    person(m, CAT.s + 3, CAT.w + 9, -Math.PI / 2, J.green, { kneel: true, armR: 2.7 }); person(m, CAT.s + 3, CAT.w - 9, Math.PI / 2, J.white, { kneel: true });
    const [ls, lw] = at(38, -21); person(m, ls - 1.6, lw - 0.3, AFT, J.white, { armR: 2.3, dz: -0.9 }); person(m, ls + 0.2, lw + 0.5, AFT, J.white, { dz: -0.9 }); person(m, ls + 1.9, lw - 0.2, AFT + 0.3, J.yellow, { dz: -0.9 });
    person(m, CAT.s - 36, CAT.w + 9, Math.PI * 0.85, J.yellow, { armL: 2.9, armR: 2.9 });
    [[112, 25.3, J.brown], [118, 25, J.blue], [124, 25.6, J.yellow], [131, 25, J.red], [138, 25.4, J.purple], [143, 25.1, J.green]].forEach(([s, w, c], i) => person(m, s, w, -Math.PI / 2 + (i % 3 - 1) * 0.4, c, i === 2 ? { armR: 1.5 } : null));
  }
  // The catapult officer, in the few sharp poses of the launch: waiting, winding the engines up, returning the salute, touching the deck, pointing down the track.
  const SHOOT = [[-2.65, {}], [-2.65, { armR: 3.0 }], [-2.65, { armR: 2.55 }], [-2.65, { armR: 2.3, armL: 0.15 }], [0.2, { kneel: true, lean: 0.95, armR: 0.35 }], [0.2, { kneel: true, lean: 0.45, armR: 1.25 }]];
  function deflector(m) { m.quad([CAT.s - 26, CAT.w - 6, DECK.z], [CAT.s - 26, CAT.w + 6, DECK.z], [CAT.s - 22.8, CAT.w + 6, DECK.z + 3.6], [CAT.s - 22.8, CAT.w - 6, DECK.z + 3.6], [0.36, 0.38, 0.38]); }

  // ----- the cockpit, in metres from the pilot's eye: forward, right, up -----
  const PANEL = { x: 0.64, lean: 0.06 };
  const SCREENS = { left: [-0.292, -0.118, -0.412, -0.238], centre: [-0.092, 0.092, -0.470, -0.286], right: [0.118, 0.292, -0.412, -0.238], strip: [-0.092, 0.092, -0.270, -0.214] };
  const panelX = z => PANEL.x - PANEL.lean * (z + 0.2) / 0.25;
  // The controls a hand can reach on the front panel: what it works, where it is and what it looks like.
  const RED = [0.80, 0.17, 0.12], YELLOW = [0.88, 0.71, 0.12], STEEL = [0.78, 0.79, 0.76];
  const SWITCHES = [['gear', -0.345, -0.215, 'handle', RED], ['flaps', -0.345, -0.262, 'toggle', STEEL], ['assist', -0.345, -0.309, 'toggle', STEEL], ['salute', -0.345, -0.356, 'button', YELLOW],
    ['hook', 0.345, -0.215, 'handle', YELLOW], ['weapon', 0.345, -0.262, 'toggle', STEEL], ['dump', 0.345, -0.309, 'toggle', RED], ['auto', 0.345, -0.356, 'button', [0.25, 0.72, 0.42]]].map(([k, y, z, kind, col]) => ({ k, y, z, kind, col, x: panelX(z) - 0.005 }));
  // A lever is built pointing at the pilot from its pivot, so that turning it moves its tip up or down.
  function switchMesh(m, s) {
    if (s.kind === 'handle') { m.bar([0, 0, 0], [-0.018, 0, 0], 0.004, STEEL); m.box(-0.030, -0.016, -0.019, 0.019, -0.0075, 0.0075, s.col); }
    else if (s.kind === 'toggle') { m.bar([0, 0, 0], [-0.016, 0, 0], 0.003, STEEL); m.box(-0.023, -0.015, -0.0055, 0.0055, -0.0055, 0.0055, s.col); }
    else m.box(-0.007, 0, -0.016, 0.016, -0.011, 0.011, s.col);
  }
  function cockpit(m) {
    const black = [0.080, 0.084, 0.084], grey = [0.21, 0.225, 0.225], edge = [0.30, 0.31, 0.31], trim = [0.115, 0.12, 0.12];
    const px = panelX;
    // a dark plate behind every control
    for (const s of SWITCHES) { const e = 0.021, a = Math.min(s.y - 0.033, s.y + Math.sign(s.y) * 0.112), b = Math.max(s.y + 0.033, s.y + Math.sign(s.y) * 0.112); m.quad([px(s.z + e) - 0.003, a, s.z + e], [px(s.z + e) - 0.003, b, s.z + e], [px(s.z - e) - 0.003, b, s.z - e], [px(s.z - e) - 0.003, a, s.z - e], black); m.box(s.x - 0.004, s.x + 0.002, s.y - 0.009, s.y + 0.009, s.z - 0.009, s.z + 0.009, trim); }
    // glare shield, curved from side to side
    const arc = (x, r, h, n) => { const o = []; for (let i = 0; i <= 14; i++) { const t = i / 14 * 2 - 1; o.push([x - n * t * t, r * t, h - 0.055 * t * t * t * t]); } return o; };
    m.loft([arc(1.45, 0.30, -0.365, 0.12), arc(1.20, 0.37, -0.290, 0.12), arc(0.92, 0.42, -0.226, 0.10), arc(0.60, 0.44, -0.182, 0.06)], black, false);
    m.loft([arc(0.60, 0.44, -0.182, 0.06), arc(0.615, 0.44, -0.197, 0.06)], edge, false);
    // panel and its three screens
    m.quad([px(-0.19), -0.46, -0.19], [px(-0.19), 0.46, -0.19], [px(-0.62), 0.46, -0.62], [px(-0.62), -0.46, -0.62], grey);
    const UV = { left: [0, 0, 1 / 3, 0.6640625], centre: [1 / 3, 0, 2 / 3, 0.6640625], right: [2 / 3, 0, 1, 0.6640625], strip: [0, 0.6640625, 573 / 1024, 1] };
    for (const k in SCREENS) {
      const [a, b, z0, z1] = SCREENS[k], t = UV[k], e = 0.0125;
      if (k !== 'strip') { m.quad([px(z1 + e) - 0.006, a - e, z1 + e], [px(z1 + e) - 0.006, b + e, z1 + e], [px(z0 - e) - 0.006, b + e, z0 - e], [px(z0 - e) - 0.006, a - e, z0 - e], trim); for (let i = 0; i < 5; i++) { const y = a + (b - a) * (i + 0.5) / 5, h = z0 + (z1 - z0) * (i + 0.5) / 5; for (const q of [[y, z1 + e * 0.55], [y, z0 - e * 0.55], [a - e * 0.55, h], [b + e * 0.55, h]]) m.quad([px(q[1]) - 0.009, q[0] - 0.005, q[1] - 0.0035], [px(q[1]) - 0.009, q[0] + 0.005, q[1] - 0.0035], [px(q[1]) - 0.009, q[0] + 0.005, q[1] + 0.0035], [px(q[1]) - 0.009, q[0] - 0.005, q[1] + 0.0035], edge); } }
      m.quad([px(z1) - 0.008, a, z1], [px(z1) - 0.008, b, z1], [px(z0) - 0.008, b, z0], [px(z0) - 0.008, a, z0], [3, 3, 3], [[t[0], t[1]], [t[2], t[1]], [t[2], t[3]], [t[0], t[3]]]);
    }
    // canopy bow and rails
    const bow = (x, r, w) => { const o = []; for (let i = 0; i <= 22; i++) { const t = -1.95 + 3.9 * i / 22; o.push([x + 0.10 * Math.cos(t) - 0.03, (r + w) * Math.sin(t) * 1.02, (r + w) * Math.cos(t) - 0.02]); } return o; };
    m.loft([bow(0.40, 0.43, 0), bow(0.40, 0.43, 0.045)], [0.10, 0.105, 0.105], false); m.loft([bow(0.40, 0.43, 0), bow(0.47, 0.44, 0.002)], edge, false);
    for (const s of [-1, 1]) {
      m.quad([0.75, s * 0.43, -0.20], [-0.9, s * 0.47, -0.17], [-0.9, s * 0.62, -0.19], [0.75, s * 0.58, -0.24], black);
      m.quad([0.62, s * 0.43, -0.20], [-0.9, s * 0.47, -0.17], [-0.9, s * 0.47, -0.62], [0.62, s * 0.46, -0.62], grey);
      m.quad([0.55, s * 0.24, -0.60], [-0.6, s * 0.24, -0.60], [-0.6, s * 0.47, -0.60], [0.55, s * 0.47, -0.60], trim);
      // rows of switches on the side consoles, and dials at the foot of the panel
      for (let i = 0; i < 7; i++) for (let j = 0; j < 3; j++) { const x = 0.42 - i * 0.09, y = s * (0.29 + j * 0.06); m.box(x - 0.034, x + 0.034, y - 0.024, y + 0.024, -0.60, -0.596, grey); if ((i + j) % 3) m.box(x - 0.006, x + 0.006, y - 0.004, y + 0.004, -0.596, -0.575, edge); else m.box(x - 0.012, x + 0.012, y - 0.012, y + 0.012, -0.596, -0.582, black); }
      for (const [y, z] of [[0.16, -0.475], [0.235, -0.475], [0.31, -0.475]]) { const ring = (r, d) => { const o = []; for (let i = 0; i < 12; i++) { const a = i / 12 * 6.2832; o.push([px(z + r * Math.sin(a)) - d, s * y + r * Math.cos(a), z + r * Math.sin(a)]); } return o; }; m.fan(ring(0.027, 0.004), edge); m.fan(ring(0.023, 0.006), [0.03, 0.035, 0.035]); const h = 0.6 + z * 9 + s; m.bar([px(z) - 0.008, s * y, z], [px(z) - 0.008, s * y + 0.018 * Math.sin(h), z + 0.018 * Math.cos(h)], 0.0012, [0.85, 0.87, 0.80]); }
    }
    // footwell, floor and the pilot's own legs
    m.quad([px(-0.62), -0.62, -0.62], [px(-0.62), 0.62, -0.62], [0.78, 0.62, -1.05], [0.78, -0.62, -1.05], trim); m.quad([0.78, -0.62, -1.05], [0.78, 0.62, -1.05], [-0.9, 0.62, -1.05], [-0.9, -0.62, -1.05], black);
    for (const s of [-1, 1]) {
      m.quad([0.72, s * 0.24, -0.60], [-0.9, s * 0.24, -0.60], [-0.9, s * 0.24, -1.05], [0.72, s * 0.24, -1.05], black);
      const suit = [0.20, 0.24, 0.17], leg = (x, y, z, r) => { const o = []; for (let i = 0; i < 10; i++) { const a = i / 10 * 6.2832; o.push([x + r * 0.3 * Math.sin(a), s * y + r * Math.cos(a), z + r * Math.sin(a)]); } return o; };
      m.loft([leg(-0.25, 0.10, -0.62, 0.085), leg(0.10, 0.125, -0.60, 0.080), leg(0.34, 0.145, -0.60, 0.066), leg(0.40, 0.147, -0.63, 0.060)], suit); m.loft([leg(0.40, 0.147, -0.64, 0.058), leg(0.56, 0.150, -0.86, 0.050), leg(0.62, 0.150, -0.98, 0.055)], suit); m.box(0.55, 0.70, s * 0.150 - 0.045, s * 0.150 + 0.045, -1.04, -0.95, [0.05, 0.05, 0.05]);
    }
    // nothing of the sea may show between the panel, the glare shield and the walls: the corners are closed
    for (const s of [-1, 1]) {
      m.quad([px(-0.19), s * 0.46, -0.19], [px(-0.19), s * 0.66, -0.19], [px(-0.62), s * 0.66, -0.62], [px(-0.62), s * 0.46, -0.62], grey);
      m.quad([0.60, s * 0.44, -0.184], [1.45, s * 0.30, -0.366], [1.45, s * 0.66, -0.40], [0.74, s * 0.66, -0.235], black);
      m.quad([0.74, s * 0.58, -0.24], [0.74, s * 0.66, -0.235], [-0.9, s * 0.70, -0.19], [-0.9, s * 0.62, -0.19], black);
      m.quad([px(-0.19), s * 0.46, -0.19], [px(-0.19), s * 0.66, -0.19], [0.74, s * 0.66, -0.235], [0.60, s * 0.44, -0.184], black);
      m.quad([0.62, s * 0.47, -0.62], [0.62, s * 0.66, -0.62], [px(-0.62), s * 0.66, -0.62], [px(-0.62), s * 0.46, -0.62], trim);
      m.quad([0.62, s * 0.46, -0.20], [px(-0.19), s * 0.46, -0.19], [px(-0.62), s * 0.46, -0.62], [0.62, s * 0.46, -0.62], grey);
    }
    // the seat behind the pilot and the bulkhead it stands against: looking back, the cockpit is closed
    m.quad([-0.62, -0.62, -1.05], [-0.62, 0.62, -1.05], [-0.62, 0.62, -0.19], [-0.62, -0.62, -0.19], black);
    m.box(-0.60, -0.47, -0.25, 0.25, -1.05, -0.02, [0.13, 0.14, 0.13]); m.box(-0.58, -0.44, -0.15, 0.15, -0.02, 0.21, [0.10, 0.10, 0.10]); m.box(-0.47, -0.455, -0.03, 0.03, 0.02, 0.19, [0.82, 0.70, 0.10]);
    // posts of the combining glass
    for (const s of [-1, 1]) { m.bar([0.56, s * 0.142, -0.175], [0.50, s * 0.142, 0.088], 0.0035, edge); }
    m.bar([0.50, -0.142, 0.088], [0.50, 0.142, 0.088], 0.0022, edge);
  }
  function stickMesh(m) { m.bar([0, 0, -0.30], [0.02, 0, 0], 0.016, [0.1, 0.1, 0.1]); m.box(-0.015, 0.045, -0.022, 0.022, 0, 0.10, [0.13, 0.13, 0.13]); m.box(0.02, 0.05, -0.008, 0.008, 0.075, 0.09, [0.62, 0.12, 0.08]); }
  function leverMesh(m) { m.box(-0.03, 0.03, -0.05, 0.05, 0, 0.075, [0.12, 0.12, 0.12]); m.bar([0, 0, 0], [0, 0, -0.08], 0.012, [0.3, 0.3, 0.3]); }

  // ----- matrices, column by column as the card wants them -----
  function perspective(cam, near, far) {
    const F = cam.F, a = (far + near) / (far - near), b = -2 * far * near / (far - near), x = 2 * F / W, y = 2 * F / H, ox = 2 * cam.cx / W - 1, oy = 1 - 2 * cam.cy / H, { f, r, u } = cam;
    const col = i => [x * r[i] + ox * f[i], y * u[i] + oy * f[i], a * f[i], f[i]];
    return new Float32Array([...col(0), ...col(1), ...col(2), 0, 0, b, 0]);
  }
  const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const bodyMatrix = (f, r, u, x, y, z) => new Float32Array([f[0], f[1], f[2], 0, r[0], r[1], r[2], 0, u[0], u[1], u[2], 0, x, y, z, 1]);
  function shipMatrix(c, sw, cam, drop) {
    const sh = Math.sin(c.hdg), ch = Math.cos(c.hdg), a = DECK.len / 2, pit = sw ? sw.pitch : drop * 0.0012, rol = sw ? sw.roll : drop * 0.004;
    return new Float32Array([sh, ch, pit, 0, ch, -sh, -rol, 0, 0, 0, 1, 0, c.x - sh * a - cam.x, c.y - ch * a - cam.y, (sw ? sw.heave : 0) - a * pit - drop - cam.z, 1]);
  }

  // ----- set-up -----
  function init(canvas, opt) {
    small = !!(opt && opt.small);
    gl = canvas.getContext('webgl', { antialias: true, alpha: false, powerPreference: 'high-performance' }) || canvas.getContext('experimental-webgl');
    if (!gl) return false;
    aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    P.sky = program(SKY_V, SKY_F, ['aP']); P.mesh = program(MESH_V, MESH_F, ['aP', 'aN', 'aC', 'aT']); P.depth = program(DEPTH_V, DEPTH_F, ['aP']);
    SH.ok = false;
    if (!small && gl.getExtension('WEBGL_depth_texture')) {
      SH.tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, SH.tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT, SH.size, SH.size, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const rb = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, rb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA4, SH.size, SH.size);
      SH.fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, SH.fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, SH.tex, 0); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, rb);
      SH.ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE; gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    } P.spr = program(SPR_V, SPR_F, ['aP', 'aT', 'aC']);
    T.noise = texture(seaTile(), { repeat: true }); T.own = texture(deckPaint(LOOKS.own)); T.foe = texture(deckPaint(LOOKS.foe));
    T.white = texture({ width: 1, height: 1, data: new Uint8Array([255, 255, 255, 255]) }, { mip: false }); T.panel = null;
    const build = (name, f) => { const m = new Mesh(); f(m); M[name] = m.done(); };
    build('own', m => carrier(m, LOOKS.own, true)); build('crew', crew); SHOOT.forEach(([face, pose], i) => build('shooter' + i, m => person(m, SHOOTER[0], SHOOTER[1], face, JERSEY.yellow, pose))); build('foe', m => carrier(m, LOOKS.foe, false)); build('jbd', deflector);
    build('jet', m => fighter(m, [0.58, 0.62, 0.65], { stores: true, live: true, badge: [0.79, 0.63, 0.23] })); build('canopy', canopyMesh); build('jetIn', m => fighter(m, [0.58, 0.62, 0.65], { stores: true, live: true, open: true, badge: [0.79, 0.63, 0.23] })); build('bomber', bomber);
    for (const k in PARTS) { if (PARTS[k].length > 1) { build(k + 'L', m => PARTS[k](m, -1)); build(k + 'R', m => PARTS[k](m, 1)); } else build(k, PARTS[k]); }
    build('cockpit', cockpit); build('stick', stickMesh); build('lever', leverMesh); for (const s of SWITCHES) build('sw_' + s.k, m => switchMesh(m, s));
    M.quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, M.quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    M.dyn = gl.createBuffer();
    return true;
  }
  // Setting a canvas's size wipes it, so a new size waits until the next picture is about to be drawn: otherwise one frame would show black.
  let want = null;
  function size(w, h, cw, ch) { W = w; H = h; want = [cw, ch]; }
  // Waits until the graphics chip has finished what it was given, to know how long that takes.
  const one = new Uint8Array(4);
  function finish() { if (gl && !gl.isContextLost()) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, one); }
  // The paint uses a web font: draw it again once the font is there.
  function repaint() { if (!gl || gl.isContextLost()) return; for (const k of ['own', 'foe']) { gl.deleteTexture(T[k]); T[k] = texture(deckPaint(LOOKS[k])); } }
  function panel(canvas) {
    if (!T.panel) { T.panel = texture(canvas, { mip: false }); return; }
    gl.bindTexture(gl.TEXTURE_2D, T.panel); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
  }

  // ----- light: a clear noon that turns hazier and lower as the campaign goes on -----
  function daylight(wave) {
    const k = [0, 0.28, 0.62, 0.85][((wave || 1) - 1) % 4], mix = (a, b) => a.map((v, i) => v + (b[i] - v) * k), el = 0.80 - 0.62 * k;
    return { el, hor: mix([0.70, 0.80, 0.87], [0.90, 0.72, 0.55]), zen: mix([0.13, 0.31, 0.58], [0.20, 0.28, 0.46]), sun: mix([1.0, 0.96, 0.88], [1.0, 0.70, 0.42]), haze: 1 / (34000 - 14000 * k), cover: 0.60 - 0.10 * k };
  }
  function lights(u, L, sun) { gl.uniform3fv(u.uSun, sun); gl.uniform3fv(u.uHor, L.hor); gl.uniform3fv(u.uZen, L.zen); gl.uniform3fv(u.uSunCol, L.sun); }
  const enable = n => { for (let i = 0; i < 4; i++) if (i < n) gl.enableVertexAttribArray(i); else gl.disableVertexAttribArray(i); };
  function drawMesh(m, mat, tex) {
    gl.uniformMatrix4fv(P.mesh.u.uM, false, mat);
    gl.bindTexture(gl.TEXTURE_2D, tex || T.white);
    gl.bindBuffer(gl.ARRAY_BUFFER, m.b);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 44, 0); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 44, 12); gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 44, 24); gl.vertexAttribPointer(3, 2, gl.FLOAT, false, 44, 36);
    gl.drawArrays(gl.TRIANGLES, 0, m.n);
  }

  // ----- soft quads, collected during the frame and drawn in one go -----
  let sprites = [];
  // kind: 0 a round glow, anything above 0.5 a ragged puff that uses the number as its own pattern. colour is premultiplied.
  const sprite = (x, y, z, r, col, kind) => sprites.push({ x, y, z, r, col, kind: kind || 0, to: null });
  // A dark patch lying on the deck or the water under an aircraft: centre, half length along the nose, half width.
  const shadow = (x, y, z, f, long, wide, dark) => { const n = Math.hypot(f[0], f[1]) || 1; sprites.push({ x, y, z, r: 1, col: [0, 0, 0, dark], kind: 0, to: null, ax: [f[0] / n * long, f[1] / n * long, 0], ay: [f[1] / n * wide, -f[0] / n * wide, 0] }); };
  const streak = (a, b, r, col) => sprites.push({ x: a[0], y: a[1], z: a[2], r, col, kind: 0, to: b });
  function flushSprites(cam) {
    if (!sprites.length) return;
    const list = sprites.map(s => ({ s, d: (s.x - cam.x) * cam.f[0] + (s.y - cam.y) * cam.f[1] + (s.z - cam.z) * cam.f[2] })).filter(q => q.d > -200).sort((a, b) => b.d - a.d), v = new Float32Array(list.length * 60); let o = 0;
    for (const { s } of list) {
      const A = [s.x - cam.x, s.y - cam.y, s.z - cam.z]; let ax, ay, B = A;
      if (s.to) { B = [s.to[0] - cam.x, s.to[1] - cam.y, s.to[2] - cam.z]; const n = unit(cross([B[0] - A[0], B[1] - A[1], B[2] - A[2]], A)); ax = [0, 0, 0]; ay = [n[0] * s.r, n[1] * s.r, n[2] * s.r]; }
      else if (s.ax) { ax = s.ax; ay = s.ay; }
      else { ax = cam.r.map(q => q * s.r); ay = cam.u.map(q => q * s.r); }
      const corner = (P0, i, j) => { const l = s.to ? 0 : i; v[o++] = P0[0] + ax[0] * i + ay[0] * j; v[o++] = P0[1] + ax[1] * i + ay[1] * j; v[o++] = P0[2] + ax[2] * i + ay[2] * j; v[o++] = l; v[o++] = j; v[o++] = s.kind; for (let c = 0; c < 4; c++) v[o++] = s.col[c]; };
      corner(A, -1, -1); corner(B, 1, -1); corner(B, 1, 1); corner(A, -1, -1); corner(B, 1, 1); corner(A, -1, 1);
    }
    gl.useProgram(P.spr.p); gl.uniformMatrix4fv(P.spr.u.uVP, false, cam.vp); gl.bindTexture(gl.TEXTURE_2D, T.noise);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    enable(3); gl.bindBuffer(gl.ARRAY_BUFFER, M.dyn); gl.bufferData(gl.ARRAY_BUFFER, v.subarray(0, o), gl.DYNAMIC_DRAW);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 40, 0); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 40, 12); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 40, 24);
    gl.drawArrays(gl.TRIANGLES, 0, o / 10);
    gl.disable(gl.BLEND); gl.depthMask(true); sprites = [];
  }

  // ----- one frame. scene: { cam, t, own, foe, foes, sw, plane, out, sea, wave, inside, head, jbd } -----
  const spin = (a, l) => new Float32Array([Math.cos(a) / l, -Math.sin(a) / l, Math.sin(a) / l, Math.cos(a) / l]);
  const LAYERS = [[0.35, 104, 4.2], [1.62, 33, -2.6], [-0.75, 11.5, 1.7], [0.9, 433, 1.2], [2.3, 1870, 0.8]].map(([a, l, v]) => ({ a, l, v, m: spin(a, l) }));
  function render(sc) {
    const cam = sc.cam, L = daylight(sc.wave), az = sc.own.hdg + 3.72, sun = [Math.sin(az) * Math.cos(L.el), Math.cos(az) * Math.cos(L.el), Math.sin(L.el)];
    if (want) { const c = gl.canvas; if (c.width !== want[0]) c.width = want[0]; if (c.height !== want[1]) c.height = want[1]; want = null; }
    gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
    cam.vp = perspective(cam, 1.2, 60000);
    gl.clear(gl.DEPTH_BUFFER_BIT | gl.COLOR_BUFFER_BIT);

    // sky and sea in one pass over every pixel
    const s = P.sky, u = s.u; gl.disable(gl.DEPTH_TEST); gl.useProgram(s.p); lights(u, L, sun);
    gl.uniform4f(u.uView, W / cam.F, H / cam.F, cam.cx / cam.F, (H - cam.cy) / cam.F);
    gl.uniform3fv(u.uF, cam.f); gl.uniform3fv(u.uR, cam.r); gl.uniform3fv(u.uU, cam.u);
    gl.uniform1f(u.uZ, Math.max(0.6, cam.z)); gl.uniform1f(u.uHaze, L.haze); gl.uniform1f(u.uSea, 0.30 + 0.28 * sc.sea); gl.uniform1f(u.uCloudZ, 2900); gl.uniform1f(u.uCover, L.cover);
    LAYERS.forEach((q, i) => { const c = Math.cos(q.a), n = Math.sin(q.a), x = (cam.x * c + cam.y * n) / q.l + sc.t * q.v / q.l, y = (-cam.x * n + cam.y * c) / q.l; gl.uniformMatrix2fv(u['uM' + (i + 1)], false, q.m); gl.uniform2f(u['uO' + (i + 1)], x - Math.floor(x), y - Math.floor(y)); });
    [14000, 4700, 1300].forEach((l, i) => { const x = cam.x / l + sc.t * 0.0004 * (i + 1), y = cam.y / l; gl.uniform2f(u['uC' + (i + 1)], x - Math.floor(x), y - Math.floor(y)); });
    const wakeOf = c => { const sh = Math.sin(c.hdg), ch = Math.cos(c.hdg), a = DECK.len / 2; return [c.x - sh * a - cam.x, c.y - ch * a - cam.y, sh, ch]; };
    gl.uniform4fv(u.uShip, new Float32Array([...wakeOf(sc.own), ...(sc.foe ? wakeOf(sc.foe) : [0, 0, 0, 1])])); gl.uniform2f(u.uOn, 1, sc.foe ? 1 : 0);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, T.noise);
    enable(1); gl.bindBuffer(gl.ARRAY_BUFFER, M.quad); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.drawArrays(gl.TRIANGLES, 0, 3);

    // everything solid: listed first, so that the sun can look at it before the eye does
    const own = shipMatrix(sc.own, sc.sw, cam, 0), list = [], p = sc.plane;
    const add = (mesh, mat, o) => list.push(Object.assign({ mesh, mat, tex: null, gloss: 0.05, floor: 0, wear: 0, cast: false }, o));
    add(M.own, own, { tex: T.own, wear: 0.023, cast: true }); if (sc.jbd) add(M.jbd, own, { cast: true });
    add(M.crew, own, { cast: true }); add(M['shooter' + (sc.shooter | 0)], own, { cast: true });
    if (sc.foe) add(M.foe, shipMatrix(sc.foe, null, cam, sc.foe.sunk ? sc.foe.sinkT * 1.1 : 0), { tex: T.foe, wear: 0.023 });
    for (const f of sc.foes) { const b = Sim.basis(f.hdg, 0, f.bank); add(M.bomber, bodyMatrix(b.f, b.r, b.u, f.x - cam.x, f.y - cam.y, f.z - cam.z), { gloss: 0.25, wear: 0.3 }); }
    let jetMat = null;
    if (p) {
      // from the cockpit the pilot sees their own wings and tail too: the same jet, without the canopy that would be round their head
      const r = cross(p.f, p.u), jet = { gloss: 0.32, floor: -1e9, wear: 0.9, cast: true }; jetMat = bodyMatrix(p.f, r, p.u, p.x - cam.x, p.y - cam.y, p.z - cam.z);
      add(sc.inside ? M.jetIn : M.jet, jetMat, jet);
      // a part turned about the wing's own axis at its hinge: a positive angle lifts what is behind the hinge
      const part = (name, H, a) => { const c = Math.cos(a), s = Math.sin(a), f = p.f, u = p.u; add(M[name], bodyMatrix([f[0] * c - u[0] * s, f[1] * c - u[1] * s, f[2] * c - u[2] * s], r, [u[0] * c + f[0] * s, u[1] * c + f[1] * s, u[2] * c + f[2] * s], p.x - cam.x + f[0] * H[0] + r[0] * H[1] + u[0] * H[2], p.y - cam.y + f[1] * H[0] + r[1] * H[1] + u[1] * H[2], p.z - cam.z + f[2] * H[0] + r[2] * H[1] + u[2] * H[2]), jet); };
      const sp = p.sp || 0, sr = p.sr || 0, flap = p.flapPos || 0, up = 1 - p.gearPos;
      part('stabL', HINGE.stab, 0.30 * sp - 0.10 * sr); part('stabR', HINGE.stab, 0.30 * sp + 0.10 * sr);
      part('flapL', HINGE.flap, -0.62 * flap); part('flapR', HINGE.flap, -0.62 * flap);
      part('ailL', HINGE.ail, -0.30 * flap - 0.35 * sr); part('ailR', HINGE.ail, -0.30 * flap + 0.35 * sr);
      part('hook', HINGE.hook, -1.11 * p.hookPos);
      if (p.brakePos > 0.02) part('brake', HINGE.brake, 0.9 * p.brakePos);
      if (p.gearPos > 0.03) { part('nose', HINGE.nose, -1.5 * up); part('mainL', HINGE.main, 1.45 * up); part('mainR', HINGE.main, 1.45 * up); }
    }
    // the sun's picture of our ship and whatever stands on it or flies close by: a square of sea 410 m across, seen from where the light comes
    let lvp = null;
    if (SH.ok) {
      const R = unit(cross(sun, [0, 0, 1])), U = cross(R, sun), E = 205, D = 320, c = [own[12] + own[0] * 160 + own[8] * 20, own[13] + own[1] * 160 + own[9] * 20, own[14] + own[2] * 160 + own[10] * 20];
      lvp = new Float32Array([R[0] / E, U[0] / E, -sun[0] / D, 0, R[1] / E, U[1] / E, -sun[1] / D, 0, R[2] / E, U[2] / E, -sun[2] / D, 0, -dot3(c, R) / E, -dot3(c, U) / E, dot3(c, sun) / D, 1]);
      gl.bindFramebuffer(gl.FRAMEBUFFER, SH.fb); gl.viewport(0, 0, SH.size, SH.size); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.colorMask(false, false, false, false); gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(2, 4); gl.useProgram(P.depth.p); enable(1); gl.uniformMatrix4fv(P.depth.u.uLVP, false, lvp);
      for (const q of list) if (q.cast) { gl.uniformMatrix4fv(P.depth.u.uM, false, q.mat); gl.bindBuffer(gl.ARRAY_BUFFER, q.mesh.b); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 44, 0); gl.drawArrays(gl.TRIANGLES, 0, q.mesh.n); }
      gl.disable(gl.POLYGON_OFFSET_FILL); gl.colorMask(true, true, true, true); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
    }
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.useProgram(P.mesh.p); const v = P.mesh.u; lights(v, L, sun); enable(4);
    gl.uniformMatrix4fv(v.uVP, false, cam.vp); gl.uniform1f(v.uZ, cam.z); gl.uniform1f(v.uHaze, L.haze); gl.uniform1f(v.uAlpha, 1);
    gl.uniform1i(v.uN, 1); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, T.noise);
    gl.uniform1i(v.uSh, 2); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, lvp ? SH.tex : T.white); gl.activeTexture(gl.TEXTURE0);
    gl.uniform1f(v.uShOn, lvp ? 1 : 0); if (lvp) gl.uniformMatrix4fv(v.uLVP, false, lvp);
    for (const q of list) { gl.uniform1f(v.uGloss, q.gloss); gl.uniform1f(v.uFloor, q.floor); gl.uniform1f(v.uWear, q.wear); drawMesh(q.mesh, q.mat, q.tex); }
    // the canopy last: glass, with the pilot seen through it
    if (p && !sc.inside) { gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.uniform1f(v.uAlpha, 0.42); gl.uniform1f(v.uGloss, 1.5); gl.uniform1f(v.uWear, 0); gl.uniform1f(v.uFloor, -1e9); drawMesh(M.canopy, jetMat); gl.disable(gl.BLEND); gl.uniform1f(v.uAlpha, 1); }
    flushSprites(cam);
    if (sc.inside) drawCockpit(sc, L, sun);
  }
  function drawCockpit(sc, L, sun) {
    const cam = sc.cam, p = sc.plane, r = cross(p.f, p.u), h = sc.head, v = P.mesh.u;
    gl.clear(gl.DEPTH_BUFFER_BIT); gl.useProgram(P.mesh.p); enable(4); lights(v, L, sun);
    gl.uniformMatrix4fv(v.uVP, false, perspective(cam, 0.03, 20)); gl.uniform1f(v.uZ, 0); gl.uniform1f(v.uFloor, -1e9); gl.uniform1f(v.uHaze, 0); gl.uniform1f(v.uGloss, 0.10); gl.uniform1f(v.uShOn, 0); gl.uniform1f(v.uWear, 0); gl.uniform1f(v.uAlpha, 1);
    const at = (x, y, z) => bodyMatrix(p.f, r, p.u, p.f[0] * x + r[0] * y + p.u[0] * z, p.f[1] * x + r[1] * y + p.u[1] * z, p.f[2] * x + r[2] * y + p.u[2] * z);
    drawMesh(M.cockpit, at(-h[0], -h[1], -h[2]), T.panel);
    // stick and throttle move with the hands
    const b = 0.32 * p.sp, c = 0.32 * p.sr, su = unit([p.u[0] - p.f[0] * b + r[0] * c, p.u[1] - p.f[1] * b + r[1] * c, p.u[2] - p.f[2] * b + r[2] * c]), sr = unit(cross(p.f, su)), sf = cross(su, sr), o = at(0.36 - h[0] - 0.1 * b, -h[1] + 0.1 * c, -0.52 - h[2]);
    drawMesh(M.stick, bodyMatrix(sf, sr, su, o[12], o[13], o[14])); drawMesh(M.lever, at(0.10 + 0.22 * p.lever - h[0], -0.36 - h[1], -0.54 - h[2]));
    // the controls on the panel stand as the hand left them
    for (const s of SWITCHES) {
      const a = ((sc.levers && sc.levers[s.k]) || 0) + (s.kind === 'button' ? 0 : 0.3), ca = Math.cos(a), sa = Math.sin(a), f1 = [p.f[0] * ca - p.u[0] * sa, p.f[1] * ca - p.u[1] * sa, p.f[2] * ca - p.u[2] * sa], u1 = [p.u[0] * ca + p.f[0] * sa, p.u[1] * ca + p.f[1] * sa, p.u[2] * ca + p.f[2] * sa], o = at(s.x - h[0], s.y - h[1], s.z - h[2]);
      drawMesh(M['sw_' + s.k], bodyMatrix(f1, r, u1, o[12], o[13], o[14]));
    }
    // the glass itself: a breath of green
    const q = (x, y, z) => [p.f[0] * x + r[0] * y + p.u[0] * z, p.f[1] * x + r[1] * y + p.u[1] * z, p.f[2] * x + r[2] * y + p.u[2] * z], a = [[0.56 - h[0], -0.142 - h[1], -0.175 - h[2]], [0.56 - h[0], 0.142 - h[1], -0.175 - h[2]], [0.50 - h[0], 0.142 - h[1], 0.088 - h[2]], [0.50 - h[0], -0.142 - h[1], 0.088 - h[2]]].map(k => q(...k)), arr = [];
    for (const i of [0, 1, 2, 0, 2, 3]) arr.push(...a[i], 0, 0, 0, 0.012, 0.045, 0.03, 0.05);
    gl.useProgram(P.spr.p); gl.uniformMatrix4fv(P.spr.u.uVP, false, perspective(cam, 0.03, 20)); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); enable(3);
    gl.bindBuffer(gl.ARRAY_BUFFER, M.dyn); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.DYNAMIC_DRAW);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 40, 0); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 40, 12); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 40, 24); gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.disable(gl.BLEND); gl.depthMask(true);
  }
  return { init, size, finish, repaint, panel, render, sprite, streak, shadow, SCREENS, SWITCHES, panelX, get lost() { return !gl || gl.isContextLost(); } };
})();
