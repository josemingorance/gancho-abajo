// A pilot with human limits: sees the world a quarter of a second late, works the keys in taps of at least 0.15 s, and those
// keys reach the plane through the same spring-loaded stick and the same slow throttle keys the page uses.
module.exports = (Sim, DT) => function human(st, opt) {
  const o = Object.assign({ delay: 15, hold: 9, dead: 0.12 }, opt), q = [], ax = {}; for (const k of ['roll', 'pitch', 'yaw']) ax[k] = { dir: 0, left: 0, rest: 0, pos: 0 };
  let thr = { dir: 0, left: 0, rest: 0 }, press = 0;
  return () => {
    q.push(Sim.autopilot(st)); const cmd = q.length > o.delay ? q.shift() : Object.assign({}, Sim.NO_INPUT); const out = Object.assign({}, Sim.NO_INPUT, { fire: cmd.fire, brake: cmd.brake });
    for (const k of ['roll', 'pitch', 'yaw']) { const a = ax[k], c = cmd[k];
      if (a.left > 0) a.left--; else if (a.rest > 0) { a.rest--; a.dir = 0; }
      else if (Math.abs(c) > o.dead) { const dur = Math.max(o.hold, Math.min(24, Math.round(Math.abs(c) * 24))); a.dir = Math.sign(c); a.left = dur; a.rest = Math.max(6, 24 - dur); } else a.dir = 0;
      a.pos = Sim.stick(a.pos, a.dir, DT); out[k] = a.pos; }
    // throttle: hold W or S until the lever is about where it is wanted, never for less than a tap
    if (typeof cmd.lever === 'number') { const err = cmd.lever - st.plane.lever;
      if (thr.left > 0) { thr.left--; if (thr.left < 1) { thr.dir = 0; thr.rest = 12; } }
      else if (thr.rest > 0) thr.rest--;
      else if (Math.abs(err) > 0.035) { thr.dir = Math.sign(err); thr.left = Math.max(5, Math.min(60, Math.round(Math.abs(err) / 0.42 * 60))); }
      out.thr = thr.dir; }
    if (press > 0) press--; else for (const k of ['gear', 'flaps', 'hook', 'assist', 'salute', 'tow', 'dump']) if (cmd[k]) { out[k] = true; press = 20; break; }
    if (press <= 0 && cmd.weapon !== false && cmd.weapon !== undefined) { out.weapon = cmd.weapon; press = 20; }
    return out; };
};
