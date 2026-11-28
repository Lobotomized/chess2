// Evolution-match golden master and throughput benchmark.
//
//   node tools/ai/evo-games.js record   -> tools/ai/data/golden-evo.json
//   node tools/ai/evo-games.js check    -> replay and diff full game transcripts
//   node tools/ai/evo-games.js bench    -> games/hour for the fixed pairings
//
// Each pairing is one complete game played by the real evolutionWorker.js
// (its own game loop, up to 100 plies) with seeded Math.random.
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { isMainThread } = require('worker_threads');
const { createContext } = require('./harness');
const { runPool, serve } = require('./pool');

const PIECE = [{ name: 'Piece', options: { pieceValue: 1 } }];
const RICH = [
    { name: 'MaxOptions', options: { posValue: 0.1, useMask: true } },
    { name: 'Piece', options: { pieceValue: 1.2, whoHasMorePieces: true, threshold: 'defaultPieceValueThreshold' } },
    { name: 'KingTropism', options: { relativeValue: 0.15, pieceValue: 1, onlyForEnemy: true } },
    { name: 'PieceDefended', options: { relativeValue: 0.1 } },
    { name: 'KingVulnerability', options: { attackValue: 1.5, proximityValue: 0.2 } },
    { name: 'ThreatGeneration', options: { threatMultiplier: 1, onlyValueDifference: true, includeDefended: false } },
    { name: 'AttackingPieces', options: { rewardValue: 0.5, multiplyByEnemyValue: true, onlyIfHigherValue: false, onlyIfDefendedOrNotAttacked: true } },
];
const PAIRINGS = [
    { key: 'classic-classic ab2rich vs pvs2', whiteRace: 'classic', blackRace: 'classic',
      charWhite: { id: 'A', algorithm: 'minimaxAlphaBeta', depth: 2, magnifiers: RICH }, charBlack: { id: 'B', algorithm: 'principalVariationSearch', depth: 2, magnifiers: PIECE } },
    { key: 'bug-medieval deep2 vs quiescence2+filters', whiteRace: 'bug', blackRace: 'medieval',
      charWhite: { id: 'C', algorithm: 'minimaxDeep', depth: 2, magnifiers: PIECE },
      charBlack: { id: 'D', algorithm: 'minimaxQuiescence', depth: 2, magnifiers: RICH, useRemoveAttacked: true, raRandomException: 0.2, useMaxMoves: true, mmMax: 2 } },
    { key: 'cyborgs-promoters budget1 vs bestFirst2', whiteRace: 'cyborgs', blackRace: 'promoters',
      charWhite: { id: 'E', algorithm: 'minimaxAlphaBetaBudget', depth: 1, magnifiers: RICH }, charBlack: { id: 'F', algorithm: 'bestFirstSearch', depth: 2, magnifiers: PIECE } },
    { key: 'medieval-bug phases vs ab2filters', whiteRace: 'medieval', blackRace: 'bug',
      charWhite: { id: 'G', algorithm: 'minimaxAlphaBeta', depth: 2, magnifiers: PIECE, phases: [{ threshold: 16, algorithm: 'principalVariationSearch' }, { threshold: 8, algorithm: 'minimaxQuiescence' }] },
      charBlack: { id: 'H', algorithm: 'minimaxAlphaBeta', depth: 2, magnifiers: RICH, useRandomlyRemove: true, rrN: 3, useNthChance: true, nthChance: 0.2, useRemoveWellPositioned: true, rwpN: 3 } },
    { key: 'rpgArmySmall classic-cyborgs ab2 vs deep2', whiteRace: 'classic', blackRace: 'cyborgs', gameType: 'rpgArmyChessSmall',
      charWhite: { id: 'I', algorithm: 'minimaxAlphaBeta', depth: 2, magnifiers: RICH }, charBlack: { id: 'J', algorithm: 'minimaxDeep', depth: 2, magnifiers: PIECE } },
    // proofNumberSearch on a full 8x8 setup runs out of memory even at depth 1, so it is covered on a small army.
    { key: 'rpgArmySmall promoters-classic pns1 vs ab2', whiteRace: 'promoters', blackRace: 'classic', gameType: 'rpgArmyChessSmall',
      charWhite: { id: 'K', algorithm: 'proofNumberSearch', depth: 1, magnifiers: PIECE }, charBlack: { id: 'L', algorithm: 'minimaxAlphaBeta', depth: 2, magnifiers: PIECE } },
];

function seedFor(key) { let h = 2166136261; for (const c of key) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }

serve(async (task) => {
    const ctx = createContext({ worker: 'evolutionWorker.js', seed: seedFor(task.key) });
    const t0 = Date.now();
    const res = await ctx.message(JSON.stringify(task.msg));
    const ms = Date.now() - t0;
    if (res.error) return { error: String(res.error.message || res.error), ms };
    const JSONfn = ctx.get('JSONfn');
    const result = res.posted.map(s => JSONfn.parse(s)).find(m => m.type === 'result');
    if (!result) return { error: 'no result message', ms };
    return {
        winner: result.winner, turns: result.turns,
        moves: result.history.moves.map(m => `${m.color[0]}${m.pieceIndex}:${m.from.x},${m.from.y}>${m.to.x},${m.to.y}`).join(' '),
        ms, rng: ctx.rng.calls,
    };
});

if (isMainThread && require.main === module) {
    const mode = process.argv[2] || 'check';
    const file = path.join(__dirname, 'data', 'golden-evo.json');
    const tasks = PAIRINGS.map(p => ({ key: p.key, msg: { charWhite: p.charWhite, charBlack: p.charBlack, whiteRace: p.whiteRace, blackRace: p.blackRace, gameType: p.gameType } }));
    (async () => {
        const t0 = Date.now();
        const results = await runPool(__filename, tasks, { jobs: Math.min(tasks.length, os.cpus().length - 2), capMs: 30 * 60 * 1000 });
        const wall = (Date.now() - t0) / 1000;
        const out = {}; for (const t of tasks) out[t.key] = results.get(t.key);
        for (const [k, r] of Object.entries(out)) console.log(k.padEnd(46), r.error ? 'ERROR ' + r.error : r.slow ? 'TIMEOUT' : `${r.winner} in ${r.turns} plies, ${(r.ms / 1000).toFixed(1)}s, ${(r.ms / Math.max(1, r.turns)).toFixed(0)} ms/ply`);
        if (mode === 'record') {
            fs.writeFileSync(file, JSON.stringify(out, null, 1));
            console.log('recorded ->', file);
        } else if (mode === 'check') {
            const gold = JSON.parse(fs.readFileSync(file, 'utf8'));
            const strip = r => JSON.stringify({ ...r, ms: undefined });
            const bad = Object.keys(gold).filter(k => strip(gold[k]) !== strip(out[k]));
            for (const k of bad) console.log('MISMATCH', k);
            console.log(`${tasks.length - bad.length}/${tasks.length} games identical`);
            process.exitCode = bad.length ? 1 : 0;
        }
        const cpu = Object.values(out).reduce((s, r) => s + (r.ms || 0), 0) / 1000;
        console.log(`single-thread game time: ${cpu.toFixed(0)}s for ${tasks.length} games = ${(tasks.length / cpu * 3600).toFixed(1)} games/hour per core (wall ${wall.toFixed(0)}s)`);
    })();
}
