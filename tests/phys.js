// The flight model measured from its own trajectories, against closed-form flight mechanics and published figures.
const Sim = require('./load')(process.argv[2] || __dirname + '/../index.html'), assert = require('assert'), DT = 1 / 60, { DEG, KT, G, FT, AF } = Sim;
const key = o => Object.assign({}, Sim.NO_INPUT, o), NONE = key({});
let n = 0; const ok = name => console.log('ok ' + (++n) + ' - ' + name), near = (a, b, rel, what) => assert(Math.abs(a - b) <= Math.abs(b) * rel, what + ': ' + a + ' vs ' + b);
const calm = st => { st.gust = [0, 0, 0]; };
const free = (o, up) => { const st = Sim.newState(up || {}, 'free', 5, { hdg: 0, sea: 0 }); Sim.place(st, Object.assign({ landing: false, l: -20000, c: 0, z: 1500, gamma: 0, hdg: 0, v: 200 }, o)); if (o && o.tidy) { st.plane.rockets = 0; st.plane.bombs = 0; } calm(st); return st; };
const fly = (st, inp, secs, each) => { for (let i = 0; i < secs * 60; i++) { calm(st); Sim.step(st, typeof inp === 'function' ? inp(st) : inp, DT); if (each && each(st) === false) break; } return st.plane; };
const air = st => { const p = st.plane, W = Sim.windAt(Object.assign({}, st, { gust: [0, 0, 0] }), p); return [p.vx - W[0], p.vy - W[1], p.vz - W[2]]; };
// hands for the tests: hold a bank and a height, or a load factor, through the ordinary stick
const hold = (bank, z, extra) => st => { const p = st.plane, gam = Math.atan2(p.vz, p.gs), want = Sim.clamp((z - p.z) * 0.004 - p.vz * 0.004, -0.2, 0.2), idle = Sim.neutralG(gam, p.roll);
  const nz = Math.cos(gam) / Math.max(0.12, Math.cos(p.roll)) + Sim.clamp(p.v / G * 1.0 * (want - gam), -2, 4), s = Sim.clamp((bank - p.roll) * 1.8 - p.wp * 0.3, -1, 1);
  return key(Object.assign({ roll: s, pitch: Sim.clamp(nz > idle ? (nz - idle) / (7.5 - idle) : (nz - idle) / (idle + 2.5), -1, 1) }, typeof extra === 'function' ? extra(st) : extra)); };

// 1. level turns: rate g tan(bank) / V, load factor 1 / cos(bank)
{ const out = []; for (const bank of [30, 60, 75]) { const st = free({ v: 210, z: 2000 }); const speed = s => ({ lever: Sim.clamp(0.4 + (210 - s.plane.v) * 0.05, 0, 1) });
    fly(st, hold(bank * DEG, 2000, speed), 14); let h0 = null, turned = 0, nz = 0, k = 0, v = 0, cb = 0;
    fly(st, hold(bank * DEG, 2000, speed), 8, s => { const a = air(s), h = Math.atan2(a[0], a[1]); if (h0 !== null) turned += Sim.wrap(h - h0); h0 = h; nz += s.plane.nz; v += Math.hypot(a[0], a[1]); cb += Math.cos(s.plane.roll); k++; });
    nz /= k; v /= k; cb /= k; const rate = turned / ((k - 1) * DT), book = G * Math.tan(Math.acos(cb)) / v; near(rate, book, 0.04, 'turn rate at ' + bank); near(nz, 1 / cb, 0.04, 'load at ' + bank); assert(Math.abs(st.plane.z - 2000) < 30);
    out.push(bank + '°: ' + (rate / DEG).toFixed(2) + '°/s (book ' + (book / DEG).toFixed(2) + '), ' + nz.toFixed(2) + ' g'); }
  ok('level turns follow g·tanφ/V and 1/cosφ: ' + out.join('; ')); }

// 2. slowest level flight, losing one knot a second as in a real stall test, agrees with the lift equation
{ const st = free({ v: 80, z: 1500, tidy: true }); let slow = 0, T = 0, m = 0; const p = st.plane;
  const ease = s => { const q = s.plane, atm = Sim.atmosphere(q.z), qS = 0.5 * atm.rho * q.v * q.v * AF.S, D = qS * Sim.aero(q.alpha / DEG, q.mach, 0, 0, 0, 0.003).CD; return { lever: Sim.clamp(((D - Sim.massOf(q) * 0.5144) / Math.cos(q.alpha) / Sim.thrustAt(q.mach, atm).dry - 0.05) / 0.95, 0, 1) * Sim.MIL }; };
  fly(st, hold(0, 1500, ease), 90, () => { if (p.z < 1494) return false; if (p.vs > -0.6) { slow = p.v; T = p.thrust; m = Sim.massOf(p); } });
  const atm = Sim.atmosphere(p.z), book = Math.sqrt(2 * (m * G - T * Math.sin(28 * DEG)) / (atm.rho * AF.S * Sim.aero(28, 0.2, 0, 0, 0, 0).CL)), k = Math.sqrt(atm.rho / 1.225) / KT; near(slow, book, 0.05, 'clean stall speed');
  assert(p.stall && p.alpha / DEG > 24, 'warned of the stall at ' + p.alpha / DEG); ok('clean stall at ' + (slow * k).toFixed(0) + ' kt calibrated (lift equation ' + (book * k).toFixed(0) + ') with the nose at ' + (p.alpha / DEG).toFixed(0) + '° to the wind'); }

// 3. engines out: the glide angle settles at atan(D/L)
{ const st = Sim.newState({}, 'free', 5, { hdg: 0, sea: 0 }); Sim.place(st, { l: -20000, c: 0, z: 5000, hdg: 0, gamma: -0.2 }); st.plane.fuel = 0; let a0 = null; const pos = s => { const p = s.plane; return [p.x, p.y + Sim.WIND * s.t, p.z]; };
  fly(st, NONE, 60); const A = pos(st); fly(st, NONE, 127); const B = pos(st), run = Math.hypot(B[0] - A[0], B[1] - A[1]), got = Math.atan2(A[2] - B[2], run), p = st.plane, co = Sim.aero(p.alpha / DEG, p.mach, p.flapPos, 1, 0, Sim.storeDrag(p));
  near(got, Math.atan(co.CD / co.CL), 0.05, 'glide angle'); ok('no engines, gear and flaps down: glides at ' + (got / DEG).toFixed(1) + '°, atan(D/L) = ' + (Math.atan(co.CD / co.CL) / DEG).toFixed(1) + '°'); }

// 4. with the engines out nothing the pilot does can add energy
{ const st = free({ v: 260, z: 5000 }); st.plane.fuel = 0; let r = 7, last = Infinity, worst = 0; const rnd = () => { r = (r * 1103515245 + 12345) & 0x7fffffff; return r / 0x7fffffff; }; let inp = NONE;
  for (let i = 0; i < 60 * 40 && st.plane.state === 'fly' && st.plane.z > 300; i++) { if (i % 25 === 0) inp = key({ pitch: rnd() * 2 - 1, roll: rnd() * 2 - 1, yaw: rnd() * 2 - 1 }); calm(st); st.plane.fuel = 0; Sim.step(st, inp, DT); const a = air(st), E = 0.5 * Sim.dot(a, a) + G * st.plane.z; if (last < Infinity) worst = Math.max(worst, E - last); last = E; }
  assert(worst < 0.05, 'energy rose by ' + worst); ok('engines out, wild stick for 40 s: specific energy never rises (largest step ' + worst.toFixed(4) + ' J/kg)'); }

// 5. knife edge: pulling swings the heading, not the height of the nose
{ const st = free({ v: 230 }); fly(st, hold(90 * DEG, 1500, { lever: 0.8 }), 0.9); const p = st.plane, h0 = p.hdg, p0 = p.pitch; fly(st, s => key({ pitch: 0.6, roll: Sim.clamp((90 * DEG - s.plane.roll) * 1.5, -1, 1), lever: 0.8 }), 1.5);
  const dh = Sim.wrap(p.hdg - h0) / DEG, dp = (p.pitch - p0) / DEG; assert(dh > 15 && Math.abs(dp) < dh * 0.5, dh + ' / ' + dp); ok('at 90° of bank, stick back turns the nose ' + dh.toFixed(0) + '° across the horizon and ' + dp.toFixed(1) + '° up or down'); }

// 6. aerobatics: a loop and three rolls come out the right way up with sound axes
{ const st = free({ v: 230, z: 1500, tidy: true }), p = st.plane, x0 = p.x; let low = 9999, top = 0, minV = 999, turn = 0, last = null; const axes = () => { const q = st.plane; for (const v of [q.f, q.u]) near(Math.hypot(...v), 1, 1e-9, 'unit'); assert(Math.abs(Sim.dot(q.f, q.u)) < 1e-9); for (const k of ['x', 'y', 'z', 'vx', 'vy', 'vz', 'wp', 'wq', 'wr', 'alpha', 'nz', 'hdg', 'pitch', 'roll']) assert(Number.isFinite(q[k]), k); };
  fly(st, s => key({ pitch: 0.6, lever: turn < 2.6 ? 1 : 0.35 }), 40, s => { axes(); const g = Math.atan2(s.plane.vz, s.plane.vy); if (last !== null) turn += Sim.wrap(g - last); last = g; top = Math.max(top, s.plane.z); low = Math.min(low, s.plane.z); minV = Math.min(minV, s.plane.v); return turn < 2 * Math.PI; });
  assert(turn >= 2 * Math.PI - 0.01, 'loop closed: ' + turn); const drift = Math.abs(st.plane.x - x0); assert(drift < 60, 'loop stays in its plane: ' + drift);
  const s2 = free({ v: 230 }); let rolled = 0, r0 = s2.plane.roll, secs = 0; fly(s2, key({ roll: 1, lever: 0.6 }), 12, s => { axes(); rolled += Sim.wrap(s.plane.roll - r0); r0 = s.plane.roll; secs = s.t; return rolled < 6 * Math.PI; }); assert(rolled >= 6 * Math.PI - 0.1);
  ok('a loop ' + (top - 1500).toFixed(0) + ' m high that comes out at ' + (low - 1500).toFixed(0) + ' m (slowest ' + (minV / KT).toFixed(0) + ' kt) and three rolls in ' + secs.toFixed(1) + ' s: finite, orthogonal axes throughout'); }

// 7. straight up until it stops flying, then hands off: the nose falls through and it flies again
{ const st = free({ v: 200, z: 2500, tidy: true }), p = st.plane; fly(st, key({ pitch: 0.8, lever: 0.4 }), 4.5); fly(st, key({ lever: 0 }), 60, s => s.plane.v > 25); const slow = p.v; fly(st, key({ lever: 0.8 }), 25); assert(p.state === 'fly' && p.v > 90 && Math.abs(p.alpha) < 0.3, p.state + ' ' + p.v + ' a ' + p.alpha / DEG); ok('zoomed to ' + (slow / KT).toFixed(0) + ' kt and let go: recovers by itself to ' + (p.v / KT).toFixed(0) + ' kt at ' + p.z.toFixed(0) + ' m'); }

// 8. published performance of the class
{ const line = [];
  // sustained turn: at each speed, how fast can it turn holding speed and height at full power
  const sustained = (z, vs) => { let best = 0, at = 0; for (const v of vs) { const atm = Sim.atmosphere(z), M = v / atm.a, m = 11300 + 0.6 * 4926 + 500, qS = 0.5 * atm.rho * v * v * AF.S, T = Sim.thrustAt(M, atm).ab; let nmax = 1; for (let a = 1; a < 28; a += 0.1) { const c = Sim.aero(a, M, 0, 0, 0, 0.002), nn = (qS * c.CL + T * Math.sin(a * DEG)) / (m * G); if (nn > 7.5) break; if (T * Math.cos(a * DEG) >= qS * c.CD) nmax = Math.max(nmax, nn); } const w = G * Math.sqrt(nmax * nmax - 1) / v / DEG; if (w > best) { best = w; at = M; } } return [best, at]; };
  const speeds = []; for (let v = 110; v < 320; v += 5) speeds.push(v); const sl = sustained(0, speeds), hi = sustained(15000 * FT, speeds); near(sl[0], 19.2, 0.1, 'sustained turn at sea level'); near(hi[0], 12.3, 0.12, 'sustained turn at 15,000 ft'); line.push('sustained turn ' + sl[0].toFixed(1) + '°/s at sea level and ' + hi[0].toFixed(1) + '°/s at 15,000 ft (published 19.2 and 12.3)');
  const st = free({ v: 300, z: 300, tidy: true }); st.plane.fuel = 3000; fly(st, s => { s.plane.fuel = 3000; return hold(0, 300, { lever: 1 })(s); }, 90); assert(st.plane.mach > 0.98 && st.plane.mach < 1.12, 'M ' + st.plane.mach); line.push('M ' + st.plane.mach.toFixed(2) + ' flat out at 1,000 ft');
  const c = free({ v: 270, z: 300, tidy: true }); fly(c, s => key({ pitch: Sim.clamp((0.85 - Math.atan2(s.plane.vz, s.plane.gs)) * 2, -1, 1), lever: 1 }), 6); const z0 = c.plane.z, t0 = c.t, e0 = z0 + c.plane.v ** 2 / 2 / G; fly(c, key({ lever: 1 }), 4); const climb = (c.plane.z + c.plane.v ** 2 / 2 / G - e0) / (c.t - t0); assert(climb > 190 && climb < 330, 'climb ' + climb); line.push('climbs ' + (climb / FT * 60 / 1000).toFixed(0) + ',000 ft/min');
  const r = free({ v: 230, z: 1500, tidy: true }); let pk = 0; fly(r, key({ roll: 1 }), 1.5, s => { pk = Math.max(pk, s.plane.wp); }); assert(pk / DEG > 170 && pk / DEG < 240); line.push('rolls ' + (pk / DEG).toFixed(0) + '°/s');
  console.log('   ' + line.join('; ')); ok('performance sits where the published figures for the class are'); }

// 9. approach: speed grows with the square root of weight, sink follows the 3.5 degree path over the moving deck
{ const at = m => { const p = { fuel: m - 11300, rockets: 0, bombs: 0, rounds: 0 }; return Sim.onSpeed(p) / KT; }; near(at(15119) / at(13000), Math.sqrt((15119 * G - 3500) / (13000 * G - 3500)), 1e-6, 'weight law'); assert(at(15119) > 128 && at(15119) < 142, 'approach speed ' + at(15119));
  const st = Sim.newState({}, 'free', 5, { hdg: 0, sea: 0 }); Sim.place(st, { l: -2000 }); const p = st.plane, close = Math.hypot(p.vx - Math.sin(st.own.hdg) * st.own.v, p.vy - Math.cos(st.own.hdg) * st.own.v); near(-p.vz / close, Math.tan(3.5 * DEG), 1e-6, 'path'); const eye = Sim.bodyPoint(p, AF.eye), hk = Sim.bodyPoint(p, AF.hook);
  // where the hook crosses the ramp when the eye rides the centre of the ball
  const run = (Sim.LENS.l + 0) * Math.tan(3.5 * DEG) + Sim.LENS.h, ramp = run + (Math.tan(3.5 * DEG)) * 0 - (eye.z - hk.z) - (Sim.LENS.l - Sim.LENS.l) + (5.3 + 6.6) * -Math.tan(3.5 * DEG) + 0; const down = ramp / Math.tan(3.5 * DEG);
  assert(ramp > 3.2 && ramp < 5.2, 'hook over the ramp ' + ramp); assert(down > 60 && down < 82, 'hook comes down at ' + down);
  ok('on speed at ' + at(15119).toFixed(0) + ' kt for 15.1 t and ' + at(13000).toFixed(0) + ' kt for 13 t; ' + (-p.vz / FT * 60).toFixed(0) + ' ft/min down; centred ball clears the ramp by ' + (ramp / FT).toFixed(1) + ' ft and puts the hook ' + down.toFixed(0) + ' m along, between wires 2 (64) and 3 (76)'); }

// 10. fuel burn and engine response
{ const st = free({ v: 200, z: 100, tidy: true }); let f0; fly(st, hold(0, 100, { lever: 0 }), 6); const idle = st.plane.flow; let t80 = 0; const t0 = st.t; fly(st, hold(0, 100, { lever: 0.8 }), 8, s => { if (!t80 && s.plane.n > 0.8) t80 = s.t - t0; }); const mil = st.plane.flow; fly(st, hold(0, 100, { lever: 1 }), 4); const ab = st.plane.flow;
  assert(t80 > 0.8 && t80 < 4, 'spool ' + t80); assert(mil > 1.6 && mil < 2.6 && ab > 6 && ab < 10, mil + ' ' + ab); ok('engines take ' + t80.toFixed(1) + ' s from idle to 80 %; they burn ' + (idle * 3600 / 0.4536).toFixed(0) + ' lb/h idling, ' + (mil * 3600 / 0.4536).toFixed(0) + ' dry and ' + (ab * 3600 / 0.4536).toFixed(0) + ' with afterburner'); }
console.log('all ' + n + ' physics checks passed');
