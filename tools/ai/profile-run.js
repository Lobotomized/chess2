// Usage: node --cpu-prof tools/ai/profile-run.js <botName> <positionIdRegex> [maxPositions]
// Runs the named bot on matching positions (for profiling).
'use strict';
const { loadPositions, evolutionConfigs, LEVELS, runCase } = require('./cases');
const [botName, re, max] = process.argv.slice(2);
const bots = [...LEVELS, ...evolutionConfigs()];
const bot = bots.find(b => b.name === botName);
if (!bot) { console.error('unknown bot', botName, bots.map(b => b.name).join(' ')); process.exit(1); }
const ps = loadPositions().filter(p => new RegExp(re).test(p.id)).slice(0, max ? +max : 1e9);
(async () => {
let total = 0;
for (const p of ps) {
    const r = await runCase(p, bot, 1);
    total += r.ms;
    console.log(p.id.padEnd(44), r.error ? 'ERROR ' + r.error : `${r.move} ${r.value} ${r.ms.toFixed(0)}ms rng=${r.rng}`);
}
console.log('total ms', total.toFixed(0));
})();
