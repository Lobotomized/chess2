// Golden master for the EXISTING bots.
//
//   node tools/ai/golden.js record [--tier quick|full] [--jobs N]   -> writes tools/ai/data/golden-<tier>.json
//   node tools/ai/golden.js check  [--tier quick|full] [--jobs N]   -> re-runs and diffs against the recording
//
// Each case = one position x one bot config, run through the real
// src/webworker.js handler in a fresh sandbox with seeded Math.random.
// Recorded per case: chosen move [pieceCounter, x, y], root score (string),
// number of Math.random calls, or the error the worker threw.
// Pieces are passed in a fixed order (no hotseat shuffle).
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
const { loadPositions, evolutionConfigs, LEVELS, CHARACTERS, runCase } = require('./cases');

const QUICK_POSITIONS = [
    'classic-vs-classic/opening', 'classic-vs-classic/middlegame', 'classic-vs-classic/endgame',
    'medieval-vs-medieval/middlegame', 'bug-vs-bug/opening-black', 'bug-vs-classic/middlegame',
    'promoters-vs-promoters/middlegame', 'cyborgs-vs-cyborgs/middlegame', 'cat-vs-cat/middlegame',
    'cat-vs-medieval/endgame', 'promoters-vs-bug/late-endgame', 'cyborgs-vs-cat/endgame',
    'medieval-vs-classic/late-endgame', 'bug-vs-bug/late-endgame', 'classic-vs-cyborgs/late-endgame',
    'miniChess/start', 'grandRandomChess/middlegame', 'mongolianChess/start', 'catchTheDragon/start',
    'missionClassicMedievalOne/start', 'hugeRandomChess/start',
];

function seedFor(key) { let h = 2166136261; for (const c of key) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }

// Which bots run on which positions (depth-3+ searches are only affordable on small positions).
function buildCases(tier) {
    let positions = loadPositions();
    if (tier === 'quick') positions = positions.filter(p => QUICK_POSITIONS.includes(p.id));
    const bots = [];
    for (const l of LEVELS) bots.push({ ...l });
    for (const ch of CHARACTERS) {
        bots.push({ name: `L3:${ch}`, AIPower: 3, AICharacter: ch, depth: 2 });
        bots.push({ name: `L5:${ch}`, AIPower: 5, AICharacter: ch, depth: 3 });
    }
    for (const e of evolutionConfigs()) bots.push({ ...e, depth: /phases/.test(e.name) ? 3 : 2 });
    const cases = [];
    for (const p of positions) {
        for (const b of bots) {
            const d = b.depth === 'auto' ? (p.pieces > 13 && p.pieces <= 20 ? 2 : p.pieces > 20 ? 2 : 3) : b.depth;
            if (d >= 4 && p.pieces > 6) continue;
            if (d === 3 && p.pieces > 12) continue;
            if (tier === 'quick' && b.cfg && !/:d2$|:filters$|phases/.test(b.name) && p.pieces > 12) continue;
            cases.push({ key: `${p.id} :: ${b.name}`, posId: p.id, bot: b });
        }
    }
    return cases;
}

// Runs cases on worker threads. A case that exceeds capMs is aborted
// (thread terminated) and reported as {slow:true}.
async function runAll(cases, jobs, tier, capMs) {
    const results = {};
    let next = 0, done = 0;
    const t0 = Date.now();
    await new Promise((resolve, reject) => {
        let live = 0;
        const finishOne = () => { done++; if (done % 50 === 0 || done === cases.length) process.stderr.write(`  ${done}/${cases.length} (${((Date.now() - t0) / 1000).toFixed(0)}s)
`); };
        const spawn = () => {
            if (next >= cases.length) { if (live === 0 && done === cases.length) resolve(); return; }
            live++;
            const w = new Worker(__filename, { workerData: { tier } });
            let current = null, timer = null, dead = false;
            const feed = () => {
                if (next >= cases.length) { dead = true; w.terminate(); return; }
                current = cases[next++].key;
                timer = setTimeout(() => {
                    results[current] = { slow: true, capMs };
                    finishOne(); dead = true; w.terminate();
                }, capMs);
                w.postMessage(current);
            };
            w.on('message', (m) => { clearTimeout(timer); if (dead) return; results[m.key] = m.result; finishOne(); feed(); });
            w.on('error', (e) => { clearTimeout(timer); results[current] = { harnessError: String(e) }; finishOne(); dead = true; });
            w.on('exit', () => { live--; if (next < cases.length) spawn(); else if (live === 0) resolve(); });
            feed();
        };
        for (let i = 0; i < Math.min(jobs, cases.length); i++) spawn();
    });
    return { results, seconds: (Date.now() - t0) / 1000 };
}

function file(tier) { return path.join(__dirname, 'data', `golden-${tier}.json`); }

if (!isMainThread) {
    const caseByKey = new Map(buildCases(workerData.tier).map(c => [c.key, c]));
    const posById = new Map(loadPositions().map(p => [p.id, p]));
    parentPort.on('message', async (key) => {
        const c = caseByKey.get(key);
        const r = await runCase(posById.get(c.posId), c.bot, seedFor(key));
        const result = r.error ? { error: r.error, rng: r.rng } : r.noReply ? { noReply: true, rng: r.rng } : { move: r.move, value: r.value, rng: r.rng };
        parentPort.postMessage({ key, result: { ...result, ms: Math.round(r.ms) } });
    });
} else if (require.main === module) {
    const args = process.argv.slice(2);
    const mode = args[0];
    const tier = args.includes('--tier') ? args[args.indexOf('--tier') + 1] : 'quick';
    const jobs = args.includes('--jobs') ? +args[args.indexOf('--jobs') + 1] : Math.max(1, os.cpus().length - 2);
    const capMs = args.includes('--cap') ? +args[args.indexOf('--cap') + 1] * 1000 : 20000;
    (async () => {
        let cases = buildCases(tier);
        if (mode === 'check') {
            // Only re-run what was recorded with a result; slow cases stay excluded.
            const gold = JSON.parse(fs.readFileSync(file(tier), 'utf8'));
            // --max-ms N: only cases that took <= N ms when recorded (fast CI subset)
            const maxMs = args.includes('--max-ms') ? +args[args.indexOf('--max-ms') + 1] : Infinity;
            const only = args.includes('--only') ? new RegExp(args[args.indexOf('--only') + 1]) : null;
            cases = cases.filter(c => gold[c.key] && !gold[c.key].slow && (gold[c.key].ms || 0) <= maxMs && (!only || only.test(c.key)));
        }
        const { results, seconds } = await runAll(cases, jobs, tier, mode === 'check' ? capMs * 3 : capMs);
        if (mode === 'record') {
            const out = {};
            for (const c of cases) out[c.key] = results[c.key];
            const slow = cases.filter(c => results[c.key].slow).length;
            console.log(`${slow} cases exceeded the ${capMs / 1000}s cap and are excluded`);
            fs.writeFileSync(file(tier), JSON.stringify(out, null, 0).replace(/,"(?=[^"]+ :: )/g, ',\n"'));
            const errors = cases.filter(c => results[c.key].error || results[c.key].noReply);
            console.log(`recorded ${cases.length} cases in ${seconds.toFixed(0)}s -> ${file(tier)}; ${errors.length} cases end in an error/no reply`);
        } else if (mode === 'check') {
            const gold = JSON.parse(fs.readFileSync(file(tier), 'utf8'));
            const strip = (r) => r && JSON.stringify({ ...r, ms: undefined });
            const bad = cases.filter(c => strip(gold[c.key]) !== strip(results[c.key]));
            const ran = new Set(cases.map(c => c.key));
            const missing = Object.keys(gold).filter(k => !gold[k].slow && !ran.has(k) && !args.includes('--max-ms') && !args.includes('--only'));
            for (const c of bad.slice(0, 40)) console.log('MISMATCH', c.key, '\n   gold:', strip(gold[c.key]), '\n   now: ', strip(results[c.key]));
            console.log(`${cases.length - bad.length}/${cases.length} identical, ${bad.length} mismatches, ${missing.length} recorded cases not run (${seconds.toFixed(0)}s)`);
            process.exitCode = bad.length || missing.length ? 1 : 0;
        } else {
            console.log('usage: golden.js record|check [--tier quick|full] [--jobs N]');
        }
    })();
}

module.exports = { buildCases, QUICK_POSITIONS };
