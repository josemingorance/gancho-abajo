
  // ----- drawing on the glass: every stroke goes down twice, dark then green, so it reads against sky and sea -----
  function ink(path, color, width, dash) {
    ctx.setLineDash(dash || []); ctx.lineWidth = (width || 1.6) + 2.2; ctx.strokeStyle = 'rgba(3,18,10,.38)'; ctx.stroke(path);
    ctx.lineWidth = width || 1.6; ctx.strokeStyle = color || C.hud; ctx.stroke(path); ctx.setLineDash([]);
  }
  function text(s, x, y, size, align, color, weight) {
    ctx.font = `${weight || 700} ${size}px ${FONT_M}`; ctx.textAlign = align || 'left'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(3,18,10,.5)'; ctx.strokeText(s, x, y); ctx.fillStyle = color || C.hud; ctx.fillText(s, x, y);
  }
  const seg = (P, a, b) => { P.moveTo(a[0], a[1]); P.lineTo(b[0], b[1]); };
  const shipFar = (p, t) => Math.hypot(t.x - p.x, t.y - p.y);
  // Screen position of a direction given in world axes, or null behind the eye.
  function toward(d) { const z = dot(d, cam.f); if (z < 0.05) return null; return [cam.cx + cam.F * dot(d, cam.r) / z, cam.cy - cam.F * dot(d, cam.u) / z]; }
  function inBody(p, x, y, z) { const r = cross(p.f, p.u); return [p.f[0] * x + r[0] * y + p.u[0] * z, p.f[1] * x + r[1] * y + p.u[1] * z, p.f[2] * x + r[2] * y + p.u[2] * z]; }

  // The instruments that every view shows somehow: what the pilot must know to stay alive.
  function drawHud(p, now) {
    const st = state, flying = p.state === 'fly', landing = Sim.landingLaw(p), a = Sim.approach(st), deg = p.alpha / DEG, kt = p.kcas / KT, ft = Math.max(0, (p.z - Sim.REST) / FT), air = flying && !p.wow;
    const bore = toward(p.f), ppd = cam.F * DEG, H = fx.head || [0, 0, 0];
    // the combining glass, or on a narrow screen the whole width
    let g = null;
    if (bore) {
      const pts = [[0.56, -0.142, -0.175], [0.56, 0.142, -0.175], [0.50, 0.142, 0.088], [0.50, -0.142, 0.088]].map(q => toward(unit(inBody(p, q[0] - H[0], q[1] - H[1], q[2] - H[2]))));
      if (pts.every(Boolean)) g = { pts, x0: Math.min(pts[0][0], pts[3][0]), x1: Math.max(pts[1][0], pts[2][0]), y0: Math.min(pts[2][1], pts[3][1]), y1: Math.max(pts[0][1], pts[1][1]) };
    }
    const narrow = view.w < 620 || view.h < 460, away = !g || bore[0] < 40 || bore[0] > view.w - 40 || bore[1] < 40 || bore[1] > view.h - 40;
    if (narrow && g) { const hw = Math.min(view.w / 2 - 10, 190), my = bore[1]; g.x0 = bore[0] - hw; g.x1 = bore[0] + hw; g.y0 = Math.max(view.top + 4, my - 118); g.y1 = Math.min(view.tall ? view.h - 330 : view.h - 26, my + 150, g.y1 + 4); g.pts = null; }
    if (ui.outside || away) {
      drawVisor(p, kt, ft, deg);
      // the light and the angle lamps come along outside, so a landing can be flown from there
      if (air && landing) drawIndexer(view.w / 2 - 300, view.top + 96, deg, now);
      if (air && p.gearPos > 0.5 && a.d > 20 && a.d < 2700 && Math.abs(a.c) < 420 && Math.abs(a.off) < 0.7) drawLens(view.w / 2 - 380, view.top + 108, 0.8, a, now);
      return drawPrompt(p, a, view.tall ? view.h * 0.5 : view.h - 58, now);
    }

    ctx.save();
    if (g.pts) { ctx.beginPath(); g.pts.forEach((q, i) => (i ? ctx.lineTo : ctx.moveTo).call(ctx, q[0], q[1])); ctx.closePath(); ctx.clip(); }
    const vel = Math.hypot(p.vx, p.vy, p.vz), dir = air && vel > 30 ? [p.vx / vel, p.vy / vel, p.vz / vel] : p.f, away2 = toward(dir);
    const path = away2 ? [clamp(away2[0], g.x0 + 24, g.x1 - 24), clamp(away2[1], g.y0 + 46, g.y1 - 32)] : [bore[0], bore[1]];      // the foot of the glass belongs to the mode
    const held = away2 && Math.abs(away2[0] - path[0]) + Math.abs(away2[1] - path[1]) > 1;       // it would be off the glass: drawn broken at the edge
    // the posts of the glass lean in towards its foot, and what is written beside them follows
    const edge = g.edge = g.pts ? (y, right) => { const [t, b] = right ? [g.pts[2], g.pts[1]] : [g.pts[3], g.pts[0]]; return t[0] + (b[0] - t[0]) * clamp((y - t[1]) / (b[1] - t[1] || 1), 0, 1); } : (y, right) => right ? g.x1 : g.x0;
    const yb = clamp(bore[1] - 0.6 * ppd, g.y0 + 58, g.y1 - 110);                // the line of the speed and height boxes
    drawLadder(p, dir, g, ppd, (x, y) => y < yb - 34 || y > yb + 100 || (x > g.x0 + 86 && x < g.x1 - 102));      // its figures keep clear of theirs
    // flight-path marker: where the plane is really going, not where it points
    const m = new Path2D(), R = 6.5; m.arc(path[0], path[1], R, 0, 7); seg(m, [path[0] - R, path[1]], [path[0] - R - 9, path[1]]); seg(m, [path[0] + R, path[1]], [path[0] + R + 9, path[1]]); seg(m, [path[0], path[1] - R], [path[0], path[1] - R - 7]);
    if (air || p.gs > 25) ink(m, C.hud, 1.9, held ? [3, 3] : null);
    // waterline: where the nose points
    if (landing || !air) { const w = new Path2D(), [x, y] = bore; w.moveTo(x - 17, y); w.lineTo(x - 8, y); w.lineTo(x - 4, y + 6); w.lineTo(x, y); w.lineTo(x + 4, y + 6); w.lineTo(x + 8, y); w.lineTo(x + 17, y); ink(w, C.hud, 1.5); }
    if (air && landing) {
      // the bracket sits where the marker belongs at approach angle of attack: marker low in it, slow; high in it, fast
      const y = bore[1] + ONSPEED * ppd + (path[1] - (bore[1] + deg * ppd)), h = 1.5 * ppd, x = path[0] - R - 20, b = new Path2D(); b.moveTo(x + 7, y - h); b.lineTo(x, y - h); b.lineTo(x, y + h); b.lineTo(x + 7, y + h); seg(b, [x, y], [x + 7, y]); ink(b, C.hud, 1.7);
    }
    if (air && a.d > -40 && a.d < 14000 && Math.abs(a.off) < 1.3 && (landing || p.gear)) {
      // landing beam: fly the marker to the crossing of the two bars
      const lx = path[0] - clamp(a.line * 0.9, -5, 5) * ppd, gy = path[1] + clamp(a.ball * 3.2, -5, 5) * ppd, n = new Path2D(); seg(n, [lx, path[1] - 4.4 * ppd], [lx, path[1] + 4.4 * ppd]); seg(n, [path[0] - 4.4 * ppd, gy], [path[0] + 4.4 * ppd, gy]); ink(n, C.hud, 1.3, [9, 5]);
    }
    if (flying && !landing && !p.wow && p.gearPos < 0.2) drawSight(p, bore, g);
    drawTape(p, g, a);
    drawMarks(p, g);

    // speed on the left, height on the right, and the small print under them
    const fs = narrow ? 13 : 15, small = narrow ? 11 : 12, xl = y => edge(y, 0) + 10, xr = y => edge(y, 1) - 10, boxed = (x, value, right) => { const w = fs * 3.7, x0 = right ? x - w : x, b = new Path2D(); b.rect(x0, yb - fs * 0.8, w, fs * 1.6); ink(b, C.hud, 1.4); text(value, x0 + w - 5, yb + 1, fs, 'right'); };
    boxed(xl(yb), String(Math.round(kt)), false); boxed(xr(yb), fmt(ft), true);
    { const w = fs * 3.7, h = fs * 1.6; tip(xl(yb), yb - h / 2, w, h, 'VELOCIDAD', 'Nudos'); tip(xr(yb) - w, yb - h / 2, w, h, 'ALTITUD', 'Pies sobre el mar'); tip(path[0] - 17, path[1] - 13, 34, 26, 'VECTOR DE VUELO', 'Hacia dónde va de verdad el avión'); const tw = Math.min(g.x1 - g.x0 - 30, view.tall ? 230 : 300); tip((g.x0 + g.x1) / 2 - tw / 2, g.y0 + 2, tw, 34, 'RUMBO', 'En decenas de grados. El triángulo es tu barco'); }
    const L = ['α ' + dec(clamp(deg, -20, 60), 1), 'M ' + dec(p.mach, 2), 'G ' + dec(p.nz, 1)]; if (fx.gmax > 2.5) L.push('  ' + dec(fx.gmax, 1)); if (landing && Math.abs(p.trim - ONSPEED) > 0.3) L.push('T ' + dec(p.trim, 1));
    const rowY = i => yb + fs * 1.5 + 8 + i * (small + 4), topY = yb - fs * 0.8 - 10;
    L.forEach((s, i) => text(s, xl(rowY(i)), rowY(i), small));
    const WHAT = { 'α': ['ÁNGULO DE ATAQUE', 'Grados entre el ala y el aire. Para apontar, 8,1'], M: ['MACH', 'Fracción de la velocidad del sonido'], G: ['CARGA', 'Veces tu peso. Por encima de 7 se estrecha la vista'], ' ': ['CARGA MÁXIMA', 'La mayor de este vuelo'], T: ['COMPENSADOR', 'Ángulo que mantiene sin tocar la palanca'], R: ['RADIOALTÍMETRO', 'Pies sobre el agua o la cubierta'], C: ['TU BARCO', 'Distancia en millas'] };
    L.forEach((s, i) => { const k = WHAT[s[0]]; if (k) tip(xl(rowY(i)) - 2, rowY(i) - 8, 64, 16, k[0], k[1]); });
    text((p.vs >= 0 ? '+' : '−') + fmt(Math.abs(Math.round(p.vs / FT * 6) * 10)), xr(topY), topY, small, 'right');
    const low = ft < 5000 ? 'R ' + fmt(onOwnDeck(p) ? Math.max(0, (p.z - Sim.REST - DECK.z) / FT) : ft) : '', home = shipFar(p, st.own) / NM, R2 = [low, 'CASA ' + dec(home, 1)]; if (narrow || p.fuel < 1400) R2.push('COMB ' + dec(p.fuel / 1000, 1) + ' t'); if (st.enemy && !st.enemy.sunk && st.mode === 'play') R2.push('RIVAL ' + dec(shipFar(p, st.enemy) / NM, 1));
    R2.forEach((s, i) => s && text(s, xr(rowY(i)), rowY(i), small, 'right'));
    R2.forEach((s, i) => { if (!s) return; const k = s.startsWith('COMB') ? ['COMBUSTIBLE', 'Toneladas que quedan'] : s.startsWith('RIVAL') ? ['RIVAL', 'Distancia en millas'] : WHAT[s[0]]; if (k) tip(xr(rowY(i)) - 84, rowY(i) - 8, 86, 16, k[0], k[1]); });
    tip(xr(topY) - 60, topY - 8, 62, 16, 'VARIÓMETRO', 'Pies por minuto que subes o bajas');
    if (air && !landing) text(ARMS[p.weapon] + ' ' + [p.rounds, p.rockets, p.bombs][p.weapon], bore[0], g.y1 - 12, small + 1, 'center');
    else if (air) text(ASSIST[p.assist], bore[0], g.y1 - 12, small + 1, 'center');
    if (air && !landing && p.assist) text('GAS ' + Math.round(p.speedHold / KT), xl(topY), topY, small);
    ctx.restore();

    // the light and the angle-of-attack lamps: beside the glass, or on a phone under it or to its left
    const lens = air && p.gearPos > 0.5 && a.d > 20 && a.d < 2700 && Math.abs(a.c) < 420 && Math.abs(a.off) < 0.7, tall = narrow && view.tall;
    if (air && landing && !narrow) tip(g.x0 - 38, bore[1] + 5 * ppd - 34, 28, 68, 'ÁNGULO DE ATAQUE', 'Ámbar en el centro: vas a la velocidad justa');
    if (lens && !narrow) tip(g.x0 - 156, bore[1] - 86, 104, 144, 'BOLA', 'Ámbar entre las verdes: en la senda. Roja: bajo');
    if (air && landing) drawIndexer(tall ? (lens ? 88 : g.x0 + 10) : narrow ? g.x0 + 16 : g.x0 - 24, tall ? (lens ? g.y1 + 44 : g.y1 - 40) : narrow ? g.y1 - 38 : bore[1] + 5 * ppd, deg, now);
    if (lens) drawLens(tall ? 38 : narrow ? g.x0 - 40 : g.x0 - 104, tall ? g.y1 + 44 : narrow ? bore[1] + 14 : bore[1] - 20, tall ? 0.62 : narrow ? 0.72 : 1, a, now);
    if (p.brakePos > 0.2) text('AEROFRENO', bore[0], g.y0 + 52, small, 'center');
    if (mouse.on) { const q = new Path2D(), x = bore[0], y = bore[1], s = 46; q.arc(x + mouse.roll * s, y + mouse.pitch * s, 3.5, 0, 7); ink(q, C.lamp, 1.6); }
    drawPrompt(p, a, narrow ? g.y1 + 12 : g.y0 - 20, now);
  }
  function onOwnDeck(p) { const q = Sim.shipFrame(state.own, p); return Sim.onDeck(q.s, q.w) && p.z > DECK.z; }

  function drawLadder(p, dir, g, ppd, free) {
    const hd = Math.hypot(dir[0], dir[1]) > 0.08 ? Math.atan2(dir[0], dir[1]) : p.hdg, east = [Math.cos(hd), -Math.sin(hd), 0], mid = Math.asin(clamp(dir[2], -1, 1)) / DEG, base = Math.round(mid / 5) * 5, size = view.w < 620 ? 10 : 11;
    const at = (el, off) => { const e = el * DEG, t = Math.tan(off * DEG), c = Math.cos(e); return toward([Math.sin(hd) * c + east[0] * t, Math.cos(hd) * c + east[1] * t, Math.sin(e)]); };
    for (let e = base - 20; e <= base + 20; e += 5) {
      if (Math.abs(e) > 85) continue;
      const wide = e === 0 ? 13 : 5.2, gap = 2.0, l0 = at(e, -gap), l1 = at(e, -wide), r0 = at(e, gap), r1 = at(e, wide);
      if (!l0 || !l1 || !r0 || !r1 || Math.min(l0[1], r0[1]) < g.y0 + 44 || Math.max(l0[1], r0[1]) > g.y1 - 22) continue;      // the heading tape has the top of the glass, the mode its foot
      const P = new Path2D(); seg(P, l1, l0); seg(P, r0, r1);
      if (e !== 0) { const s = e > 0 ? -0.75 : 0.75, l2 = at(e + s, -gap), r2 = at(e + s, gap), T2 = new Path2D(); if (l2 && r2) { seg(T2, l0, l2); seg(T2, r0, r2); ink(T2, C.hud, 1.3); } }
      ink(P, C.hud, e === 0 ? 1.8 : 1.3, e < 0 ? [6, 5] : null);
      if (e) for (const [far, near] of [[r1, r0], [l1, l0]]) { const x = far[0] + (far[0] - near[0]) * 0.18, y = far[1] + (far[1] - near[1]) * 0.18; if (free(x, y)) text(String(Math.abs(e)), x, y, size, 'center'); }
    }
  }
  function drawTape(p, g) {
    const x = (g.x0 + g.x1) / 2, w = Math.min(g.x1 - g.x0 - 30, view.tall ? 230 : 300), y = g.y0 + 22, k = w / 50, deg = (p.hdg / DEG + 360) % 360, P = new Path2D(), marks = [];
    for (let d = Math.ceil((deg - 25) / 5) * 5; d <= deg + 25; d += 5) { const px = x + (d - deg) * k; seg(P, [px, y], [px, y - (d % 10 ? 4 : 8)]); if (d % 10 === 0) marks.push([px, String((((d % 360) + 360) % 360) / 10).padStart(2, '0')]); }
    ink(P, C.hud, 1.3); for (const m of marks) text(m[1], m[0], y - 16 > g.y0 - 4 ? y - 15 : y + 12, 11, 'center');
    const caret = (t, sign) => { const off = clamp(wrap(Math.atan2(t.x - p.x, t.y - p.y) - p.hdg) / DEG, -25, 25), px = x + off * k, c = new Path2D(); if (sign) { c.moveTo(px, y + 2); c.lineTo(px - 5, y + 10); c.lineTo(px + 5, y + 10); } else { c.moveTo(px, y + 2); c.lineTo(px - 5, y + 7); c.lineTo(px, y + 12); c.lineTo(px + 5, y + 7); } c.closePath(); ink(c, C.hud, 1.5); };
    caret(state.own, true); if (state.enemy && !state.enemy.sunk && state.mode === 'play') caret(state.enemy, false);
    const n = new Path2D(); seg(n, [x, y + 1], [x, y + 7]); ink(n, C.hud, 2);
  }
  // Boxes over what matters, or an arrow at the edge of the glass showing which way to turn for it.
  function drawMarks(p, g) {
    const list = []; if (shipFar(p, state.own) > 2600 && p.state === 'fly') list.push([state.own.x, state.own.y, DECK.z, 'home']);
    if (state.mode === 'play' && state.enemy && !state.enemy.sunk) list.push([state.enemy.x, state.enemy.y, DECK.z, 'rival']);
    if (state.mode === 'play') for (const f of state.foes) if (shipFar(p, f) < 14000) list.push([f.x, f.y, f.z, 'plane', f]);
    const row = [0, 0]; let bomber = null, bd = Infinity; for (const f of state.foes) { const d = shipFar(p, f); if (d < bd) { bd = d; bomber = f; } }
    for (const t of list) {
      const d = unit([t[0] - cam.x, t[1] - cam.y, t[2] - cam.z]), q = toward(d), P = new Path2D(), pad2 = 16;
      if (q && q[0] > g.x0 + pad2 && q[0] < g.x1 - pad2 && q[1] > g.y0 + 40 && q[1] < g.y1 - pad2) {
        const [x, y] = q, s = 9;
        if (t[3] === 'home') { P.moveTo(x - s, y + s * 0.7); P.lineTo(x - s, y - s * 0.3); P.lineTo(x, y - s * 1.1); P.lineTo(x + s, y - s * 0.3); P.lineTo(x + s, y + s * 0.7); P.closePath(); }
        else if (t[3] === 'rival') { P.moveTo(x, y - s * 1.2); P.lineTo(x + s * 1.2, y); P.lineTo(x, y + s * 1.2); P.lineTo(x - s * 1.2, y); P.closePath(); }
        else { P.rect(x - s, y - s, 2 * s, 2 * s); text(dec(Math.hypot(t[0] - cam.x, t[1] - cam.y, t[2] - cam.z) / NM, 1), x, y + s + 9, 10, 'center'); }
        ink(P, C.hud, 1.6);
      } else if (t[3] === 'plane' ? t[4] === bomber : t[3] !== 'home' || p.fuel < 1400 || state.mode !== 'play') {
        // not on the glass: an arrow at its foot, on the side to turn to, and how many degrees away it is
        const rx = dot(d, cam.r), k = rx < 0 ? 0 : 1, ang = Math.atan2(-dot(d, cam.u), rx), c = Math.cos(ang), s = Math.sin(ang), far = Math.acos(clamp(dot(d, p.f), -1, 1)) / DEG, step = 46 * row[k]++;
        const y = g.y1 - 34, x = k ? g.edge(y, 1) - 30 - step : g.edge(y, 0) + (view.touch && !view.tall ? 60 : 30) + step;
        P.moveTo(x + c * 13, y + s * 13); P.lineTo(x - c * 5 - s * 6, y - s * 5 + c * 6); P.lineTo(x - c * 1, y - s * 1); P.lineTo(x - c * 5 + s * 6, y - s * 5 - c * 6); P.closePath(); ink(P, C.hud, 1.4);
        text((t[3] === 'home' ? 'C ' : t[3] === 'rival' ? 'R ' : 'B ') + Math.round(far) + '°', x, y + 21, 10, 'center');
      }
    }
  }
  // Weapon aiming. Rockets and bombs: the ring is where they would land if let go now. Cannon: put the cross on the ring that leads the target.
  function drawSight(p, bore, g) {
    if (p.weapon === 0) {
      const c = new Path2D(), [x, y] = bore; seg(c, [x - 13, y], [x - 4, y]); seg(c, [x + 4, y], [x + 13, y]); seg(c, [x, y - 13], [x, y - 4]); seg(c, [x, y + 4], [x, y + 13]); ink(c, C.hud, 1.7);
      let best = null, bd = 3200; for (const f of state.foes) { const d = Math.hypot(f.x - p.x, f.y - p.y, f.z - p.z); if (d < bd) { bd = d; best = f; } }
      if (best) {
        const t = bd / 960, fx2 = Math.sin(best.hdg) * best.v, fy2 = Math.cos(best.hdg) * best.v, q = toward(unit([best.x + (fx2 - p.vx) * t - p.x, best.y + (fy2 - p.vy) * t - p.y, best.z - p.vz * t + 0.5 * Sim.G * t * t - p.z])), P = new Path2D();
        if (q) { P.arc(q[0], q[1], 15, -Math.PI / 2, -Math.PI / 2 + 2 * Math.PI * clamp(bd / 3200, 0.03, 1)); P.moveTo(q[0] + 1.5, q[1]); P.arc(q[0], q[1], 1.5, 0, 7); ink(P, C.hud, bd < 1300 ? 2.6 : 1.5); if (bd < 1300) text('DISPARA', q[0], q[1] - 26, 11, 'center'); }
      } else { const h = Sim.impact(state, 0); if (h) { const q = toward(unit([h.x - cam.x, h.y - cam.y, h.z - cam.z])), P = new Path2D(); if (q) { P.arc(q[0], q[1], 9, 0, 7); ink(P, C.hud, 1.5); } } }
      return;
    }
    if (!(p.weapon === 1 ? p.rockets : p.bombs)) return;
    const e = state.enemy, near = e && !e.sunk && shipFar(p, e) < 9000, h = Sim.impact(state, near ? DECK.z : 0);
    if (!h) return;
    const q = toward(unit([h.x - cam.x, h.y - cam.y, h.z - cam.z])), P = new Path2D(), on = near && (() => { const s = Sim.shipFrame({ x: e.x + Math.sin(e.hdg) * e.v * h.t, y: e.y + Math.cos(e.hdg) * e.v * h.t, hdg: e.hdg }, h); return s.s > -8 && s.s < DECK.len + 8 && Math.abs(s.w) < 44; })();
    if (!q) return;
    const y = Math.min(q[1], g.y1 - 66), x = clamp(q[0], g.x0 + 20, g.x1 - 20);
    P.arc(x, y, 13, 0, 7); P.moveTo(x + 1.6, y); P.arc(x, y, 1.6, 0, 7); if (p.weapon === 2) seg(P, [x, y - 13], [bore[0], Math.max(g.y0 + 40, bore[1])]);
    ink(P, C.hud, on ? 2.8 : 1.6, q[1] > g.y1 - 66 ? [5, 4] : null); text(on ? 'SUELTA' : dec(h.t, 1) + ' s', x + 19, y, 11);
  }
  // Angle-of-attack lights beside the glass: green, too slow; amber ring, on speed; red, too fast.
  function drawIndexer(x, y, deg, now) {
    const lit = [deg > 8.8, deg > 6.9 && deg < 9.3, deg < 7.4], col = ['#4dff7c', '#ffb638', '#ff5a45'];
    ctx.fillStyle = 'rgba(12,14,13,.72)'; ctx.fillRect(x - 13, y - 33, 26, 66);
    [0, 1, 2].forEach(i => {
      const P = new Path2D(), cy = y + (i - 1) * 21; if (i === 1) P.arc(x, cy, 6, 0, 7); else { const s = i === 0 ? 1 : -1; P.moveTo(x - 7, cy - 5 * s); P.lineTo(x, cy + 5 * s); P.lineTo(x + 7, cy - 5 * s); }
      ctx.lineWidth = 3.4; ctx.strokeStyle = lit[i] ? col[i] : 'rgba(120,130,122,.28)'; ctx.stroke(P);
    });
  }
  // The landing light through a magnifier: the ball against its row of green lights.
  function drawLens(x, y, k, a, now) {
    const h = 58 * k, w = 13 * k, wave = state.lso.wave, blink = Math.floor(now / 170) % 2 === 0;
    ctx.fillStyle = 'rgba(12,14,13,.78)'; ctx.beginPath(); ctx.rect(x - 52 * k, y - h - 8, 104 * k, 2 * h + 28); ctx.fill();
    ctx.fillStyle = '#060807'; ctx.fillRect(x - w, y - h, 2 * w, 2 * h);
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { ctx.fillStyle = '#4dff7c'; ctx.beginPath(); ctx.arc(x + s * (w + (6 + i * 7.5) * k), y, 2.7 * k, 0, 7); ctx.fill(); }
    const b = a.ball / 0.75;
    if (!wave && Math.abs(b) < 1.15) { const by = y - clamp(b, -1, 1) * (h - 8 * k), c = b < -0.62 ? '#ff4a36' : '#ffb52e', q = ctx.createRadialGradient(x, by, 0, x, by, 11 * k); q.addColorStop(0, '#fff4d0'); q.addColorStop(0.35, c); q.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = q; ctx.fillRect(x - w, by - 11 * k, 2 * w, 22 * k); }
    for (const s of [-1, 1]) for (const v of [-0.62, 0.62]) { ctx.fillStyle = wave && blink ? '#ff3b26' : 'rgba(120,40,30,.45)'; ctx.beginPath(); ctx.arc(x + s * (w + 9 * k), y + v * h, 4.2 * k, 0, 7); ctx.fill(); }
    text(wave ? 'AL AIRE' : Math.abs(b) >= 1.15 ? (b > 0 ? 'ALTO' : 'BAJO') : dec(a.d / NM, 2) + ' NM', x, y + h + 10, 10.5, 'center', wave ? '#ff8a75' : C.ink);
  }
  // Looking away from the glass, or from outside, the helmet still shows the essentials.
  function drawVisor(p, kt, ft, deg) {
    const y = view.top + 18, x = view.w / 2, s = view.w < 620 ? 13 : 15, w = Math.min(230, view.w / 2 - 40);
    text(Math.round(kt) + ' KT', x - w, y, s); text(fmt(ft) + ' FT', x + w, y, s, 'right'); text(String(Math.round((p.hdg / DEG + 360) % 360)).padStart(3, '0') + '°', x, y, s, 'center');
    text('α ' + dec(clamp(deg, -20, 60), 1), x - w, y + s + 5, 12); text('G ' + dec(p.nz, 1), x + w, y + s + 5, 12, 'right');
    if (p.state === 'fly' && Sim.landingLaw(p) && !p.wow) text(ASSIST[p.assist], x, y + s + 5, 12, 'center');
    // what the panel would say, in one line
    const lamp = (label, on, mid) => [label, on ? (mid ? C.lamp : '#7dffa8') : '#6f7d74'], row = [lamp('TREN', p.gearPos > 0.98, false), lamp(p.flap === 1 ? 'FLAPS ½' : 'FLAPS', p.flap > 0, p.flap === 1), lamp('GANCHO', p.hook, false), lamp('FRENO', p.brakePos > 0.2, true), ['MOTOR ' + Math.round(p.lever * 100) + ' %', p.ab > 0.02 ? C.lamp : '#e8efe9'], ['COMB ' + dec(p.fuel / 1000, 1) + ' t', p.fuel < 900 ? '#ff9a88' : '#e8efe9']];
    ctx.font = `700 12px ${FONT_M}`; const gap = 16, wide = row.reduce((n, q) => n + ctx.measureText(q[0]).width + gap, -gap); let rx = x - wide / 2; const ry = y + s + 26;
    ctx.fillStyle = 'rgba(14,16,14,.55)'; ctx.fillRect(rx - 10, ry - 10, wide + 20, 20);
    for (const q of row) { text(q[0], rx, ry + 1, 12, 'left', q[1]); rx += ctx.measureText(q[0]).width + gap; ctx.font = `700 12px ${FONT_M}`; }
  }

  // ----- the controls on the panel: a name and a state by each, a ring under the mouse, and what else the mouse points at -----
  const SWITCH = {
    gear: ['TREN', 'Tren de aterrizaje', 'G', p => p.gear ? 'ABAJO' : 'ARRIBA', p => p.gear],
    flaps: ['FLAPS', 'Flaps: arriba, medio, todo', 'F', p => FLAPS[p.flap], p => p.flap > 0],
    assist: ['AYUDA', 'Ayuda: gas automático y senda', 'T', p => Sim.landingLaw(p) ? ASSIST[p.assist] : p.assist ? 'GAS AUTO' : 'MANUAL', p => p.assist > 0],
    salute: ['CATAPULTA', 'Saludo: dispara la catapulta', 'Intro', p => p.state !== 'cat' ? '—' : !p.ready ? 'ESPERA' : p.n < 0.93 ? 'SIN MOTOR' : 'LISTA', p => p.state === 'cat' && p.ready && p.n >= 0.93],
    hook: ['GANCHO', 'Gancho de apontaje', 'H', p => p.hook ? 'ABAJO' : 'ARRIBA', p => p.hook],
    weapon: ['ARMA', 'Selector de armas', 'X', p => ARMS[p.weapon], () => false],
    dump: ['VACIAR', 'Vaciado de combustible', 'J', p => p.dump ? 'ABIERTO' : 'CERRADO', p => p.dump],
    auto: ['AUTO', 'Apontaje automático: vuelve y aterriza solo', 'Y', () => ui.land ? 'ATERRIZA' : 'APAGADO', () => ui.land],
    map: ['MAPA', 'Mapa: ampliar para verlo todo', 'N', () => '', () => false]
  };
  const leverAngles = p => ({ gear: p.gear ? -0.7 : 0.7, hook: p.hook ? -0.7 : 0.7, flaps: [0.7, 0, -0.7][p.flap], assist: [0.7, 0, -0.7][p.assist], weapon: [0.7, 0, -0.7][p.weapon], dump: p.dump ? -0.7 : 0.7, salute: 0, auto: 0 });
  let spots = [], tips = [];
  const tip = (x, y, w, h, title, body) => tips.push({ x, y, w, h, title, body });
  function switchAt(x, y) { let best = null, bd = 1; for (const q of spots) { const d = Math.max(Math.abs(x - q.x) / q.w, Math.abs(y - q.y) / q.h); if (d < bd) { bd = d; best = q.k; } } return best; }
  function tipAt(x, y) { for (let i = tips.length - 1; i >= 0; i--) { const t = tips[i]; if (x >= t.x && x <= t.x + t.w && y >= t.y && y <= t.y + t.h) return t; } return null; }
  function drawSwitches(p) {
    const H = fx.head || [0, 0, 0], spot = (x, y, z) => toward(unit(inBody(p, x - H[0], y - H[1], z - H[2])));
    spots = [];
    for (const s of Gfx.SWITCHES) {
      const side = Math.sign(s.y), q = spot(s.x, s.y + side * 0.040, s.z), t = spot(s.x, s.y + side * 0.070, s.z); if (!q || !t) continue;
      const m = cam.F / Math.hypot(s.x, s.y, s.z), L = SWITCH[s.k], on = L[4](p), size = clamp(m * 0.0085, 8, 13), w = m * 0.074, h = m * 0.022;      // pixels to a metre at that distance
      if (q[0] < -80 || q[0] > view.w + 80 || q[1] < -40 || q[1] > view.h + 40) continue;
      spots.push({ k: s.k, x: q[0], y: q[1], w, h });
      if (ui.hover === s.k) { const b = new Path2D(); b.rect(q[0] - w, q[1] - h, 2 * w, 2 * h); ink(b, C.lamp, 2); }
      text(L[0], t[0], t[1] - size * 0.62, size, 'center', C.lamp); text(L[3](p), t[0], t[1] + size * 0.62, size, 'center', on ? '#7dffa8' : '#e8efe9');
    }
    // the rest of what is in the cockpit, for the mouse to ask about
    const quad = (k, title, body) => { const [a, b, z0, z1] = Gfx.SCREENS[k], c = [spot(Gfx.panelX(z1), a, z1), spot(Gfx.panelX(z0), b, z0)]; if (c[0] && c[1]) tip(c[0][0], c[0][1], c[1][0] - c[0][0], c[1][1] - c[0][1], title, body); };
    quad('left', 'MOTORES', 'Vueltas, gas, poscombustión, empuje y combustible'); quad('centre', 'SITUACIÓN', 'Tu barco en ámbar, el rival y sus bombarderos en rojo'); quad('right', 'ARMAS', 'Munición y estado de tren, flaps y gancho'); quad('strip', 'LUCES', 'Tren, flaps, gancho y avisos');
    const knob = (x, y, z, title, body) => { const q = spot(x, y, z), r = cam.F * 0.06; if (q) tip(q[0] - r, q[1] - r, 2 * r, 2 * r, title, body); };
    knob(0.36, 0, -0.44, 'PALANCA', 'Flechas, ratón con M o joystick'); knob(0.10 + 0.22 * p.lever, -0.36, -0.50, 'MANDO DE GASES', 'W y S, o la rueda del ratón');
  }
  // What the mouse is on: a line or two by the pointer. With L, every name at once.
  function drawTips() {
    if (ui.labels) {
      const put = [];                                    // a name that would cover another moves up a line
      for (const t of tips) {
        ctx.font = `700 10px ${FONT_M}`; const w = ctx.measureText(t.title).width + 8, x = clamp(t.x + t.w / 2 - w / 2, 2, view.w - w - 2); let y = Math.max(view.top + 8, t.y - 9);
        for (let i = 0; i < 6 && put.some(q => x < q[0] + q[2] + 2 && x + w + 2 > q[0] && Math.abs(y - q[1]) < 15); i++) y -= 15;
        put.push([x, y, w]); ctx.fillStyle = 'rgba(14,16,14,.8)'; ctx.fillRect(x, y - 7, w, 14); text(t.title, x + 4, y + 1, 10, 'left', C.lamp);
      }
    }
    if (!ui.point || look.drag) return;
    const [mx, my] = ui.point, k = ui.hover, t = k ? null : tipAt(mx, my); if (!k && !t) return;
    const a = k ? SWITCH[k][1] : t.title, b = k ? 'Clic o tecla ' + SWITCH[k][2] : t.body; ctx.font = `700 12px ${FONT_M}`;
    const w = Math.max(ctx.measureText(a).width, ctx.measureText(b).width) + 18, x = clamp(mx + 16, 4, view.w - w - 4), y = clamp(my + 22, view.top + 4, view.h - 44);
    ctx.fillStyle = 'rgba(14,16,14,.92)'; ctx.fillRect(x, y, w, 40); const e = new Path2D(); e.rect(x, y, w, 40); ink(e, C.lamp, 1);
    text(a, x + 9, y + 13, 12, 'left', C.lamp); text(b, x + 9, y + 29, 11, 'left', '#e8efe9', 400);
  }

  // ----- the map: a small one in the corner, nose up, and a big one with north up that opens over the picture -----
  function drawMini(p) {
    const small = view.w < 620 || view.h < 460, r = small ? (view.tall ? 34 : 30) : 62, x = view.w - r - 12, y = view.top + r + (small ? 6 : 12);
    ctx.fillStyle = 'rgba(6,12,9,.68)'; ctx.beginPath(); ctx.arc(x, y, r + 3, 0, 7); ctx.fill();
    const span = drawScope(ctx, p, x, y, r, false);
    if (ui.hover === 'map') { const b = new Path2D(); b.arc(x, y, r + 4, 0, 7); ink(b, C.lamp, 2); }
    if (!small) { ctx.font = `700 10px ${FONT_M}`; const s = span + ' MI · ' + hint('N: MAPA', 'TOCA: MAPA', 'VISTA LARGA: MAPA'), w = ctx.measureText(s).width + 10; ctx.fillStyle = 'rgba(6,12,9,.68)'; ctx.fillRect(x - w / 2, y + r + 6, w, 15); text(s, x, y + r + 14, 10, 'center', '#9fd9b4'); }
    spots.push({ k: 'map', x, y, w: r + 4, h: r + 4 });
  }
  function drawMap(p) {
    const st = state, own = st.own, e = st.mode === 'play' && st.enemy && !st.enemy.sunk ? st.enemy : null, foes = st.mode === 'play' ? st.foes : [];
    const S = Math.min(view.w - 32, view.h - view.top - 40, 680), cx = view.w / 2, cy = view.top + (view.h - view.top) / 2 + 4, x0 = cx - S / 2, y0 = cy - S / 2;
    // everything that matters fits, with room to spare; never closer than three miles across
    const all = [p, own].concat(e ? [e] : [], foes), xs = all.map(q => q.x), ys = all.map(q => q.y), mx = (Math.min(...xs) + Math.max(...xs)) / 2, my = (Math.min(...ys) + Math.max(...ys)) / 2;
    const half = Math.max(3 * NM, (Math.max(...xs) - Math.min(...xs)) / 2 * 1.22 + 1.2 * NM, (Math.max(...ys) - Math.min(...ys)) / 2 * 1.22 + 1.2 * NM), k = S / 2 / half;
    const at = q => [cx + (q.x - mx) * k, cy - (q.y - my) * k], miles = q => dec(shipFar(p, q) / NM, 1) + ' MI';
    ctx.save(); ctx.fillStyle = 'rgba(8,13,11,.93)'; ctx.fillRect(x0, y0, S, S); const frame = new Path2D(); frame.rect(x0, y0, S, S); ink(frame, '#5d7a69', 1.5); ctx.beginPath(); ctx.rect(x0, y0, S, S); ctx.clip();
    // a grid in whole miles
    const step = [1, 2, 5, 10, 20, 50].find(v => half / NM / v <= 4) || 100, g = new Path2D();
    for (let i = Math.ceil((mx - half) / (step * NM)); i * step * NM < mx + half; i++) { const X = cx + (i * step * NM - mx) * k; g.moveTo(X, y0); g.lineTo(X, y0 + S); }
    for (let i = Math.ceil((my - half) / (step * NM)); i * step * NM < my + half; i++) { const Y = cy - (i * step * NM - my) * k; g.moveTo(x0, Y); g.lineTo(x0 + S, Y); }
    ink(g, 'rgba(125,255,168,.13)', 1);
    const tag = (s, x, y, col) => { ctx.font = `700 11px ${FONT_M}`; const w = ctx.measureText(s).width + 8, X = clamp(x, x0 + w / 2 + 4, x0 + S - w / 2 - 4), Y = clamp(y, y0 + 12, y0 + S - 12); ctx.fillStyle = 'rgba(8,13,11,.82)'; ctx.fillRect(X - w / 2, Y - 8, w, 16); text(s, X, Y + 1, 11, 'center', col); };
    const ship = (q, col) => { const [X, Y] = at(q); ctx.save(); ctx.translate(X, Y); ctx.rotate(q.hdg); ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(0, -13); ctx.lineTo(5, -6); ctx.lineTo(5, 11); ctx.lineTo(-5, 11); ctx.lineTo(-5, -6); ctx.closePath(); ctx.fill(); ctx.restore(); return [X, Y]; };
    // our ship, with the way in: the landing course runs out astern
    { const A = at(Sim.landPoint(own, 0, 0)), B = at(Sim.landPoint(own, -8 * NM, 0)), l = new Path2D(); l.moveTo(A[0], A[1]); l.lineTo(B[0], B[1]); ink(l, SC.a, 1.4, [8, 6]); const M = at(Sim.landPoint(own, -4 * NM, 0)); tag('APROXIMACIÓN', M[0], M[1] + 14, SC.a);
      const [X, Y] = ship(own, SC.a); tag(own.name.toUpperCase() + ' · ' + miles(own), X, Y - 24, SC.a); }
    if (e) { const [X, Y] = ship(e, SC.r), ring = new Path2D(); ring.arc(X, Y, Sim.FLAK_RANGE * k, 0, 7); ink(ring, 'rgba(255,106,85,.75)', 1.3, [5, 5]); tag(e.name.toUpperCase() + ' · ' + miles(e), X, Y - 24, SC.r); tag('ANTIAÉREA', X, Y + Sim.FLAK_RANGE * k + 12, 'rgba(255,150,130,.95)'); }
    foes.forEach((f, i) => { const [X, Y] = at(f); ctx.save(); ctx.translate(X, Y); ctx.rotate(f.hdg); ctx.fillStyle = SC.r; ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(6, 6); ctx.lineTo(-6, 6); ctx.closePath(); ctx.fill(); ctx.restore(); const l = new Path2D(), O = at(own); l.moveTo(X, Y); l.lineTo(O[0], O[1]); ink(l, 'rgba(255,106,85,.35)', 1, [2, 6]); if (i < 3) tag('BOMBARDERO · ' + miles(f), X, Y + 18, SC.r); });
    // the line to what has to be done, and ourselves on top
    const o = objective(p), P0 = at(p);
    if (o.at) { const T0 = at(o.at), l = new Path2D(); l.moveTo(P0[0], P0[1]); l.lineTo(T0[0], T0[1]); ink(l, 'rgba(255,194,74,.8)', 1.6); }
    ctx.save(); ctx.translate(P0[0], P0[1]); ctx.rotate(p.hdg); ctx.fillStyle = SC.w; ctx.beginPath(); ctx.moveTo(0, -13); ctx.lineTo(9, 9); ctx.lineTo(0, 4); ctx.lineTo(-9, 9); ctx.closePath(); ctx.fill(); ctx.strokeStyle = '#0a100d'; ctx.lineWidth = 1.5; ctx.stroke(); ctx.restore();
    tag('TÚ · ' + String(Math.round((p.hdg / DEG + 360) % 360)).padStart(3, '0') + '° · ' + fmt(Math.max(0, (p.z - Sim.REST) / FT)) + ' FT', P0[0], P0[1] + 24, SC.w);
    ctx.restore();
    // what the map says about itself: north, scale, the task and how to shut it
    text('MAPA', x0 + 14, y0 + 18, 15, 'left', C.lamp); text('OBJETIVO: ' + o.what, x0 + 78, y0 + 18, 12, 'left', '#e8efe9');
    { const nx = x0 + S - 26, ny = y0 + 34, n = new Path2D(); n.moveTo(nx, ny - 16); n.lineTo(nx + 7, ny + 6); n.lineTo(nx, ny + 1); n.lineTo(nx - 7, ny + 6); n.closePath(); ctx.fillStyle = SC.g; ctx.fill(n); text('N', nx, ny + 18, 12, 'center', SC.g); }
    { const len = step * NM * k, bx = x0 + 16, by = y0 + S - 20, b = new Path2D(); b.moveTo(bx, by - 5); b.lineTo(bx, by); b.lineTo(bx + len, by); b.lineTo(bx + len, by - 5); ink(b, SC.g, 1.5); text(step + ' MI', bx + len / 2, by - 11, 11, 'center', SC.g); }
    text(hint('N, Esc o un clic lo cierran', 'Un toque lo cierra', 'Vista mantenida o B lo cierran'), x0 + S - 14, y0 + S - 16, 11, 'right', '#9aa79f', 400);
  }

  // ----- what to do now, where it is and how far: always in sight, so that nobody gets lost -----
  function objective(p) {
    const st = state, own = st.own, e = st.enemy, rival = st.mode === 'play' && e && !e.sunk, armed = p.rockets + p.bombs > 0;
    if (p.state === 'cat' || p.state === 'stroke') return { what: 'DESPEGA', how: p.state === 'stroke' || p.go > 0 ? 'Manos fuera hasta dejar la cubierta' : hint('W: motor al tope · Intro: saluda', 'Motor al tope y saluda', 'RT: motor al tope · A: saluda') };
    if (p.wow) return p.wire ? { what: 'SUELTA EL CABLE', how: hint('H sube el gancho', 'Sube el gancho', '← sube el gancho') } : { what: 'A LA CATAPULTA', how: hint('Rueda hasta la catapulta 1, o pulsa R', 'Rueda hasta la catapulta 1, o Remolque', 'Rueda hasta la catapulta 1, o pulsa L3') };
    if (st.mode === 'school') return { what: 'APONTA', at: own, how: 'Bola ámbar entre las verdes' };
    if (st.mode === 'free') return { what: 'VUELO LIBRE', at: own, how: 'Tu barco, por si quieres volver' };
    if (rival && armed && p.fuel > 900) return { what: 'ATACA AL ' + e.name.toUpperCase(), at: e, how: p.gearPos > 0.2 ? 'Sube el tren: con él fuera no disparas' : 'Cohetes y bombas al barco, cañón a los bombarderos' };
    return { what: 'VUELVE Y APONTA', at: own, how: rival && !armed ? 'Sin cohetes ni bombas: a rearmar' : p.fuel <= 900 ? 'Queda poco combustible' : 'Tren, flaps y gancho abajo al llegar' };
  }
  function drawObjective(p) {
    const o = objective(p), x = 12, y = view.top + 10, w = 348, h = o.how ? 74 : 56, t = o.at;
    let line = '', rel = 0, miles = 0;
    if (t) {
      rel = wrap(Math.atan2(t.x - p.x, t.y - p.y) - p.hdg) / DEG; miles = shipFar(p, t) / NM;
      line = (Math.abs(rel) < 6 ? 'DE FRENTE' : 'GIRA A LA ' + (rel > 0 ? 'DERECHA ' : 'IZQUIERDA ') + Math.round(Math.abs(rel)) + '°') + ' · ' + dec(miles, 1) + ' MI';
    }
    ctx.fillStyle = 'rgba(14,16,14,.74)'; ctx.fillRect(x, y, w, h); const edge = new Path2D(); edge.rect(x, y, 3, h); ctx.fillStyle = C.lamp; ctx.fill(edge);
    text('OBJETIVO', x + 12, y + 12, 10, 'left', '#9aa79f'); text(o.what, x + 12, y + 30, 15, 'left', C.lamp);
    if (line) text(line, x + 12, y + 49, 12, 'left', '#e8efe9'); else if (o.how) text(o.how, x + 12, y + 49, 11, 'left', '#e8efe9', 400);
    if (line && o.how) text(o.how, x + 12, y + 65, 10.5, 'left', '#b9c4bc', 400);
    if (!t) return;
    // a needle: up is straight ahead
    { const cx = x + w - 26, cy = y + 28, a = rel * DEG, s = Math.sin(a), c = Math.cos(a), n = new Path2D(); n.arc(cx, cy, 17, 0, 7); ink(n, '#56635b', 1);
      const k = new Path2D(); k.moveTo(cx + s * 15, cy - c * 15); k.lineTo(cx - s * 7 + c * 6, cy + c * 7 + s * 6); k.lineTo(cx - s * 2, cy + c * 2); k.lineTo(cx - s * 7 - c * 6, cy + c * 7 - s * 6); k.closePath(); ctx.fillStyle = C.lamp; ctx.fill(k); }
    // and out in the world: a mark on it, or an arrow at the rim of the picture pointing to it
    const d = unit([t.x - cam.x, t.y - cam.y, DECK.z + 14 - cam.z]), q = toward(d), name = (t.name || '').toUpperCase() + ' · ' + dec(miles, 1) + ' MI', m = 80;
    if (q && q[0] > m && q[0] < view.w - m && q[1] > view.top + 96 && q[1] < view.h - 110) {
      if (miles < 1.5) return;                          // close in, the ship itself is plain to see
      const b = new Path2D(), r = 17; for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { b.moveTo(q[0] + sx * r, q[1] + sy * (r - 8)); b.lineTo(q[0] + sx * r, q[1] + sy * r); b.lineTo(q[0] + sx * (r - 8), q[1] + sy * r); }
      ink(b, C.lamp, 2); text(name, q[0], q[1] - r - 10, 11, 'center', C.lamp);
    } else {
      let rx = dot(d, cam.r), uy = dot(d, cam.u); const l = Math.hypot(rx, uy); if (l < 0.02) { rx = 1; uy = 0; } else { rx /= l; uy /= l; }
      const cx = view.w / 2, cy = view.top + (view.h - view.top) * 0.46, ax = clamp(cx + rx * view.w * 0.40, 70, view.w - 70), ay = clamp(cy - uy * (view.h - view.top) * 0.34, view.top + 110, view.h - 120), k = new Path2D();
      k.moveTo(ax + rx * 20, ay - uy * 20); k.lineTo(ax - rx * 9 - uy * 13, ay + uy * 9 - rx * 13); k.lineTo(ax - rx * 2, ay + uy * 2); k.lineTo(ax - rx * 9 + uy * 13, ay + uy * 9 + rx * 13); k.closePath();
      ctx.fillStyle = 'rgba(14,16,14,.6)'; ctx.beginPath(); ctx.arc(ax, ay, 27, 0, 7); ctx.fill(); ctx.fillStyle = C.lamp; ctx.fill(k);
      ctx.font = `700 11px ${FONT_M}`; const tw = ctx.measureText(name).width + 12, tx = clamp(ax, tw / 2 + 6, view.w - tw / 2 - 6); ctx.fillStyle = 'rgba(14,16,14,.7)'; ctx.fillRect(tx - tw / 2, ay + 31, tw, 16); text(name, tx, ay + 40, 11, 'center', C.lamp);
    }
  }

  // One line of plain advice, only when there is something to do about it.
  function drawPrompt(p, a, y, now) {
    if (ui.land) { const s = 'APONTAJE AUTOMÁTICO: ' + ({ home: 'VUELTA AL BARCO', final: 'EN LA SENDA', around: 'OTRA VUELTA', taxi: 'RODANDO A LA CATAPULTA' }[state.ap.phase] || 'EN MARCHA') + ' · CUALQUIER MANDO LO QUITA', size = view.w < 620 ? 11 : 14; ctx.font = `700 ${size}px ${FONT_M}`; const w = Math.min(view.w - 12, ctx.measureText(s).width + 20); ctx.fillStyle = 'rgba(14,16,14,.78)'; ctx.fillRect(view.w / 2 - w / 2, y - size * 0.9, w, size * 1.8); text(s, view.w / 2, y + 1, size, 'center', '#7dffa8'); }
    let s = '', bad = false; const key = usingPad() ? { h: '← ', g: '↑ ', f: '↓ ' } : view.touch ? { h: '', g: '', f: '' } : { h: 'H ', g: 'G ', f: 'F ' }, play = ui.mode === 'play', kt = p.kcas / KT;
    const flying = p.state === 'fly' && !p.wow, rel = Math.hypot(p.vx - Math.sin(state.own.hdg) * state.own.v, p.vy - Math.cos(state.own.hdg) * state.own.v);
    if (p.state === 'cat') s = p.go > 0 ? 'SALUDO DEVUELTO: MANOS FUERA, QUE SALES' : !p.ready ? 'EN CATAPULTA · REPOSTANDO Y REARMANDO' : p.n < 0.93 ? hint('W: MOTOR AL TOPE', 'SUBE EL MOTOR AL TOPE', 'RT: MOTOR AL TOPE') : hint('INTRO: SALUDA Y SALES', 'PULSA SALUDA Y SALES', 'A: SALUDA Y SALES');
    else if (p.out > 0) { s = 'SIN VISIÓN POR EXCESO DE G'; bad = true; }
    else if (flying) {
      const vs = -p.vs, pull = vs > 12 && !Sim.landingLaw(p) && p.z < vs * 2.2 + vs * vs / 55 + 25;
      if (p.stall) { s = 'PÉRDIDA: PALANCA ADELANTE Y MOTOR'; bad = true; }
      else if (pull) { s = 'TIRA · TIRA'; bad = true; if (now - (fx.betty || 0) > 700 && play) { fx.betty = now; Snd.warn(); } }
      else if (p.fast) { s = 'EXCESO DE VELOCIDAD CON EL TREN FUERA'; bad = true; }
      else if (a.d > 0 && a.d < 7000 && a.d > 900 && p.z < 900 && Math.abs(p.roll) < 1 && Math.abs(a.off) < 0.5 && Math.abs(a.c) < 900 && !(p.gear && p.flap === 2 && p.hook) && !(state.mode === 'play' && state.enemy && !state.enemy.sunk && p.rockets + p.bombs > 0)) s = !p.gear && kt > 255 ? 'PARA APONTAR: BAJA DE 250 NUDOS · ' + hint('S MOTOR ATRÁS · B FRENO', 'MOTOR ATRÁS Y FRENO', 'LT MOTOR ATRÁS · B FRENO') : 'PARA APONTAR: ' + [!p.gear && key.g + 'TREN', p.flap !== 2 && key.f + 'FLAPS', !p.hook && key.h + 'GANCHO'].filter(Boolean).join(' · ');
      else if (Sim.landingLaw(p) && p.assist === 0 && a.d > 300 && a.d < 5000 && Math.abs(a.c) < 500 && state.traps < 2) s = 'MOTOR: ALTURA · PALANCA: ÁNGULO (α 8,1)';
    } else if (p.state === 'fly' && p.wow) {
      if (p.wire && rel < 1) s = state.mode === 'school' ? 'ENGANCHADO' : hint('H: SUBE EL GANCHO', 'SUBE EL GANCHO', '←: SUBE EL GANCHO');
      else if (!p.wire && rel < 14 && state.mode !== 'school') {
        const q = Sim.shipFrame(state.own, p), err = Sim.wrap(p.hdg - state.own.hdg) / Sim.DEG, tow = hint('R: REMOLQUE', 'REMOLQUE', 'L3: REMOLQUE');
        if (Math.hypot(q.s - Sim.CAT.s, q.w - Sim.CAT.w) < 9) s = Math.abs(err) >= 15 ? 'EN LA CATAPULTA, PERO TORCIDO: MORRO A LA ' + (err > 0 ? 'IZQUIERDA' : 'DERECHA') + ' O ' + tow : p.lever >= 0.05 ? 'EN LA CATAPULTA: MOTOR AL RALENTÍ' : rel > 0.6 ? 'EN LA CATAPULTA: FRENA' : 'CASI EN LA CATAPULTA: UN POCO MÁS O ' + tow;
        else s = hint('RUEDA HASTA LA CATAPULTA 1: A D GIRAN, B FRENA · R: REMOLQUE', 'RUEDA HASTA LA CATAPULTA 1 O PULSA REMOLQUE', 'RUEDA HASTA LA CATAPULTA 1: LA PALANCA GIRA, B FRENA · L3: REMOLQUE');
      }
      else if (!p.wire && rel > 25 && p.hook) { s = 'LARGO: MOTOR A FONDO'; bad = true; }
    }
    if (ui.land) s = '';
    if (fx.call && fx.call.life > 0) { text(CAST[fx.call.who || 'lso'].tag + ': ' + fx.call.text.toUpperCase(), view.w / 2, y - 22, view.w < 620 ? 13 : 15, 'center', fx.call.bad ? '#ff9a88' : C.lamp); }
    if (s && (!bad || Math.floor(now / 260) % 3)) {
      const size = view.w < 620 ? 11 : 14; ctx.font = `700 ${size}px ${FONT_M}`; const w = Math.min(view.w - 12, ctx.measureText(s).width + 20);
      ctx.fillStyle = 'rgba(14,16,14,.78)'; ctx.fillRect(view.w / 2 - w / 2, y - size * 0.9, w, size * 1.8); text(s, view.w / 2, y + 1, size, 'center', bad ? '#ff9a88' : C.lamp);
    }
    ctx.font = `700 12px ${FONT_M}`;
    fx.toasts.forEach((t, i) => {
      const y = view.top + (ui.outside ? 88 : view.w < 620 ? 62 : 14) + i * 20, w = ctx.measureText(t.text).width + 16;
      ctx.globalAlpha = Math.min(1, t.life / 0.5); ctx.fillStyle = 'rgba(14,16,14,.62)'; ctx.fillRect(view.w / 2 - w / 2, y - 9, w, 18);
      text(t.text, view.w / 2, y + 1, 12, 'center', t.bad ? '#ff9a88' : C.lamp);
    });
    ctx.globalAlpha = 1;
  }

  // ----- the screens on the instrument panel, repainted a few times a second -----
  const pc = document.createElement('canvas'), px = pc.getContext('2d'); pc.width = 1024; pc.height = 512;
  let panelT = 0;
  const SC = { g: '#7dffa8', a: '#ffc24a', r: '#ff6a55', w: '#e8efe9', d: '#3e5a4a' };
  function ptext(s, x, y, size, color, align) { px.font = `700 ${size}px ${FONT_M}`; px.textAlign = align || 'left'; px.textBaseline = 'middle'; px.fillStyle = color || SC.g; px.fillText(s, x, y); }
  // The plan view: nose up, our ship with its landing course, theirs, and their bombers.
  function drawScope(c, p, x, y, r, big) {
    const own = state.own, far = shipFar(p, own), foe = state.mode === 'play' && state.enemy && !state.enemy.sunk ? shipFar(p, state.enemy) : 0, span = [4, 8, 16, 32, 64].find(v => v * NM * 0.9 > Math.max(far, Math.min(foe, 40000), 2500)) || 64, k = r / (span * NM), sh = Math.sin(p.hdg), ch = Math.cos(p.hdg);
    const at = (wx, wy) => { const dx = wx - p.x, dy = wy - p.y; return [x + (dx * ch - dy * sh) * k, y - (dx * sh + dy * ch) * k]; };
    c.save(); c.beginPath(); c.arc(x, y, r, 0, 7); c.clip(); c.lineWidth = big ? 2 : 1; c.strokeStyle = SC.d; c.beginPath(); c.arc(x, y, r / 2, 0, 7); c.stroke();
    for (let d = 0; d < 360; d += 30) { const a = d * DEG - p.hdg, s = Math.sin(a), q = -Math.cos(a); c.strokeStyle = SC.g; c.beginPath(); c.moveTo(x + s * r, y + q * r); c.lineTo(x + s * r * 0.93, y + q * r * 0.93); c.stroke(); if (big) { c.font = `700 19px ${FONT_M}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = SC.g; c.fillText(d === 0 ? 'N' : d === 90 ? 'E' : d === 180 ? 'S' : d === 270 ? 'O' : String(d / 10), x + s * r * 0.82, y + q * r * 0.82); } }
    const A = Sim.landPoint(own, 0, 0), B = Sim.landPoint(own, -9 * NM, 0), a0 = at(A.x, A.y), b0 = at(B.x, B.y); c.strokeStyle = SC.a; c.setLineDash([7, 6]); c.beginPath(); c.moveTo(a0[0], a0[1]); c.lineTo(b0[0], b0[1]); c.stroke(); c.setLineDash([]);
    const mark = (t, col, s, kind) => { let [u, v] = at(t.x, t.y); const d = Math.hypot(u - x, v - y), m = r - s - 2; if (d > m) { u = x + (u - x) * m / d; v = y + (v - y) * m / d; } c.fillStyle = col; if (kind === 1) { const a = t.hdg - p.hdg; c.save(); c.translate(u, v); c.rotate(a); c.fillRect(-s * 0.45, -s, s * 0.9, 2 * s); c.restore(); } else { c.beginPath(); c.arc(u, v, s, 0, 7); c.fill(); } };
    const z = big ? 11 : 4.5; mark(own, SC.a, z, 1); if (foe) mark(state.enemy, SC.r, z, 1); if (state.mode === 'play') for (const f of state.foes) mark(f, SC.r, z * 0.5, 0);
    c.strokeStyle = SC.w; c.lineWidth = big ? 3 : 1.5; const s = big ? 13 : 5; c.beginPath(); c.moveTo(x, y - s); c.lineTo(x, y + s); c.moveTo(x - s, y); c.lineTo(x + s, y); c.stroke(); c.restore();
    c.strokeStyle = SC.g; c.lineWidth = big ? 2 : 1; c.beginPath(); c.arc(x, y, r, 0, 7); c.stroke();
    return span;
  }
  function drawPanel(p) {
    const W = 341, H = 340, flying = p.state === 'fly'; px.fillStyle = '#030605'; px.fillRect(0, 0, 1024, 512);
    // left: engines and fuel
    ptext('MOTORES', W / 2, 20, 19, SC.g, 'center');
    const bar = (x, v, label, unitText, warn) => { px.strokeStyle = SC.d; px.lineWidth = 2; px.strokeRect(x, 50, 34, 150); px.fillStyle = warn ? SC.a : SC.g; px.fillRect(x + 3, 197 - 144 * clamp(v, 0, 1), 28, 144 * clamp(v, 0, 1)); ptext(label, x + 17, 216, 17, SC.g, 'center'); ptext(unitText, x + 17, 237, 18, SC.w, 'center'); };
    const rpm = 63 + 37 * p.n; bar(34, (rpm - 50) / 55, 'N1', rpm.toFixed(0)); bar(104, p.lever, 'GAS', Math.round(p.lever * 100) + '', p.lever > MIL + 0.02); bar(174, p.ab, 'PC', p.ab > 0.02 ? Math.round(p.ab * 100) + '' : '—', p.ab > 0.02); bar(244, p.thrust / 160000, 'kN', Math.max(0, p.thrust / 1000).toFixed(0));
    ptext('FLUJO', 20, 274, 18); ptext(fmt(p.flow * 60) + ' kg/min', W - 14, 274, 20, SC.w, 'right'); ptext('COMB', 20, 302, 18); ptext(fmt(p.fuel) + ' kg', W - 14, 302, 24, p.fuel < 900 ? SC.r : p.fuel < 1400 ? SC.a : SC.w, 'right');
    const mins = p.flow > 0.05 ? p.fuel / p.flow / 60 : 0; ptext(p.dump ? 'VACIANDO' : 'QUEDAN ' + (mins > 99 ? '+99' : mins.toFixed(0)) + ' min', W / 2, 328, 16, p.dump ? SC.a : SC.g, 'center');
    // centre: where everything is
    const cx = W * 1.5, span = drawScope(px, p, cx, 178, 138, true), a = Sim.approach(state); ptext(String(Math.round((p.hdg / DEG + 360) % 360)).padStart(3, '0') + '°', cx, 20, 24, SC.w, 'center'); ptext(span + ' NM', W + 12, 20, 17); ptext('RUMBO ' + String(Math.round(((state.own.hdg - Sim.ANGLE) / DEG + 720) % 360)).padStart(3, '0'), 2 * W - 10, 328, 16, SC.a, 'right'); ptext(dec(Math.max(0, shipFar(p, state.own)) / NM, 1) + ' NM', W + 12, 328, 16, SC.a);
    // right: stores and switches
    const ox = 2 * W + 1; ptext('ARMAS', ox + W / 2, 20, 19, SC.g, 'center'); px.strokeStyle = SC.g; px.lineWidth = 2; px.beginPath(); px.moveTo(ox + 171, 44); px.lineTo(ox + 184, 84); px.lineTo(ox + 282, 128); px.lineTo(ox + 282, 142); px.lineTo(ox + 184, 136); px.lineTo(ox + 200, 168); px.lineTo(ox + 142, 168); px.lineTo(ox + 158, 136); px.lineTo(ox + 60, 142); px.lineTo(ox + 60, 128); px.lineTo(ox + 158, 84); px.closePath(); px.stroke();
    [['CÑ', p.rounds], ['CO', p.rockets], ['BO', p.bombs]].forEach((q, i) => { const x = ox + 60 + i * 111, sel = p.weapon === i; ptext(q[0] + ' ' + q[1], x, 196, 22, q[1] ? (sel ? SC.w : SC.g) : SC.r, 'center'); if (sel) { px.strokeStyle = SC.w; px.strokeRect(x - 52, 181, 104, 30); } });
    [['TREN', p.gearPos > 0.98 ? 'ABAJO' : p.gearPos < 0.02 ? 'ARRIBA' : '· · ·', p.gearPos > 0.98 ? SC.g : p.gearPos < 0.02 ? SC.w : SC.a], ['FLAPS', FLAPS[p.flap], p.flap ? SC.g : SC.w], ['GANCHO', p.hook ? 'ABAJO' : 'ARRIBA', p.hook ? SC.g : SC.w], ['PESO', dec(p.mass / 1000, 1) + ' t', SC.w]].forEach((q, i) => { ptext(q[0], ox + 24, 236 + i * 26, 19); ptext(q[1], ox + W - 20, 236 + i * 26, 20, q[2], 'right'); });
    // the strip under the glass: lamps
    const lamp = (x, w, s, on, col) => { px.fillStyle = on ? col : '#141a17'; px.fillRect(x, 352, w, 62); ptext(s, x + w / 2, 384, 25, on ? '#08110c' : '#4d5f55', 'center'); }; px.fillStyle = '#080b0a'; px.fillRect(0, 340, 573, 172);
    lamp(10, 176, 'TREN', p.gearPos > 0.98, SC.g); lamp(198, 176, p.flap === 1 ? 'MEDIO' : 'FLAPS', p.flap > 0, p.flap === 1 ? SC.a : SC.g); lamp(386, 176, 'GANCHO', p.hook, SC.g);
    const caution = p.hp < Sim.params(state.up, state.mode).hp ? 'DAÑOS' : p.fuel < 900 ? 'COMBUSTIBLE' : p.fast ? 'VELOCIDAD' : p.stall ? 'PÉRDIDA' : ''; px.fillStyle = caution ? SC.a : '#141a17'; px.fillRect(10, 428, 552, 68); ptext(caution || 'SIN AVISOS', 286, 463, 32, caution ? '#1b1205' : '#4d5f55', 'center');
    Gfx.panel(pc);
  }

  // ----- smoke, fire, water and lights -----
  function puff(kind, x, y, z, r, life, n, spread, vx, vy, vz) {
    for (let i = 0; i < n; i++) fx.puffs.push({ kind, x: x + (Math.random() - 0.5) * spread, y: y + (Math.random() - 0.5) * spread, z: Math.max(0.5, z + (Math.random() - 0.5) * spread * 0.5), r: r * (0.6 + Math.random() * 0.8), life: life * (0.6 + Math.random() * 0.5), max: life * 1.1, seed: 1 + Math.random() * 6, vx: vx || 0, vy: vy || 0, vz: (vz || 0) + (kind === 'smoke' ? 3.5 : kind === 'foam' ? 2 : 0) });
    if (fx.puffs.length > 420) fx.puffs.splice(0, fx.puffs.length - 420);
  }
  function paintFx(p, own, sw, back) {
    for (const q of fx.puffs) {
      const k = clamp(q.life / q.max, 0, 1), grow = q.kind === 'flash' ? 1.3 - 0.5 * k : 2 - 1.1 * k, r = q.r * grow;
      if (q.kind === 'flash') Gfx.sprite(q.x, q.y, q.z, r, [k, 0.62 * k, 0.22 * k, 0.15 * k]);
      else if (q.kind === 'spark') Gfx.sprite(q.x, q.y, q.z, r, [k, 0.8 * k, 0.4 * k, 0]);
      else if (q.kind === 'foam') { const a = 0.8 * k; Gfx.sprite(q.x, q.y, q.z, r, [0.86 * a, 0.92 * a, 0.95 * a, a], q.seed); }
      else if (q.kind === 'steam') { const a = 0.42 * k; Gfx.sprite(q.x, q.y, q.z, r, [0.92 * a, 0.94 * a, 0.95 * a, a], q.seed); }
      else { const a = 0.6 * Math.min(1, k * 1.6); Gfx.sprite(q.x, q.y, q.z, r, [0.13 * a, 0.12 * a, 0.12 * a, a], q.seed); }
    }
    const far = (x, y, z) => Math.hypot(x - cam.x, y - cam.y, z - cam.z);
    for (const s of state.shots) {
      const x = s.x - s.vx * back, y = s.y - s.vy * back, z = s.z - s.vz * back, d = far(x, y, z);
      if (s.kind === 0) Gfx.sprite(x, y, z, Math.max(0.12, d * 0.0021), [1, 0.74, 0.34, 0]);      // seen from behind, a tracer is only a dot
      if (s.kind === 0) Gfx.streak([x, y, z], [x - s.vx * 0.022, y - s.vy * 0.022, z - s.vz * 0.022], Math.max(0.10, d * 0.0011), [1, 0.78, 0.38, 0.1]);
      else if (s.kind === 1) { if (s.burn > 0) { Gfx.sprite(x, y, z, Math.max(0.7, d * 0.004), [1, 0.75, 0.4, 0]); Gfx.sprite(x, y, z, Math.max(0.25, d * 0.0015), [1, 1, 0.9, 0.6]); } else Gfx.streak([x, y, z], [x - s.vx * 0.004, y - s.vy * 0.004, z - s.vz * 0.004], Math.max(0.06, d * 0.0008), [0.05, 0.05, 0.05, 1]); }
      else { const l = Math.hypot(s.vx, s.vy, s.vz) || 1; Gfx.streak([x, y, z], [x - s.vx / l * 2.2, y - s.vy / l * 2.2, z - s.vz / l * 2.2], Math.max(0.2, d * 0.001), [0.07, 0.08, 0.06, 1]); }
    }
    // the light on the port edge, bright enough to be seen from a mile away
    const at = Sim.fromLand(LENS.l, LENS.c), base = Sim.shipPoint(own, at.s, at.w), z0 = Sim.deckHeight(sw, at.s, at.w) + LENS.h, d = far(base.x, base.y, z0), a = Sim.approach(state), ca = Math.cos(own.hdg - Sim.ANGLE), sa = Math.sin(own.hdg - Sim.ANGLE);
    if (d < 5200 && a.l < LENS.l) {
      const lamp = (side, h, r, c) => Gfx.sprite(base.x + ca * side, base.y - sa * side, z0 + h, Math.max(r, d * 0.0012), c), wave = state.lso.wave, blink = Math.floor(performance.now() / 170) % 2;
      for (const s of [-1, 1]) for (const o of [1.0, 1.55, 2.1]) lamp(s * o, 0, 0.18, [0.15, 0.95, 0.35, 0.7]);
      if (!wave && Math.abs(a.ball) < 0.86) lamp(0, clamp(a.ball / 0.75, -1, 1) * 1.05, 0.26, a.ball < -0.47 ? [1, 0.2, 0.12, 0.8] : [1, 0.72, 0.18, 0.8]);
      if (wave && blink) for (const s of [-1, 1]) lamp(s * 0.65, 0.7, 0.3, [1, 0.12, 0.08, 0.8]);
    }
    // shadows: ours on the deck or the sea, and the bombers' on the sea
    if (p.state !== 'dead') { const q = Sim.shipFrame(own, p), on = Sim.onDeck(q.s, q.w) && p.z > DECK.z, z = on ? Sim.deckHeight(sw, q.s, q.w) + 0.06 : 0.3, h = p.z - z, k = clamp(1 - h / (on ? 60 : 220), 0, 1); if (k > 0) { Gfx.shadow(p.x, p.y, z, p.f, 9 + h * 0.05, 2.1 + h * 0.05, 0.62 * k); Gfx.shadow(p.x - p.f[0] * 0.8, p.y - p.f[1] * 0.8, z + 0.01, p.f, 2.4 + h * 0.05, 6.4 + h * 0.05, 0.5 * k); } }
    // the plane's own fire and vapour, seen from outside
    if (ui.outside && p.state !== 'dead') {
      const P = (x, y, z) => { const q = Sim.bodyPoint(p, [x, y, z]); return [q.x, q.y, q.z]; };
      if (p.ab > 0.02) for (const s of [-0.56, 0.56]) for (let i = 0; i < 9; i++) { const k = 1 - i / 9, q = P(-7.25 - i * (0.25 + 0.42 * p.ab), s, -0.17), r = 0.30 + 0.34 * k + 0.05 * Math.random(); Gfx.sprite(q[0], q[1], q[2], r, [0.85 * k, 0.42 * k, 0.16 * k, 0]); if (i % 2 === 0) Gfx.sprite(q[0], q[1], q[2], r * 0.45, [0.5 * k, 0.55 * k, 0.75 * k, 0]); }
      if (p.state === 'fly' && p.nz > 4) { const v = clamp((p.nz - 4) / 3, 0, 1) * 0.32; for (const s of [-5.7, 5.7]) Gfx.streak(P(-1.5, s, 0.05), P(-15, s, -0.4), 0.12, [v, v, v, v]); }
      if (p.wire) { const i = Sim.WIRES[p.wire - 1], k = Sim.bodyPoint(p, Sim.AF.hook); for (const s of [-17, 17]) { const q = Sim.landPoint(own, i, s); Gfx.streak([q.x, q.y, Sim.deckHeight(sw, i, 0) + 0.1], [k.x, k.y, k.z + 0.1], 0.05, [0.03, 0.03, 0.03, 1]); } }
    }
  }

  function draw(now, dt) {
    const p = between(), back = p.back, own = Object.assign({}, state.own, { x: state.own.x - Math.sin(state.own.hdg) * state.own.v * back, y: state.own.y - Math.cos(state.own.hdg) * state.own.v * back });
    cam = aim(p, dt);
    const e = state.enemy, sw = Sim.swell(Object.assign({}, state, { t: state.t - back })), foe = e ? Object.assign({}, e, e.sunk ? {} : { x: e.x - Math.sin(e.hdg) * e.v * back, y: e.y - Math.cos(e.hdg) * e.v * back }) : null, foes = state.foes.map(f => Object.assign({}, f, { x: f.x - Math.sin(f.hdg) * f.v * back, y: f.y - Math.cos(f.hdg) * f.v * back }));
    if (view.ok && !Gfx.lost) {
      paintFx(p, own, sw, back);
      if (!ui.outside) { panelT -= dt; if (panelT <= 0) { panelT = 0.11; drawPanel(p); } }
      Gfx.render({ cam, t: state.t, own, foe, foes, sw, plane: p.state === 'dead' ? null : p, sea: state.sea, wave: state.mode === 'play' ? state.wave || 1 : 1 + meta.hour, shooter: shooterPose(p), inside: !ui.outside && p.state !== 'dead', levers: leverAngles(p), head: fx.head || [0, 0, 0], jbd: p.state === 'cat' || p.state === 'stroke' });
    }
    if (cv.width !== view.cw || cv.height !== view.ch) { cv.width = view.cw; cv.height = view.ch; }
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    ctx.clearRect(0, 0, view.w, view.h); ctx.lineJoin = 'round'; tips = [];
    const inside = !ui.outside && p.state !== 'dead' && ui.mode !== 'title';
    if (inside) drawSwitches(p); else spots = [];
    if (p.state !== 'dead' && ui.mode !== 'title') drawHud(p, now);
    else if (p.state !== 'dead' && view.w > 900) drawHud(p, now);
    if (ui.mode === 'play' && p.state !== 'dead' && view.w >= 620) drawObjective(p);
    if (ui.mode === 'play' && p.state !== 'dead') drawTips();
    if (ui.mode === 'play' && p.state !== 'dead') { drawMini(p); if (ui.map) drawMap(p); }
    // sight narrows and greys as blood leaves the head
    const grey = clamp((p.strain - 0.35) / 0.8, 0, 1), out = p.out > 0 ? 1 : 0;
    if (grey > 0 || out) { const R = Math.hypot(view.w, view.h) / 2, q = ctx.createRadialGradient(view.cx, view.cy, R * (0.75 - 0.7 * grey), view.cx, view.cy, R * (1.25 - 0.6 * grey)); q.addColorStop(0, `rgba(8,9,9,${out ? 0.93 : 0.25 * grey})`); q.addColorStop(1, `rgba(8,9,9,${out ? 0.98 : 0.96 * grey})`); ctx.fillStyle = q; ctx.fillRect(0, 0, view.w, view.h); }
    if (fx.flash > 0) { ctx.fillStyle = `rgba(232,69,44,${0.35 * fx.flash})`; ctx.fillRect(0, 0, view.w, view.h); }
    if (fx.fade > 0) { ctx.fillStyle = `rgba(9,11,9,${fx.fade})`; ctx.fillRect(0, 0, view.w, view.h); }
  }

  // ----- effects that live for a while -----
  // ----- the voices of the ship -----
  const radioQ = [];
  const radio = (who, text, clip, bad, wait) => radioQ.push({ who, text, clip, bad: !!bad, at: performance.now() + (wait || 0) * 1000 });
  function chatter(e) {
    const rival = state.mode === 'play' && state.enemy && !state.enemy.sunk;
    if (e.type === 'ready') { if (state.mode === 'free' && fx.lostFree) { fx.lostFree = false; if (meta.free !== 'cat') { freeStart(); return; } } radio('cat', '¡' + ME + ', en tensión! Motor a tope y me saludas.', 'cat-ready', false, 0.4); }
    else if (e.type === 'salute') { fx.salT = state.t; radio('cat', '¡Saludo recibido! ¡Agárrate!', 'cat-salute'); }
    else if (e.type === 'airborne') radio('boss', ME + ', en el aire.' + (rival ? ' Buena caza, y tráemelo entero.' : ' Buen despegue.'), rival ? 'boss-hunt' : 'boss-air', false, 1.2);
    else if (e.type === 'trap') radio('boss', ME + ' a bordo, cable ' + ['uno. Por los pelos.', 'dos. Vale.', 'tres. Así se hace.', 'cuatro. Un poco largo.'][e.wire - 1], 'boss-trap' + e.wire, false, 2.4);
    else if (e.type === 'bolter') radio('lso', '¡Bolter, bolter! ¡Motor a fondo y otra vuelta!', 'lso-bolter', true);
    else if (e.type === 'lowfuel') radio('ctl', ME + ', vas justo de combustible. Vuelve a casa ya.', 'ctl-fuel', true);
    else if (e.type === 'raid') radio('boss', '¡Atención! Bombarderos rumbo al barco.', 'boss-raid', true);
    else if (e.type === 'sunk') radio('boss', '¡Blanco hundido! Buen trabajo, ' + ME.toLowerCase() + '. Vuelve a casa.', 'boss-sunk', false, 1.5);
    else if (e.type === 'parked') radio('cat', ME + ', en la catapulta. Te rearmamos en un momento.', 'cat-parked', false, 0.6);
    else if (e.type === 'lost') { radioQ.length = 0; Snd.hush(); if (state.mode === 'free') fx.lostFree = true; }
  }
  // The catapult officer's pose: winding up while the engines run, then salute, deck and point, in step with the simulation's own wait.
  function shooterPose(p) {
    const t = state.t, d = fx.salT === undefined ? -1 : t - fx.salT;
    if (d >= 0 && d < 3.4) return d < 0.55 ? 3 : d < 1.05 ? 4 : 5;
    return p.state === 'cat' && p.ready && p.lever > 0.3 ? 1 + (Math.floor(t * 5) % 2) : 0;
  }

  // A flight the scripted pilot has flown any part of is for watching: it pays nothing and sets no record.
  const credit = pay => { if (!ui.assisted && pay) { meta.money += pay; saveMeta(); } };
  const toast = (s, bad) => { fx.toasts.unshift({ text: s, bad: !!bad, life: 2.6 }); if (fx.toasts.length > 4) fx.toasts.pop(); };
  let smokeT = 0;
  function tickFx(dt) {
    fx.shake = Math.max(0, fx.shake - dt * 1.7); fx.flash = Math.max(0, fx.flash - dt * 2.2);
    for (const q of fx.puffs) { q.life -= dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; }
    fx.puffs = fx.puffs.filter(q => q.life > 0);
    for (const t of fx.toasts) t.life -= dt;
    fx.toasts = fx.toasts.filter(t => t.life > 0); if (fx.call) fx.call.life -= dt;
    // the radio: one voice at a time, and nothing that has gone stale
    const nowT = performance.now(); while (radioQ.length && nowT - radioQ[0].at > 7000) radioQ.shift();
    if ((!fx.call || fx.call.life <= 0) && radioQ.length && nowT >= radioQ[0].at) { const r = radioQ.shift(); fx.call = { who: r.who, text: r.text, bad: r.bad, life: 1.3 + r.text.length * 0.05 }; const d = Snd.say(r.text, CAST[r.who], r.clip); if (d) fx.call.life = d + 0.35; }
    if (state.lso.on && !fx.lsoOn && ui.mode === 'play') radio('ctl', ME + ', a una milla. Canta la bola.', 'ctl-ball'); fx.lsoOn = state.lso.on;
    const p = state.plane; fx.gmax = p.state === 'fly' ? Math.max(fx.gmax, p.nz) : 1;
    // a short blackout hides the moves the game makes for you: to a new plane after a loss, to the catapult when towed
    const dark = p.state === 'dead' ? p.t < 2.2 : fx.tow > 0; fx.tow = Math.max(0, (fx.tow || 0) - dt);
    fx.fade = clamp(fx.fade + (dark && ui.mode === 'play' ? dt * 2.2 : -dt * 1.8), 0, 1);
    smokeT -= dt;
    if (smokeT <= 0) {
      smokeT = 0.09; const e = state.enemy, hurt = e && (e.sunk ? 1 : 1 - e.hp / e.hpMax);
      if (e && hurt > 0.25 && Math.random() < hurt) { const q = Sim.shipPoint(e, 60 + Math.random() * 190, (Math.random() - 0.5) * 30); puff('smoke', q.x, q.y, e.sunk ? Math.max(4, 26 - e.sinkT) : 26, 14 + 16 * hurt, 7, 1, 8, -3, 2, 7); if (Math.random() < 0.3) puff('flash', q.x, q.y, 24, 9, 0.5, 1, 6); }
      for (const s of state.shots) if (s.kind === 1 && s.t > 9) puff('steam', s.x, s.y, s.z, 1.6, 1.8, 1, 1);
      if (p.state === 'stroke' || p.state === 'cat') { const q = Sim.shipPoint(state.own, p.ds - 6 - Math.random() * Math.min(60, p.ds - Sim.CAT.s + 5), p.dw); puff('steam', q.x, q.y, DECK.z + 0.8, 1.7, 1.6, p.state === 'stroke' ? 3 : 1, 3, p.vx * 0.2, p.vy * 0.2, 1); }
      if (p.state === 'fly' && p.hp < Sim.params(state.up, state.mode).hp) puff('smoke', p.x - p.f[0] * 9, p.y - p.f[1] * 9, p.z - p.f[2] * 9, 1.6, 2, 1, 1);
    }
  }
  let bannerT = null;
  function banner(s, bad, long) {
    const el = $('banner');
    el.textContent = s; el.style.top = (view.top + (view.w < 620 ? 78 : 6)) + 'px'; el.className = 'banner on' + (bad ? ' bad' : '');
    clearTimeout(bannerT); bannerT = setTimeout(() => { el.className = 'banner' + (bad ? ' bad' : ''); }, long ? 6500 : 3600);
  }
  const passNote = e => 'Cable ' + e.wire + ' · ' + GRADE[e.mark] + (e.note.length ? ' · ' + e.note.map(q => FAULT[q[0]] + ' ' + (FAULT[q[1]] || '')).join(', ') : '');

  function handleEvents() {
    const live = ui.mode === 'play', school = state.mode === 'school', p = state.plane;
    for (const e of state.events) {
      // what happens out in the world is seen whoever is flying
      if (e.type === 'splash') { const k = [1, 2.6, 6][e.kind]; puff('foam', e.x, e.y, 1.5 * k, 2.2 * k, 0.8 + 0.25 * k, 2 + Math.round(k), 3 * k, 0, 0, 3 * k); }
      else if (e.type === 'spark') puff('spark', e.x, e.y, e.z, 1.6, 0.3, 2, 3);
      else if (e.type === 'blast') { const k = e.kind === 2 ? 1.8 : 1; puff('flash', e.x, e.y, e.z + 3, 13 * k, 0.5, 4, 14 * k); puff('smoke', e.x, e.y, e.z + 5, 14 * k, 5, 6, 18 * k); }
      else if (e.type === 'sunk') { puff('flash', e.x, e.y, e.z, 60, 1, 10, 230); puff('smoke', e.x, e.y, e.z, 50, 11, 18, 250); }
      else if (e.type === 'kill') { puff('flash', e.x, e.y, e.z, 15, 0.6, 4, 12); puff('smoke', e.x, e.y, e.z, 13, 4, 6, 16); }
      else if (e.type === 'aa') puff('spark', e.x, e.y, e.z, 5, 0.4, 3, 14);
      else if (e.type === 'flak') { puff('flash', e.x, e.y, e.z, 8, 0.2, 1, 0); puff('smoke', e.x, e.y, e.z, 10, 5, 3, 9); }
      else if (e.type === 'touch') { const q = Sim.landPoint(state.own, e.l, e.c); puff('smoke', q.x, q.y, DECK.z + 0.5, 1.2, 0.9, 4, 2, p.vx * 0.5, p.vy * 0.5); }
      if (!live) continue;
      chatter(e);
      if (e.type === 'launch') rumble(0.9, 0.7, 2300); else if (e.type === 'trap') rumble(1, 1, 700); else if (e.type === 'touch') rumble(clamp(e.sink / 5, 0.3, 1), 0.3, 220); else if (e.type === 'hit' || e.type === 'lost') rumble(1, 0.8, e.type === 'lost' ? 900 : 300); else if (e.type === 'shoot' && performance.now() - pad.shotT > 90) { pad.shotT = performance.now(); rumble(0, 0.4, 70); } else if (e.type === 'rocket' || e.type === 'bomb') rumble(0.4, 0.5, 160);
      if (e.type === 'shoot') { Snd.shot(); fx.shake = Math.max(fx.shake, 0.28); }
      else if (e.type === 'rocket') Snd.rocket(); else if (e.type === 'bomb') Snd.bomb();
      else if (e.type === 'launch') { Snd.launch(); fx.shake = 0.9; } else if (e.type === 'airborne') { Snd.clunk(); if (state.sunk + state.traps === 0) banner('En el aire. ' + hint('G: tren arriba · F: flaps arriba', 'Tren arriba y flaps arriba', 'Cruceta ↑: tren arriba · ↓: flaps arriba')); }
      else if (e.type === 'gear' || e.type === 'hook' || e.type === 'flaps') { Snd.clunk(); toast(e.type === 'gear' ? 'TREN ' + (e.down ? 'ABAJO' : 'ARRIBA') : e.type === 'hook' ? 'GANCHO ' + (e.down ? 'ABAJO' : 'ARRIBA') : 'FLAPS: ' + FLAPS[e.to]); }
      else if (e.type === 'weapon') { Snd.clunk(); toast(ARMS[e.weapon]); }
      else if (e.type === 'assist') { Snd.buy(); toast(e.landing ? 'APONTAJE ' + ASSIST[e.assist] : e.assist ? 'GAS AUTOMÁTICO: MANTIENE ' + Math.round(p.kcas / KT) + ' KT' : 'GAS MANUAL'); }
      else if (e.type === 'dump') toast(e.on ? 'VACIANDO COMBUSTIBLE' : 'VACIADO CERRADO');
      else if (e.type === 'ready') { Snd.ding(); banner('Listo en catapulta. ' + hint('W: motor al tope · Intro: saluda', 'Motor al tope y saluda', 'RT: motor al tope · A: saluda')); fx.gmax = 1; }
      else if (e.type === 'locked') toast('ARMAS BLOQUEADAS HASTA RECOGER EL TREN', true);
      else if (e.type === 'notyet') toast('AÚN NO: SIGUEN REARMANDO', true); else if (e.type === 'lowpower') toast('SIN MOTOR AL TOPE NO HAY SALIDA', true);
      else if (e.type === 'overspeed') { Snd.warn(); toast('DEMASIADO RÁPIDO PARA EL TREN', true); }
      else if (e.type === 'lowfuel') { Snd.warn(); banner('Combustible bajo: vuelve a casa', true); }
      else if (e.type === 'gloc') { Snd.warn(); toast('PÉRDIDA DE CONSCIENCIA', true); }
      else if (e.type === 'blast') { credit(e.pay); toast('IMPACTO +' + e.pay + ' €'); Snd.boom(); }
      else if (e.type === 'sunk') { credit(e.pay); banner(e.name + ' hundido: +' + fmt(e.pay) + ' €. Vuelve a cubierta', false, true); Snd.boom(); }
      else if (e.type === 'kill') { if (e.pay) { credit(e.pay); toast('DERRIBADO +' + e.pay + ' €'); } Snd.flak(); }
      else if (e.type === 'flak') Snd.flak();
      else if (e.type === 'hit') { fx.shake = 1; fx.flash = 1; toast('TOCADO · BLINDAJE ' + Math.max(0, e.hp), true); Snd.boom(); }
      else if (e.type === 'raid') { banner('Bombardero rival rumbo a tu barco', true); Snd.warn(); }
      else if (e.type === 'ownhit') { banner('Han alcanzado al Valdehierro · casco ' + Math.max(0, e.hp) + ' de 6', true); Snd.boom(); }
      else if (e.type === 'wave') { banner('Oleada ' + e.wave + ': localizado el portaaviones ' + e.name + ', a ' + dec(shipFar(p, state.enemy) / NM, 0) + ' millas', false, true); Snd.ding(); }
      else if (e.type === 'lso') { fx.call = { who: 'lso', text: LSO[e.word], bad: ['fuera', 'motor', 'gancho'].includes(e.word), life: 1.9 }; const d = Snd.say(LSO[e.word], CAST.lso, 'lso-' + e.word); if (d) fx.call.life = Math.max(1.2, d + 0.3); }
      else if (e.type === 'touch') { fx.shake = Math.max(fx.shake, clamp(e.sink / 5, 0.3, 1)); Snd.touch(clamp(e.sink / 7, 0, 1)); }
      else if (e.type === 'waveoff') note(1, 'F');
      else if (e.type === 'again') { fx.gmax = 1; fx.call = null; banner('Otra pasada: en la senda, con todo fuera'); }
      else if (e.type === 'bolter') { note(2.5, 'B'); banner('Largo: ningún cable. Motor y otra vuelta', true); }
      else if (e.type === 'trap') { credit(e.pay); fx.shake = 1; Snd.trap(); note(POINTS[e.mark], ui.land ? 'A' : String(e.wire)); if (ui.land && state.mode === 'school') ui.land = false; banner(passNote(e) + (e.pay ? ' · +' + e.pay + ' €' : ''), e.mark < 3, true); }
      else if (e.type === 'parked') { if (e.towed) fx.tow = 0.7; else if (e.pay) { credit(e.pay); toast('AL MILÍMETRO +' + e.pay + ' €'); } }
      else if (e.type === 'lost') {
        fx.shake = 1; fx.flash = 1; Snd.boom(); puff('flash', e.x, e.y, e.z, 9, 0.8, 6, 10); puff(e.why === 'agua' ? 'foam' : 'smoke', e.x, e.y, Math.max(1, e.z), 9, 4, 12, 14);
        if (school) note(0, '×'); banner(LOST[e.why] + (state.mode === 'play' ? ' · avión perdido, ' + e.strikes + ' de ' + state.maxStrikes : ''), true, true);
        dropInput(); if (ui.outside) look.home = false;
      } else if (e.type === 'over') endShift();
    }
    state.events.length = 0;
  }
  function note(points, mark) { board.push({ points, mark }); if (board.length > 14) board.shift(); paintBoard(); }
  function paintBoard() {
    const el = $('g-board'), mean = board.length ? board.reduce((s, q) => s + q.points, 0) / board.length : 0;
    el.innerHTML = board.map(q => `<i class="p${q.points >= 4 ? 4 : q.points >= 3 ? 3 : q.points > 0 ? 2 : 0}">${q.mark}</i>`).join('') || '—';
    $('g-mean').textContent = board.length ? dec(mean, 1) : '—';
  }
