// Mate certification by play (mates module). Tool only.
//
//   node tools/ai/mate-cert.js [--starts 8] [--ms 300] [--plies 120] [--jobs N] [--only name,name] [--json out.json]
//
// For every non-royal piece X of the pool that can move: a king + X against a
// lone king on the real 8x8 board, from seeded random legal starts (the lone
// king not attacked, kings not touching). The challenger plays the strong side
// and also defends the lone king (same time per move). Each start is played
// twice: with the lone-royal squeeze (endgame.js, option mateSqueeze) and
// without. Reports how often the strong side mates within --plies.
// A piece is listed as "certified by play" when the squeeze mates from every
// start. This is a sample, not a tablebase proof (a retrograde tablebase per
// piece is the stronger certificate; see the report notes).
'use strict';
const fs = require('fs');
const os = require('os');
const { isMainThread } = require('worker_threads');
const { createContext } = require('./harness');
const { ENGINE_HELPERS } = require('./positions');
const { factoryNames } = require('./live-pieces');
const { runPool, serve } = require('./pool');

const UI_STUBS = 'var buildPieceModal = function(){}; var aiPowers = {}; var buildModal = function(){};';
const GAME_JS = `
function __board(){ const b = []; for (let x = 0; x <= 7; x++) for (let y = 0; y <= 7; y++) b.push({light: false, x: x, y: y}); return b; }
function __start(name){
    for (let tries = 0; tries < 200; tries++) {
        const r = () => Math.floor(Math.random() * 8);
        const wk = [r(), r()], bk = [r(), r()], xp = [r(), r()];
        const k = (a) => a[0] + ',' + a[1];
        if (new Set([k(wk), k(bk), k(xp)]).size < 3) continue;
        if (Math.max(Math.abs(wk[0] - bk[0]), Math.abs(wk[1] - bk[1])) <= 1) continue;
        let x; try { x = globalThis[name]('white', xp[0], xp[1]); } catch (e) { return null; }
        if (!x || !x.moves) return null;
        x.moved = true;
        const pieces = [kingFactory('white', wk[0], wk[1]), x, kingFactory('black', bk[0], bk[1])];
        pieces[0].moved = true; pieces[2].moved = true;
        const st = {pieces, board: __board(), turn: 'white'};
        if (areYouCheckedWithoutTempMoves(st, 'white', {x: bk[0], y: bk[1], color: 'black'})) continue;
        return st;
    }
    return null;
}
function __play(name, squeeze, ms, maxPlies){
    const st = __start(name);
    if (!st) return {skip: true};
    for (let ply = 0; ply < maxPlies; ply++) {
        if (st.won) break;
        const m = challengerSafeMove(st, st.turn, {depth: 64, timeLimitMs: ms, search: {mateSqueeze: squeeze, repetition: true}});
        if (!m) break;
        if (!__applyMove(st, m)) return {error: 'move rejected'};
    }
    return {won: st.won || null};
}`;

let CTX = null;
function ctx() {
    if (!CTX) { CTX = createContext({ seed: 1, worker: null }); CTX.run(UI_STUBS); CTX.run(ENGINE_HELPERS); CTX.run(GAME_JS); }
    return CTX;
}
function task(t) {
    const c = ctx();
    c.reseed(t.seed);
    c.run('challengerV1History.cheap.clear(); challengerV1History.size = 0; challengerV1History.rootCount = -1;');
    return c.run(`__play(${JSON.stringify(t.name)}, ${t.squeeze}, ${t.ms}, ${t.plies})`);
}
serve(task);

async function main(opts) {
    // candidate pieces: non-royal, can move, not a pawn-like piece (value >= 2)
    const probe = ctx();
    const names = [...new Set(factoryNames().map(f => f.name))].filter(n => probe.run(`(function(){ try { const p = globalThis[${JSON.stringify(n)}]('white', 3, 3); return !!(p && p.moves && p.moves.length && typeof p.value === 'number' && p.value >= 2 && p.value < 100); } catch (e) { return false; } })()`));
    const list = opts.only ? names.filter(n => opts.only.includes(n)) : names;
    const tasks = [];
    for (const name of list) for (let s = 0; s < opts.starts; s++) for (const squeeze of [true, false]) {
        tasks.push({ key: `${name}#${s}#${squeeze}`, name, seed: 100 + s, squeeze, ms: opts.ms, plies: opts.plies });
    }
    console.log(`${list.length} pieces x ${opts.starts} starts x 2 = ${tasks.length} games`);
    const res = await runPool(__filename, tasks, { jobs: opts.jobs, capMs: 1200000 });
    const rows = [];
    for (const name of list) {
        const row = { name, squeeze: [0, 0], plain: [0, 0], errors: 0 };
        for (let s = 0; s < opts.starts; s++) for (const squeeze of [true, false]) {
            const r = res.get(`${name}#${s}#${squeeze}`);
            if (!r || r.skip) continue;
            if (r.error || r.harnessError || r.slow) { row.errors++; continue; }
            const k = squeeze ? 'squeeze' : 'plain';
            row[k][1]++; if (r.won === 'white') row[k][0]++;
        }
        rows.push(row);
    }
    rows.sort((a, b) => (b.squeeze[0] / Math.max(1, b.squeeze[1])) - (a.squeeze[0] / Math.max(1, a.squeeze[1])));
    const f = (a) => `${a[0]}/${a[1]}`;
    console.log('piece'.padEnd(28) + 'with squeeze  without  errors');
    for (const r of rows) console.log(r.name.padEnd(28) + f(r.squeeze).padEnd(14) + f(r.plain).padEnd(9) + (r.errors || ''));
    const certified = rows.filter(r => r.squeeze[1] && r.squeeze[0] === r.squeeze[1]).map(r => r.name);
    const tot = (k) => rows.reduce((a, r) => [a[0] + r[k][0], a[1] + r[k][1]], [0, 0]);
    console.log(`total mates: with squeeze ${f(tot('squeeze'))}, without ${f(tot('plain'))}`);
    console.log(`certified by play (mated from every start with the squeeze): ${certified.join(', ') || 'none'}`);
    if (opts.json) fs.writeFileSync(opts.json, JSON.stringify({ opts, rows, certified }, null, 1));
}

if (isMainThread && require.main === module) {
    const args = process.argv.slice(2);
    const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
    main({ starts: +opt('--starts', 8), ms: +opt('--ms', 300), plies: +opt('--plies', 120), jobs: +opt('--jobs', Math.max(1, os.cpus().length - 2)),
        only: opt('--only') ? opt('--only').split(',') : null, json: opt('--json') });
}
