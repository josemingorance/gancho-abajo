// Loads the pure simulation either from sim.js or from the assembled page.
const fs = require('fs'), vm = require('vm');
module.exports = file => {
  const src = fs.readFileSync(file, 'utf8'), m = src.match(/<script id="sim">([\s\S]*?)<\/script>/), box = { console };
  vm.createContext(box);
  vm.runInContext((m ? m[1] : src) + '\n;globalThis.Sim = Sim;', box, { filename: 'sim.js' });
  return box.Sim;
};
