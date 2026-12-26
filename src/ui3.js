
  // ----- gauges in the page -----
  const setText = (el, t) => { if (el.textContent !== t) el.textContent = t; };
  const MODE = { play: 'Misión', school: 'Escuela', free: 'Vuelo libre', demo: '—' };
  let dotsKey = '', headH = 0;
  const headEl = document.querySelector('.hud');
  function updateDom() {
    const live = ui.mode !== 'title', play = live && state.mode === 'play', p = state.plane, P = Sim.params(state.up, state.mode);
    setText($('g-mode'), !live ? 'En portada' : play && state.wave ? (view.w < 620 ? 'Oleada ' : 'Misión · oleada ') + state.wave : MODE[state.mode]);
    setText($('g-done'), String(play ? state.sunk : 0));
    setText($('g-money'), fmt(meta.money) + ' €');
    const lamps = $('g-strikes'), n = play ? state.strikes : 0;
    lamps.setAttribute('aria-label', n + ' de 3');
    [...lamps.children].forEach((el, i) => el.classList.toggle('on', i < n));
    $('box-strikes').hidden = $('box-done').hidden = live && !play;
    $('flight').hidden = ui.mode !== 'play';
    for (const id of ['box-hp', 'box-own', 'box-foe']) $(id).hidden = !play;
    if (headEl.offsetHeight !== headH) { headH = headEl.offsetHeight; resize(); }      // the header has gained or lost a row
    $('b-act').textContent = p.state === 'cat' ? 'Saluda' : state.mode === 'school' ? 'Repetir' : 'Remolque';
    if (!play) return;
    const key = P.hp + ':' + p.hp;
    if (key !== dotsKey) { dotsKey = key; $('f-hp').innerHTML = '<i class="on"></i>'.repeat(Math.max(0, p.hp)) + '<i></i>'.repeat(Math.max(0, P.hp - p.hp)); }
    setText($('f-own'), state.own.hp + '/' + state.own.hpMax);
    const e = state.enemy && !state.enemy.sunk ? state.enemy : null;
    setText($('f-foe'), e ? Math.ceil(e.hp) + '/' + e.hpMax : '—');
  }

  // ----- keys -----
  const VIEW_KEYS = ['home', 'zoom', 'view', 'labels', 'auto', 'mouse', 'map'];
  // Touching any flight control takes the plane back from the scripted pilot.
  function takeOver(k) { if ((ui.auto || ui.land) && !VIEW_KEYS.includes(k)) { ui.auto = ui.land = false; paintOptions(); banner('Tienes el avión'); } }
  window.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      if (ui.map) { ui.map = false; return; }           // the map shuts first
      if (performance.now() - (mouse.escT || -1e9) < 400) return;      // the same press that has just freed the mouse and paused
      if (pad.learn) { pad.learn = null; paintHelp(); } else if (ui.help) closeHelp(); else if (ui.shop) closeShop(); else setPaused(!ui.paused);
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const name = (e.key || '').toLowerCase(), hold = HOLD[name], tap = TAP[name];
    if (playing()) {
      // flight keys work whatever has the focus, and never scroll the page or press a button
      if (hold || tap || name === 'p' || name === 'k') e.preventDefault();
      if (e.repeat) return;
      ui.device = 'keys';
      if (hold) { takeOver(hold); press(hold); } else if (tap) { takeOver(tap); flick(tap); } else if (name === 'p') setPaused(true); else if (name === 'k') openHelp();
    } else if (name === 'k' && !ui.shop && !e.repeat) { if (ui.help) closeHelp(); else openHelp(); }
    else if (name === 'p' && ui.mode === 'play' && !ui.shop && !ui.help && !e.repeat) setPaused(false);
  }, true);
  window.addEventListener('keyup', e => {
    const k = HOLD[(e.key || '').toLowerCase()];
    if (!k) return;
    if (playing()) e.preventDefault();
    release(k);
  }, true);
  window.addEventListener('blur', dropInput);
  document.addEventListener('visibilitychange', () => {
    dropInput();
    if (document.hidden) { if (ui.mode === 'play' && !ui.paused) setPaused(true); Snd.run(null, 0); }
    else if (tilt.on) keepAwake(true);                  // a wake lock is dropped whenever the page is hidden
  });

  // ----- mouse and finger on the view: look around, or fly if the mouse is the stick -----
  cv.addEventListener('pointerdown', e => {
    Snd.wake();
    if (!playing()) return;
    if (mouse.on) { takeOver('fire'); if (e.button === 2) flick('weapon'); else { mouse.fire = true; tapped.add('fire'); } return; }      // a tap shorter than a picture still counts
    cv.focus({ preventScroll: true });
    if (look.drag) return;
    const [x, y] = spotOf(e); click = e.button === 0 ? { x, y, t: performance.now(), k: switchAt(x, y) } : null;
    look.drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    try { cv.setPointerCapture(e.pointerId); } catch (err) { /* capture is a nicety */ }
  });
  // A press that does not travel is a click: on a control it works it, on nothing it brings the eyes back to the front.
  let click = null;
  const spotOf = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  cv.addEventListener('pointerleave', () => { ui.point = null; ui.hover = null; });
  cv.addEventListener('pointermove', e => {
    const [x, y] = spotOf(e); ui.point = e.pointerType === 'touch' ? null : [x, y];
    if (click && Math.hypot(x - click.x, y - click.y) > 6) click = null;
    ui.hover = mouse.on || !playing() || (look.drag && !click) ? null : switchAt(x, y); cv.style.cursor = ui.hover ? 'pointer' : '';
    if (!look.drag || e.pointerId !== look.drag.id || click) return;
    look.yaw = clamp(look.yaw + (e.clientX - look.drag.x) * 0.006, ui.outside ? -9 : -2.5, ui.outside ? 9 : 2.5);
    look.pitch = clamp(look.pitch - (e.clientY - look.drag.y) * 0.006, -0.95, 1.3);
    look.drag.x = e.clientX; look.drag.y = e.clientY;
  });
  const letGo = e => {
    mouse.fire = false; if (!look.drag || e.pointerId !== look.drag.id) return; look.drag = null;
    if (click && e.type === 'pointerup' && playing() && performance.now() - click.t < 700) {
      if (ui.map) ui.map = false;                       // a click anywhere puts the map away
      else if (click.k) { takeOver(click.k); flick(click.k); if (!['auto', 'salute'].includes(click.k)) Snd.clunk(); }
      else if (!ui.outside) look.yaw = look.pitch = 0;
    } else if (!ui.outside && look.pitch > -0.2) look.yaw = look.pitch = 0;      // a glance round ends by itself; eyes left down on the panel stay there until a click on nothing
    click = null;
  };
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) cv.addEventListener(t, letGo);
  cv.addEventListener('contextmenu', e => e.preventDefault());
  // The wheel moves the lever. Like the keys, it stops at full dry power and needs a second push to go through.
  let wheelT = 0, wheelGate = false;
  cv.addEventListener('wheel', e => {
    if (!playing()) return;
    e.preventDefault(); takeOver('thrUp');
    const now = performance.now(), at = hand.lever === null ? state.plane.lever : hand.lever;
    if (now - wheelT > 260) wheelGate = at >= MIL - 0.004;
    wheelT = now;
    const to = clamp(at - Math.sign(e.deltaY) * Math.min(0.05, Math.abs(e.deltaY) * 0.0007), 0, 1);
    hand.lever = to > MIL && at <= MIL && !wheelGate ? MIL : to;
  }, { passive: false });

  // ----- touch: a stick, a lever that stays where it is put, and buttons for the rest -----
  const stickEl = $('stick'), knob = $('knob'), leverEl = $('lever'), grip = $('grip');
  function moveStick(e) {
    const r = stickEl.getBoundingClientRect(), reach = r.width / 2 - 20;
    let dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
    const d = Math.hypot(dx, dy);
    if (d > reach) { dx *= reach / d; dy *= reach / d; }
    const soft = v => Math.sign(v) * Math.pow(Math.abs(v), 1.4);        // finer near the centre
    touch.roll = soft(dx / reach); touch.pitch = soft(dy / reach);      // pulling the stick down the screen is pulling it towards you
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
  }
  stickEl.addEventListener('pointerdown', e => {
    e.preventDefault(); Snd.wake();
    if (!playing() || touch.id !== null) return;
    touch.id = e.pointerId; takeOver('stick');
    try { stickEl.setPointerCapture(e.pointerId); } catch (err) { /* capture is a nicety */ }
    moveStick(e);
  });
  stickEl.addEventListener('pointermove', e => { if (e.pointerId === touch.id) moveStick(e); });
  const centre = e => { if (e.pointerId !== touch.id) return; touch.id = null; touch.roll = touch.pitch = 0; knob.style.transform = ''; };
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) stickEl.addEventListener(t, centre);

  let gripId = null;
  function moveLever(e) {
    const r = leverEl.getBoundingClientRect(), v = clamp((r.bottom - 20 - e.clientY) / (r.height - 40), 0, 1);
    hand.lever = v < MIL - 0.03 ? v : v < MIL + 0.05 ? MIL : v;          // a notch at full dry power
  }
  leverEl.addEventListener('pointerdown', e => {
    e.preventDefault(); Snd.wake();
    if (!playing() || gripId !== null) return;
    gripId = e.pointerId; takeOver('thrUp');
    try { leverEl.setPointerCapture(e.pointerId); } catch (err) { /* capture is a nicety */ }
    moveLever(e);
  });
  leverEl.addEventListener('pointermove', e => { if (e.pointerId === gripId && playing()) moveLever(e); });
  const dropLever = e => { if (e.pointerId === gripId) gripId = null; };
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) leverEl.addEventListener(t, dropLever);

  const padEl = $('pad');
  padEl.addEventListener('pointerdown', e => {
    const b = e.target.closest('button');
    if (!b) return;
    e.preventDefault(); Snd.wake();
    if (!playing()) return;
    if (b.dataset.tap) { const k = b.dataset.tap === 'act' ? (state.plane.state === 'cat' ? 'salute' : 'tow') : b.dataset.tap; takeOver(k); flick(k); return; }
    if (!b.dataset.hold) return;
    pointers.set(e.pointerId, b.dataset.hold); takeOver(b.dataset.hold);
    try { b.setPointerCapture(e.pointerId); } catch (err) { /* capture is a nicety */ }
    press(b.dataset.hold);
  });
  const lift = e => { const k = pointers.get(e.pointerId); if (!k) return; pointers.delete(e.pointerId); if (![...pointers.values()].includes(k)) release(k); };
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) padEl.addEventListener(t, lift);
  padEl.addEventListener('contextmenu', e => e.preventDefault());

  // ----- flow -----
  const AID = ['Ayuda: ninguna', 'Ayuda: gas automático', 'Ayuda: gas y senda'];
  function paintOptions() {
    // each label says what is set now; pressing it moves to the next choice
    for (const id of ['b-invert', 'b-invert2']) $(id).textContent = meta.flip ? 'Palanca: ↑ sube el morro' : 'Palanca: ↓ sube el morro';
    for (const id of ['b-aid', 'b-aid2']) $(id).textContent = AID[meta.assist];
    $('b-from').textContent = meta.from === 'pattern' ? 'Escuela: circuito entero' : 'Escuela: desde la senda';
    $('b-free-from').textContent = { cat: 'Libre: desde la catapulta', air: 'Libre: en el aire, a 5 millas', final: 'Libre: en final' }[meta.free];
    $('b-sea').textContent = 'Mar: ' + ['en calma', 'marejada', 'gruesa'][meta.sea]; $('b-hour').textContent = 'Hora: ' + ['mediodía', 'media tarde', 'tarde', 'atardecer'][meta.hour];
    $('b-auto').textContent = ui.auto ? 'Recuperar el avión' : 'Que vuele el piloto automático';
  }
  function showCards() {
    const over = ui.shop || ui.help;
    $('card-title').hidden = ui.mode !== 'title' || over;
    $('card-over').hidden = ui.mode !== 'over' || over;
    $('card-pause').hidden = !(ui.mode === 'play' && ui.paused && !over);
    $('b-pause').disabled = ui.mode !== 'play';
    $('b-pause').textContent = ui.paused ? 'Reanudar' : 'Pausa';
    $('title-foot').textContent = meta.best > 0
      ? 'Mejor misión ' + fmt(meta.best) + ' € · Caja ' + fmt(meta.money) + ' €'
      : 'Un jugador contra la máquina. El progreso se guarda en este navegador.';
    paintOptions();
    resize();
  }
  // Keep the keyboard on the view while flying, so Space can never press a button by accident.
  function focusView() {
    if (document.activeElement && document.activeElement !== cv && document.activeElement.blur) document.activeElement.blur();
    cv.focus({ preventScroll: true });
  }
  function resetBoard() {
    fx.puffs = []; fx.toasts = []; fx.call = null; fx.shake = fx.flash = fx.fade = fx.tow = 0; fx.gmax = 1;
    look.yaw = look.pitch = look.y = look.p = 0; look.home = false; look.drag = null; chase.on = false;
    ui.outside = 0; ui.zoom = ui.auto = ui.land = ui.map = false; ui.hover = null; look.yaw = look.pitch = 0; prev = null; acc = 0; board.length = 0; paintBoard();
    dropInput();
  }
  const seed = () => (Date.now() >>> 0) || 1;
  function startDemo() {
    freeMouse(); resetBoard();
    state = Sim.newState(meta.up, 'demo', seed());
    ui.mode = 'title'; ui.paused = false;
    updateDom(); showCards();
  }
  const HELLO = {
    play: () => hint('En catapulta. W: motor al tope · Intro: saluda', 'En catapulta. Motor al tope y saluda', 'En catapulta. RT: motor al tope · A: saluda'),
    free: () => meta.free === 'air' ? 'Vuelo libre: en el aire, a 5 millas por popa. R vuelve a empezar' : meta.free === 'final' ? 'Vuelo libre: en final, a una milla. R vuelve a empezar' : hint('Vuelo libre. W: motor al tope · Intro: saluda', 'Vuelo libre. Motor al tope y saluda', 'Vuelo libre. RT: motor al tope · A: saluda'),
    school: () => (meta.from === 'pattern' ? 'De través al barco, viento en cola' : 'En la senda, a una milla') + hint('. R empieza otra pasada', '. Repetir empieza otra pasada', '. L3 empieza otra pasada')
  };
  function begin(mode) {
    Snd.wake(); resetBoard();
    state = Sim.newState(meta.up, mode, seed(), Object.assign({ assist: meta.assist, start: meta.from }, mode === 'play' ? {} : { sea: SEAS[meta.sea] }));
    fx.salT = undefined; fx.lostFree = false; fx.lsoOn = false; radioQ.length = 0;
    if (mode === 'free') freeStart(true);
    ui.mode = 'play'; ui.lastPlay = mode; ui.paused = false; ui.assisted = false; centreTilt();
    updateDom(); showCards(); focusView();              // gauges first, so the visor is laid out under the finished header
    banner(HELLO[mode](), false, true);
    Snd.ding();
  }
  // Free flight starts where the pilot chose: on the catapult, five miles astern at 1,500 feet, or a mile out on the glide path.
  function freeStart(first) {
    if (meta.free === 'air') Sim.place(state, { landing: false, l: -5 * NM, c: 0, z: 460, v: 128, gamma: 0, hdg: state.own.hdg - Sim.ANGLE });
    else if (meta.free === 'final') Sim.place(state, { l: -2300, c: 0, assist: meta.assist });
    else if (!first) { Sim.onCatapult(state, Sim.params(state.up, state.mode), 0); state.ap = { phase: 'start', t: 0, i: 0 }; }
    prev = null; ui.land = false; fx.salT = undefined;
    if (!first) banner(HELLO.free(), false, true);
  }
  function endShift() {
    freeMouse(); ui.mode = 'over'; ui.paused = false; ui.auto = false;
    dropInput();
    if (!ui.assisted) meta.best = Math.max(meta.best, state.earned);
    saveMeta();
    $('o-why').textContent = state.overWhy === 'hundido'
      ? 'Los bombarderos rivales han hundido al Valdehierro.'
      : 'Has perdido los tres aviones del ala embarcada.';
    $('o-done').textContent = String(state.sunk);
    $('o-kills').textContent = String(state.kills);
    $('o-traps').textContent = state.traps + ' (' + state.perfect + ')';
    $('o-mean').textContent = $('g-mean').textContent;
    $('o-earned').textContent = fmt(state.earned) + ' €';
    $('o-best').textContent = fmt(meta.best) + ' €';
    showCards();
    Snd.over();
    $('card-over').focus();                             // the card, not a button: a key still held must not restart
  }
  function setPaused(on) {
    if (ui.mode !== 'play') return;
    ui.paused = on;
    freeMouse(); dropInput();
    if (!on) centreTilt();                              // however the phone is held on resuming is the new centre
    showCards();
    if (on) $('card-pause').focus(); else focusView();
  }
  function quit() {
    if (state.mode === 'play' && !ui.assisted) { meta.best = Math.max(meta.best, state.earned); saveMeta(); }
    startDemo(); $('card-title').focus();
  }

  // ----- the sheet with every control, and the joystick set-up -----
  // A sheet opens at its top although the button that takes the focus is at its foot.
  function fromTop(id, button) { $(button).focus({ preventScroll: true }); $(id).scrollTop = 0; $(id).querySelector('.sheet').scrollTop = 0; }
  function openHelp() { freeMouse(); ui.help = true; dropInput(); $('help').hidden = false; showCards(); paintHelp(); fromTop('help', 'b-help-close'); }
  function closeHelp() { ui.help = false; pad.learn = null; $('help').hidden = true; showCards(); if (playing()) { centreTilt(); focusView(); } }
  function paintHelp() {
    if (!ui.help) return;
    const g = findPad(), box = $('pad-map');
    box.textContent = '';
    if (!g) { const p = document.createElement('p'); p.className = 'empty'; p.textContent = 'No hay ninguno conectado. Conéctalo y pulsa uno de sus botones: hasta entonces el navegador no lo enseña.'; box.append(p); return; }
    const m = padMap(g), name = document.createElement('p'), list = document.createElement('ul');
    name.className = 'empty'; name.textContent = g.id.slice(0, 80); list.className = 'binds';
    const row = (k, label, axis, ask) => {
      const li = document.createElement('li'), s = document.createElement('span'), v = document.createElement('b'), b = document.createElement('button'), on = pad.learn && pad.learn.k === k && pad.learn.axis === axis, a = axis ? m.axes[k] : m.buttons[k];
      const twin = k === 'lever' && !a && m.buttons.thrUp !== undefined && m.buttons.thrDown !== undefined;      // a gamepad moves the lever with its two triggers
      s.textContent = label; v.textContent = on ? ask : twin ? 'Botones ' + (m.buttons.thrDown + 1) + ' y ' + (m.buttons.thrUp + 1) : a === undefined ? 'Sin asignar' : axis ? 'Eje ' + (a.i + 1) + (a.s < 0 ? ' invertido' : '') : 'Botón ' + (a + 1);
      b.type = 'button'; b.className = 'btn'; b.textContent = on ? 'Dejarlo' : 'Cambiar';
      b.addEventListener('click', () => { pad.learn = on ? null : { k, axis, base: null }; paintHelp(); });
      li.append(s, v, b); list.append(li);
    };
    for (const [k, label, ask] of AXES) row(k, label, true, ask);
    for (const [k, label] of BUTTONS) row(k, label, false, 'Pulsa el botón');
    const back = document.createElement('button'); back.type = 'button'; back.className = 'btn'; back.textContent = 'Volver a la asignación de fábrica';
    back.addEventListener('click', () => { delete meta.pads[g.id]; pad.learn = null; pad.lever = null; saveMeta(); paintHelp(); });
    box.append(name, list, back);
  }

  function renderShop() {
    $('shop-money').textContent = 'Caja ' + fmt(meta.money) + ' €';
    let html = '', group = '';
    for (const u of UPG) {
      if (u.group !== group) { html += (group ? '</ul>' : '') + `<h3>${u.group}</h3><ul class="upg">`; group = u.group; }
      const lvl = meta.up[u.k], max = u.cost.length, full = lvl >= max, cost = u.cost[lvl];
      const can = !full && meta.money >= cost;
      html += `<li><div><strong>${u.name}</strong><span>${full ? u.maxed : u.desc[lvl]}</span></div>` +
        `<div class="pips" role="img" aria-label="Nivel ${lvl} de ${max}">${'<i class="on"></i>'.repeat(lvl)}${'<i></i>'.repeat(max - lvl)}</div>` +
        `<button class="btn${can ? ' primary' : ''}" type="button" data-buy="${u.k}"${can ? '' : ' disabled'}>${full ? 'Al máximo' : fmt(cost) + ' €'}</button></li>`;
    }
    $('shop-list').innerHTML = html + '</ul>';
  }
  function openShop() { freeMouse(); Snd.wake(); ui.shop = true; dropInput(); renderShop(); $('shop').hidden = false; showCards(); fromTop('shop', 'b-shop-close'); }
  function closeShop() {
    ui.shop = false; $('shop').hidden = true; armReset(false); showCards();
    if (playing()) { centreTilt(); focusView(); }
  }
  $('shop-list').addEventListener('click', e => {
    const b = e.target.closest('[data-buy]');
    if (!b) return;
    const u = UPG.find(x => x.k === b.dataset.buy), lvl = meta.up[u.k];
    if (lvl >= u.cost.length || meta.money < u.cost[lvl]) return;
    meta.money -= u.cost[lvl]; meta.up[u.k]++;
    saveMeta();
    // a flight in progress picks the upgrade up at once; fuel, rockets and armour apply from the next rearm
    if (state.mode !== 'demo') state.up = Object.assign({}, meta.up);
    Snd.buy();
    renderShop(); updateDom();
    const again = $('shop-list').querySelector(`[data-buy="${u.k}"]`);
    (again && !again.disabled ? again : $('b-shop-close')).focus();
  });
  let resetArmed = false, resetT = null;
  function armReset(on) {
    resetArmed = on;
    clearTimeout(resetT);
    $('b-reset').textContent = on ? 'Pulsa otra vez para borrar' : 'Borrar progreso';
    if (on) resetT = setTimeout(() => armReset(false), 4000);
  }
  $('b-reset').addEventListener('click', () => {
    if (!resetArmed) { armReset(true); return; }
    const { sound, invert, flip, assist, from, pads } = meta;       // progress goes, the way the plane is flown stays
    meta = Object.assign(blankMeta(), { sound, invert, flip, assist, from, pads });
    saveMeta(); armReset(false);
    if (state.mode !== 'demo') state.up = Object.assign({}, meta.up);
    renderShop(); updateDom(); showCards();
  });

  $('b-start').addEventListener('click', () => begin('play'));
  $('b-school').addEventListener('click', () => begin('school'));
  $('b-free').addEventListener('click', () => begin('free'));
  $('b-again').addEventListener('click', () => begin(ui.lastPlay));
  $('b-over-title').addEventListener('click', () => { startDemo(); $('card-title').focus(); });
  $('b-resume').addEventListener('click', () => setPaused(false));
  $('b-pause').addEventListener('click', () => setPaused(!ui.paused));
  $('b-quit').addEventListener('click', quit);
  $('b-auto').addEventListener('click', () => {
    ui.auto = !ui.auto;
    if (ui.auto) { ui.assisted = true; state.ap = { phase: 'start', t: 0, i: 0 }; }
    setPaused(false);
    banner(ui.auto ? 'Piloto automático: mira cómo se hace. Toca un mando para recuperar el avión' : 'Tienes el avión', false, true);
  });
  for (const id of ['b-shop', 'b-title-shop', 'b-over-shop']) $(id).addEventListener('click', openShop);
  for (const id of ['b-help', 'b-title-help', 'b-help2']) $(id).addEventListener('click', openHelp);
  for (const id of ['b-invert', 'b-invert2']) $(id).addEventListener('click', () => { meta.flip = !meta.flip; saveMeta(); paintOptions(); });
  for (const id of ['b-aid', 'b-aid2']) $(id).addEventListener('click', () => {
    meta.assist = (meta.assist + 1) % 3; saveMeta(); paintOptions();
    if (ui.mode === 'play') { state.assist = meta.assist; const p = state.plane; if (p.state === 'fly' && Sim.landingLaw(p)) p.assist = meta.assist; }
  });
  $('b-free-from').addEventListener('click', () => { meta.free = { cat: 'air', air: 'final', final: 'cat' }[meta.free]; saveMeta(); paintOptions(); });
  $('b-sea').addEventListener('click', () => { meta.sea = (meta.sea + 1) % 3; saveMeta(); paintOptions(); });
  $('b-hour').addEventListener('click', () => { meta.hour = (meta.hour + 1) % 4; saveMeta(); paintOptions(); });
  $('b-from').addEventListener('click', () => { meta.from = meta.from === 'pattern' ? 'final' : 'pattern'; saveMeta(); paintOptions(); });
  for (const id of ['b-tilt', 'b-tilt2']) $(id).addEventListener('click', toggleTilt);
  $('b-centre').addEventListener('click', () => { if (tilt.on) { centreTilt(); banner('Palanca centrada en esta postura'); } else toggleTilt(); });
  if (!window.DeviceOrientationEvent) for (const id of ['b-tilt', 'b-tilt2', 'b-centre', 'tilt-note']) $(id).hidden = true;
  $('b-shop-close').addEventListener('click', closeShop);
  $('b-help-close').addEventListener('click', closeHelp);
  $('shop').addEventListener('pointerdown', e => { if (e.target === $('shop')) closeShop(); });
  $('help').addEventListener('pointerdown', e => { if (e.target === $('help')) closeHelp(); });
  $('b-sound').addEventListener('click', () => {
    meta.sound = !meta.sound;
    $('b-sound').setAttribute('aria-pressed', String(meta.sound));
    saveMeta();
    if (meta.sound) { Snd.wake(); Snd.ding(); }
    if (playing()) focusView();
  });

  // ----- main loop -----
  const STEP = 1 / 60;
  let last = 0, lastDom = 0;
  function frame(now) {
    const begun = performance.now();
    const gap = Math.max(0, (now - last) / 1000), dt = Math.min(0.1, gap);
    last = now;
    pollPad();
    if (!ui.shop && !ui.paused && !ui.help && ui.mode !== 'over') {
      acc += dt;
      let n = 0;
      while (acc >= STEP && n++ < 8) {
        const p = state.plane, scripted = state.mode === 'demo' || ui.auto || ui.land;
        if (ui.land && p.state !== 'fly') { ui.land = false; if (p.state === 'cat') banner('En la catapulta. Tienes el avión', false, true); }
        prev = { x: p.x, y: p.y, z: p.z, f: p.f, u: p.u };
        Sim.step(state, scripted ? Sim.autopilot(state) : stepInput(n === 1, STEP), STEP);
        acc -= STEP;
      }
      if (n) tapped.clear();
      if (acc > STEP) acc = 0;
      handleEvents();
      tickFx(dt);
    } else if (ui.mode === 'over') tickFx(dt);          // let the smoke and the red flash go
    if (tilt.on && touch.id === null) {                 // the knob shows what the phone's lean is asking for
      const reach = stickEl.clientWidth / 2 - 20, lean = tilt.zero === null ? 0 : clamp((tilt.zero - tilt.fore) / 0.35, -1, 1);
      knob.style.transform = `translate(${Math.round(clamp(tilt.lateral / 0.44, -1, 1) * reach)}px, ${Math.round(lean * reach)}px)`;
    }
    if (view.touch) grip.style.bottom = (state.plane.lever * 100).toFixed(1) + '%';
    draw(now, dt);
    view.js = performance.now() - begun;
    if (gap < 0.25) pace(gap);
    Snd.run(playing() && state.plane.state !== 'dead' ? state.plane : null, now);
    if (now - lastDom > 140) { lastDom = now; updateDom(); }
    requestAnimationFrame(frame);
  }

  // ----- boot -----
  function openWorld() {
    try { view.ok = Gfx.init(glc, { small: view.touch }); } catch (e) { view.ok = false; console.error(e); }
    $('no-gl').hidden = view.ok;
    for (const id of ['b-start', 'b-school', 'b-free']) $(id).disabled = !view.ok;
    if (view.ok) sizeWorld();
  }
  glc.addEventListener('webglcontextlost', e => e.preventDefault());
  glc.addEventListener('webglcontextrestored', openWorld);
  let booted = false;
  function boot(hot) {
    if (booted) return;
    booted = true;
    meta = loadMeta(hot);
    $('b-sound').setAttribute('aria-pressed', String(meta.sound));
    state = Sim.newState(meta.up, 'demo', seed());
    resize(); openWorld(); startDemo();
    // the gauge rows wrap and the flight row comes and goes, so the header is watched as well as the view
    if (window.ResizeObserver) { const ro = new ResizeObserver(resize); ro.observe(boardEl); ro.observe(document.querySelector('.hud')); }
    else window.addEventListener('resize', resize);
    if (document.fonts && document.fonts.load) document.fonts.load('400 40px "Saira Stencil One"', '3164').then(() => Gfx.repaint()).catch(() => {});
    requestAnimationFrame(t => { last = t; requestAnimationFrame(frame); });
  }
  const hot = window.claude && window.claude.hot;
  if (hot && hot.snapshot) hot.snapshot(() => ({ meta }));
  if (hot && hot.ready) hot.ready(d => boot(d || {}));
  else boot((hot && hot.data) || {});
})();
