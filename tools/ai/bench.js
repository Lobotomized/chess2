// Per-move speed benchmark for the existing bots.
//
//   node tools/ai/bench.js [--runs N] [--filter regex] [--json out.json]
//
// For each (position, bot) pair: 1 warm-up run, then the median of N timed runs
// in the same (warm) worker sandbox, like the persistent browser worker.
// A separate instrumented run counts positions generated (moves produced by
// the move generators) and positions evaluated (evaluateBoard calls), and
// samples heap usage. Set AI_ENGINE_ROOT to benchmark another checkout.
'use strict';
const fs = require('fs');
const path = require('path');
const { createContext } = require('./harness');
const { loadPositions, evolutionConfigs, LEVELS, runCase } = require('./cases');

const BENCH = [
    ['classic-vs-classic/opening', 'L3'], ['classic-vs-classic/opening', 'L101'], ['classic-vs-classic/opening', 'L5'],
    ['classic-vs-classic/endgame', 'L5'], ['classic-vs-classic/late-endgame', 'L6'],
    ['bug-vs-classic/middlegame', 'L3'], ['medieval-vs-medieval/middlegame', 'L3'], ['cat-vs-cat/middlegame', 'L4'],
    ['cyborgs-vs-cyborgs/middlegame', 'L-2'], ['promoters-vs-bug/endgame', 'L-5'], ['cat-vs-medieval/endgame', 'L-3'],
    ['classic-vs-cat/middlegame', 'evo:minimaxAlphaBeta:d2:rich'], ['medieval-vs-medieval/middlegame', 'evo:principalVariationSearch:d2:rich'],
    ['cyborgs-vs-cat/endgame', 'evo:minimaxQuiescence:d2:filters'], ['promoters-vs-promoters/middlegame', 'evo:minimaxAlphaBetaBudget:d2'],
    ['cat-vs-medieval/endgame', 'evo:bestFirstSearch:d2'], ['cyborgs-vs-cat/late-endgame', 'evo:proofNumberSearch:d2'],
    ['grandRandomChess/start', 'L3'], ['miniChess/start', 'L5'],
];

const INSTRUMENT = `
var __counts = {generated: 0, evaluated: 0, peakHeap: 0};
(function(){
    for (const name of ['generateMovesFromPieces', 'generateMovesFromPiecesAlphaBeta']) {
        const orig = globalThis[name];
        globalThis[name] = function(){ const r = orig.apply(this, arguments); __counts.generated += r.length; return r; };
    }
    for (const name of ['evaluateBoard', 'evaluateBoardUltraFast']) {
        const orig = globalThis[name];
        globalThis[name] = function(){ if ((++__counts.evaluated & 1023) === 0) __sampleHeap(); return orig.apply(this, arguments); };
    }
})();`;

async function benchOne(position, bot, runs) {
    const ctx = createContext({ seed: 1 });
    await runCase(position, bot, 1, { ctx }); // warm-up
    const times = [];
    let last;
    for (let i = 0; i < runs; i++) { last = await runCase(position, bot, 1, { ctx }); times.push(last.ms); }
    times.sort((a, b) => a - b);
    // instrumented run (separate sandbox so the wrappers never affect timing)
    const ictx = createContext({ seed: 1 });
    ictx.ctx.__sampleHeap = () => { const h = process.memoryUsage().heapUsed; const c = ictx.get('__counts'); if (h > c.peakHeap) c.peakHeap = h; };
    ictx.run(INSTRUMENT);
    if (global.gc) global.gc();
    const heap0 = process.memoryUsage().heapUsed;
    await runCase(position, bot, 1, { ctx: ictx });
    const c = ictx.get('__counts');
    return {
        median: times[Math.floor(times.length / 2)], min: times[0], max: times[times.length - 1],
        generated: c.generated, evaluated: c.evaluated,
        peakHeapMB: c.peakHeap ? Math.max(0, (c.peakHeap - heap0) / 1048576) : null,
        move: last.move, value: last.value, error: last.error,
    };
}

if (require.main === module) {
    const args = process.argv.slice(2);
    const runs = args.includes('--runs') ? +args[args.indexOf('--runs') + 1] : 5;
    const filter = args.includes('--filter') ? new RegExp(args[args.indexOf('--filter') + 1]) : null;
    const outFile = args.includes('--json') ? args[args.indexOf('--json') + 1] : null;
    const pos = new Map(loadPositions().map(p => [p.id, p]));
    const bots = new Map([...LEVELS, ...evolutionConfigs()].map(b => [b.name, b]));
    (async () => {
        const rows = [];
        console.log(`node ${process.version}, ${runs} timed runs after 1 warm-up`);
        console.log('position'.padEnd(36), 'bot'.padEnd(38), 'median ms'.padStart(10), 'min'.padStart(8), 'generated'.padStart(10), 'evaluated'.padStart(10), 'peak MB'.padStart(8));
        for (const [pid, bname] of BENCH) {
            if (filter && !filter.test(`${pid} ${bname}`)) continue;
            const r = await benchOne(pos.get(pid), bots.get(bname), runs);
            rows.push({ position: pid, bot: bname, ...r });
            console.log(pid.padEnd(36), bname.padEnd(38), r.error ? 'ERROR ' + r.error : r.median.toFixed(1).padStart(10) + r.min.toFixed(1).padStart(8) + String(r.generated).padStart(10) + String(r.evaluated).padStart(10) + (r.peakHeapMB == null ? '-' : r.peakHeapMB.toFixed(0)).padStart(8));
        }
        if (outFile) fs.writeFileSync(outFile, JSON.stringify({ node: process.version, runs, rows }, null, 1));
    })();
}

module.exports = { BENCH, benchOne };
