// Headless arena + SPRT. Tool only: it never changes a bot.
//
//   node tools/ai/arena.js --a <bot> --b <bot> [options]
//
// <bot>: a name from tools/ai/cases.js (L0..L6, L-1..L-5, L101, evo:..., C201:...)
//        or db:<mode>:<index>, a stored evolved bot from tools/ai/out/db-bots.json
//        (written by export-bots.js; modes normal, rpg_army_small, ...)
//        or JSON, e.g. '{"AIPower":201,"challengerOptions":{"depth":3,"timeLimitMs":1000}}'
//        or '{"AIPower":201,"challengerOptions":{"flags":{"engine":"v0"},"depth":3}}'
// options:
//   --pairs N          max colour-swapped game pairs (default 200)
//   --setups races|army|both   (default both)
//            rpg-small|rpg-medium|rpg-strong|rpg-boss: the RPG's own army
//            generator, RPG win rules (king alone loses); both sides play the
//            stored bot's own race (else a random RPG race per pair)
//   --sprt E0,E1       SPRT bounds in Elo (default 0,50); --alpha / --beta (default 0.05)
//   --no-sprt          play all pairs, just report
//   --separate         one worker context per side (default: one shared, like hotseat)
//   --jobs N           parallel games (default cores - 2)
//   --max-plies N      draw after N plies (default 160)
//   --adj-margin M     adjudicate when the material swing since the start is >= M ... (default 10)
//   --adj-plies K      ... for K consecutive plies (default 10); --no-adj to disable
//   --verify-adj K     play every K-th pair's adjudicated games out to the end (default 5, 0 = off)
//   --seed S           seed for setups and games (default 1)
//   --game-cap S       seconds per game before it is aborted and logged (default 1800)
//   --out FILE         results JSON (default tools/ai/out/arena-<time>.json)
//
// Each setup is played twice with colours swapped (a "pair"). Every move goes
// through the real src/webworker.js handler. Before each AI move the pieces are
// shuffled with the game's seeded Math.random, exactly like src/hotseat.js
// triggerAITurn. Moves are applied with the evolutionWorker.js game loop.
// Equal-time rule: each bot plays at its own configured setting (fixed depth for
// the old levels, the given depth/time cap for the challenger); the arena gives
// no extra time to either side.
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { isMainThread } = require('worker_threads');
const { createContext, makeRng } = require('./harness');
const { evolutionConfigs, LEVELS, CHALLENGER_BOTS } = require('./cases');
const { ENGINE_HELPERS } = require('./positions');
const { factoryNames } = require('./live-pieces');
const { runPool, serve } = require('./pool');

const RACES = ['classic', 'medieval', 'bug', 'promoters', 'cyborgs', 'cat'];
const UI_STUBS = 'var buildPieceModal = function(){}; var aiPowers = {}; var buildModal = function(){};';

// ---------------------------------------------------------------- bots
function dbBot(spec) {
    const [, mode, idx] = spec.split(':');
    const file = path.join(__dirname, 'out', 'db-bots.json');
    if (!fs.existsSync(file)) throw new Error(`${file} missing: run node tools/ai/export-bots.js first`);
    const rec = (JSON.parse(fs.readFileSync(file, 'utf8'))[mode] || [])[+idx];
    if (!rec) throw new Error(`no stored bot ${spec}`);
    const cfg = Object.assign({}, rec);
    for (const k of ['_id', '__v', 'createdAt']) delete cfg[k];
    return { name: `db:${mode}:${idx}:${rec.name || rec.id}`, race: rec.race, cfg };
}

function resolveBot(spec) {
    if (typeof spec === 'string' && spec.startsWith('db:')) return dbBot(spec);
    const all = [...LEVELS, ...evolutionConfigs(), ...CHALLENGER_BOTS];
    const named = all.find(b => b.name === spec);
    if (named) return named;
    try { const b = JSON.parse(spec); b.name = b.name || spec; return b; } catch (e) { /* fallthrough */ }
    throw new Error(`unknown bot "${spec}" (names: ${all.map(b => b.name).join(' ')})`);
}

function messageFor(stateStr, color, bot) {
    const parts = [`"state":${stateStr}`, `"color":${JSON.stringify(color)}`];
    if (bot.cfg) {
        parts.push(`"AIPower":"customEvolution"`);
        const s = JSON.stringify(JSON.stringify(bot.cfg));
        parts.push(`"customEvolutionWhite":${s}`, `"customEvolutionBlack":${s}`);
    } else {
        parts.push(`"AIPower":${JSON.stringify(bot.AIPower)}`);
    }
    if (bot.AICharacter) parts.push(`"AICharacter":${JSON.stringify(bot.AICharacter)}`);
    if (bot.challengerOptions) parts.push(`"challengerOptions":${JSON.stringify(bot.challengerOptions)}`);
    return '{' + parts.join(',') + '}';
}

// ---------------------------------------------------------------- setups
// Mirrored random army from the whole pool: one royal on e1/e8, 15 random
// non-royal pieces on ranks 1-2 / 7-8, identical for both sides.
const ARMY_JS = `
function __royalFactories(names){
    const out = [];
    for (const n of names) {
        try {
            const board = []; for (let x = 0; x <= 7; x++) for (let y = 0; y <= 7; y++) board.push({light:false, x:x, y:y});
            const p = globalThis[n]('white', 3, 3); const other = kingFactory('black', 7, 0);
            const st = {pieces: [p, other], board: board, turn: 'black'};
            if (typeof p.afterThisPieceTaken === 'function') { p.afterThisPieceTaken(st); if (st.won) out.push(n); }
        } catch (e) { /* not usable as a royal */ }
    }
    return out;
}
function __usable(n){ try { const p = globalThis[n]('white', 2, 2); return p && p.moves && typeof p.icon === 'string'; } catch (e) { return false; } }
// The RPG's own extra win rules (src/rpg/rpg.js checkWinCondition): a side
// whose king is gone, or that has nothing but its king left, loses. (Food /
// starvation is a player-vs-enemy rule and is not simulated.)
function __rpgRules(state){
    if (state.won) return;
    const isKing = p => p.icon.includes('King') || p.icon.includes('king') || p.icon.includes('SimpleKing');
    const wk = state.pieces.find(p => isKing(p) && p.color === 'white');
    const bk = state.pieces.find(p => isKing(p) && p.color === 'black');
    if (!wk) { state.won = 'black'; return; }
    if (!bk) { state.won = 'white'; return; }
    if (!state.pieces.some(p => p.color === 'white' && p !== wk)) { state.won = 'black'; return; }
    if (!state.pieces.some(p => p.color === 'black' && p !== bk)) { state.won = 'white'; return; }
}
function __buildArmy(state, names, royals){
    state.board.length = 0; state.pieces.length = 0;
    for (let x = 0; x <= 7; x++) for (let y = 0; y <= 7; y++) state.board.push({light:false, x:x, y:y});
    const fill = names.filter(n => royals.indexOf(n) < 0 && __usable(n));
    const royal = royals[Math.floor(Math.random() * royals.length)];
    const layout = [];
    for (let x = 0; x <= 7; x++) layout.push({x: x, back: true}, {x: x, back: false});
    const chosen = layout.map(s => (s.back && s.x === 4) ? royal : fill[Math.floor(Math.random() * fill.length)]);
    for (let i = 0; i < layout.length; i++) {
        const s = layout[i], n = chosen[i];
        state.pieces.push(globalThis[n]('black', s.x, s.back ? 0 : 1));
        state.pieces.push(globalThis[n]('white', s.x, s.back ? 7 : 6));
    }
    state.turn = 'white';
    return chosen;
}`;

const RPG_RACES = ['classic', 'medieval', 'bug', 'promoters', 'cyborgs'];
const RPG_SIZES = { 'rpg-small': 'Small', 'rpg-medium': 'Medium', 'rpg-strong': 'Strong', 'rpg-boss': 'Boss' };

function buildSetups(kind, seed, n, A, B) {
    const rng = makeRng(seed);
    const out = [];
    if (RPG_SIZES[kind]) {
        const pick = () => RPG_RACES[Math.floor(rng() * RPG_RACES.length)];
        for (let i = 0; i < n; i++) {
            // both sides play the same race: the stored bot's own (the race it
            // was evolved for), else a random one; the pair swaps colours only
            const race = (B && B.race) || (A && A.race) || pick(), raceA = race, raceB = race;
            out.push({ kind: 'rpg', size: RPG_SIZES[kind], raceA, raceB, armySeed: Math.floor(rng() * 2 ** 31), label: `rpg${RPG_SIZES[kind]}:${raceA}-vs-${raceB}` });
        }
        return out;
    }
    if (kind === 'races' || kind === 'both') {
        for (const w of RACES) for (const b of RACES) out.push({ kind: 'race', white: w, black: b, label: `${w}-vs-${b}` });
    }
    if (kind === 'army' || kind === 'both') {
        const armies = n; // as many armies as pairs; the shuffle below mixes both kinds
        for (let i = 0; i < armies; i++) out.push({ kind: 'army', armySeed: Math.floor(rng() * 2 ** 31), label: `army#${i}` });
    }
    // deterministic shuffle so a partial run samples every kind
    for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
    if (kind === 'both') {
        // alternate race / army so any prefix has both kinds
        const races = out.filter(s => s.kind === 'race'), arms = out.filter(s => s.kind === 'army');
        const mixed = [];
        for (let i = 0; mixed.length < n && (i < races.length || i < arms.length); i++) {
            if (i < races.length) mixed.push(races[i]);
            if (i < arms.length && mixed.length < n) mixed.push(arms[i]);
        }
        return mixed.slice(0, n);
    }
    return out.slice(0, n);
}

// ---------------------------------------------------------------- one game (worker side)
function neutralMaterial(pieces) {
    // engine values, but royal-sized values (>= 100: kings, Shroom, Crystal...) do not count
    const m = { white: 0, black: 0 };
    for (const p of pieces) { const v = p.value; if (typeof v === 'number' && v === v && v < 100) m[p.color] += v; }
    return m;
}

async function playGame(task) {
    const { setup, white, black, seed, maxPlies, adj, verifyAdj } = task;
    const g = createContext({ worker: null, extra: ['/boardGeneration.js'], seed: seed });
    g.run(UI_STUBS); g.run(ENGINE_HELPERS); g.run(ARMY_JS);
    g.run(`var __state = {board: [], pieces: [], turn: 'white'};`);
    let army = null;
    if (setup.kind === 'rpg') {
        g.reseed(setup.armySeed);
        g.run(`__state.board.length = 0; rpgArmyChess${setup.size}(__state, ${JSON.stringify(setup.raceA)}, ${JSON.stringify(setup.raceB)}); __state.turn = 'white';`);
        army = g.run(`__state.pieces.map(p => p.color + ':' + p.factoryName)`);
        g.reseed(seed);
    } else if (setup.kind === 'race') {
        g.run(`raceChoiceChess(__state, ${JSON.stringify(setup.white)}, ${JSON.stringify(setup.black)}); __state.turn = 'white';`);
    } else {
        g.reseed(setup.armySeed);
        const names = factoryNames().map(f => f.name);
        g.run(`var __names = ${JSON.stringify(names)}; var __royals = __royalFactories(__names);`);
        army = g.run(`__buildArmy(__state, __names, __royals)`);
        g.reseed(seed);
    }
    const icons = [...new Set(g.run(`__state.pieces.map(p => p.icon.replace(/^(white|black)/, ''))`))];
    const ai = createContext({ seed: (seed ^ 0x5bd1e995) >>> 0 });
    // --separate: one worker per side (like the RPG, where only the enemy AI
    // runs in its worker); default: one shared worker, like hotseat AI vs AI
    const aiOf = task.separate ? { white: ai, black: createContext({ seed: (seed ^ 0x2545f491) >>> 0 }) } : { white: ai, black: ai };
    const bots = { white, black };
    const failures = [];
    const moves = [];
    let plies = 0, result = null, reason = null, leadRun = 0, leader = null, adjAt = null, playedOut = null;
    // races start with different material: adjudicate on the change since the start
    const m0 = neutralMaterial(g.run('__state.pieces.map(p => ({color: p.color, value: p.value}))'));
    const diff0 = m0.white - m0.black;
    const t0 = Date.now();
    const thinkMs = { white: 0, black: 0 };
    // a verified (adjudicated, then played out) game may run to twice the limit
    while (plies < (adjAt !== null ? maxPlies * 2 : maxPlies)) {
        const won = g.run('__state.won');
        if (won) {
            if (adjAt !== null) playedOut = won; else { result = won; reason = won === 'tie' ? 'tie' : 'won'; }
            break;
        }
        const color = g.run('__state.turn');
        // like hotseat triggerAITurn: shuffle the pieces before every AI move
        g.run('__state.pieces = __state.pieces.sort((a, b) => 0.5 - Math.random());');
        const stateStr = g.run(`JSONfn.stringify({board: __state.board, pieces: __state.pieces, turn: __state.turn, won: __state.won, specialOnMoveEffects: __state.specialOnMoveEffects})`);
        const tm = Date.now();
        const res = await aiOf[color].message(messageFor(stateStr, color, bots[color]));
        thinkMs[color] += Date.now() - tm;
        const other = color === 'white' ? 'black' : 'white';
        if (res.error || !res.posted.length) {
            const legal = g.run('__legalMoves(__state).length');
            if (!legal) { if (adjAt === null) { result = 'tie'; reason = 'no legal move'; } else playedOut = 'tie'; break; } // nothing to play: the game cannot continue
            failures.push({ bot: bots[color].name, color, kind: res.error ? 'crash' : 'no reply', msg: String(res.error && res.error.message || res.error || '').slice(0, 200), ply: plies });
            if (adjAt === null) { result = other; reason = 'failure'; }
            break;
        }
        const mv = aiOf[color].get('JSONfn').parse(res.posted[0]);
        if (task.record) {
            const d = g.run(`(function(){ const mine = __state.pieces.filter(p => p.color === __state.turn); const p = mine[${+mv.pieceCounter}];
                const t = __state.pieces.find(q => q.x === ${+mv.xClicked} && q.y === ${+mv.yClicked});
                return {piece: p ? p.icon : '?', from: p ? [p.x, p.y] : null, captured: t ? t.icon : null}; })()`);
            const ci = mv.challengerInfo;
            moves.push({ ply: plies, color, ...d, to: [mv.xClicked, mv.yClicked], score: ci ? ci.score : undefined, depth: ci ? ci.depthCompleted : undefined });
        }
        const ok = g.run(`__applyMove(__state, ${JSON.stringify({ pieceCounter: mv.pieceCounter, xClicked: mv.xClicked, yClicked: mv.yClicked })})`);
        if (!ok) {
            failures.push({ bot: bots[color].name, color, kind: 'illegal move', msg: JSON.stringify([mv.pieceCounter, mv.xClicked, mv.yClicked]), ply: plies });
            if (adjAt === null) { result = other; reason = 'failure'; }
            break;
        }
        plies++;
        if (setup.kind === 'rpg') g.run('__rpgRules(__state)');
        if (adj && adjAt === null && !g.run('__state.won')) {
            const m = neutralMaterial(g.run('__state.pieces.map(p => ({color: p.color, value: p.value}))'));
            const diff = (m.white - m.black) - diff0;
            const now = diff >= adj.margin ? 'white' : diff <= -adj.margin ? 'black' : null;
            if (now && now === leader) leadRun++; else { leader = now; leadRun = now ? 1 : 0; }
            if (leader && leadRun >= adj.plies && !result) {
                result = leader; reason = 'adjudicated';
                if (!verifyAdj) break;
                adjAt = plies; // keep playing to check the verdict
            }
        }
    }
    if (!result) { result = 'tie'; reason = 'move limit'; }
    const finalMaterial = neutralMaterial(g.run('__state.pieces.map(p => ({color: p.color, value: p.value}))'));
    if (adjAt !== null && playedOut === null) playedOut = failures.length ? 'failure' : 'tie';
    return { result, reason, plies, failures, icons, army, ms: Date.now() - t0, thinkMs, adjAt, playedOut, finalMaterial, moves: task.record ? moves : undefined };
}

serve(playGame);

// ---------------------------------------------------------------- statistics
function eloFromScore(s) { s = Math.min(Math.max(s, 1e-6), 1 - 1e-6); return -400 * Math.log10(1 / s - 1); }
function scoreFromElo(e) { return 1 / (1 + Math.pow(10, -e / 400)); }

// Pentanomial (pair-based) GSPRT, as used by fishtest: x_i = pair score / 2.
// No verdict before SPRT_MIN_PAIRS pairs.
const SPRT_MIN_PAIRS = 20;
function sprtStats(pairScores, elo0, elo1, alpha, beta) {
    const n = pairScores.length;
    const lower = Math.log(beta / (1 - alpha)), upper = Math.log((1 - beta) / alpha);
    if (n === 0) return { n, llr: 0, lower, upper };
    const xs = pairScores.map(s => s / 2);
    const mean = xs.reduce((a, b) => a + b, 0) / n;
    let v = xs.reduce((a, b) => a + (b - mean) * (b - mean), 0) / n;
    // variance floor: with few pairs (or all pairs equal) the sample variance is
    // ~0 and would make the LLR explode; 0.02 ~ a draw-heavy pair distribution
    if (v < 0.02) v = 0.02;
    const s0 = scoreFromElo(elo0), s1 = scoreFromElo(elo1);
    const llr = n * (s1 - s0) * (2 * mean - s0 - s1) / (2 * v);
    const se = Math.sqrt(v / n);
    return {
        n, mean, llr, lower, upper,
        elo: eloFromScore(mean), eloLow: eloFromScore(mean - 1.96 * se), eloHigh: eloFromScore(mean + 1.96 * se),
        verdict: n < SPRT_MIN_PAIRS ? 'undecided' : llr >= upper ? 'H1 accepted (A is stronger by >= ' + elo1 + ' Elo)' : llr <= lower ? 'H0 accepted (no gain of ' + elo1 + ' Elo)' : 'undecided',
    };
}

// ---------------------------------------------------------------- main
function arg(args, name, def) { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : def; }

async function runArena(opts) {
    const A = resolveBot(opts.a), B = resolveBot(opts.b);
    const setups = buildSetups(opts.setups, opts.seed, opts.pairs, A, B);
    const tasks = [];
    setups.forEach((setup, i) => {
        const seed = (opts.seed * 1000003 + i * 7919) >>> 0;
        const verifyAdj = opts.verifyAdj > 0 && i % opts.verifyAdj === 0;
        tasks.push({ key: `${i}:A-white`, pair: i, aWhite: true, setup, white: A, black: B, seed, maxPlies: opts.maxPlies, adj: opts.adj, verifyAdj, separate: opts.separate });
        tasks.push({ key: `${i}:A-black`, pair: i, aWhite: false, setup, white: B, black: A, seed, maxPlies: opts.maxPlies, adj: opts.adj, verifyAdj, separate: opts.separate });
    });
    const pairGames = new Map();
    const pairScores = [];
    const penta = [0, 0, 0, 0, 0];
    const t0 = Date.now();
    let stopped = null, stats = sprtStats([], opts.elo0, opts.elo1, opts.alpha, opts.beta);
    const games = [];
    const aScore = (t, r) => r.slow || r.harnessError ? null : r.result === 'tie' ? 0.5 : (r.result === (t.aWhite ? 'white' : 'black') ? 1 : 0);
    const onResult = (t, r) => {
        games.push({ task: t, r });
        const list = pairGames.get(t.pair) || []; list.push({ t, r }); pairGames.set(t.pair, list);
        if (list.length === 2) {
            const s = list.map(e => aScore(e.t, e.r));
            if (s.every(x => x !== null)) {
                const ps = s[0] + s[1];
                pairScores.push(ps); penta[Math.round(ps * 2)]++;
                stats = sprtStats(pairScores, opts.elo0, opts.elo1, opts.alpha, opts.beta);
                if (opts.verbose) process.stderr.write(`pairs ${stats.n}  penta ${penta.join('/')}  score ${(stats.mean * 100).toFixed(1)}%  Elo ${stats.elo.toFixed(0)} [${stats.eloLow.toFixed(0)}, ${stats.eloHigh.toFixed(0)}]  LLR ${stats.llr.toFixed(2)} (${stats.lower.toFixed(2)}, ${stats.upper.toFixed(2)})  ${((Date.now() - t0) / 1000).toFixed(0)}s\n`);
                if (opts.sprt && stats.verdict !== 'undecided' && !stopped) stopped = stats.verdict;
            }
        }
    };
    await runPool(__filename, tasks, {
        jobs: opts.jobs, capMs: opts.gameCapMs,
        onResult, shouldStop: () => !!stopped,
    });
    return { A, B, opts, stats, penta, games, stopped, seconds: (Date.now() - t0) / 1000 };
}

function summarize(run) {
    const { games } = run;
    const reasons = {};
    const failures = [];
    const perPiece = {};
    const perSetupKind = {};
    const adjCheck = { checked: 0, agree: 0, drawn: 0, reversed: 0 };
    for (const { task, r } of games) {
        if (r.adjAt !== null && r.adjAt !== undefined && r.playedOut) {
            adjCheck.checked++;
            if (r.playedOut === r.result) adjCheck.agree++; else if (r.playedOut === 'tie') adjCheck.drawn++; else adjCheck.reversed++;
        }
        const reason = r.slow ? 'game cap' : r.harnessError ? 'harness error' : r.reason;
        reasons[reason] = (reasons[reason] || 0) + 1;
        for (const f of (r.failures || [])) failures.push({ setup: task.setup.label, ...f });
        if (r.slow) failures.push({ setup: task.setup.label, bot: 'unknown (whole game)', kind: 'game cap exceeded' });
        const aWon = r.result === (task.aWhite ? 'white' : 'black') ? 1 : r.result === 'tie' ? 0.5 : 0;
        const kind = task.setup.kind === 'race' ? task.setup.label : task.setup.kind === 'rpg' ? task.setup.label : 'army';
        (perSetupKind[kind] = perSetupKind[kind] || { games: 0, aScore: 0 }).games++;
        perSetupKind[kind].aScore += aWon;
        for (const ic of (r.icons || [])) { const e = perPiece[ic] || (perPiece[ic] = { games: 0, aScore: 0, failures: 0 }); e.games++; e.aScore += aWon; e.failures += (r.failures || []).length; }
    }
    return { reasons, failures, perPiece, perSetupKind, adjCheck };
}

if (isMainThread && require.main === module) {
    const args = process.argv.slice(2);
    if (!args.includes('--a') || !args.includes('--b')) { console.log(fs.readFileSync(__filename, 'utf8').split('\n').slice(0, 24).join('\n')); process.exit(1); }
    const [elo0, elo1] = arg(args, '--sprt', '0,50').split(',').map(Number);
    const opts = {
        a: arg(args, '--a'), b: arg(args, '--b'),
        pairs: +arg(args, '--pairs', 200), setups: arg(args, '--setups', 'both'),
        sprt: !args.includes('--no-sprt'), elo0, elo1, alpha: +arg(args, '--alpha', 0.05), beta: +arg(args, '--beta', 0.05),
        jobs: +arg(args, '--jobs', Math.max(1, os.cpus().length - 2)), maxPlies: +arg(args, '--max-plies', 160),
        adj: args.includes('--no-adj') ? null : { margin: +arg(args, '--adj-margin', 10), plies: +arg(args, '--adj-plies', 10) },
        verifyAdj: +arg(args, '--verify-adj', 5), seed: +arg(args, '--seed', 1), separate: args.includes('--separate'), gameCapMs: +arg(args, '--game-cap', 1800) * 1000, verbose: true,
    };
    const out = arg(args, '--out', path.join(__dirname, 'out', `arena-${new Date().toISOString().replace(/[:.]/g, '-')}.json`));
    (async () => {
        const run = await runArena(opts);
        const s = summarize(run);
        const st = run.stats;
        console.log(`\n${run.A.name}  vs  ${run.B.name}   (${run.games.length} games, ${st.n} complete pairs, ${run.seconds.toFixed(0)}s)`);
        console.log(`pentanomial (A pair score 0 / 0.5 / 1 / 1.5 / 2): ${run.penta.join(' / ')}`);
        if (st.n) console.log(`A score ${(st.mean * 100).toFixed(1)}%  Elo ${st.elo.toFixed(0)}  95% CI [${st.eloLow.toFixed(0)}, ${st.eloHigh.toFixed(0)}]  LLR ${st.llr.toFixed(2)} (bounds ${st.lower.toFixed(2)}, ${st.upper.toFixed(2)})  -> ${st.verdict}`);
        console.log('game endings:', JSON.stringify(s.reasons), ` adjudicated share ${(100 * (s.reasons.adjudicated || 0) / run.games.length).toFixed(0)}%`);
        if (s.adjCheck.checked) console.log(`adjudication check (played out): ${s.adjCheck.agree}/${s.adjCheck.checked} same winner, ${s.adjCheck.drawn} drawn, ${s.adjCheck.reversed} reversed`);
        console.log('by setup:', Object.entries(s.perSetupKind).map(([k, e]) => `${k} ${(100 * e.aScore / e.games).toFixed(0)}%/${e.games}`).join('  '));
        if (s.failures.length) { console.log(`failures (${s.failures.length}):`); for (const f of s.failures.slice(0, 20)) console.log('  ', JSON.stringify(f)); }
        fs.mkdirSync(path.dirname(out), { recursive: true });
        fs.writeFileSync(out, JSON.stringify({ A: run.A, B: run.B, opts, stats: st, penta: run.penta, summary: s,
            games: run.games.map(({ task, r }) => ({ setup: task.setup, aWhite: task.aWhite, seed: task.seed, ...r })) }, null, 1));
        console.log('results ->', out);
    })();
}

module.exports = { playGame, runArena, summarize, sprtStats, buildSetups, resolveBot, messageFor, scoreFromElo, eloFromScore };
