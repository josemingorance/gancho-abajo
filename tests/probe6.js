const Sim = require('./load')(process.env.PAGE || __dirname + '/../index.html'), DT = 1 / 60, human = require('./human')(Sim, DT);
const N = +process.argv[2] || 20, sea = +process.argv[3] || 0.3;
for (const who of process.argv[4] ? [process.argv[4]] : ['perfect', 'human']) for (const assist of process.argv[5] ? [+process.argv[5]] : [0, 1, 2]) { const res = {}, list = [];
  for (let seed = 1; seed <= N; seed++) { const st = Sim.newState({}, 'school', seed * 37, { assist, sea }); st.ap.phase = 'final'; const fly = who === 'human' ? human(st) : () => Sim.autopilot(st); let out = 'nada';
    for (let i = 0; i < 60 * 75; i++) { Sim.step(st, fly(), DT); let stop = false; for (const e of st.events) { if (e.type === 'trap') { out = 'cable' + e.wire; list.push(e.mark); stop = true; } if (e.type === 'lost') { out = 'perdido:' + e.why; stop = true; } if (e.type === 'bolter') { out = 'bolter'; stop = true; } if (e.type === 'lso' && e.word === 'fuera') { out = 'fuera'; stop = true; } } st.events.length = 0; if (stop) break; }
    res[out] = (res[out] || 0) + 1; }
  console.log(who.padEnd(8), 'ayuda', assist, JSON.stringify(res), 'notas', list.join('')); }
