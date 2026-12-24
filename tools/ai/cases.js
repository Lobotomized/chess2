// Shared case definitions: positions x bot configs, and running one AI request
// through the real src/webworker.js message handler.
'use strict';
const fs = require('fs');
const path = require('path');
const { createContext, makeRng } = require('./harness');
const { liveState } = require('./live-pieces');

const POSITIONS_FILE = path.join(__dirname, 'data', 'positions.json');
function loadPositions() { return JSON.parse(fs.readFileSync(POSITIONS_FILE, 'utf8')); }

// Hand-written customEvolution configs: one per evolution algorithm, with and
// without filters, plus configs using every magnifier the evolution UI can make.
const ALGORITHMS = ['minimaxDeep', 'minimaxAlphaBeta', 'minimaxAlphaBetaBudget', 'minimaxQuiescence',
    'proofNumberSearch', 'bestFirstSearch', 'principalVariationSearch'];
const RICH_MAGS = [
    { name: 'MaxOptions', options: { posValue: 0.1, useMask: true, onlyForMe: true } },
    { name: 'Piece', options: { pieceValue: 1.3, whoHasMorePieces: true } },
    { name: 'KingTropism', options: { relativeValue: 0.2, pieceValue: 1, onlyForEnemy: true } },
    { name: 'PieceDefended', options: { relativeValue: 0.1 } },
    { name: 'KingVulnerability', options: { attackValue: 1.5, proximityValue: 0.2 } },
];
const ALL_FILTERS = {
    useRemoveAttacked: true, raRandomException: 0.2, raExceptionPieceValue: true,
    useRemoveNonAttacking: true, rnaMaxPieceValue: 2, rnaExceptionRandom: 0.3,
    useRandomlyRemove: true, rrN: 3, rrExceptionAttacked: true,
    useMaxMoves: true, mmMax: 2,
    useNthChance: true, nthChance: 0.2,
    useRemoveWellPositioned: true, rwpN: 3,
};

function evolutionConfigs() {
    const out = [];
    for (const algorithm of ALGORITHMS) {
        out.push({ name: `evo:${algorithm}:d2`, cfg: { algorithm, depth: 2, magnifiers: [{ name: 'Piece', options: { pieceValue: 1 } }] } });
        out.push({ name: `evo:${algorithm}:d2:rich`, cfg: { algorithm, depth: 2, magnifiers: RICH_MAGS } });
        out.push({ name: `evo:${algorithm}:d2:filters`, cfg: { algorithm, depth: 2, magnifiers: RICH_MAGS, ...ALL_FILTERS } });
    }
    out.push({ name: 'evo:phases', cfg: { algorithm: 'minimaxAlphaBeta', depth: 2, magnifiers: RICH_MAGS,
        phases: [{ threshold: 20, algorithm: 'principalVariationSearch', depth: 3 }, { threshold: 8, algorithm: 'minimaxQuiescence' }] } });
    out.push({ name: 'evo:legacy', cfg: { algorithm: 'minimaxAlphaBeta', depth: 2, posValueWeight: 0.1, pieceValueWeight: 1,
        kingTropismWeight: 0.1, defendedWeight: 0.1, kingVulnAttackWeight: 1, kingVulnProxWeight: 0.2 } });
    return out;
}

// Every AIPower level in src/webworker.js. 'depth' = plies searched, used to
// decide which positions are affordable.
const LEVELS = [
    { name: 'L0', AIPower: 0, depth: 1 },
    { name: 'L1', AIPower: 1, depth: 2 },
    { name: 'L2', AIPower: 2, depth: 2 },
    { name: 'L3', AIPower: 3, depth: 2 },
    { name: 'L4', AIPower: 4, depth: 2 },
    { name: 'L5', AIPower: 5, depth: 3 },
    { name: 'L6', AIPower: 6, depth: 4 },
    { name: 'L-1', AIPower: -1, depth: 'auto' },
    { name: 'L-2', AIPower: -2, depth: 2 },
    { name: 'L-3', AIPower: -3, depth: 3 },
    { name: 'L-4', AIPower: -4, depth: 3 },
    { name: 'L-5', AIPower: -5, depth: 3 },
    { name: 'L101', AIPower: 101, depth: 2 },
];
// Challenger bot (level 201) configurations used by fuzz / arena.
const CHALLENGER_BOTS = [
    { name: 'C201:d2', AIPower: 201, challengerOptions: { depth: 2, timeLimitMs: 20000 } },
    { name: 'C201:d3:t3s', AIPower: 201, challengerOptions: { depth: 3, timeLimitMs: 3000 } },
];
const CHARACTERS = ['offensiveCharacter', 'defensiveCharacter', 'positionalCharacter', 'positionalOffeniveCharacter', 'noPosition'];

function buildMessage(position, bot) {
    const parts = [`"state":${liveState(position)}`, `"color":${JSON.stringify(position.turn)}`];
    if (bot.AIPower !== undefined) parts.push(`"AIPower":${JSON.stringify(bot.AIPower)}`);
    if (bot.challengerOptions) parts.push(`"challengerOptions":${JSON.stringify(bot.challengerOptions)}`);
    if (bot.AICharacter) parts.push(`"AICharacter":${JSON.stringify(bot.AICharacter)}`);
    if (bot.cfg) {
        parts.push(`"AIPower":"customEvolution"`);
        const s = JSON.stringify(JSON.stringify(bot.cfg));
        parts.push(`"customEvolutionWhite":${s}`, `"customEvolutionBlack":${s}`);
    }
    return '{' + parts.join(',') + '}';
}

// Runs one AI request in a fresh worker sandbox. Returns the chosen move,
// its root score (as a string, so Infinity/NaN survive), RNG calls and time.
async function runCase(position, bot, seed, opts = {}) {
    const w = opts.ctx || createContext({ seed });
    if (opts.ctx) w.reseed(seed);
    const msg = buildMessage(position, bot);
    const t0 = process.hrtime.bigint();
    const res = await w.message(msg);
    const ms = Number(process.hrtime.bigint() - t0) / 1e6;
    if (res.error) return { error: String(res.error && res.error.message || res.error), ms, rng: w.rng.calls };
    if (!res.posted.length) return { noReply: true, ms, rng: w.rng.calls };
    const mv = w.get('JSONfn').parse(res.posted[0]);
    return { move: [mv.pieceCounter, mv.xClicked, mv.yClicked], value: String(mv.value), rng: w.rng.calls, ms };
}

module.exports = { loadPositions, evolutionConfigs, LEVELS, CHALLENGER_BOTS, CHARACTERS, ALGORITHMS, buildMessage, runCase, makeRng };
