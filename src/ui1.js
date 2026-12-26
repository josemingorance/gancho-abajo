// ---------------------------------------------------------------------------
// The page: hands, eyes and ears. Turns keys, mouse, joystick, touch and tilt
// into stick, pedals, lever and switches; draws the head-up display and the
// cockpit screens; plays the sound; runs the menus. Reads and commands Sim only.
// ---------------------------------------------------------------------------
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const css = getComputedStyle(document.documentElement), tok = name => css.getPropertyValue(name).trim();
  const C = { hud: tok('--hud'), lamp: tok('--lamp'), danger: tok('--danger'), ink: tok('--ink'), panel: tok('--panel') };
  const FONT_D = '"Saira Stencil One", "Arial Narrow", Impact, sans-serif', FONT_M = '"B612 Mono", ui-monospace, Menlo, Consolas, monospace';
  const { DEG, KT, FT, NM, DECK, LENS, LAND, MIL, ONSPEED, clamp, wrap, dot, cross, unit } = Sim;
  const UPG = [
    { k: 'motor', group: 'Avión', name: 'Motores', cost: [200, 600, 1400],
      desc: ['Un 5 % más de empuje: trepa y acelera mejor.', 'Un 10 % más de empuje que de serie.', 'Un 15 % más de empuje que de serie.'],
      maxed: 'Los motores dan un 15 % más de empuje que de serie.' },
    { k: 'cohetes', group: 'Avión', name: 'Lanzacohetes', cost: [250, 700, 1600],
      desc: ['Doce cohetes por salida en lugar de ocho. Pesan y frenan.', 'Dieciséis cohetes por salida.', 'Veinte cohetes por salida.'],
      maxed: 'Veinte cohetes por salida.' },
    { k: 'blindaje', group: 'Avión', name: 'Blindaje', cost: [200, 600, 1400],
      desc: ['Aguanta cuatro impactos en lugar de tres.', 'Aguanta cinco impactos.', 'Aguanta seis impactos.'],
      maxed: 'El avión aguanta seis impactos.' },
    { k: 'deposito', group: 'Avión', name: 'Depósitos', cost: [150, 450, 1100],
      desc: ['Un 20 % más de combustible, con su peso.', 'Un 40 % más de combustible que de serie.', 'Un 60 % más de combustible que de serie.'],
      maxed: 'Un 60 % más de combustible que de serie.' },
    { k: 'gancho', group: 'Portaaviones', name: 'Gancho y tren', cost: [150, 450, 1100],
      desc: ['El tren aguanta tomas más duras y el gancho pesca el cable desde más alto.', 'Aguanta todavía más.', 'El máximo margen de apontaje.'],
      maxed: 'Máximo margen de apontaje.' },
    { k: 'aa', group: 'Portaaviones', name: 'Antiaéreos', cost: [300, 800, 1800],
      desc: ['Tu barco dispara a los bombarderos que se le acercan.', 'Los antiaéreos tiran más seguido.', 'Los antiaéreos tiran aún más seguido.'],
      maxed: 'Antiaéreos a su máxima cadencia.' }
  ];
  const LOST = {
    agua: 'Al agua', rampa: 'Corto: golpe contra la popa', casco: 'Contra el casco', isla: 'Contra la isla del barco', cubierta: 'Contra un avión aparcado',
    dura: 'Toma demasiado dura: el tren no aguanta', alabeado: 'Ala contra la cubierta', panza: 'Sin tren: panza contra la cubierta',
    enemigo: 'Te has estrellado contra el rival', antiaereo: 'Derribado por la antiaérea', colision: 'Colisión en vuelo'
  };
  const GRADE = { 5: 'OK subrayado', 4: 'OK', 3: '(OK) aceptable', 2: 'Sin nota', 0: 'Cortado: te habían mandado al aire' };
  const POINTS = { 5: 5, 4: 4, 3: 3, 2: 2, 0: 0 };
  const FAULT = { alto: 'alto', bajo: 'bajo', derecha: 'a la derecha', izquierda: 'a la izquierda', lento: 'lento', rapido: 'rápido', fuera: 'orden de frustrar', inicio: 'al inicio', medio: 'a media pasada', cerca: 'cerca', rampa: 'en la rampa' };
  const LSO = { balon: 'Bola, recibido', motor: '¡Motor, motor!', alto: 'Vas alto', izquierda: 'Ven a la izquierda', derecha: 'Ven a la derecha', lento: 'Vas lento', rapido: 'Vas rápido', gancho: '¡Gancho, gancho! ¡Baja el gancho!', fuera: '¡Al aire, al aire, al aire!' };
  // The people on the radio. All of them are made up.
  const CAST = {
    lso: { tag: 'SEÑALES «PALA»', pitch: 0.85, rate: 1.35 }, cat: { tag: 'CATAPULTA «CHISPA»', pitch: 1.25, rate: 1.25 },
    boss: { tag: 'TORRE «JEFE»', pitch: 0.6, rate: 1.15 }, ctl: { tag: 'CONTROL', pitch: 1.1, rate: 1.2 }
  };
  const ME = 'Tres-cero-uno', SEAS = [0.05, 0.3, 0.7];
  const CLIPS = ['lso-balon', 'lso-motor', 'lso-alto', 'lso-izquierda', 'lso-derecha', 'lso-lento', 'lso-rapido', 'lso-gancho', 'lso-fuera', 'lso-bolter', 'cat-ready', 'cat-salute', 'cat-parked', 'boss-air', 'boss-hunt', 'boss-trap1', 'boss-trap2', 'boss-trap3', 'boss-trap4', 'boss-raid', 'boss-sunk', 'ctl-ball', 'ctl-fuel'];
  const FLAPS = ['ARRIBA', 'MEDIO', 'TODO'], ASSIST = ['MANUAL', 'GAS AUTO', 'SENDA'], ARMS = ['CAÑÓN', 'COHETES', 'BOMBAS'];
  const fmt = n => Math.round(n).toLocaleString('es-ES'), dec = (n, d) => n.toFixed(d).replace('.', ',');
  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ----- saved progress (one browser, a convenience) -----
  const KEY = 'gancho-abajo-v1';
  const blankMeta = () => ({ money: 0, best: 0, sound: true, invert: false, flip: false, assist: 1, rev: 2, from: 'final', free: 'cat', sea: 1, hour: 0, pads: {}, up: { motor: 0, cohetes: 0, blindaje: 0, deposito: 0, gancho: 0, aa: 0 } });
  let meta = blankMeta();
  function loadMeta(hot) {
    const m = blankMeta();
    let src = hot && hot.meta;
    if (!src) { try { src = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { src = null; } }
    if (src && typeof src === 'object') {
      m.money = Math.max(0, +src.money || 0); m.best = Math.max(0, +src.best || 0);
      m.sound = src.sound !== false; m.invert = src.invert === true; m.flip = src.flip === true;
      m.assist = (src.rev | 0) >= 2 ? clamp(src.assist | 0, 0, 2) : 1;      // the automatic throttle became the starting choice m.from = src.from === 'pattern' ? 'pattern' : 'final';
      m.free = ['cat', 'air', 'final'].includes(src.free) ? src.free : 'cat'; m.sea = clamp(src.sea === undefined ? 1 : src.sea | 0, 0, 2); m.hour = clamp(src.hour | 0, 0, 3);
      if (src.pads && typeof src.pads === 'object') m.pads = src.pads;
      for (const u of UPG) m.up[u.k] = Math.max(0, Math.min(u.cost.length, (src.up && src.up[u.k]) | 0));
    }
    return m;
  }
  function saveMeta() { try { localStorage.setItem(KEY, JSON.stringify(meta)); } catch (e) { /* storage may be unavailable */ } }

  // ----- sound: engines and wind run all the time, the rest are short notes -----
  const Snd = {
    ctx: null, lastShot: 0, loop: null, voice: undefined,
    wake() {
      if (!meta.sound) return;
      try {
        if (!this.ctx) { const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; this.ctx = new AC(); }
        if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
        if (!this.loop) this.build();
        this.loadClips();
      } catch (e) { this.ctx = null; }
    },
    build() {
      const a = this.ctx, n = a.sampleRate * 2, buf = a.createBuffer(1, n, a.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      const all = a.createGain(); all.gain.value = 0; all.connect(a.destination);
      const hiss = (type, f, q) => { const s = a.createBufferSource(), b = a.createBiquadFilter(), g = a.createGain(); s.buffer = buf; s.loop = true; b.type = type; b.frequency.value = f; b.Q.value = q; g.gain.value = 0; s.connect(b); b.connect(g); g.connect(all); s.start(0, Math.random()); return { b, g }; };
      const whine = type => { const o = a.createOscillator(), g = a.createGain(); o.type = type; g.gain.value = 0; o.connect(g); g.connect(all); o.start(); return { o, g }; };
      this.loop = { all, core: hiss('bandpass', 500, 0.7), burn: hiss('lowpass', 160, 0.4), wind: hiss('highpass', 900, 0.3), shake: hiss('lowpass', 70, 1.2), w1: whine('sine'), w2: whine('triangle'), tone: whine('square') };
    },
    // Called every frame with the plane to listen to, or nothing for silence.
    run(p, now) {
      const L = this.loop;
      if (!L || !this.ctx) return;
      const t = this.ctx.currentTime, to = (param, v) => param.setTargetAtTime(v, t, 0.07), on = p && meta.sound;
      to(L.all.gain, on ? 1 : 0);
      if (!on) return;
      const n = 0.62 + 0.38 * p.n, air = clamp(p.kcas / (400 * KT), 0, 1.5), deg = p.alpha / DEG, landing = Sim.landingLaw(p) && p.state === 'fly' && !p.wow;
      to(L.core.b.frequency, 260 + 1100 * n * n); to(L.core.g.gain, 0.03 + 0.05 * p.n); to(L.burn.g.gain, 0.03 * p.n + 0.42 * p.ab);
      to(L.wind.g.gain, 0.05 * air * air + 0.05 * p.gearPos * air + 0.05 * p.brakePos * air); to(L.shake.g.gain, 0.5 * p.buffet + (p.wow && p.gs > 14 ? 0.12 : 0));
      to(L.w1.o.frequency, 900 + 2600 * n * n); to(L.w1.g.gain, 0.006 + 0.006 * p.n); to(L.w2.o.frequency, 420 + 1180 * n * n); to(L.w2.g.gain, 0.007);
      // angle-of-attack tone: beats faster the slower the plane, steady when it is about to stall
      const slow = landing && deg > 9.6 || p.stall, beat = p.stall ? 1 : (now * 0.001 * (3 + deg - 9)) % 1 < 0.5 ? 1 : 0;
      to(L.tone.o.frequency, p.stall ? 780 : 520); to(L.tone.g.gain, slow ? 0.018 * beat : 0);
    },
    ready() { return meta.sound && this.ctx && this.ctx.state === 'running'; },
    tone(freq, dur, type, vol, when, slideTo) {
      if (!this.ready()) return;
      try {
        const t = this.ctx.currentTime + (when || 0), o = this.ctx.createOscillator(), g = this.ctx.createGain();
        o.type = type || 'square'; o.frequency.setValueAtTime(freq, t);
        if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
        g.gain.setValueAtTime(vol || 0.04, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        o.connect(g); g.connect(this.ctx.destination); o.start(t); o.stop(t + dur + 0.02);
      } catch (e) { /* sound is optional */ }
    },
    noise(dur, vol, cut) {
      if (!this.ready()) return;
      try {
        const n = Math.floor(this.ctx.sampleRate * dur), buf = this.ctx.createBuffer(1, n, this.ctx.sampleRate), d = buf.getChannelData(0);
        for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
        const s = this.ctx.createBufferSource(), g = this.ctx.createGain(), b = this.ctx.createBiquadFilter();
        b.type = 'lowpass'; b.frequency.value = cut || 9000; s.buffer = buf; g.gain.value = vol;
        s.connect(b); b.connect(g); g.connect(this.ctx.destination); s.start();
      } catch (e) { /* sound is optional */ }
    },
    // The signal officer speaks if the computer has a Spanish voice of its own; no text ever leaves the browser.
    // The ship's voices are recordings, one file a line. Until they have arrived, or where a browser will not hand them over, the computer's own voice reads instead.
    clips: {}, asked: false, speaking: null,
    loadClips() {
      if (this.asked || !this.ctx) return;
      this.asked = true;
      for (const id of CLIPS) {
        const url = 'voz/' + id + '.m4a';
        fetch(url).then(r => { if (!r.ok) throw new Error('missing'); return r.arrayBuffer(); }).then(b => new Promise((ok, no) => this.ctx.decodeAudioData(b, ok, no))).then(buf => { this.clips[id] = { buf }; })
          .catch(() => { try { const el = new Audio(url); el.preload = 'auto'; el.addEventListener('canplaythrough', () => { if (!this.clips[id]) this.clips[id] = { el }; }, { once: true }); el.load(); } catch (e) { /* no recording: the computer's voice will do */ } });
      }
    },
    hush() { const s = this.speaking; this.speaking = null; if (!s) return; try { if (s.stop) s.stop(); else s.pause(); } catch (e) { /* already silent */ } },
    // A recorded line as a radio gives it: narrow, a little rough, after the click of the key. Returns its length in seconds, or 0 with no recording.
    radio(id) {
      const c = this.clips[id];
      if (!c || !this.ready()) return 0;
      this.hush();
      try {
        if (!c.buf) { c.el.currentTime = 0; c.el.volume = 0.9; const r = c.el.play(); if (r && r.catch) r.catch(() => {}); this.speaking = c.el; return (c.el.duration || 2.5) + 0.1; }
        const a = this.ctx, s = a.createBufferSource(), hp = a.createBiquadFilter(), lp = a.createBiquadFilter(), sh = a.createWaveShaper(), g = a.createGain(), curve = new Float32Array(257);
        for (let i = 0; i < 257; i++) curve[i] = Math.tanh(1.35 * (i / 128 - 1)) / Math.tanh(1.35);
        s.buffer = c.buf; s.playbackRate.value = 1.03; hp.type = 'highpass'; hp.frequency.value = 260; lp.type = 'lowpass'; lp.frequency.value = 4600; lp.Q.value = 0.6; sh.curve = curve; g.gain.value = 1.0;
        s.connect(hp); hp.connect(lp); lp.connect(sh); sh.connect(g); g.connect(a.destination); s.start(a.currentTime + 0.06); this.speaking = s;
        this.noise(0.06, 0.07, 2600);
        return c.buf.duration / 1.03 + 0.16;
      } catch (e) { return 0; }
    },
    say(text, who, clip) {
      const d = clip ? this.radio(clip) : 0;
      if (d) return d;
      if (!this.ready() || !window.speechSynthesis) return 0;
      try {
        if (!this.voice) this.voice = speechSynthesis.getVoices().find(v => /^es/i.test(v.lang) && v.localService) || null;
        if (!this.voice) return;
        const u = new SpeechSynthesisUtterance(text.replace(/[¡!]/g, ''));
        u.voice = this.voice; u.lang = this.voice.lang; u.rate = (who && who.rate) || 1.35; u.pitch = (who && who.pitch) || 0.85; u.volume = 1;
        speechSynthesis.cancel(); speechSynthesis.speak(u);
      } catch (e) { /* a nicety */ }
      return 0;
    },
    shot() { const t = performance.now(); if (t - this.lastShot < 45) return; this.lastShot = t; this.noise(0.05, 0.16, 1500); },
    rocket() { this.noise(0.7, 0.26, 2400); }, bomb() { this.noise(0.08, 0.3, 300); }, boom() { this.noise(0.9, 0.5, 900); this.tone(70, 0.6, 'sawtooth', 0.1, 0, 30); }, flak() { this.noise(0.25, 0.22, 700); },
    clunk() { this.noise(0.09, 0.3, 420); }, launch() { this.noise(2.6, 0.5, 520); }, trap() { this.noise(1.3, 0.55, 480); this.tone(120, 0.7, 'sawtooth', 0.08, 0.05, 40); }, touch(k) { this.noise(0.22, 0.2 + 0.3 * k, 500); },
    warn() { this.tone(1250, 0.09, 'square', 0.03); this.tone(1250, 0.09, 'square', 0.03, 0.14); }, ding() { this.tone(880, 0.12, 'sine', 0.05); this.tone(660, 0.2, 'sine', 0.05, 0.12); },
    over() { this.tone(440, 0.2, 'triangle', 0.07); this.tone(330, 0.2, 'triangle', 0.07, 0.2); this.tone(220, 0.45, 'triangle', 0.07, 0.4); }, buy() { this.tone(520, 0.07, 'square', 0.04); this.tone(780, 0.12, 'square', 0.04, 0.07); }
  };

  // ----- session -----
  const ui = { mode: 'title', paused: false, shop: false, help: false, assisted: false, auto: false, land: false, outside: 0, zoom: false, labels: false, hover: null, point: null, map: false, device: 'keys', lastPlay: 'play' };
  let state = null, prev = null, acc = 0;
  const fx = { shake: 0, flash: 0, fade: 0, puffs: [], toasts: [], call: null, gmax: 1 };
  const board = [];                                     // the greenie board: the last passes, as the signal officer marked them
  const playing = () => ui.mode === 'play' && !ui.paused && !ui.shop && !ui.help;

  // ----- hands: every device ends up as a stick, pedals, a lever and switches -----
  const held = new Set(), tapped = new Set(), latch = {};
  const keys = { roll: 0, pitch: 0, yaw: 0 }, touch = { roll: 0, pitch: 0, id: null }, mouse = { on: false, roll: 0, pitch: 0, fire: false }, joy = { roll: 0, pitch: 0, yaw: 0, fire: false, brake: false, trim: 0, thr: 0, on: false };
  const hand = { lever: null, burner: false };          // a lever set outright by a slider, a wheel or a joystick; and the afterburner gate
  const pointers = new Map();
  const HOLD = { arrowleft: 'left', arrowright: 'right', arrowup: 'up', arrowdown: 'down', w: 'thrUp', s: 'thrDown', a: 'yawL', d: 'yawR', ' ': 'fire', b: 'brake', ',': 'trimDown', '.': 'trimUp' };
  const TAP = { g: 'gear', f: 'flaps', h: 'hook', t: 'assist', x: 'weapon', 1: 'gun', 2: 'rockets', 3: 'bombs', enter: 'salute', r: 'tow', j: 'dump', c: 'home', z: 'zoom', v: 'view', m: 'mouse', l: 'labels', y: 'auto', n: 'map' };
  function press(k) {
    held.add(k); tapped.add(k);
    if (k === 'thrUp') hand.burner = state.plane.lever >= MIL - 0.004;     // the lever stops at full dry power; a second push goes through the gate
    paintPad();
  }
  function release(k) { held.delete(k); paintPad(); }
  function flick(k) {
    if (k === 'home') { look.home = !look.home; return; }
    if (k === 'zoom') { ui.zoom = !ui.zoom; return; }
    if (k === 'view') { ui.outside = ((ui.outside | 0) + 1) % 4; look.yaw = look.pitch = 0; chase.spot = null; toast('CÁMARA: ' + ['CABINA', 'PERSECUCIÓN', 'PASADA', 'CUBIERTA'][ui.outside]); return; }
    if (k === 'mouse') { toggleMouse(); return; }
    if (k === 'tow' && state.mode === 'free' && state.plane.state === 'fly' && !state.plane.wow) { freeStart(); return; }      // in the air, R starts the free flight again
    if (k === 'map') { ui.map = !ui.map; return; }
    if (k === 'labels') { ui.labels = !ui.labels; toast(ui.labels ? 'ETIQUETAS A LA VISTA' : 'ETIQUETAS OCULTAS'); return; }
    if (k === 'auto') { autoLand(); return; }
    if (k === 'gun' || k === 'rockets' || k === 'bombs') latch.weapon = { gun: 0, rockets: 1, bombs: 2 }[k];
    else latch[k] = true;
  }
  // The scripted pilot can be asked for the landing alone: back to the ship, down the path, onto a wire and round to the catapult.
  function autoLand(off) {
    const p = state.plane;
    if (ui.land || off) { if (ui.land) { ui.land = false; banner('Tienes el avión'); } return; }
    if (p.state !== 'fly') { toast(p.state === 'cat' ? 'YA ESTÁS EN LA CATAPULTA' : 'AHORA NO', true); return; }
    ui.land = true; ui.auto = false; dropInput(); state.ap = { phase: p.wow ? 'taxi' : 'home', t: 0, i: 0 };
    banner('Apontaje automático. Cualquier mando te devuelve el avión', false, true);
  }
  function dropInput() {
    held.clear(); tapped.clear(); pointers.clear();
    for (const k in latch) delete latch[k];
    keys.roll = keys.pitch = keys.yaw = 0; touch.roll = touch.pitch = 0; touch.id = null; mouse.roll = mouse.pitch = 0; mouse.fire = false; hand.lever = null; hand.burner = false;
    $('knob').style.transform = '';
    paintPad();
  }
  // One simulation step's worth of input. Arrow keys push a spring-loaded stick, so a tap is a small correction.
  function stepInput(first, dt) {
    const p = state.plane, on = k => held.has(k) || tapped.has(k), d = (a, b) => (held.has(a) ? 1 : 0) - (held.has(b) ? 1 : 0), way = meta.flip ? -1 : 1, lean = tiltInput(p);
    keys.roll = Sim.stick(keys.roll, d('right', 'left'), dt); keys.pitch = Sim.stick(keys.pitch, d('down', 'up') * way, dt); keys.yaw = Sim.stick(keys.yaw, d('yawR', 'yawL'), dt);
    let thr = (on('thrUp') ? 1 : 0) - (on('thrDown') ? 1 : 0) + joy.thr;
    const burner = joy.thr > 0 ? pad.burner : hand.burner;
    if (thr > 0 && p.lever >= MIL - 0.004 && p.lever < MIL + 0.02 && !burner) thr = 0;
    if (thr > 0 && !burner && p.lever < MIL && p.lever + 0.42 * dt * thr > MIL) thr = (MIL - p.lever) / (0.42 * dt);
    const out = Object.assign({}, Sim.NO_INPUT, {
      roll: clamp(keys.roll + touch.roll + mouse.roll + joy.roll + lean.roll, -1, 1), pitch: clamp(keys.pitch + touch.pitch * way + mouse.pitch * way + joy.pitch + lean.pitch, -1, 1), yaw: clamp(keys.yaw + joy.yaw, -1, 1),
      steer: true, thr: clamp(thr, -1, 1), fire: on('fire') || mouse.fire || joy.fire, brake: on('brake') || joy.brake, trim: clamp((on('trimUp') ? 1 : 0) - (on('trimDown') ? 1 : 0) + joy.trim, -1, 1)
    });
    if (hand.lever !== null) { out.lever = hand.lever; out.hand = true; hand.lever = null; }
    if (first) for (const k in latch) { out[k] = latch[k]; delete latch[k]; }
    return out;
  }
  function paintPad() { for (const b of $('pad').querySelectorAll('button[data-hold]')) b.classList.toggle('on', held.has(b.dataset.hold)); }

  // ----- mouse as a stick: it stays where it is put, like a stick without springs -----
  function freeMouse() { if (!mouse.on) return; mouse.byKey = true; try { document.exitPointerLock(); } catch (e) { /* already free */ } }
  const refused = () => banner('El navegador no cede el ratón. Pulsa en la vista y prueba otra vez con M', true);
  function toggleMouse() {
    if (mouse.on) { freeMouse(); return; }
    if (!cv.requestPointerLock || view.touch) { banner('Este navegador no deja usar el ratón como palanca', true); return; }
    try { const r = cv.requestPointerLock(); if (r && r.catch) r.catch(refused); } catch (e) { refused(); }
  }
  document.addEventListener('pointerlockchange', () => {
    const on = document.pointerLockElement === cv;
    if (on === mouse.on) return;
    mouse.on = on; mouse.roll = mouse.pitch = 0; mouse.fire = false;
    if (on) banner('Ratón como palanca: rueda para el motor, botón para disparar. M o Esc lo suelta');
    else if (playing()) { if (!mouse.byKey) { mouse.escT = performance.now(); setPaused(true); } }      // Esc frees the mouse without telling the page, so stop the flight
    mouse.byKey = false;
  });
  document.addEventListener('mousemove', e => {
    if (!mouse.on || !playing()) return;
    mouse.roll = clamp(mouse.roll + e.movementX / 320, -1, 1); mouse.pitch = clamp(mouse.pitch + e.movementY / 320, -1, 1);
  });

  // ----- joystick or gamepad -----
  const AXES = [['roll', 'Alabeo', 'Lleva la palanca a la derecha'], ['pitch', 'Cabeceo', 'Tira de la palanca hacia ti'], ['yaw', 'Pedales', 'Pisa o gira a la derecha'], ['lever', 'Motor', 'Lleva el motor al máximo'], ['lookX', 'Mirar a los lados', 'Mira a la derecha'], ['lookY', 'Mirar arriba y abajo', 'Mira hacia abajo']];
  const BUTTONS = [['fire', 'Disparar; en la catapulta, saludar'], ['weapon', 'Cambiar de arma'], ['gear', 'Tren'], ['flaps', 'Flaps'], ['hook', 'Gancho'], ['brake', 'Aerofreno y frenos'], ['assist', 'Ayuda de apontaje'], ['auto', 'Apontaje automático'], ['thrUp', 'Motor: más'], ['thrDown', 'Motor: menos'], ['yawL', 'Pedal izquierdo'], ['yawR', 'Pedal derecho'], ['salute', 'Saludar'], ['trimUp', 'Compensar: más ángulo'], ['trimDown', 'Compensar: menos ángulo'], ['tow', 'Remolque, o repetir'], ['zoom', 'Zoom'], ['home', 'Mirar al barco'], ['view', 'Cámaras'], ['pause', 'Pausa']];
  // A gamepad as browsers number it (an Xbox pad, for one): left stick flies, right stick looks, triggers are the throttle, bumpers the pedals,
  // A fires, B brakes, X changes weapon, Y lands by itself, the cross works gear, flaps, hook and aid, View changes camera, Menu pauses.
  const PAD_STANDARD = { axes: { roll: { i: 0, s: 1 }, pitch: { i: 1, s: 1 }, lookX: { i: 2, s: 1 }, lookY: { i: 3, s: 1 } }, buttons: { fire: 0, brake: 1, weapon: 2, auto: 3, yawL: 4, yawR: 5, thrDown: 6, thrUp: 7, view: 8, pause: 9, tow: 10, zoom: 11, gear: 12, flaps: 13, hook: 14, assist: 15 } };
  const PAD_JOYSTICK = { axes: { roll: { i: 0, s: 1 }, pitch: { i: 1, s: 1 }, yaw: { i: 5, s: 1 }, lever: { i: 6, s: -1 } }, buttons: { fire: 0, weapon: 1, hook: 2, gear: 3, flaps: 4, assist: 5, salute: 6, brake: 7, trimUp: 8, trimDown: 9, home: 10, view: 11 } };
  const PAD_HELD = ['fire', 'brake', 'trimUp', 'trimDown', 'thrUp', 'thrDown', 'yawL', 'yawR'];
  const pad = { now: null, was: [], lever: null, learn: null, held: {}, look: false, rt: 0, burner: false, shotT: 0 };
  const padMap = g => meta.pads[g.id] || (g.mapping === 'standard' ? PAD_STANDARD : PAD_JOYSTICK);
  const usingPad = () => joy.on && ui.device === 'pad';
  // Words for whatever is in the pilot's hands: keys, a touch screen or a gamepad.
  const hint = (keysText, touchText, padText) => usingPad() ? padText : view.touch ? touchText : keysText;
  function findPad() {
    if (!navigator.getGamepads) return null;
    let list; try { list = navigator.getGamepads(); } catch (e) { return null; }
    for (const g of list || []) if (g && g.connected !== false && g.axes.length >= 2) return g;
    return null;
  }
  function padNotes() { for (const id of ['pad-note', 'pad-note2']) $(id).hidden = !joy.on; }
  function rumble(strong, weak, ms) {
    const g = usingPad() && findPad(), act = g && g.vibrationActuator;
    if (!act || !act.playEffect) return;
    try { const r = act.playEffect('dual-rumble', { startDelay: 0, duration: ms, strongMagnitude: strong, weakMagnitude: weak }); if (r && r.catch) r.catch(() => {}); } catch (e) { /* a nicety */ }
  }
  function pollPad() {
    const g = findPad();
    if (!g) {
      if (joy.on) { joy.on = false; joy.roll = joy.pitch = joy.yaw = joy.thr = joy.trim = 0; joy.fire = joy.brake = false; for (const k in pad.held) if (pad.held[k]) { pad.held[k] = false; release(k); } pad.now = null; paintHelp(); padNotes(); }
      return;
    }
    if (!joy.on || pad.now !== g.id) { joy.on = true; pad.now = g.id; pad.was = g.buttons.map(b => b.pressed); pad.lever = null; ui.device = 'pad'; paintHelp(); padNotes(); banner(g.mapping === 'standard' ? 'Mando conectado: palanca izquierda para volar, gatillos para el motor' : 'Joystick conectado. Con K ves y cambias sus botones'); }
    if (pad.learn) { learn(g); return; }
    const m = padMap(g), dead = g.mapping === 'standard' ? 0.12 : 0.05;
    const axis = k => { const a = m.axes[k]; if (!a || typeof g.axes[a.i] !== 'number') return 0; const v = g.axes[a.i] * a.s, q = Math.abs(v); return q < dead ? 0 : Math.sign(v) * Math.pow((q - dead) / (1 - dead), 1.35); };
    const btn = k => { const b = g.buttons[m.buttons[k]]; return b ? (b.pressed ? Math.max(b.value, 0.5) : b.value > 0.1 ? b.value : 0) : 0; };
    const hit = k => { const i = m.buttons[k], b = g.buttons[i]; return !!b && b.pressed && !pad.was[i]; };
    if (g.buttons.some((b, i) => b.pressed && !pad.was[i]) || Math.abs(axis('roll')) + Math.abs(axis('pitch')) > 0.3) ui.device = 'pad';
    if (!playing()) {
      // out of the cockpit the pad works the cards: A is yes, B is back, Menu is pause
      joy.roll = joy.pitch = joy.yaw = joy.thr = joy.trim = 0; joy.fire = joy.brake = false;
      for (const k in pad.held) if (pad.held[k]) { pad.held[k] = false; release(k); }
      if (ui.help) { if (hit('brake') || hit('pause')) closeHelp(); }
      else if (ui.shop) { if (hit('brake') || hit('pause')) closeShop(); }
      else if (ui.mode === 'title') { if (hit('fire')) begin('play'); else if (hit('weapon')) begin('school'); else if (hit('auto')) begin('free'); }
      else if (ui.mode === 'over') { if (hit('fire')) begin(ui.lastPlay); else if (hit('brake')) startDemo(); }
      else if (ui.paused) { if (hit('pause') || hit('fire')) setPaused(false); }
      pad.was = g.buttons.map(b => b.pressed);
      return;
    }
    const p = state.plane;
    joy.roll = clamp(axis('roll'), -1, 1); joy.pitch = clamp(axis('pitch'), -1, 1); joy.yaw = clamp(axis('yaw'), -1, 1);
    joy.fire = btn('fire') > 0.3 && p.state === 'fly'; joy.brake = btn('brake') > 0.3; joy.trim = (btn('trimUp') > 0.3 ? 1 : 0) - (btn('trimDown') > 0.3 ? 1 : 0);
    // the trigger stops at full dry power, like the keys: let go and squeeze again for the afterburner
    const up = btn('thrUp'); if (up > 0.1 && !(pad.rt > 0.1)) pad.burner = p.lever >= MIL - 0.004; pad.rt = up; joy.thr = up - btn('thrDown');
    if (m.axes.lever && typeof g.axes[m.axes.lever.i] === 'number') { const v = clamp((g.axes[m.axes.lever.i] * m.axes.lever.s + 1) / 2, 0, 1); if (pad.lever === null) pad.lever = v; else if (Math.abs(v - pad.lever) > 0.012) { pad.lever = v; hand.lever = v; } }
    for (const k of ['yawL', 'yawR']) { const on = btn(k) > 0.3; if (on !== !!pad.held[k]) { pad.held[k] = on; if (on) press(k); else release(k); } }
    // the right stick turns the head as far as it is pushed, and lets it come back
    const lx = axis('lookX'), ly = axis('lookY');
    if (lx || ly) { pad.look = true; look.yaw = lx * (ui.outside ? 3.1 : 2.3); look.pitch = clamp(-ly * 1.1, -0.95, 1.2); } else if (pad.look) { pad.look = false; look.yaw = look.pitch = 0; }
    if ((ui.auto || ui.land) && (Math.abs(joy.roll) > 0.35 || Math.abs(joy.pitch) > 0.35 || joy.thr !== 0)) takeOver('stick');
    { const b = g.buttons[m.buttons.view], down = !!b && b.pressed, now = performance.now();
      if (down && !pad.viewT) { pad.viewT = now; pad.viewLong = false; }
      else if (down && !pad.viewLong && now - pad.viewT > 380) { pad.viewLong = true; flick('map'); }
      else if (!down && pad.viewT) { if (!pad.viewLong) flick('view'); pad.viewT = 0; } }
    if (ui.map && hit('brake')) ui.map = false;
    g.buttons.forEach((b, i) => {
      if (!b.pressed || pad.was[i]) return;
      for (const k in m.buttons) if (m.buttons[k] === i) {
        if (k === 'view') continue;
        if (k === 'fire') { if (p.state === 'cat') flick('salute'); else takeOver(k); }
        else if (k === 'pause') setPaused(true);
        else if (PAD_HELD.includes(k)) takeOver(k);
        else { takeOver(k); flick(k); }
      }
    });
    pad.was = g.buttons.map(b => b.pressed);
  }
  // Teach a function: the next axis that moves far enough, or the next button, becomes the one that does it, and stops doing what it did before.
  function learn(g) {
    const l = pad.learn, own = () => { const m = meta.pads[g.id] || JSON.parse(JSON.stringify(padMap(g))); meta.pads[g.id] = m; return m; };
    if (!l.base) { l.base = g.axes.slice(); l.btn = g.buttons.map(b => b.pressed); return; }
    if (l.axis) { let best = -1, far = 0.5; g.axes.forEach((v, i) => { const d = Math.abs(v - l.base[i]); if (d > far) { far = d; best = i; } }); if (best >= 0) { const a = own().axes; for (const k in a) if (a[k].i === best) delete a[k]; a[l.k] = { i: best, s: Math.sign(g.axes[best] - l.base[best]) }; pad.lever = null; done(); } }
    else { const i = g.buttons.findIndex((b, j) => b.pressed && !l.btn[j]); if (i >= 0) { const b = own().buttons; for (const k in b) if (b[k] === i) delete b[k]; b[l.k] = i; done(); } }
    function done() { pad.learn = null; pad.was = g.buttons.map(b => b.pressed); saveMeta(); Snd.buy(); paintHelp(); }
  }

  // ----- tilt: on a phone the whole device can be the stick -----
  // Roll follows the phone like a steering wheel: its lean is the bank the plane takes up, so a level phone means level wings.
  // Pitch is the lean away from the pose it was centred in, with a small dead band so the nose stays where it is left.
  // Leaning the top towards you lifts the nose, as pulling a stick does, whatever the arrow keys are set to.
  const tilt = { on: false, armed: false, lateral: 0, fore: 0, zero: null, timer: null, lock: null };
  const screenAngle = () => (screen.orientation && typeof screen.orientation.angle === 'number') ? screen.orientation.angle : typeof window.orientation === 'number' ? window.orientation : 0;
  function onTilt(e) {
    if (typeof e.beta !== 'number' || typeof e.gamma !== 'number') return;
    const t = Sim.tilt(e.beta, e.gamma, screenAngle());
    if (!tilt.on) {                                     // the first real reading is what switches it on
      tilt.on = true; tilt.armed = false; tilt.lateral = t.lateral; tilt.fore = t.fore; tilt.zero = null;
      clearTimeout(tilt.timer); paintTilt();
      banner('Inclinación activada. Tal como lo sujetas ahora, la palanca está centrada');
    }
    tilt.lateral += (t.lateral - tilt.lateral) * 0.4; tilt.fore += (t.fore - tilt.fore) * 0.4;
    if (tilt.zero === null) tilt.zero = tilt.fore;
  }
  function tiltInput(p) {
    if (!tilt.on || tilt.zero === null) return { roll: 0, pitch: 0 };
    // about 2 degrees of slack around level, then full bank by about 25 degrees of wheel: more than that and a phone starts to re-turn its screen
    const most = Sim.landingLaw(p) ? 0.6 : 1.2, slack = 0.035, turn = Math.abs(tilt.lateral) < slack ? 0 : tilt.lateral - Math.sign(tilt.lateral) * slack, want = clamp(turn * 3, -most, most);
    const lean = tilt.zero - tilt.fore, dead = 0.05, steer = p.wow || p.state !== 'fly';
    return { roll: steer ? clamp(turn * 2.4, -1, 1) : clamp((want - p.roll) * 2.2 - p.wp * 0.3, -1, 1), pitch: Math.abs(lean) < dead ? 0 : clamp((lean - Math.sign(lean) * dead) / 0.3, -1, 1) };
  }
  const centreTilt = () => { tilt.zero = null; };       // the next reading becomes "stick centred"
  function keepAwake(on) {                              // with no touches the screen would dim in mid-flight
    try {
      if (on && navigator.wakeLock && !tilt.lock) navigator.wakeLock.request('screen').then(l => { tilt.lock = l; l.addEventListener('release', () => { tilt.lock = null; }); }).catch(() => {});
      else if (!on && tilt.lock) { tilt.lock.release().catch(() => {}); tilt.lock = null; }
    } catch (e) { /* a nicety */ }
  }
  function stopTilt(message) {
    window.removeEventListener('deviceorientation', onTilt);
    clearTimeout(tilt.timer);
    tilt.on = tilt.armed = false; tilt.zero = null;
    keepAwake(false); paintTilt();
    if (touch.id === null) $('knob').style.transform = '';
    if (message) banner(message, true);
  }
  function toggleTilt() {
    if (tilt.on || tilt.armed) { stopTilt(); banner('Inclinación desactivada. Sigues con la palanca'); return; }
    const D = window.DeviceOrientationEvent;
    if (!D) { banner('Este navegador no tiene sensor de inclinación', true); return; }
    const listen = () => {
      tilt.armed = true; paintTilt(); keepAwake(true);
      window.addEventListener('deviceorientation', onTilt);
      tilt.timer = setTimeout(() => { if (!tilt.on) stopTilt('No llegan datos de inclinación. Hace falta un móvil y abrir el juego desde un enlace https'); }, 1500);
    };
    if (typeof D.requestPermission === 'function') {
      // iPhone asks the owner first, and only if the request is the first thing this tap does
      D.requestPermission().then(res => { if (res === 'granted') listen(); else banner('Sin permiso para el sensor de inclinación. Sigues con la palanca', true); })
        .catch(() => banner('No se pudo pedir permiso para el sensor de inclinación', true));
    } else listen();
  }
  function paintTilt() {
    const label = tilt.on ? 'Inclinación: sí' : tilt.armed ? 'Inclinación: esperando…' : 'Inclinación: no';
    for (const id of ['b-tilt', 'b-tilt2']) $(id).textContent = label;
    $('b-centre').textContent = tilt.on ? 'Centrar' : 'Inclinar';
    $('b-centre').classList.toggle('on', tilt.on);
  }

  // ----- eyes -----
  const cv = $('cv'), glc = $('gl'), ctx = cv.getContext('2d'), boardEl = $('board');
  const view = { w: 0, h: 0, dpr: 1, F: 500, cx: 0, cy: 0, top: 60, touch: false, scale: 1, gaps: [], probe: null, mid: 0, rest: 0, js: 0, ok: false };
  const look = { yaw: 0, pitch: 0, home: false, drag: null, y: 0, p: 0 };   // y and p are where the head is, yaw and pitch where the hand asks it to go
  const chase = { f: [0, 1, 0], u: [0, 0, 1], on: false };
  let cam = null;
  function resize() {
    const r = boardEl.getBoundingClientRect();
    if (r.width < 20 || r.height < 20) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    view.w = r.width; view.h = r.height; view.dpr = dpr;
    view.cw = Math.round(r.width * dpr); view.ch = Math.round(r.height * dpr);      // draw() applies it, just before painting
    view.touch = getComputedStyle($('pad')).display !== 'none';
    view.top = Math.round(document.querySelector('.hud').getBoundingClientRect().bottom - r.top) + 6;
    view.tall = r.height > r.width;
    view.F = 0.56 * Math.max(r.width, r.height * 0.8);        // about 83 degrees across on a wide screen
    view.cx = r.width / 2;
    view.cy = view.tall ? Math.max(view.top + 150, r.height * 0.36) : Math.max(view.top + 60, r.height * 0.43);
    sizeWorld();
  }
  function sizeWorld() { const k = Math.min(view.dpr, 1.6) * view.scale; Gfx.size(view.w, view.h, Math.max(2, Math.round(view.w * k)), Math.max(2, Math.round(view.h * k))); }
  // The world is drawn at whatever sharpness keeps the picture moving; the instruments always at full.
  // Few pictures a second do not always mean a slow graphics chip: a browser saving battery shows 30 whatever it is given.
  // So the chip is timed over three pictures, and the world is only blurred if it is the chip that cannot keep up.
  function pace(dt) {
    if (view.probe) {
      const t = performance.now(); Gfx.finish(); view.probe.push(performance.now() - t);
      if (view.probe.length < 3) return;
      const wait = view.probe.sort((a, b) => a - b)[1] / 1000, work = wait + view.js / 1000; view.probe = null; view.rest = 0;
      if (work > view.mid * 0.5 && wait > view.mid * 0.3) { if (view.scale > 0.45) { view.scale = Math.max(0.45, view.scale * 0.82); sizeWorld(); } }
      else if (work < view.mid * 0.3 && view.scale < 1) { view.scale = Math.min(1, view.scale * 1.22); sizeWorld(); }
      else view.rest = 5;                                  // nothing to gain either way: leave it alone for a while
      return;
    }
    view.gaps.push(dt);
    if (view.gaps.length < 40) return;
    view.mid = view.gaps.sort((a, b) => a - b)[20]; view.gaps = [];
    if (view.mid > 0.024) { if (view.rest > 0) view.rest--; else view.probe = []; }
    else if (view.mid < 0.0172 && view.scale < 1 && !view.held) { view.scale = Math.min(1, view.scale * 1.1); sizeWorld(); if (view.rose) view.held = true; view.rose = true; }
  }

  // The plane as it is between two steps, so that the picture is smooth on screens faster than the simulation.
  function between() {
    const p = state.plane, k = clamp(acc * 60, 0, 1), q = prev;
    if (!q || Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z) > 30) return Object.assign({ back: 0 }, p, { back: 0 });
    const mix = (a, b) => a + (b - a) * k, f = unit(p.f.map((v, i) => mix(q.f[i], v))), u0 = p.u.map((v, i) => mix(q.u[i], v)), d = dot(u0, f);
    return Object.assign({}, p, { x: mix(q.x, p.x), y: mix(q.y, p.y), z: mix(q.z, p.z), f, u: unit(u0.map((v, i) => v - d * f[i])), back: (1 - k) / 60 });
  }
  const jolt = () => (Math.random() - 0.5) * 2;
  function aim(p, dt) {
    const r = cross(p.f, p.u); let yaw = look.yaw, pit = look.pitch;
    const F = view.F * (ui.zoom ? 1.9 : 1);
    if (ui.orbit) {                                     // for looking the model over: a camera on a pole, turned and raised at will
      const o = ui.orbit, v = turnHead(p.f, p.u, o.yaw, o.pit);
      return Sim.camera({ x: p.x - v.f[0] * o.dist, y: p.y - v.f[1] * o.dist, z: p.z - v.f[2] * o.dist }, v, view.F * (o.zoom || 1), view.cx, view.h * 0.5);
    }
    if (ui.outside >= 2) {
      // a camera that stays put and follows the plane with a long lens: beside its path for a pass, or on the ship's landing platform
      chase.on = false;
      const own = state.own, vel = Math.hypot(p.vx, p.vy, p.vz), d0 = vel > 20 ? [p.vx / vel, p.vy / vel, p.vz / vel] : p.f, c = chase.spot;
      if (ui.outside === 3) { const q = Sim.landPoint(own, 30, -24); chase.spot = { x: q.x, y: q.y, z: DECK.z + 3.2, t: 0 }; }
      else if (!c || (c.t += dt) > 14 || (Math.hypot(p.x - c.x, p.y - c.y, p.z - c.z) > 300 && (p.x - c.x) * d0[0] + (p.y - c.y) * d0[1] + (p.z - c.z) * d0[2] > 0)) {
        const lead = Math.max(160, vel * 3), side = Math.random() < 0.5 ? -1 : 1, onDeck = p.wow || p.state !== 'fly';
        chase.spot = { x: p.x + d0[0] * lead + r[0] * 26 * side, y: p.y + d0[1] * lead + r[1] * 26 * side, z: Math.max(onDeck ? p.z + 1.5 : 3, p.z + d0[2] * lead - 5), t: 0 };
      }
      const s = chase.spot, dist = Math.hypot(p.x - s.x, p.y - s.y, p.z - s.z) || 1, f = [(p.x - s.x) / dist, (p.y - s.y) / dist, (p.z - s.z) / dist], uz = dot([0, 0, 1], f), u = unit([-f[0] * uz, -f[1] * uz, 1 - f[2] * uz]);
      return Sim.camera(s, { f, u, r: cross(f, u) }, view.F * clamp(dist / (ui.outside === 3 ? 45 : 38), 1, ui.outside === 3 ? 30 : 10) * (ui.zoom ? 1.9 : 1), view.cx, view.h * 0.5);
    }
    if (ui.outside) {
      // a camera on a rope behind the plane; dragging swings it round
      const k = chase.on ? 1 - Math.exp(-dt * 4.5) : 1; chase.on = true;
      chase.f = unit(chase.f.map((v, i) => v + (p.f[i] - v) * k)); const u = chase.u.map((v, i) => v + (p.u[i] * 0.55 + (i === 2 ? 0.45 : 0) - v) * k), d = dot(u, chase.f); chase.u = unit(u.map((v, i) => v - d * chase.f[i]));
      look.y += (yaw - look.y) * Math.min(1, dt * 9); look.p += (pit - look.p) * Math.min(1, dt * 9);
      const a = turnHead(chase.f, chase.u, look.y, -look.p), far = 19, at = { x: p.x - a.f[0] * far + a.u[0] * 4, y: p.y - a.f[1] * far + a.u[1] * 4, z: Math.max(p.z - a.f[2] * far + a.u[2] * 4, 2.5) };
      return Sim.camera(at, a, F, view.cx, view.tall ? view.cy : view.h * 0.46);
    }
    chase.on = false;
    if (look.home) {
      const e = Sim.bodyPoint(p, AFEYE), t = Sim.landPoint(state.own, 70, 0), d = unit([t.x - e.x, t.y - e.y, DECK.z - e.z]);
      yaw = clamp(Math.atan2(dot(d, r), dot(d, p.f)), -2.5, 2.5); pit = clamp(Math.asin(clamp(dot(d, p.u), -1, 1)), -0.75, 1.3);
    }
    const ease = Math.min(1, dt * 8); look.y += (yaw - look.y) * ease; look.p += (pit - look.p) * ease;
    // buffet, the gun, the catapult and the wire shake the head; the simulation never feels it
    const s = reduced ? 0 : fx.shake * 0.010 + p.buffet * 0.0035 + (p.state === 'stroke' ? 0.0016 : 0) + (p.wow && p.dv > 12 ? 0.0012 : 0) + p.ab * 0.0004;
    fx.head = [clamp(-(p.nx || 0) * 0.018, -0.05, 0.05) + s * jolt(), s * jolt(), clamp((1 - p.nz) * 0.0045, -0.03, 0.02) + s * jolt()];
    const a = turnHead(p.f, p.u, look.y + s * 0.5 * jolt(), look.p + s * 0.5 * jolt());
    return Sim.camera(Sim.bodyPoint(p, [AFEYE[0] + fx.head[0], fx.head[1], AFEYE[2] + fx.head[2]]), a, F, view.cx, view.cy);
  }
  const AFEYE = Sim.AF.eye;
  function turnHead(f, u, yaw, pit) {
    const r = cross(f, u), cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pit), sp = Math.sin(pit), f1 = f.map((v, i) => v * cy + r[i] * sy), r1 = r.map((v, i) => v * cy - f[i] * sy);
    return { f: f1.map((v, i) => v * cp + u[i] * sp), u: u.map((v, i) => v * cp - f1[i] * sp), r: r1 };
  }
