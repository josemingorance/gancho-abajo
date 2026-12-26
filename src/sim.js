// ---------------------------------------------------------------------------
// Simulation. Pure: no DOM, plain-JSON state, deterministic for a given seed
// and input sequence. step(state, input, dt) takes
//   pitch, roll, yaw    stick and pedals, -1 to 1 (pitch +1 = stick back, yaw +1 = right pedal)
//   thr                 throttle movement, -1 to 1; or lever: 0 to 1 to set the lever outright
//   fire, brake         held: trigger; speed brake in the air, wheel brakes on deck
//   gear, flaps, hook, assist, salute, weapon, tow, dump   true on the tick they are pressed (tow: in the school, fly the approach again)
//   trim                -1, 0 or 1 while a trim switch is held
// World: x east, y north, z up, metres, seconds, kilograms, newtons. Headings
// are compass angles in radians: 0 north, growing clockwise. Attitude is held
// as two world vectors, nose (f) and canopy (u), so there is no gimbal lock.
//
// The aircraft is a rigid body with six degrees of freedom, flown at 240 Hz.
// Its size, weight, inertia and landing-configuration aerodynamics follow
// published figures for a twin-engined carrier fighter of the F/A-18 class;
// the rest of the envelope is shaped to match its published performance.
// ---------------------------------------------------------------------------
const Sim = (() => {
  'use strict';

  const G = 9.80665, DEG = Math.PI / 180, KT = 0.514444, FT = 0.3048, NM = 1852;
  const clamp = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;
  const wrap = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a <= -Math.PI) a += 2 * Math.PI; return a; };
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit = a => { const n = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / n, a[1] / n, a[2] / n]; };
  const hdist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const dist3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  const bearing = (a, b) => Math.atan2(b.x - a.x, b.y - a.y);
  const toward = (v, goal, step) => v + clamp(goal - v, -step, step);
  // Straight lines between the points of a table, flat beyond its ends.
  function lut(X, Y, x) {
    const n = X.length - 1;
    if (x <= X[0]) return Y[0];
    if (x >= X[n]) return Y[n];
    let i = 1;
    while (x > X[i]) i++;
    return Y[i - 1] + (Y[i] - Y[i - 1]) * (x - X[i - 1]) / (X[i] - X[i - 1]);
  }

  // ----- the airframe -----
  // Points are [forward, right, up] from the centre of gravity, in metres.
  const AF = {
    S: 37.16, b: 11.41, c: 3.51, empty: 11300, refMass: 15119, Ix: 31184, Iy: 205126, Iz: 230415,
    eye: [5.3, 0, 1.25], hook: [-6.6, 0, -2.75],
    wheels: [[5, 0, -2.05], [-0.5, -1.55, -2.2], [-0.5, 1.55, -2.2]],      // nose, left main, right main, struts extended
    body: [[9.3, 0, -0.35], [2, 0, -0.95], [-7.2, 0, -0.35], [-1.2, -5.7, 0.05], [-1.2, 5.7, 0.05]]   // nose, belly, tail, wing tips
  };
  const REST = 1.92;                                   // height of the centre of gravity over the deck, standing on its wheels
  const ONSPEED = 8.1;                                 // approach angle of attack, degrees
  const MIL = 0.8;                                     // lever position of full dry power; afterburner lies beyond it
  const T_AB = 148000, DRY = 0.62;                     // installed static thrust of both engines with afterburner, and the dry share of it
  const SFC_DRY = 2.294e-5, SFC_AB = 4.93e-5;          // kg per newton-second
  const MODE_FLAP = [0, 0.6, 1];                       // flap switch: AUTO, HALF, FULL
  const GEAR_KT = 250;                                 // placard speed for gear and flaps

  // Lift, clean, against angle of attack in degrees; what full flaps add; and lift-dependent drag, clean.
  const A_CL = [-90, -30, -20, -10, -5, 0, 5, 10, 15, 20, 25, 30, 35, 40, 50, 60, 90];
  const CL_CLEAN = [0, -1.0, -0.95, -0.66, -0.33, 0.04, 0.42, 0.80, 1.15, 1.45, 1.66, 1.78, 1.80, 1.74, 1.45, 1.10, 0];
  const CL_FLAPS = [0, 0.30, 0.42, 0.60, 0.66, 0.66, 0.66, 0.65, 0.60, 0.54, 0.48, 0.44, 0.42, 0.36, 0.20, 0.10, 0];
  const CD_LIFT = [2.0, 0.70, 0.38, 0.085, 0.022, 0, 0.020, 0.080, 0.19, 0.37, 0.60, 0.86, 1.10, 1.30, 1.60, 1.80, 2.0];
  const M_X = [0, 0.6, 0.8, 0.9, 0.95, 1.0, 1.05, 1.2, 1.6, 2.0];
  const M_CL = [1, 1.04, 1.10, 1.15, 1.15, 1.12, 1.08, 1.0, 0.80, 0.65];
  const M_CD = [0.0205, 0.0205, 0.0210, 0.0240, 0.0300, 0.0400, 0.0450, 0.0450, 0.0400, 0.0370];
  const M_K = [1, 1.02, 1.25, 1.55, 1.70, 1.85, 1.95, 2.0, 2.0, 2.0];     // drag due to lift grows as the air over the wing goes supersonic
  const K_FLAP = 0.11;                                 // induced drag factor for the extra lift of the flaps

  // ----- the ship. Deck coordinates: s metres forward of the stern, w metres to starboard of the keel line -----
  const DECK = {
    len: 320, z: 20,
    poly: [[0, -19], [20, -23], [96, -37], [195, -51], [232, -55.5], [238, -22], [300, -20], [320, -14], [320, 14], [300, 21], [240, 30], [215, 36], [165, 38.5], [100, 38.5], [60, 36], [30, 27], [0, 19]]
  };
  const ANGLE = 9 * DEG;                               // the landing area points this far to port of the keel
  const LAND = { s0: 0, w0: 1.5, len: 238, half: 15 }; // where its centre line crosses the stern
  const ISLAND = { s0: 104, s1: 150, w0: 27.5, w1: 37, top: 46 };
  const WIRES = [52, 64, 76, 88];                      // metres along the landing area from the ramp: 40 ft apart
  const AIM = 70;                                      // where the hook should come down, between the second and third wires
  const SLOPE = 3.5 * DEG;                             // glide path of the landing light
  const CAT = { s: 214, w: 9, end: 308 };              // catapult one: shuttle at rest, track, end of the 94 m stroke
  const LENS = { l: 140, c: -26, h: 1.65 };            // the landing light on the port edge
  const PARKED = [[58, 25.5, -0.9], [73, 28, -0.9], [88, 29, -0.9], [176, 29, -1.1], [192, 28, -1.1], [262, -13, 0.5], [278, -12, 0.5]];
  const SALUTE = 1.6;                                  // seconds from the pilot's salute to the shot
  const SHIP_V = 11.8, WIND = 3.1;                     // the ship makes 23 kt into 6 kt of wind
  const SINK_MAX = 7.6;                                // the gear is built for about 25 ft/s
  const RUNOUT = 96;                                   // metres from picking up a wire to stopping

  // ----- the opposition -----
  const FLAK_RANGE = 4200, FLAK_BURST = 30, SHELL_V = 820;
  const OFFSETS = [[13500, 17500], [-17000, 14500], [19500, 6500], [-9500, 20500]];   // where each rival shows up, east and north of us
  const NAMES = ['Ferrosa', 'Brumal', 'Cierzo', 'Tolvanera', 'Galerna', 'Escarcha'];
  const WEAPONS = ['gun', 'rocket', 'bomb'];
  const NO_INPUT = { pitch: 0, roll: 0, yaw: 0, thr: 0, trim: 0, fire: false, brake: false, gear: false, flaps: false, hook: false, assist: false, salute: false, weapon: false, tow: false, dump: false };

  // ----- attitude: the plane moves and the camera looks with the same vectors -----
  // Forward, right and up unit vectors for a compass heading, a pitch (nose up positive) and a roll (right wing down positive).
  function basis(h, p, r) {
    const sh = Math.sin(h), ch = Math.cos(h), sp = Math.sin(p), cp = Math.cos(p), sr = Math.sin(r), cr = Math.cos(r);
    const f = [sh * cp, ch * cp, sp];
    const r0 = [ch, -sh, 0], u0 = [-sh * sp, -ch * sp, cp];
    return {
      f,
      r: [r0[0] * cr - u0[0] * sr, r0[1] * cr - u0[1] * sr, -u0[2] * sr],
      u: [u0[0] * cr + r0[0] * sr, u0[1] * cr + r0[1] * sr, u0[2] * cr]
    };
  }
  function euler(f, u) {
    const r = cross(f, u);
    return { hdg: Math.atan2(f[0], f[1]), pitch: Math.asin(clamp(f[2], -1, 1)), roll: Math.atan2(-r[2], u[2]) };
  }
  // World position of a body point [forward, right, up].
  function bodyPoint(p, q) {
    const r = cross(p.f, p.u);
    return { x: p.x + p.f[0] * q[0] + r[0] * q[1] + p.u[0] * q[2], y: p.y + p.f[1] * q[0] + r[1] * q[1] + p.u[1] * q[2], z: p.z + p.f[2] * q[0] + r[2] * q[1] + p.u[2] * q[2] };
  }
  // A camera from a position and three axes. F is the focal length in pixels, (cx, cy) the centre of the picture.
  function camera(at, axes, F, cx, cy) { return { x: at.x, y: at.y, z: at.z, f: axes.f, r: axes.r, u: axes.u, F, cx, cy, near: 0.5 }; }
  // Camera-space coordinates of a world point: [right, up, depth].
  function toCam(cam, P) {
    const dx = P[0] - cam.x, dy = P[1] - cam.y, dz = P[2] - cam.z;
    return [dx * cam.r[0] + dy * cam.r[1] + dz * cam.r[2], dx * cam.u[0] + dy * cam.u[1] + dz * cam.u[2], dx * cam.f[0] + dy * cam.f[1] + dz * cam.f[2]];
  }
  // Screen position of a world point, or null when it is behind the eye.
  function project(cam, P) {
    const c = toCam(cam, P);
    if (c[2] < cam.near) return null;
    return { x: cam.cx + cam.F * c[0] / c[2], y: cam.cy - cam.F * c[1] / c[2], z: c[2] };
  }

  // Keys are all-or-nothing and a stick is not: a held key pushes the stick over smoothly and it springs back on release,
  // so a short tap is a small correction. The page and the tests both feed keys through this.
  function stick(cur, want, dt) {
    const rate = want === 0 ? 5 : cur * want < 0 ? 7 : 2;
    return cur + clamp(want - cur, -rate * dt, rate * dt);
  }

  // The phone as a stick. From the orientation angles a browser reports (beta and gamma, in degrees) and the way the
  // screen is turned (0, 90, 180 or 270), how far the picture's right edge dips (lateral) and how far the screen leans
  // back from upright (fore), in radians. It goes through the "up" direction rather than the angles themselves,
  // because gamma jumps from -90 to 90 right where a phone held sideways sits.
  function tilt(beta, gamma, screenAngle) {
    const b = beta * Math.PI / 180, g = gamma * Math.PI / 180;
    const up = [-Math.cos(b) * Math.sin(g), Math.sin(b), Math.cos(b) * Math.cos(g)];     // world up, in the device's own axes
    const a = ((Math.round((+screenAngle || 0) / 90) * 90) % 360 + 360) % 360;
    const right = a === 90 ? -up[1] : a === 270 ? up[1] : a === 180 ? -up[0] : up[0];     // up, measured along the picture's right
    return { lateral: Math.asin(clamp(-right, -1, 1)), fore: Math.asin(clamp(up[2], -1, 1)) };
  }

  function params(up, mode) {
    const u = up || {};
    return {
      thrust: 1 + 0.05 * (u.motor | 0),
      rockets: 8 + 4 * (u.cohetes | 0), bombs: 4, rounds: 578,
      hp: 3 + (u.blindaje | 0),
      fuel: 3600 * (1 + 0.2 * (u.deposito | 0)),
      sinkMax: SINK_MAX + 0.7 * (u.gancho | 0),        // stronger gear
      reach: 0.1 + 0.03 * (u.gancho | 0),              // how high over the deck a wire can still be picked up
      aa: mode === 'play' ? (u.aa | 0) : 0
    };
  }

  function rnd(st) {
    let t = (st.seed = (st.seed + 0x6D2B79F5) | 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  // ----- air -----
  function atmosphere(z) {                             // the standard atmosphere
    const h = clamp(z, 0, 20000), T = Math.max(216.65, 288.15 - 0.0065 * h), theta = T / 288.15;
    const delta = h < 11000 ? Math.pow(theta, 5.25588) : 0.22336 * Math.exp(-(h - 11000) / 6341.6);
    return { theta, delta, rho: 1.225 * delta / theta, a: 340.294 * Math.sqrt(theta) };
  }
  // Calibrated airspeed, what the pilot reads, from Mach number and pressure ratio.
  function calibrated(M, delta) {
    const qc = delta * (Math.pow(1 + 0.2 * M * M, 3.5) - 1);
    return 340.294 * Math.sqrt(5 * (Math.pow(qc + 1, 2 / 7) - 1));
  }
  const CLt = (a, M, flap) => lut(A_CL, CL_CLEAN, a) * lut(M_X, M_CL, M) + flap * lut(A_CL, CL_FLAPS, a);
  // Lift and drag coefficients. a in degrees; flap, gear and brake from 0 to 1; extra is the drag of what hangs under the wings.
  function aero(a, M, flap, gear, brake, extra) {
    const clean = lut(A_CL, CL_CLEAN, a) * lut(M_X, M_CL, M), CL = clean + flap * lut(A_CL, CL_FLAPS, a);
    const CD = lut(M_X, M_CD, M) + lut(A_CL, CD_LIFT, a) * (Math.abs(a) < 30 ? lut(M_X, M_K, M) : 1) + K_FLAP * Math.max(0, CL * CL - clean * clean) + 0.045 * flap + 0.025 * gear + 0.045 * brake + extra;
    return { CL, CD };
  }
  // The angle of attack that gives a lift coefficient, inside the range where more angle means more lift.
  function alphaFor(CL, M, flap, lo, hi) {
    if (CL <= CLt(lo, M, flap)) return lo;
    if (CL >= CLt(hi, M, flap)) return hi;
    for (let i = 0; i < 14; i++) { const m = (lo + hi) / 2; if (CLt(m, M, flap) < CL) lo = m; else hi = m; }
    return (lo + hi) / 2;
  }
  // Installed thrust of both engines, dry and with full afterburner, for a low-bypass turbofan.
  function thrustAt(M, atm) {
    const k = 1 + 0.2 * M * M, th = atm.theta * k, d = atm.delta * Math.pow(k, 3.5), over = Math.max(0, th - 1.04) / th;
    return { dry: DRY * T_AB * d * Math.max(0.1, 1 - 3.8 * over), ab: T_AB * d * Math.max(0.1, 1 - 3.5 * over) };
  }
  const massOf = p => AF.empty + p.fuel + p.rockets * 60 + p.bombs * 230 + p.rounds * 0.25;
  const storeDrag = p => 0.0030 + 0.00035 * p.rockets + 0.0007 * p.bombs;
  // Airspeed at which the plane flies level at approach angle of attack, for its present weight and flaps.
  function onSpeed(p, rho) {
    const m = massOf(p), CL = CLt(ONSPEED, 0.2, 1);
    return Math.sqrt(2 * (m * G - 3500) / ((rho || 1.225) * AF.S * CL));
  }

  // ----- ships: both steam a straight course on an open sea -----
  function ship(x, y, hdg, hp, name) { return { x, y, hdg, v: SHIP_V, hp, hpMax: hp, name, sunk: false, sinkT: 0 }; }
  function sail(c, dt) { c.x += Math.sin(c.hdg) * c.v * dt; c.y += Math.cos(c.hdg) * c.v * dt; }
  function shipFrame(c, p) {
    const dx = p.x - c.x, dy = p.y - c.y, sh = Math.sin(c.hdg), ch = Math.cos(c.hdg);
    return { s: dx * sh + dy * ch + DECK.len / 2, w: dx * ch - dy * sh };
  }
  function shipPoint(c, s, w) {
    const sh = Math.sin(c.hdg), ch = Math.cos(c.hdg), a = s - DECK.len / 2;
    return { x: c.x + sh * a + ch * w, y: c.y + ch * a - sh * w };
  }
  // The landing area has its own axes: l metres along its centre line from the ramp, c metres to the right of it.
  const cosA = Math.cos(ANGLE), sinA = Math.sin(ANGLE);
  const toLand = q => ({ l: (q.s - LAND.s0) * cosA - (q.w - LAND.w0) * sinA, c: (q.s - LAND.s0) * sinA + (q.w - LAND.w0) * cosA });
  const fromLand = (l, c) => ({ s: LAND.s0 + l * cosA + c * sinA, w: LAND.w0 - l * sinA + c * cosA });
  const landFrame = (c, p) => toLand(shipFrame(c, p));
  function landPoint(c, l, cc) { const q = fromLand(l, cc); return shipPoint(c, q.s, q.w); }
  function onDeck(s, w) {
    if (s < 0 || s > DECK.len) return false;
    let inside = false;
    const P = DECK.poly;
    for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > w) !== (P[j][1] > w) && s < (P[j][0] - P[i][0]) * (w - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) inside = !inside;
    return inside;
  }
  // The deck pitches, rolls and heaves with the swell. sea is 0 for a flat calm, 1 for a day the pilots complain about.
  function swell(st) {
    const k = st.sea, t = st.t, a = st.phase;
    return {
      heave: k * (0.75 * Math.sin(0.55 * t + a) + 0.4 * Math.sin(0.37 * t + 2 * a)),
      pitch: k * (0.0065 * Math.sin(0.62 * t + 3 * a) + 0.003 * Math.sin(0.41 * t + a)),
      roll: k * 0.012 * Math.sin(0.34 * t + 2.5 * a),
      dHeave: k * (0.4125 * Math.cos(0.55 * t + a) + 0.148 * Math.cos(0.37 * t + 2 * a)),
      dPitch: k * (0.00403 * Math.cos(0.62 * t + 3 * a) + 0.00123 * Math.cos(0.41 * t + a)),
      dRoll: k * 0.00408 * Math.cos(0.34 * t + 2.5 * a)
    };
  }
  const deckHeight = (sw, s, w) => DECK.z + sw.heave + (s - DECK.len / 2) * sw.pitch - w * sw.roll;
  const deckRise = (sw, s, w) => sw.dHeave + (s - DECK.len / 2) * sw.dPitch - w * sw.dRoll;

  // Wind at the plane: a steady breeze from ahead of the ship, gusts, and the wake the ship leaves in the air behind the ramp.
  const WAKE_D = [-60, 0, 40, 120, 220, 400, 650, 1000];
  const WAKE_W = [0, 0.012, -0.020, -0.062, -0.050, -0.015, 0.010, 0];
  const WAKE_U = [0, -0.030, -0.060, -0.075, -0.050, -0.020, 0, 0];
  function windAt(st, p) {
    const own = st.own, sh = Math.sin(own.hdg), ch = Math.cos(own.hdg), g = st.gust;
    let along = -WIND + g[0], side = g[1], up = g[2];
    const q = landFrame(own, p), d = -q.l;
    if (d > -60 && d < 1000 && Math.abs(q.c) < 120) {
      const over = p.z - REST - DECK.z - Math.max(0, d) * 0.061, near = Math.exp(-(q.c * q.c) / 1600 - (over * over) / 900) * (SHIP_V + WIND);
      up += near * lut(WAKE_D, WAKE_W, d);
      along -= near * lut(WAKE_D, WAKE_U, d);          // less headwind in the lee of the ship
    }
    return [along * sh + side * ch, along * ch - side * sh, up];
  }

  // Where the plane is against the glide path and the landing area. ball is the pilot's eye above the light's 3.5 degree
  // beam, in degrees; line is how far to the right of the centre line, in degrees seen from the far end of the landing area.
  function approach(st) {
    const p = st.plane, own = st.own, sw = swell(st), eye = bodyPoint(p, AF.eye), e = landFrame(own, eye), q = landFrame(own, p);
    const hk = bodyPoint(p, AF.hook), h = landFrame(own, hk), at = fromLand(LENS.l, LENS.c);
    const run = LENS.l - e.l, zl = deckHeight(sw, at.s, at.w) + LENS.h;
    return {
      l: q.l, c: q.c, d: -h.l, hookL: h.l, hookC: h.c, hookH: hk.z - DECK.z,
      ball: run > 5 ? Math.atan2(eye.z - zl, run) / DEG - 3.5 : 0,
      line: Math.atan2(q.c, Math.max(60, 230 - q.l)) / DEG,
      off: wrap(Math.atan2(p.vx - Math.sin(own.hdg) * own.v, p.vy - Math.cos(own.hdg) * own.v) - (own.hdg - ANGLE))
    };
  }

  // ----- state -----
  function blankPlane(P) {
    return {
      state: 'cat', t: 0, ready: false,
      x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, f: [0, 1, 0], u: [0, 0, 1], wp: 0, wq: 0, wr: 0,
      de: 0, da: 0, dr: 0, lever: 0, n: 0, ab: 0, sp: 0, sr: 0, sy: 0,
      gear: true, gearPos: 1, flap: 1, flapWay: -1, flapPos: MODE_FLAP[1], hook: false, hookPos: 0, brakePos: 0, trim: ONSPEED, assist: 0,
      hold: null, speedHold: 0, dump: false, trigger: false, go: 0,
      fuel: P.fuel, rockets: P.rockets, bombs: P.bombs, rounds: P.rounds, hp: P.hp, weapon: 1, gunT: 0, relT: 0,
      over: [false, false, false], wow: false, wire: 0, wireV: 0, wireX: 0, hookL: -1e9, ds: 0, dw: 0, dv: 0, contactT: 0,
      strain: 0, out: 0, low: false, fast: false,
      // read-outs, refreshed every step
      hdg: 0, pitch: 0, roll: 0, v: 0, kcas: 0, mach: 0, alpha: 0, beta: 0, nz: 1, gs: 0, vs: 0, stall: false, buffet: 0, thrust: 0, flow: 0, mass: 0
    };
  }
  const setAttitude = (p, h, pit, rol) => { const b = basis(h, pit, rol); p.f = b.f; p.u = b.u; };

  // A plane hooked to catapult one, armed and fuelled, gear down and flaps at half. The crew is done with it at once, or in a few seconds.
  function onCatapult(st, P, wait) {
    const p = blankPlane(P);
    p.t = wait || 0; p.ready = !wait; p.ds = CAT.s; p.dw = CAT.w; p.trim = 11; p.assist = 0;
    if (st.plane) { p.weapon = st.plane.weapon; }
    st.plane = p;
    ride(st);
    refresh(st, p, 0);
    return p;
  }
  // A plane that is fixed to the deck goes where the deck goes.
  function ride(st) {
    const p = st.plane, own = st.own, sw = swell(st), q = shipPoint(own, p.ds, p.dw);
    p.x = q.x; p.y = q.y; p.z = deckHeight(sw, p.ds, p.dw) + REST;
    p.vx = Math.sin(own.hdg) * (own.v + p.dv); p.vy = Math.cos(own.hdg) * (own.v + p.dv); p.vz = deckRise(sw, p.ds, p.dw);
    setAttitude(p, own.hdg, sw.pitch, sw.roll);
    p.wp = p.wq = p.wr = 0;
  }

  // Put the plane in the air behind the ship in steady flight: l metres along the landing area from the ramp (negative is astern),
  // c metres right of the centre line, h metres from the glide path (or z metres over the sea). Used by the school, the title
  // screen and the tests, so that every start is a real flight state and not just a position.
  function place(st, o) {
    const P = params(st.up, st.mode), own = st.own, p = blankPlane(P), landing = o.landing !== false;
    if (st.plane) p.weapon = st.plane.weapon;
    p.state = 'fly'; p.fuel = o.fuel || 2000;
    if (landing) { p.rockets = 0; p.bombs = 0; }
    p.gear = landing; p.gearPos = landing ? 1 : 0; p.flap = landing ? 2 : 0; p.flapPos = landing ? 1 : 0; p.hook = landing; p.hookPos = landing ? 1 : 0;
    p.assist = o.assist | 0;
    st.plane = p;
    const V = o.v || onSpeed(p), wind = windAt(Object.assign({}, st, { gust: [0, 0, 0] }), { x: own.x + 1e5, y: own.y, z: 1000 });
    const dir = (o.hdg === undefined ? own.hdg - ANGLE : o.hdg) + (o.err || 0), gam = o.gamma === undefined ? SLOPE : -o.gamma;
    // closing speed along the wanted track, over the moving ship or over the sea, that makes the airspeed come out at V
    const rel = o.hdg === undefined, bx = (rel ? Math.sin(own.hdg) * own.v : 0) - wind[0], by = (rel ? Math.cos(own.hdg) * own.v : 0) - wind[1];
    const tx = Math.sin(dir), ty = Math.cos(dir), tg = Math.tan(gam), A = 1 + tg * tg, B = tx * bx + ty * by, C = bx * bx + by * by - V * V;
    const run = (-B + Math.sqrt(B * B - A * C)) / A, vz = -run * tg;
    const ax = tx * run + bx, ay = ty * run + by;
    p.vx = ax + wind[0]; p.vy = ay + wind[1]; p.vz = vz;
    const at = landPoint(own, o.l || 0, o.c || 0), atm = atmosphere(o.z || 100), M = V / atm.a, m = massOf(p), qS = 0.5 * atm.rho * V * V * AF.S;
    let alpha = landing ? ONSPEED : alphaFor(m * G / qS, M, p.flapPos, -5, 20);
    const co = aero(alpha, M, p.flapPos, p.gearPos, 0, storeDrag(p)), climb = Math.asin(clamp(vz / V, -1, 1));
    const need = qS * co.CD + m * G * Math.sin(climb), T = thrustAt(M, atm);
    p.n = clamp((need / (T.dry * P.thrust) - 0.05) / 0.95, 0, 1); p.lever = p.n * MIL;
    setAttitude(p, Math.atan2(ax, ay), climb + alpha * DEG, 0);
    p.x = at.x; p.y = at.y;
    const de = -(cm0(p.flapPos) + CMA * alpha * DEG) / CMD;
    p.de = de;
    if (o.z !== undefined) p.z = o.z;
    else {
      // set the eye on the glide path, then move by h
      p.z = 100;
      const eye = bodyPoint(p, AF.eye), e = landFrame(own, eye), zl = DECK.z + LENS.h + (LENS.l - e.l) * Math.tan(SLOPE);
      p.z += zl - eye.z + (o.h || 0);
    }
    st.lso = freshLso();
    refresh(st, p, 0);
    return p;
  }

  function freshLso() { return { on: false, ball: false, wave: false, said: 0, log: [], last: '' }; }

  // mode: 'play' a mission with a rival, 'free' the same sea without one, 'school' landings only, 'demo' the title screen.
  function newState(up, mode, seed, opt) {
    const o = opt || {}, m = ['play', 'free', 'school', 'demo'].includes(mode) ? mode : 'play';
    const st = {
      mode: m, t: 0, seed: (seed >>> 0) || 1,
      up: Object.assign({ motor: 0, cohetes: 0, blindaje: 0, deposito: 0, gancho: 0, aa: 0 }, up),
      own: null, enemy: null, wave: 0, lull: m === 'play' ? 4 : 1e9,
      sea: 0.3, phase: 0, gust: [0, 0, 0], assist: o.assist | 0, start: o.start || 'final',
      plane: null, foes: [], shells: [], shots: [],
      flakT: 1, launchT: 20, aaT: 1,
      strikes: 0, maxStrikes: 3, sunk: 0, kills: 0, traps: 0, perfect: 0, bolters: 0, passes: 0,
      earned: 0, streak: 0, over: false, overWhy: null,
      lso: freshLso(), again: 0, ap: { phase: 'start', t: 0, i: 0 }, events: []
    };
    st.phase = rnd(st) * 6.283;
    st.own = ship(0, 0, o.hdg === undefined ? rnd(st) * 2 * Math.PI - Math.PI : o.hdg, 6, 'Valdehierro');
    if (o.sea !== undefined) st.sea = o.sea;
    if (m === 'school') schoolStart(st); else if (m === 'demo') { place(st, { l: -1250, c: 0, assist: 2 }); st.ap.phase = 'final'; }
    else onCatapult(st, params(st.up, m), 0);
    return st;
  }
  // The school puts you astern on final, a little off so there is something to correct, or abeam the ship on the downwind leg.
  function schoolStart(st) {
    const a = () => rnd(st) * 2 - 1;
    if (st.start === 'pattern') place(st, { l: 250, c: -2200, z: 183, hdg: st.own.hdg + Math.PI, gamma: 0, assist: st.assist });
    else place(st, { l: -2300, c: a() * 22, h: a() * 7, assist: st.assist });
    st.again = 0; st.passes++;
    st.ap = { phase: st.start === 'pattern' ? 'home' : 'final', t: 0, i: 0 };
  }

  const waveOf = st => ({
    flakEvery: Math.max(0.8, 2.1 - 0.15 * st.wave),
    flakErr: Math.max(50, 125 - 9 * st.wave),
    launchEvery: Math.max(130, 300 - 20 * st.wave),
    maxFoes: Math.min(3, 1 + Math.floor(st.wave / 2))
  });
  function nextWave(st) {
    st.wave++;
    const o = OFFSETS[(st.wave - 1) % OFFSETS.length];
    st.enemy = ship(st.own.x + o[0], st.own.y + o[1], wrap(st.own.hdg + 0.6 * (st.wave % 3 - 1)), 6 + 2 * st.wave, NAMES[(st.wave - 1) % NAMES.length]);
    st.launchT = 100; st.flakT = 1;
    st.sea = Math.min(1.1, 0.25 + 0.15 * st.wave);     // each rival waits in rougher water
    if (st.wave > 1) st.own.hp = Math.min(st.own.hpMax, st.own.hp + 2);
    st.events.push({ type: 'wave', wave: st.wave, name: st.enemy.name });
  }

  // ----- losing the plane -----
  function lose(st, why) {
    const p = st.plane;
    if (p.state === 'dead') return;                     // one airframe can only be lost once
    const counts = st.mode === 'play';
    st.events.push({ type: 'lost', why, x: p.x, y: p.y, z: p.z, strikes: st.strikes + (counts ? 1 : 0) });
    p.state = 'dead'; p.t = 3; p.v = p.gs = 0; p.vx = p.vy = p.vz = 0; p.wire = 0;
    if (!counts) return;
    st.strikes++; st.streak = 0;
    if (st.strikes >= st.maxStrikes) { st.over = true; st.overWhy = 'aviones'; st.events.push({ type: 'over', why: 'aviones' }); }
  }

  // ----- flight control: what the stick asks for, turned into movements of the control surfaces -----
  // Moment coefficients per radian: pitch stiffness and damping, tail power, dihedral, roll damping, aileron, weathercock, yaw damping, rudder.
  const CMA = -0.25, CMQ = -5, CMD = -1.12, CLB = -0.108, CLP = -0.36, CLR = 0.15, CLDA = 0.144, CNB = 0.0716, CNR = -0.35, CNDR = -0.09, CYB = -1.07, CYDR = 0.27;
  const cm0 = flap => -0.17 * flap;
  const DE = [-24 * DEG, 10.5 * DEG], DA = 25 * DEG, DR = 30 * DEG;
  const landingLaw = p => p.flap > 0 && p.kcas < GEAR_KT * KT;
  // With the flaps out the stick sets the angle of attack only while the plane is slow. By 195 kt it asks for g, as it does clean:
  // otherwise a plane that keeps accelerating with its flaps down climbs whatever the stick says. 1 is the slow law, 0 the fast one.
  const slowLaw = p => landingLaw(p) ? clamp((195 * KT - p.kcas) / (30 * KT), 0, 1) : 0;

  // Load factor that keeps the present flight path with the stick let go: it carries the weight in a bank up to 60 degrees.
  function neutralG(gamma, roll) {
    const a = Math.abs(roll), k = clamp((75 * DEG - a) / (15 * DEG), 0, 1);
    return Math.cos(gamma) * (k / Math.max(Math.cos(roll), 0.5) + (1 - k));
  }

  // The engines: the core takes time to spin up, and the afterburner lights only at full dry power. Sets the fuel flow and returns the thrust.
  function engines(p, P, M, atm, qS, h) {
    const wantN = p.fuel > 0 ? Math.min(1, p.lever / MIL) : 0, lag = 1.15 - 0.75 * p.n;
    p.n += clamp((wantN - p.n) / lag, -0.6, 0.55) * h;
    const wantAb = p.lever > MIL + 0.02 && p.n > 0.94 && p.fuel > 0 ? (p.lever - MIL) / (1 - MIL) : 0;
    p.ab = toward(p.ab, wantAb, 1.3 * h);
    const TT = thrustAt(M, atm), sick = P.thrust * (1 - 0.07 * Math.max(0, P.hp - p.hp));     // battle damage costs thrust
    p.flow = p.fuel > 0 ? 0.15 + SFC_DRY * TT.dry * p.n + SFC_AB * (TT.ab - TT.dry * 0.53) * p.ab : 0;
    return p.fuel > 0 ? sick * (TT.dry * (0.05 + 0.95 * p.n) + (TT.ab - TT.dry) * p.ab) - 0.05 * TT.dry * Math.min(1, M * 2) * (1 - p.n) : -0.03 * qS * 0.02;
  }

  // One slice of flight. Everything that pushes on the plane is added up as a force and a moment, then the body is moved.
  function flySlice(st, inp, P, sw, h) {
    const p = st.plane, own = st.own, f = p.f, u = p.u, r = cross(f, u);
    const atm = atmosphere(p.z), W = windAt(st, p), m = massOf(p), size = m / AF.refMass;
    const Ix = AF.Ix * size, Iy = AF.Iy * size, Iz = AF.Iz * size;
    const a = [p.vx - W[0], p.vy - W[1], p.vz - W[2]], V = Math.max(0.5, Math.hypot(a[0], a[1], a[2])), e = [a[0] / V, a[1] / V, a[2] / V];
    const alpha = Math.atan2(-dot(a, u), dot(a, f)), beta = Math.asin(clamp(dot(a, r) / V, -1, 1)), aDeg = alpha / DEG;
    const M = V / atm.a, q = 0.5 * atm.rho * V * V, qS = q * AF.S;
    const flap = p.flapPos, gearD = p.gearPos;

    const thrust = engines(p, P, M, atm, qS, h);

    // --- lift, drag and side force, with a cushion of air close to a surface
    const low = clamp(1 - (p.z - REST - (onDeckNow(own, p) ? DECK.z + sw.heave : 0)) / AF.b, 0, 1), ge = low * low;
    const co = aero(aDeg, M, flap, gearD, p.brakePos, storeDrag(p));
    const CL = co.CL * (1 + 0.06 * ge), CD = co.CD - 0.3 * ge * K_FLAP * co.CL * co.CL;
    const lift = qS * CL, drag = qS * CD, side = qS * (CYB * beta + CYDR * p.dr);
    const up = unit(cross(r, e));
    const F = [
      thrust * f[0] + lift * up[0] - drag * e[0] + side * r[0],
      thrust * f[1] + lift * up[1] - drag * e[1] + side * r[1],
      thrust * f[2] + lift * up[2] - drag * e[2] + side * r[2]
    ];
    const nz = (F[0] * u[0] + F[1] * u[1] + F[2] * u[2]) / (m * G);     // what the g-meter reads in free flight

    // --- control laws
    const ground = Math.hypot(p.vx, p.vy), gamma = Math.atan2(p.vz, Math.max(1, ground));
    const awake = p.out <= 0, sp = awake ? clamp(+inp.pitch || 0, -1, 1) : 0, sr = awake ? clamp(+inp.roll || 0, -1, 1) : 0, sy = awake ? clamp(+inp.yaw || 0, -1, 1) : 0;
    p.sp = sp; p.sr = sr; p.sy = sy;
    const roll = Math.atan2(-r[2], u[2]), landing = landingLaw(p);
    const pull = lift + thrust * Math.sin(alpha);
    const slow = slowLaw(p), byAngle = landing && p.assist < 2 ? slow : 0, soft = landing && slow > 0.5;
    let aCmd = 0, aAngle = 0;                          // wanted angle of attack, degrees
    if (byAngle > 0) {
      // Landing law: the stick moves the angle of attack either side of the trimmed one. Let go and the plane returns to it.
      if (byAngle >= 1) p.hold = null;
      aAngle = clamp(p.trim + sp * (sp > 0 ? 9 : 8), -4, 19);
    }
    if (byAngle < 1) {
      // Up-and-away law, and the path-holding landing mode: the stick asks for g and, let go, the flight path stays put.
      const top = soft ? 1.6 : 7.5, bottom = soft ? 0.4 : -2.5, idle = neutralG(gamma, roll);
      let n = idle + (sp > 0 ? sp * (Math.max(top, idle + 0.3) - idle) : sp * (idle - Math.min(bottom, idle - 0.3)));
      if (Math.abs(sp) > 0.03 || p.wow || byAngle > 0) p.hold = null;      // while the two laws overlap the trimmed angle still lifts the nose: no path is held yet
      else {
        if (p.hold === null) p.hold = soft && glideReady(st) ? 'glide' : gamma;
        if (p.hold === 'glide' && !glideReady(st)) p.hold = gamma;
        const want = p.hold === 'glide' ? glideAngle(st) : p.hold;
        n += clamp(V / G * (soft ? 1.3 : 0.7) * (want - gamma), -0.35, 0.35);
      }
      aCmd = alphaFor((n * m * G - thrust * Math.sin(alpha)) / Math.max(1, qS), M, flap, soft ? -2 : -8, soft ? 14 : 28);
    }
    aCmd += (aAngle - aCmd) * byAngle;
    const settle = soft ? 2.0 : 3.2;
    const qSteady = p.wow ? 0 : pull / (m * V) - G * up[2] / V;
    const qCmd = clamp(qSteady + settle * (aCmd * DEG - alpha), -0.6, 0.7);
    // roll about the flight path, not about the nose, and keep the sideslip where the pedals ask for it
    const easy = clamp(1 - (aDeg - 14) / 26, 0.25, 1), pMax = (landing ? 75 : 200) * DEG * easy;
    const pCmd = sr * Math.pow(Math.abs(sr), 0.35) * pMax * Math.cos(alpha);
    const slipMax = (landing ? 9 : clamp(12 - p.kcas / KT * 0.02, 2, 9)) * DEG, bCmd = -sy * slipMax;
    const slide = (F[0] * r[0] + F[1] * r[1] + F[2] * r[2]) / m - G * r[2];
    const rCmd = p.wow ? 0 : clamp((p.wp * Math.sin(alpha) + slide / V + 1.4 * (beta - bCmd)) / Math.max(0.5, Math.cos(alpha)), -0.7, 0.7);

    // --- moments the air makes by itself, and the surface movements that turn them into the wanted ones
    const V2 = 2 * Math.max(V, 12), pb = p.wp * AF.b / V2, qc = p.wq * AF.c / V2, rb = p.wr * AF.b / V2;
    const deep = Math.max(0, aDeg - 28) * DEG, rock = aDeg > 24 && !p.wow ? 0.005 * Math.min(1, (aDeg - 24) / 8) * Math.sin(2.7 * st.t) : 0;
    const cm = cm0(flap) + CMA * alpha - 0.8 * deep + CMQ * qc;
    const cl = CLB * beta + CLP * pb + CLR * rb + rock;
    const cn = CNB * clamp(1 - (aDeg - 20) / 14, -0.3, 1) * beta + CNR * rb;
    const qSc = Math.max(1, qS * AF.c), qSb = Math.max(1, qS * AF.b);
    const wantE = clamp(((Iy * 5.5 * (qCmd - p.wq) - (Iz - Ix) * p.wp * p.wr) / qSc - cm) / CMD, DE[0], DE[1]);
    const wantA = clamp(((Ix * 5.5 * (pCmd - p.wp) - (Iy - Iz) * p.wq * p.wr) / qSb - cl) / CLDA, -DA, DA);
    const wantR = clamp(((Iz * 3.5 * (rCmd - p.wr) - (Ix - Iy) * p.wp * p.wq) / qSb - cn) / CNDR, -DR, DR);
    const act = Math.min(1, 28 * h);
    p.de += clamp((wantE - p.de) * act, -0.75 * h, 0.75 * h);
    p.da += clamp((wantA - p.da) * act, -1.75 * h, 1.75 * h);
    p.dr += clamp((wantR - p.dr) * act, -1.2 * h, 1.2 * h);
    const T = [qSb * (cl + CLDA * p.da), qSc * (cm + CMD * p.de), qSb * (cn + CNDR * p.dr)];     // about nose, right wing and floor

    // --- wheels, hook, hull, water
    F[2] -= m * G;
    const hit = touch(st, inp, P, sw, F, T, r, m, h);
    if (hit) { lose(st, hit); return; }

    // --- move the body
    p.vx += F[0] / m * h; p.vy += F[1] / m * h; p.vz += F[2] / m * h;
    p.x += p.vx * h; p.y += p.vy * h; p.z += p.vz * h;
    const dp = (T[0] + (Iy - Iz) * p.wq * p.wr) / Ix, dq = (T[1] + (Iz - Ix) * p.wp * p.wr) / Iy, dr = (T[2] + (Ix - Iy) * p.wp * p.wq) / Iz;
    p.wp = clamp(p.wp + dp * h, -6, 6); p.wq = clamp(p.wq + dq * h, -3, 3); p.wr = clamp(p.wr + dr * h, -3, 3);
    // turn the axes about the world-space rotation vector: nose rate p, right-wing rate q, floor rate r
    const w = [p.wp * f[0] + p.wq * r[0] - p.wr * u[0], p.wp * f[1] + p.wq * r[1] - p.wr * u[1], p.wp * f[2] + p.wq * r[2] - p.wr * u[2]];
    const half = [w[0] * h / 2, w[1] * h / 2, w[2] * h / 2];
    const spin = v => { const c1 = cross(half, v), m1 = [v[0] + c1[0], v[1] + c1[1], v[2] + c1[2]], c2 = cross(half, m1); return [v[0] + 2 * c2[0], v[1] + 2 * c2[1], v[2] + 2 * c2[2]]; };
    const nf = unit(spin(f)), nu = spin(u), k = dot(nf, nu);
    p.f = nf; p.u = unit([nu[0] - k * nf[0], nu[1] - k * nf[1], nu[2] - k * nf[2]]);

    p.alpha = alpha; p.beta = beta; p.thrust = thrust; p.v = V; p.mach = M;
    p.nz = p.wow || p.wire ? clamp(1 + (F[2]) / (m * G), -3, 9) : nz;
    p.kcas = calibrated(M, atm.delta);
  }
  function onDeckNow(own, p) { const q = shipFrame(own, p); return p.z > DECK.z - 3 && onDeck(q.s, q.w); }

  // The path-holding landing mode follows the ship's glide path when established astern of it.
  function glideReady(st) {
    const p = st.plane, q = landFrame(st.own, p);
    return q.l < 40 && q.l > -2600 && Math.abs(q.c) < 60 + 0.08 * -q.l && p.vz < -0.8;
  }
  function glideAngle(st) {
    const p = st.plane, own = st.own, dir = own.hdg - ANGLE;
    const run = (p.vx - Math.sin(own.hdg) * own.v) * Math.sin(dir) + (p.vy - Math.cos(own.hdg) * own.v) * Math.cos(dir);
    return Math.atan2(-Math.max(5, run) * Math.tan(SLOPE), Math.max(1, Math.hypot(p.vx, p.vy)));
  }

  // ----- contact with anything solid -----
  // Adds the forces of the wheels and the arresting wire to F and T; returns the reason when the plane is lost instead.
  const SPRING = [130e3, 236e3, 236e3], DAMP = [26e3, 52e3, 52e3];
  function touch(st, inp, P, sw, F, T, r, m, h) {
    const p = st.plane, own = st.own;
    if (p.z > DECK.z + 14 || hdist(p, own) > 260) {
      p.over[0] = p.over[1] = p.over[2] = false; p.wow = false;
      p.hookL = -1e9;
      return p.z < 1.2 && seaHit(p) ? 'agua' : enemyHit(st, p);
    }
    const f = p.f, u = p.u, vsx = Math.sin(own.hdg) * own.v, vsy = Math.cos(own.hdg) * own.v;
    let wow = false;
    const w = [p.wp * f[0] + p.wq * r[0] - p.wr * u[0], p.wp * f[1] + p.wq * r[1] - p.wr * u[1], p.wp * f[2] + p.wq * r[2] - p.wr * u[2]];
    const push = (arm, Q) => { F[0] += Q[0]; F[1] += Q[1]; F[2] += Q[2]; const t = cross(arm, Q); T[0] += dot(t, f); T[1] += dot(t, r); T[2] -= dot(t, u); };

    if (p.gearPos > 0.98) for (let i = 0; i < 3; i++) {
      const g = AF.wheels[i], arm = [f[0] * g[0] + r[0] * g[1] + u[0] * g[2], f[1] * g[0] + r[1] * g[1] + u[1] * g[2], f[2] * g[0] + r[2] * g[1] + u[2] * g[2]];
      const at = { x: p.x + arm[0], y: p.y + arm[1], z: p.z + arm[2] }, q = shipFrame(own, at);
      if (!onDeck(q.s, q.w)) { p.over[i] = false; continue; }
      const deep = deckHeight(sw, q.s, q.w) - at.z, fresh = !p.over[i];
      p.over[i] = true;
      if (deep <= 0) continue;
      if (fresh && deep > 0.3) return q.s < 40 ? 'rampa' : 'casco';
      const wv = cross(w, arm), vx = p.vx + wv[0] - vsx, vy = p.vy + wv[1] - vsy, vz = p.vz + wv[2] - deckRise(sw, q.s, q.w);
      if (i > 0 && !p.wow && p.contactT <= 0 && !wow) {
        st.events.push({ type: 'touch', sink: -vz, l: toLand(q).l, c: toLand(q).c });
        if (-vz > P.sinkMax) return 'dura';
        p.contactT = 1.5;
      }
      wow = true;
      const N = Math.max(0, SPRING[i] * deep * (1 + Math.pow(deep / 0.5, 4)) - DAMP[i] * vz);
      // the wheel rolls along its own heading and resists being dragged sideways
      const flat = Math.hypot(f[0], f[1]) || 1, hx = f[0] / flat, hy = f[1] / flat, speed = Math.hypot(vx, vy);
      const steer = i === 0 ? clamp(p.sy + (inp.steer ? p.sr : 0), -1, 1) * clamp(1.05 - speed * 0.045, 0.06, 1.05) : 0, cs = Math.cos(steer), sn = Math.sin(steer);
      const lx = hx * cs + hy * sn, ly = hy * cs - hx * sn, vl = vx * lx + vy * ly, vt = vx * ly - vy * lx;       // along the wheel, and to its right
      const stop = i > 0 && inp.brake ? 0.42 : 0.013;
      const fl = -N * stop * clamp(vl / 0.4, -1, 1), ft = -N * 0.75 * clamp(vt / Math.max(0.5, 0.12 * Math.abs(vl)), -1, 1);
      push(arm, [fl * lx + ft * ly, fl * ly - ft * lx, N]);
    }

    // the rest of the airframe is not meant to touch anything
    for (let i = 0; i < AF.body.length; i++) {
      const at = bodyPoint(p, AF.body[i]), q = shipFrame(own, at);
      if (at.z < 0) return 'agua';
      if (at.z < ISLAND.top && q.s > ISLAND.s0 - 0.5 && q.s < ISLAND.s1 + 0.5 && q.w > ISLAND.w0 - 0.5 && q.w < ISLAND.w1 + 0.5) return 'isla';
      if (at.z < DECK.z + 5) for (const k of PARKED) if (Math.hypot(q.s - k[0], q.w - k[1]) < 5.2 && at.z > DECK.z - 1) return 'cubierta';
      if (!onDeck(q.s, q.w)) continue;
      const deep = deckHeight(sw, q.s, q.w) - at.z;
      if (deep <= 0) continue;
      if (deep > 0.6) return q.s < 40 && p.vz < 2 ? 'rampa' : 'casco';
      if (i >= 3) return 'alabeado';
      if (p.gearPos < 0.98) return 'panza';
      if (i === 0) return 'dura';
      push([f[0] * AF.body[i][0], f[1] * AF.body[i][0], f[2] * AF.body[i][0]], [0, 0, 300e3 * deep]);      // tail scrape: it holds
    }

    // hook and wires
    const hk = bodyPoint(p, AF.hook), hs = shipFrame(own, hk), hl = toLand(hs);
    if (p.hookPos > 0.95 && !p.wire) {
      const high = hk.z - deckHeight(sw, hs.s, hs.w);
      if (high < P.reach && Math.abs(hl.c) < 17) for (let i = 0; i < WIRES.length; i++) if (p.hookL < WIRES[i] && hl.l >= WIRES[i] && hl.l - p.hookL < 5) {
        p.wire = i + 1; p.wireX = 0;
        p.wireV = Math.hypot(p.vx - vsx, p.vy - vsy);
        st.events.push({ type: 'wire', wire: i + 1, c: hl.c, speed: p.wireV });
        break;
      }
    }
    p.hookL = hl.l;
    if (p.wire) {
      // The brake below deck pays the wire out so that the plane stops in the same distance whatever it weighs.
      const vx = p.vx - vsx, vy = p.vy - vsy, v = Math.hypot(vx, vy);
      if (v > 0.4) {
        const dx = vx / v, dy = vy / v, along = F[0] * dx + F[1] * dy, left = Math.max(1, RUNOUT - p.wireX);
        const want = m * Math.min(45, v * v / (2 * left)) * clamp(0.35 + p.wireX / 12, 0, 1);
        F[0] -= (along + want) * dx; F[1] -= (along + want) * dy;
        T[1] -= 0.45 * want;                             // the pull is under the tail: the nose comes down
        p.wireX += v * h;
      } else {
        F[0] = -m * vx * 8; F[1] = -m * vy * 8;          // held by the wire until the hook comes up
      }
    }
    if (wow && !p.wow) p.contactT = Math.max(p.contactT, 0.5);
    p.wow = wow;
    p.contactT -= h;
    return p.z < 1.2 && seaHit(p) ? 'agua' : null;
  }
  function seaHit(p) {
    for (const g of p.gearPos > 0.5 ? AF.wheels : AF.body) if (bodyPoint(p, g).z < 0) return true;
    return p.z < 0.6;
  }
  function enemyHit(st, p) {
    const e = st.enemy;
    if (!e || e.sunk || p.z > ISLAND.top + 6 || hdist(p, e) > 220) return null;
    const q = shipFrame(e, p);
    if (q.s < -6 || q.s > DECK.len + 6) return null;
    if (q.s > ISLAND.s0 - 5 && q.s < ISLAND.s1 + 5 && q.w > ISLAND.w0 - 5 && q.w < ISLAND.w1 + 5) return 'enemigo';
    return p.z < DECK.z + 2 && onDeck(q.s, q.w) ? 'enemigo' : null;
  }

  // Numbers for the instruments, worked out from the true state once per step.
  function refresh(st, p, dt) {
    const a = euler(p.f, p.u);
    p.hdg = a.hdg; p.pitch = a.pitch; p.roll = a.roll;
    p.gs = Math.hypot(p.vx, p.vy); p.vs = p.vz; p.mass = massOf(p);
    if (!dt || p.state !== 'fly') {
      const W = windAt(st, p), v = [p.vx - W[0], p.vy - W[1], p.vz - W[2]], atm = atmosphere(p.z);
      p.v = Math.hypot(v[0], v[1], v[2]); p.mach = p.v / atm.a; p.kcas = calibrated(p.mach, atm.delta);
      p.alpha = p.v > 5 ? Math.atan2(-dot(v, p.u), dot(v, p.f)) : 0; p.beta = 0;
      if (p.state !== 'fly') p.nz = 1;
    }
    const deg = p.alpha / DEG, start = landingLaw(p) ? 13 : 15;
    p.buffet = p.state === 'fly' && !p.wow ? clamp((deg - start) / 9, 0, 1) : 0;
    p.stall = p.state === 'fly' && !p.wow && deg > (landingLaw(p) ? 14 : 24);
  }

  // ----- switches and levers, once per step -----
  function switches(st, inp, P, dt) {
    const p = st.plane, flying = p.state === 'fly', ev = st.events, limit = p.kcas / KT;
    // throttle: a lever that stays where it is put. Moving it by hand switches the automatic throttle off.
    if (typeof inp.lever === 'number') { if (Math.abs(inp.lever - p.lever) > 0.002) { p.lever = clamp(inp.lever, 0, 1); if (inp.hand) autoOff(st); } }
    else if (inp.thr) { p.lever = clamp(p.lever + inp.thr * 0.42 * dt, 0, 1); autoOff(st); }
    if (inp.gear && !p.wow && flying) { p.gear = !p.gear; ev.push({ type: 'gear', down: p.gear }); }
    // the flap lever goes up and down one notch at a time: up after a launch or a wave-off, down for a landing
    if (inp.flaps) { p.flapWay = p.flap === 0 ? 1 : p.flap === 2 ? -1 : p.flapWay; p.flap += p.flapWay; ev.push({ type: 'flaps', to: p.flap }); if (p.flap > 0 && flying) { p.trim = ONSPEED; if (p.flap === 1 && !p.assist) p.assist = st.assist; } if (p.flap === 0) { p.assist = 0; } }
    if (inp.hook) { p.hook = !p.hook; ev.push({ type: 'hook', down: p.hook }); }
    if (inp.weapon !== false && inp.weapon !== undefined) { p.weapon = inp.weapon === true ? (p.weapon + 1) % 3 : clamp(inp.weapon | 0, 0, 2); ev.push({ type: 'weapon', weapon: p.weapon }); }
    if (inp.dump) { p.dump = !p.dump; ev.push({ type: 'dump', on: p.dump }); }
    if (inp.trim) p.trim = clamp(p.trim + inp.trim * 2.2 * dt, 2, 14);
    if (inp.assist && flying) {
      if (landingLaw(p)) p.assist = (p.assist + 1) % 3;
      else { p.assist = p.assist ? 0 : 1; p.speedHold = p.kcas; }
      ev.push({ type: 'assist', assist: p.assist, landing: landingLaw(p) });
    }
    p.gearPos = clamp(p.gearPos + (p.gear ? 1 : -1) * dt / 4, 0, 1);
    const flapGoal = limit > GEAR_KT ? 0 : MODE_FLAP[p.flap];                  // above the placard speed the flaps blow back by themselves
    p.flapPos = toward(p.flapPos, flapGoal, 0.22 * dt);
    p.hookPos = clamp(p.hookPos + (p.hook ? 1 : -1) * dt / 1.2, 0, 1);
    if (!p.hook && p.wire && Math.hypot(p.vx - Math.sin(st.own.hdg) * st.own.v, p.vy - Math.cos(st.own.hdg) * st.own.v) < 1) { p.wire = 0; ev.push({ type: 'free' }); }
    p.brakePos = toward(p.brakePos, inp.brake && flying && !p.wow && p.flap < 2 ? 1 : 0, 1.4 * dt);
    const hot = flying && limit > GEAR_KT + 5 && p.gearPos > 0.05;
    if (hot && !p.fast) ev.push({ type: 'overspeed' });
    p.fast = hot;

    // automatic throttle: approach angle of attack with the flaps down, the speed it was switched on at with them up
    if (p.assist && flying && !p.wow && p.fuel > 0) {
      const landing = landingLaw(p), atm = atmosphere(p.z), M = p.mach, qS = 0.5 * atm.rho * p.v * p.v * AF.S, a = p.alpha / DEG;
      const co = aero(a, M, p.flapPos, p.gearPos, p.brakePos, storeDrag(p)), gam = Math.atan2(p.vz, Math.max(1, p.gs));
      const goal = landing ? onSpeed(p, atm.rho) * Math.sqrt(1 / Math.max(0.6, Math.cos(p.roll))) : p.v + (p.speedHold - p.kcas);
      const need = qS * co.CD + p.mass * G * Math.sin(gam) + p.mass * clamp((landing ? 0.55 : 0.25) * (goal - p.v), -3, 3);
      const TT = thrustAt(M, atm), n = clamp((need / (TT.dry * P.thrust) - 0.05) / 0.95, 0, 1);
      p.lever = toward(p.lever, n * MIL, 0.9 * dt);
    }
  }
  function autoOff(st) {
    const p = st.plane;
    if (!p.assist) return;
    p.assist = 0;
    st.events.push({ type: 'assist', assist: 0, landing: landingLaw(p) });
  }

  // ----- the player's plane, one step -----
  function flyPlane(st, inp, P, dt) {
    const p = st.plane, own = st.own;
    if (p.state === 'dead') {
      p.t -= dt;
      if (p.t <= 0 && !st.over) {
        if (st.mode === 'school') schoolStart(st);
        else if (st.mode === 'demo') { place(st, { l: -2600, c: 0, assist: 2 }); st.ap = { phase: 'final', t: 0, i: 0 }; }
        else { onCatapult(st, P, 0); st.ap = { phase: 'start', t: 0, i: 0 }; st.events.push({ type: 'ready' }); }
      }
      return;
    }
    if (inp.tow && st.mode === 'school') { schoolStart(st); st.events.push({ type: 'again' }); return; }
    switches(st, inp, P, dt);

    if (p.state === 'cat') {
      // On the shuttle, held back until the pilot salutes with the engines at full power.
      p.t -= dt;
      p.thrust = engines(p, P, p.mach || 0, atmosphere(p.z), 0, dt); if (p.ready) p.fuel = Math.max(0, p.fuel - p.flow * dt);
      p.sp = clamp(+inp.pitch || 0, -1, 1); p.sr = clamp(+inp.roll || 0, -1, 1); p.sy = clamp(+inp.yaw || 0, -1, 1);
      p.de = p.sp * -0.3; p.da = p.sr * DA; p.dr = -p.sy * DR;
      if (!p.ready && p.t <= 0) {
        p.ready = true; p.fuel = P.fuel; p.hp = P.hp; p.rockets = P.rockets; p.bombs = P.bombs; p.rounds = P.rounds; p.low = false; p.dump = false;
        p.flap = 1; p.trim = 11; p.hook = false;
        st.events.push({ type: 'ready' });
      }
      if (inp.salute) {
        if (!p.ready) st.events.push({ type: 'notyet' });
        else if (p.n < 0.93) st.events.push({ type: 'lowpower' });
        else if (!(p.go > 0)) { p.go = SALUTE; st.events.push({ type: 'salute' }); }
      }
      // the catapult officer returns the salute, touches the deck and points down the track: only then does the shuttle go
      if (p.go > 0) {
        p.go -= dt;
        if (p.n < 0.9) { p.go = 0; st.events.push({ type: 'lowpower' }); }
        else if (p.go <= 0) { p.go = 0; p.state = 'stroke'; p.dv = 0; st.events.push({ type: 'launch', flap: p.flap }); }
      }
      ride(st); refresh(st, p, 0);
      return;
    }
    if (p.state === 'stroke') {
      // The shot is set for the weight of the plane: it leaves with a margin over the speed at which the wing carries it.
      const m = massOf(p), need = Math.sqrt(2 * m * G / (1.225 * AF.S * CLt(9.5, 0.2, MODE_FLAP[1]))) + 5, end = need - own.v - WIND, acc = end * end / (2 * (CAT.end - CAT.s));
      p.dv += acc * dt; p.ds += p.dv * dt;
      ride(st);
      p.thrust = engines(p, P, p.mach || 0, atmosphere(p.z), 0, dt); p.nz = 1; p.fuel = Math.max(0, p.fuel - p.flow * dt);
      if (p.ds >= CAT.end) {
        p.state = 'fly'; p.wq = 0.06; p.over = [true, true, true]; p.wow = true; p.contactT = 1; p.hold = null; p.assist = 0;
        st.events.push({ type: 'airborne', kcas: p.kcas });
      }
      refresh(st, p, 0);
      return;
    }

    const sw = swell(st), n = 4;
    for (let i = 0; i < n && p.state === 'fly'; i++) flySlice(st, inp, P, sw, dt / n);
    if (p.state !== 'fly') return;
    refresh(st, p, dt);

    // fuel
    p.fuel = Math.max(0, p.fuel - (p.flow + (p.dump ? 9 : 0) + 0.8 * Math.max(0, P.hp - p.hp)) * dt * (st.mode === 'demo' ? 0 : 1));
    if (p.dump && p.fuel < 1400) { p.dump = false; st.events.push({ type: 'dump', on: false }); }
    if (p.fuel < 900 && !p.low) { p.low = true; st.events.push({ type: 'lowfuel' }); }

    // the pilot: blood takes a few seconds to leave the head and a few more to come back
    const g = p.nz, load = g > 5 ? (g - 5) * 0.045 : g < -1.5 ? (-1.5 - g) * 0.12 : -0.3;
    p.strain = clamp(p.strain + load * dt, 0, 1.2);
    if (p.out > 0) p.out -= dt;
    else if (p.strain >= 1.15) { p.out = 5; p.strain = 1; st.events.push({ type: 'gloc' }); }

    deckLife(st, inp, P, dt);
    weapons(st, inp, P, dt);
  }

  // ----- after touchdown: stopped by a wire, rolling on, or finding the way back to the catapult -----
  function deckLife(st, inp, P, dt) {
    const p = st.plane, own = st.own;
    if (p.state !== 'fly') return;
    const q = shipFrame(own, p), rel = Math.hypot(p.vx - Math.sin(own.hdg) * own.v, p.vy - Math.cos(own.hdg) * own.v);
    p.ds = q.s; p.dw = q.w; p.dv = rel;
    if (!p.wow || rel > 0.6) return;
    if (st.mode === 'demo' || st.mode === 'school') { if (!st.again) st.again = 4; return; }          // stopped, wire or no wire: the next pass begins by itself
    const err = wrap(p.hdg - own.hdg), hooked = Math.abs(q.s - CAT.s) < 5 && Math.abs(q.w - CAT.w) < 2.2 && Math.abs(err) < 15 * DEG;        // the deck crew straightens the rest
    if ((hooked && !p.wire && p.lever < 0.05) || (inp.tow && !p.wire)) {
      const neat = hooked ? Math.max(0, Math.round(30 * (1 - Math.abs(q.w - CAT.w) / 2.2))) : 0;
      if (neat && st.mode === 'play') st.earned += neat;
      st.events.push({ type: 'parked', towed: !hooked, pay: st.mode === 'play' ? neat : 0 });
      const keep = p.lever;
      const np = onCatapult(st, P, hooked ? 7 : 5);
      np.lever = keep; np.n = p.n; np.fuel = p.fuel; np.rockets = p.rockets; np.bombs = p.bombs; np.rounds = p.rounds; np.hp = p.hp;
      st.ap = { phase: 'start', t: 0, i: 0 };
    }
  }

  // ----- the landing signal officer: watches the last three quarters of a mile, talks, and grades -----
  const ZONES = ['inicio', 'medio', 'cerca', 'rampa'];
  function signals(st, dt) {
    const p = st.plane, o = st.lso;
    if (st.again > 0) { st.again -= dt; if (st.again <= 0) { st.again = 0; if (st.mode === 'school') schoolStart(st); else { onCatapult(st, params(st.up, st.mode), 2); st.ap = { phase: 'start', t: 0, i: 0 }; } return; } }
    if (p.state !== 'fly') { if (p.state !== 'dead') st.lso = freshLso(); return; }
    const a = approach(st), aoa = p.alpha / DEG, set = p.gearPos > 0.9 && p.flap === 2;
    if (!o.on) {
      if (set && a.d < 1750 && a.d > 250 && Math.abs(a.c) < 60 + a.d * 0.12 && Math.abs(a.off) < 0.45 && a.ball < 3 && a.ball > -2.6) { st.lso = Object.assign(freshLso(), { on: true, said: st.t }); }
      return;
    }
    if (a.d > 2100 || a.d > 0 && Math.abs(a.c) > 140 + a.d * 0.3 || Math.abs(a.off) > 1.5) { st.lso = freshLso(); return; }
    const say = (word, urgent) => { if (st.t - o.said < (urgent ? 0.8 : word === o.last ? 3.4 : 2.1)) return; o.said = st.t; o.last = word; st.events.push({ type: 'lso', word }); };
    if (a.d > 0) {
      const zone = a.d > 900 ? 0 : a.d > 420 ? 1 : a.d > 140 ? 2 : 3;
      o.log.push([zone, a.ball, a.c, aoa]);
      if (o.log.length > 4000) o.log.shift();
      if (!o.ball && a.d < 1390) { o.ball = true; o.said = st.t; o.last = 'balon'; st.events.push({ type: 'lso', word: 'balon' }); }
      if (!p.hook && a.d < 900) say('gancho', true);
      const far = Math.max(1, a.d), wide = Math.abs(a.c) > 7 + far * 0.02, sinking = p.vs < -6.6;
      if (!o.wave && a.d < 520 && (a.ball < -0.95 || Math.abs(a.c) > 11 + far * 0.03 || aoa > 11.8 || sinking && a.ball < 0.2 || Math.abs(p.roll) > 0.45 || !p.hook && a.d < 300)) {
        o.wave = true; o.said = st.t; st.events.push({ type: 'lso', word: 'fuera' });
      } else if (!o.wave && o.ball && a.d > 60) {
        if (a.ball < -0.42) say(aoa > 9.4 ? 'lento' : 'motor', a.d < 420);
        else if (sinking && a.d < 420) say('motor', true);
        else if (a.ball > 0.55) say('alto');
        else if (wide) say(a.c > 0 ? 'izquierda' : 'derecha');
        else if (aoa > 9.8) say('lento');
        else if (aoa < 6.3) say('rapido');
      } else if (o.wave && a.d > 0) say('fuera');
    } else if (a.l > LAND.len + 25 && !p.wire) {
      // past the end of the landing area without a wire
      if (o.touched) { st.bolters++; st.streak = 0; st.events.push({ type: 'bolter' }); }
      else if (o.wave) { st.streak = 0; st.events.push({ type: 'waveoff' }); }
      st.lso = freshLso();
    }
  }
  // Marks a pass from its log: how far off it was in each part of the approach, the last parts counting most.
  function gradePass(o, wire) {
    if (o.wave) return { mark: 0, note: [['fuera', 'rampa']] };
    const sum = ZONES.map(() => ({ n: 0, ball: 0, c: 0, a: 0 }));
    for (const s of o.log) { const z = sum[s[0]]; z.n++; z.ball += s[1]; z.c += s[2]; z.a += s[3] - ONSPEED; }
    const weight = [0.5, 1, 1.4, 1.6], room = [22, 12, 6, 4], faults = [];
    let total = 0, w = 0;
    sum.forEach((z, i) => {
      if (z.n < 6) return;
      const b = z.ball / z.n, c = z.c / z.n, a = z.a / z.n, eb = Math.abs(b) / 0.45, ec = Math.abs(c) / room[i], ea = Math.abs(a) / 1.5, worst = Math.max(eb, ec, ea);
      total += weight[i] * worst; w += weight[i];
      if (worst > 0.75) faults.push([worst * weight[i], worst === eb ? (b > 0 ? 'alto' : 'bajo') : worst === ec ? (c > 0 ? 'derecha' : 'izquierda') : (a > 0 ? 'lento' : 'rapido'), ZONES[i]]);
    });
    const k = w ? total / w : 1, mark = k < 0.42 && wire === 3 ? 5 : k < 0.85 && wire !== 1 ? 4 : k < 1.5 ? 3 : 2;
    return { mark, note: faults.sort((x, y) => y[0] - x[0]).slice(0, 2).map(x => [x[1], x[2]]) };
  }
  // A wire has been caught: pay for it and hand over the grade.
  function reward(st, wire) {
    const g = gradePass(st.lso, wire), play = st.mode === 'play';
    st.traps++; if (g.mark >= 4) { st.perfect++; }
    st.streak = g.mark >= 3 ? st.streak + 1 : 0;
    const pay = play ? Math.round(([20, 40, 60, 40][wire - 1] + [0, 0, 0, 20, 50, 90][g.mark]) * (1 + Math.min(st.streak, 10) * 0.1)) : 0;
    st.earned += pay;
    st.events.push({ type: 'trap', wire, pay, mark: g.mark, note: g.note });
    st.lso = freshLso();
  }

  // ----- weapons: every round is a small body with its own speed, weight and drag -----
  // The same function moves the real round and predicts where one let go now would land.
  function flyRound(o, dt) {
    const v = Math.hypot(o.vx, o.vy, o.vz) || 1, k = o.burn > 0 ? o.push / v - o.drag * v : -o.drag * v;
    o.vx += o.vx * k * dt; o.vy += o.vy * k * dt; o.vz += (o.vz * k - G) * dt;
    o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt;
    o.burn -= dt; o.t -= dt;
  }
  function round(p, kind, side, spread) {
    const f = p.f, u = p.u, r = cross(f, u), s = spread || [0, 0];
    if (kind === 0) {
      const d = unit([f[0] + r[0] * s[0] + u[0] * s[1], f[1] + r[1] * s[0] + u[1] * s[1], f[2] + r[2] * s[0] + u[2] * s[1]]), q = bodyPoint(p, [8.6, 0, 0.35]);
      return { kind: 0, x: q.x, y: q.y, z: q.z, vx: p.vx + d[0] * 1036, vy: p.vy + d[1] * 1036, vz: p.vz + d[2] * 1036, drag: 0.00052, burn: 0, push: 0, t: 2.6 };
    }
    if (kind === 1) {
      const q = bodyPoint(p, [1, side * 3.3, -0.9]);
      return { kind: 1, x: q.x, y: q.y, z: q.z, vx: p.vx + f[0] * 45, vy: p.vy + f[1] * 45, vz: p.vz + f[2] * 45, drag: 0.00016, burn: 1.35, push: 430, t: 14 };
    }
    const q = bodyPoint(p, [0, side * 2.2, -1.1]);
    return { kind: 2, x: q.x, y: q.y, z: q.z, vx: p.vx - u[0] * 2.5, vy: p.vy - u[1] * 2.5, vz: p.vz - u[2] * 2.5, drag: 0.000035, burn: 0, push: 0, t: 40 };
  }
  // Where the selected weapon would come down if released now: the constantly computed impact point.
  function impact(st, floor) {
    const p = st.plane, o = round(p, p.weapon, 0), z0 = floor || 0, step = p.weapon === 0 ? 1 / 60 : 1 / 30, life = o.t;
    while (o.t > 0) { const z = o.z; flyRound(o, step); if (o.z <= z0) { const k = z > o.z ? (z - z0) / (z - o.z) : 1; return { x: o.x - o.vx * step * (1 - k), y: o.y - o.vy * step * (1 - k), z: z0, t: life - o.t }; } }
    return null;
  }
  function weapons(st, inp, P, dt) {
    const p = st.plane;
    p.gunT -= dt; p.relT -= dt;
    const pulled = inp.fire && !p.trigger; p.trigger = !!inp.fire;
    if (pulled && !p.wow && p.gearPos > 0.2) st.events.push({ type: 'locked' });
    if (!inp.fire || p.wow || p.gearPos > 0.2 || p.out > 0) return;
    if (p.weapon === 0) {
      if (p.gunT > 0 || p.rounds <= 0) return;
      p.gunT = 0.05; p.rounds = Math.max(0, p.rounds - 5);       // 6,000 rounds a minute; one body stands for five of them
      const a = rnd(st) * 6.283, k = 0.0035 * Math.sqrt(rnd(st));
      st.shots.push(round(p, 0, 0, [Math.cos(a) * k, Math.sin(a) * k]));
      st.events.push({ type: 'shoot' });
    } else if (p.weapon === 1) {
      if (p.relT > 0 || p.rockets <= 0) return;
      p.rockets--; p.relT = 0.18;
      st.shots.push(round(p, 1, p.rockets % 2 ? 1 : -1));
      st.events.push({ type: 'rocket' });
    } else {
      if (p.relT > 0 || p.bombs <= 0) return;
      p.bombs--; p.relT = 0.32;
      st.shots.push(round(p, 2, p.bombs % 2 ? 1 : -1));
      st.events.push({ type: 'bomb' });
    }
  }

  // ----- everything that is trying to hurt someone -----
  const inHull = (c, q, pad) => { const f = shipFrame(c, q); return f.s > -pad && f.s < DECK.len + pad && f.w > -52 - pad && f.w < 38 + pad && q.z < (f.s > ISLAND.s0 && f.s < ISLAND.s1 && f.w > ISLAND.w0 - 4 ? ISLAND.top : DECK.z) + pad && (onDeck(f.s, f.w) || pad > 4 && onDeck(clamp(f.s, 2, DECK.len - 2), f.w * 0.8)); };
  const HURT = [0.06, 1, 2.5], PAY = [0, 25, 60];

  function combat(st, P, dt) {
    const e = st.enemy, own = st.own, play = st.mode === 'play', alive = e && !e.sunk, wv = waveOf(st);

    for (const s of st.shots) {
      flyRound(s, dt);
      if (s.t <= 0) continue;
      if (s.kind === 0) for (const f of st.foes) if (f.hp > 0 && s.t > 0 && segmentNear(s, f, dt) < 11) {
        s.t = 0; f.hp -= 1;
        if (f.hp <= 0) { st.kills++; st.earned += 40; st.events.push({ type: 'kill', x: f.x, y: f.y, z: f.z, pay: 40 }); }
        else st.events.push({ type: 'spark', x: f.x, y: f.y, z: f.z });
      }
      if (s.t > 0 && play && alive && s.z > 0 && s.z < 60 && inHull(e, s, s.kind === 0 ? 1 : s.kind === 1 ? 4 : 9)) {
        s.t = 0; e.hp -= HURT[s.kind]; st.earned += PAY[s.kind];
        st.events.push(s.kind === 0 ? { type: 'spark', x: s.x, y: s.y, z: s.z } : { type: 'blast', x: s.x, y: s.y, z: s.z, kind: s.kind, pay: PAY[s.kind] });
      }
      if (s.t > 0 && s.z <= 0) { s.t = 0; st.events.push({ type: 'splash', x: s.x, y: s.y, z: 0, kind: s.kind }); }
    }
    st.shots = st.shots.filter(s => s.t > 0);

    if (play && alive && e.hp <= 0) {
      const pay = 300 + 100 * st.wave;
      e.sunk = true; e.sinkT = 0; e.hp = 0; st.sunk++; st.earned += pay; st.lull = 20;
      st.events.push({ type: 'sunk', x: e.x, y: e.y, z: DECK.z, pay, name: e.name });
    }
    if (!play) return;
    const up = e && !e.sunk;

    // their bombers: out to our ship, one bomb, home again
    if (up) {
      st.launchT -= dt;
      if (st.launchT <= 0 && st.foes.length < wv.maxFoes) {
        st.foes.push({ x: e.x, y: e.y, z: 420, hdg: bearing(e, own), v: 165, hp: 6, home: false, bank: 0 });
        st.launchT = wv.launchEvery;
        st.events.push({ type: 'raid' });
      }
    }
    const p = st.plane;
    for (const f of st.foes) {
      if (f.hp <= 0) continue;
      const goal = !f.home ? own : up ? e : { x: f.x + Math.sin(f.hdg) * 5000, y: f.y + Math.cos(f.hdg) * 5000 };
      const turn = clamp(wrap(bearing(f, goal) - f.hdg), -0.09, 0.09);        // a loaded bomber turns at about 2 g
      f.hdg = wrap(f.hdg + turn * dt); f.bank += (Math.atan(turn * f.v / G) - f.bank) * Math.min(1, dt * 1.5);
      f.x += Math.sin(f.hdg) * f.v * dt; f.y += Math.cos(f.hdg) * f.v * dt;
      if (!f.home && hdist(f, own) < 160) { f.home = true; own.hp--; st.events.push({ type: 'ownhit', hp: own.hp }); }
      else if (f.home && (up ? hdist(f, e) < 400 : hdist(f, own) > 26000)) f.hp = 0;
      if (f.hp > 0 && p.state === 'fly' && dist3(f, p) < 13) { f.hp = 0; st.events.push({ type: 'kill', x: f.x, y: f.y, z: f.z, pay: 0 }); lose(st, 'colision'); }
    }
    st.foes = st.foes.filter(f => f.hp > 0);

    // our own anti-aircraft guns
    if (P.aa > 0) {
      st.aaT -= dt;
      if (st.aaT <= 0) {
        let best = null, bd = 3200;
        for (const f of st.foes) { const d = hdist(f, own); if (d < bd) { bd = d; best = f; } }
        st.aaT = best ? 3.2 - 0.7 * P.aa : 0.25;
        if (best) {
          best.hp -= 1.5;
          st.events.push({ type: 'aa', x: best.x, y: best.y, z: best.z });
          if (best.hp <= 0) { st.kills++; st.events.push({ type: 'kill', x: best.x, y: best.y, z: best.z, pay: 0 }); }
        }
      }
      st.foes = st.foes.filter(f => f.hp > 0);
    }

    // Their guns lead the plane: each shell is timed to burst where it will be if it does not turn. So turn.
    if (up && p.state === 'fly' && p.z > 60) {
      const d = Math.hypot(hdist(p, e), p.z);
      if (d < FLAK_RANGE) {
        st.flakT -= dt;
        if (st.flakT <= 0) {
          const tof = d / SHELL_V + 0.15, k = Math.sqrt(rnd(st)) * wv.flakErr * (0.45 + 0.55 * d / FLAK_RANGE), a = rnd(st) * 6.283;
          st.shells.push({ x: p.x + p.vx * tof + Math.cos(a) * k, y: p.y + p.vy * tof + Math.sin(a) * k, z: Math.max(20, p.z + p.vz * tof + (rnd(st) - 0.5) * k * 1.4), t: tof });
          st.flakT = wv.flakEvery;
        }
      }
    }
    for (const s of st.shells) {
      s.t -= dt;
      if (s.t > 0) continue;
      st.events.push({ type: 'flak', x: s.x, y: s.y, z: s.z });
      if (p.state === 'fly' && dist3(p, s) < FLAK_BURST) {
        p.hp--;
        st.events.push({ type: 'hit', hp: p.hp });
        if (p.hp <= 0) lose(st, 'antiaereo');
      }
    }
    st.shells = st.shells.filter(s => s.t > 0);
    if (own.hp <= 0 && !st.over) { st.over = true; st.overWhy = 'hundido'; st.events.push({ type: 'over', why: 'hundido' }); }
  }
  // Closest a round came to a target during its last step.
  function segmentNear(s, f, dt) {
    const bx = s.x - s.vx * dt, by = s.y - s.vy * dt, bz = s.z - s.vz * dt, dx = s.x - bx, dy = s.y - by, dz = s.z - bz;
    const k = clamp(((f.x - bx) * dx + (f.y - by) * dy + (f.z - bz) * dz) / (dx * dx + dy * dy + dz * dz || 1), 0, 1);
    return Math.hypot(bx + dx * k - f.x, by + dy * k - f.y, bz + dz * k - f.z);
  }

  // ----- one tick -----
  function step(st, input, dt) {
    if (st.over) return;
    const inp = input || NO_INPUT, P = params(st.up, st.mode);
    st.t += dt;
    // gusts: smoothed noise, stronger in rough weather
    const size = 0.35 + 0.55 * st.sea;
    for (let i = 0; i < 3; i++) st.gust[i] += -st.gust[i] * dt / 1.8 + (rnd(st) - 0.5) * size * (i === 2 ? 0.75 : 1) * Math.sqrt(dt) * 3.2;
    sail(st.own, dt);
    if (st.enemy) {
      if (st.enemy.sunk) { st.enemy.sinkT += dt; if (st.enemy.sinkT > 40) st.enemy = null; }
      else sail(st.enemy, dt);
    }
    if (st.mode === 'play' && (!st.enemy || st.enemy.sunk)) {
      st.lull -= dt;
      if (st.lull <= 0) nextWave(st);
    }
    const from = st.events.length;
    flyPlane(st, inp, P, dt);
    for (let i = from; i < st.events.length; i++) {
      const e = st.events[i];
      if (e.type === 'touch') st.lso.touched = true;
      if (e.type === 'wire') reward(st, e.wire);
    }
    signals(st, dt);
    combat(st, P, dt);
  }

  // ----- a pilot that flies the whole sortie with the same stick, lever and switches as the player -----
  // It runs the title screen and the "auto" demonstration, and the tests fly it through a slow pair of hands.
  function autopilot(st) {
    const p = st.plane, own = st.own, e = st.enemy, P = params(st.up, st.mode), ap = st.ap, dt = 1 / 60;
    const out = Object.assign({}, NO_INPUT);
    const go = phase => { ap.phase = phase; ap.t = 0; ap.i = 0; };
    ap.t += dt;
    if (p.state === 'dead') return out;
    if (p.state === 'cat') {
      if (ap.phase !== 'start') go('start');
      out.lever = p.ready ? (massOf(p) > 16500 ? 1 : MIL) : 0;
      if (p.ready && p.flap !== 1 && ap.t > 0.5) { out.flaps = true; ap.t = 0; }
      if (p.ready && p.n > 0.96 && ap.t > 3) { out.salute = true; go('climb'); }
      return out;
    }
    if (p.state === 'stroke') { if (ap.phase !== 'climb') go('climb'); out.lever = p.lever; ap.t = 0; return out; }

    const gam = Math.atan2(p.vz, Math.max(1, p.gs)), track = p.gs > 5 ? Math.atan2(p.vx, p.vy) : p.hdg, landing = landingLaw(p), V = Math.max(50, p.v);
    const rel = Math.hypot(p.vx - Math.sin(own.hdg) * own.v, p.vy - Math.cos(own.hdg) * own.v);
    const bankTo = (want, k) => { const s = clamp((want - p.roll) * (k || 1.8) - p.wp * 0.3, -1, 1); out.roll = Math.sign(s) * Math.pow(Math.abs(s), 0.8); };
    const turnTo = (hdg, max, k) => bankTo(clamp(wrap(hdg - track) * (k || 2), -max, max));
    // flight path: how hard to pull for the path to swing onto the wanted climb angle, whatever the control law makes of the stick
    const pathTo = (want, k) => {
      const dn = clamp(V / G * (k || 0.9) * (want - gam), -2.2, 4.5), idle = neutralG(gam, p.roll);
      // the same mix of laws as the plane's own: by angle when slow with the flaps out, by g otherwise
      const slow = slowLaw(p), w = landing && p.assist < 2 ? slow : 0, soft = landing && slow > 0.5; let a = 0, g = 0;
      if (w > 0) a = clamp((dn * 17 + (1 / Math.max(0.6, Math.cos(p.roll)) - 1) * 9 + (ONSPEED - p.trim)) / 9, -1, 1);
      if (w < 1) { const top = soft ? 1.6 : 7.5, bot = soft ? 0.4 : -2.5, n = Math.cos(gam) / Math.max(Math.cos(p.roll), 0.25) + dn; g = clamp(n > idle ? (n - idle) / (top - idle) : (n - idle) / (idle - bot), -1, 1); if (Math.abs(g) < 0.012) g = 0; }
      out.pitch = g + (a - g) * w;
    };
    const levelAt = (z, max) => pathTo(clamp((z - p.z) * 0.0022 - p.vz * 0.0006, -(max || 0.2), max || 0.2));
    const speedTo = v => { out.lever = clamp(0.36 + (v - p.kcas) * 0.028 + gam * 1.6, 0, 1); if (p.kcas > v + 14 && p.flap < 2) out.brake = true; };
    const throttleOnSpeed = () => {                    // by hand: hold approach speed for the present weight, leading with the flight path
      const atm = atmosphere(p.z), qS = 0.5 * atm.rho * p.v * p.v * AF.S, co = aero(p.alpha / DEG, p.mach, p.flapPos, p.gearPos, p.brakePos, storeDrag(p));
      const goal = onSpeed(p, atm.rho) * Math.sqrt(1 / Math.max(0.6, Math.cos(p.roll))), need = qS * co.CD + p.mass * G * Math.sin(gam) + p.mass * clamp(0.5 * (goal - p.v), -2.5, 3);
      out.lever = clamp((need / (thrustAt(p.mach, atm).dry * P.thrust) - 0.05) / 0.95, 0, 1) * MIL;
    };
    const cleanUp = () => { if (p.gear && !p.wow && p.vz > 1) out.gear = true; if (!p.gear && p.flap > 0 && p.kcas > 185 * KT) out.flaps = true; if (p.hook && !p.wow) out.hook = true; };
    const target = st.mode === 'play' && e && !e.sunk ? e : null, armed = p.rockets > 0 || p.bombs > 0;
    const q = landFrame(own, p), home = target && armed && p.fuel > 1750 && p.hp >= P.hp - 1 ? 'ingress' : 'home';

    if (ap.phase === 'start') go(p.wow ? 'taxi' : 'home');
    if (p.wow && rel < 25 && ap.phase !== 'taxi' && ap.phase !== 'climb') go('taxi');

    if (ap.phase === 'taxi') {
      // stopped by the wire: idle, hook up, then steer round to the shuttle of catapult one
      out.lever = 0;
      if (rel < 1 && p.hook) { out.hook = true; return out; }
      if (p.wire) return out;
      const s = shipFrame(own, p), way = [[190, -8], [203, 6], [CAT.s, CAT.w]];
      while (ap.i < way.length - 1 && (Math.hypot(way[ap.i][0] - s.s, way[ap.i][1] - s.w) < 8 || s.s > way[ap.i][0])) ap.i++;
      const w = way[ap.i], left = CAT.s - s.s, dir = own.hdg + (ap.i === way.length - 1 ? clamp((CAT.w - s.w) * 0.16, -0.8, 0.8) : Math.atan2(w[1] - s.w, w[0] - s.s));
      out.yaw = clamp(wrap(dir - p.hdg) * 2.2, -1, 1);
      const want = ap.i === way.length - 1 ? clamp(left * 0.45, 0, 3) : 4;
      if (rel < want - 0.4) out.lever = 0.16; else if (rel > want + 0.3 || left < 0.6) out.brake = true;
      return out;
    }

    if (ap.phase === 'climb') {
      out.lever = p.kcas < 200 * KT ? 1 : MIL;
      if (ap.t < 2) return out;
      cleanUp();
      pathTo(ap.t < 6 ? 0.1 : clamp((1200 - p.z) * 0.0012, 0, 0.2));
      if (ap.t > 6 && p.z > 130) turnTo(target ? bearing(p, target) : own.hdg + 0.5, 0.9); else bankTo(0);
      if (ap.t > 16) go(st.mode === 'play' ? 'ingress' : 'home');
    } else if (ap.phase === 'ingress') {
      cleanUp();
      if (!target) { speedTo(330 * KT); levelAt(1500); bankTo(0.5); if (ap.t > 70) go('home'); }
      else if (home === 'home') go('home');
      else {
        speedTo(440 * KT); levelAt(1650); turnTo(bearing(p, target), 1.0);
        if (hdist(p, target) < 6000 && Math.abs(wrap(bearing(p, target) - track)) < 0.15) go('dive');
      }
    } else if (ap.phase === 'dive') {
      if (!target || !armed) go('egress');
      else {
        const want = p.rockets > 0 ? 1 : 2;
        if (p.weapon !== want) out.weapon = want;
        const hit = impact(st, DECK.z), t = hit ? hit.t : hdist(p, target) / V, mid = shipPoint(target, DECK.len / 2, -6);
        const aim = { x: mid.x + Math.sin(target.hdg) * target.v * t, y: mid.y + Math.cos(target.hdg) * target.v * t }, d = hdist(p, aim);
        // fly the impact point onto the ship: sideways with bank, and along the track with the dive angle
        const head = bearing(p, aim), reach = hit ? hdist(p, hit) : 0, cross1 = hit ? wrap(head - bearing(p, hit)) : wrap(head - track);
        speedTo(430 * KT);
        turnTo(track + cross1, 0.9, d > 4000 ? 4 : 15);
        const line = -Math.atan2(p.z - DECK.z, d);
        pathTo(d > 4300 ? clamp(line * 0.55, -0.3, 0) : clamp(line + (want === 1 ? 0.03 : 0.10) + (hit ? clamp((d - reach) / d * 1.1, -0.08, 0.08) : 0), -0.6, 0.05), 1.4);
        const broad = 16 + 70 * Math.abs(Math.sin(track - target.hdg));      // a ship seen from the side is a wide target
        if (hit && Math.abs(d - reach) < 75 && Math.abs(cross1) * d < broad && d < (want === 1 ? 2600 : 3600)) out.fire = true;
        if (d < (want === 1 ? 1000 : 1300) || p.z < 260) go('egress');
      }
    } else if (ap.phase === 'egress') {
      // out fast, turning every couple of seconds so that the shells burst where the plane is not
      cleanUp(); out.lever = 1;
      if (gam < 0.06 && p.z < 900) { pathTo(0.3, 1.2); bankTo(0, 2.5); }          // wings level and pull: first of all, miss the water
      else if (target && hdist(p, target) < 5500) { pathTo(p.z < 700 ? 0.2 : 0.05, 1.2); turnTo(bearing(target, p) + (Math.floor(ap.t / 2.6) % 2 ? 0.8 : -0.8), 0.95, 3); }
      else if (ap.t > 4) go(home);
      else { pathTo(0.1); bankTo(0); }
    } else if (ap.phase === 'around') {
      out.lever = 1; pathTo(ap.t < 3 ? 0.08 : 0.16); if (ap.t < 4) bankTo(0); else turnTo(own.hdg, 0.4);
      if (p.vz > 2 && p.z > 60 && ap.t > 3) cleanUp();
      if (p.z > 300 && ap.t > 9) go('home');
    } else if (ap.phase === 'home') {
      // to a gate well astern, on the side we come from, then turn in
      cleanUp();
      const side = q.c >= 0 ? 1 : -1, gate = landPoint(own, -9500, side * 1500), dg = hdist(p, gate);
      speedTo((dg > 5000 ? 400 : 260) * KT); levelAt(dg > 5000 ? 900 : 370, 0.12);
      turnTo(bearing(p, gate), 0.95);
      if (dg < 1100 || (q.l < -5500 && q.l > -11000 && Math.abs(q.c) < 1100 && Math.abs(wrap(track - own.hdg)) < 0.7)) go('final');
    } else if (ap.phase === 'final') {
      if (p.gearPos < 0.1 && q.l < -8800 && p.kcas > 235 * KT) speedTo(200 * KT);
      const a = approach(st), dir = own.hdg - ANGLE, rx = Math.cos(dir), ry = -Math.sin(dir), slide = (p.vx - Math.sin(own.hdg) * own.v) * rx + (p.vy - Math.cos(own.hdg) * own.v) * ry;
      // sideways: close on the centre line at a speed that shrinks with the distance left, with little bank near the ship
      const w = a.d > 2500 ? 0.12 : a.d > 700 ? 0.22 : 0.3, most = a.d > 2500 ? 0.75 : a.d > 500 ? 0.3 : 0.16;
      const cap = Math.max(6, a.d * 0.035), wantSlide = clamp(-a.c * w * 0.55, -cap, cap);
      if (a.d > 1800 || Math.abs(a.off) > 0.3) bankTo(clamp(wrap(clamp(-a.c / (500 + 0.12 * Math.abs(a.d)), -0.65, 0.65) - a.off) * 1.6, -most, most));     // far out: steer a track that cuts the centre line
      else bankTo(clamp((wantSlide - slide) * w * 2 / G * 1.4, -most, most), 2.2);
      if (!p.gear && p.kcas < 245 * KT && a.d < 9000) out.gear = true;
      if (p.gear && p.flap < 2 && p.kcas < 235 * KT && ap.t > 1.5) { out.flaps = true; ap.t = 0; }
      if (p.gear && !p.hook) out.hook = true;
      const ready = p.gearPos > 0.95 && p.flap === 2;
      if (ready && p.assist !== st.assist && st.mode !== 'demo' && ap.t > 0.5) { out.assist = true; ap.t = 0; }
      if (!ready) speedTo(p.gear ? 160 * KT : 200 * KT); else if (!p.assist) throttleOnSpeed();
      const off = a.ball * DEG * Math.max(30, LENS.l - a.l), onBeam = a.d * Math.tan(SLOPE) < 330;
      if (onBeam || a.ball > -0.1) pathTo(glideAngle(st) - clamp(off * 0.0045, -0.045, 0.035), a.d < 60 ? 0.6 : 1);
      else levelAt(370, 0.06);
      if (st.lso.wave || (a.d < 600 && a.d > 0 && Math.abs(a.c) > 25)) go('around');
      if (p.wow || a.l > 60) { out.lever = MIL; if (a.l > LAND.len - 30) go('around'); }
      if (a.d < -40 && !p.wow && a.l > LAND.len) go('around');
      if (p.wire) go('taxi');
    }
    return out;
  }

  return {
    G, DEG, KT, FT, NM, DECK, ANGLE, LAND, ISLAND, WIRES, AIM, SLOPE, CAT, LENS, PARKED, SHIP_V, WIND, AF, REST, ONSPEED, MIL, GEAR_KT, SINK_MAX, RUNOUT, SALUTE, FLAK_RANGE, NAMES, WEAPONS, NO_INPUT, MODE_FLAP,
    clamp, wrap, dot, cross, unit, lut, basis, euler, bodyPoint, camera, toCam, project, stick, tilt, params, atmosphere, calibrated, aero, thrustAt, massOf, storeDrag, onSpeed, landingLaw, slowLaw,
    swell, deckHeight, onDeck, shipFrame, shipPoint, toLand, fromLand, landFrame, landPoint, windAt, approach, impact, newState, place, onCatapult, step, autopilot, waveOf, gradePass, neutralG
  };
})();
