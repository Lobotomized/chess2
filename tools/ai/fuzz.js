// Fuzz test over the whole piece pool.
//
//   node tools/ai/fuzz.js [--jobs N] [--cap seconds] [--json out.json]
//
// For every piece factory in pieces/*.js and both colours, the piece replaces a
// (seeded) non-royal piece in several real positions. Then:
//   * several existing bots are asked for a move (through src/webworker.js);
//     the move must exist in the engine's own legal set (lightBoardFE) and be
//     accepted by playerMove;
//   * a short seeded game is played from the position with the real game loop.
// Reports crashes, no-reply, illegal moves and timeouts, grouped by piece.
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { isMainThread } = require('worker_threads');
const { createContext } = require('./harness');
const { loadPositions, evolutionConfigs, LEVELS, CHALLENGER_BOTS, runCase } = require('./cases');
const { ENGINE_HELPERS } = require('./positions');
const { runPool, serve } = require('./pool');
const { liveState, factoryNames: liveFactoryNames } = require('./live-pieces');

const BASE_POSITIONS = ['classic-vs-classic/endgame', 'medieval-vs-medieval/middlegame', 'cyborgs-vs-cat/endgame', 'miniChess/start'];
const BOT_NAMES = ['L0', 'L3', 'L101', 'evo:principalVariationSearch:d2:rich', 'evo:minimaxQuiescence:d2:filters', 'C201:d2', 'C201:d3:t3s'];
const UI_STUBS = 'var buildPieceModal = function(){}; var aiPowers = {}; var buildModal = function(){};';
const MUTATE_JS = `
function __mutate(stateStr, factoryName, color, pick){
    const st = JSONfn.parse(stateStr);
    const cands = st.pieces.filter(p => p.color === color && !__isRoyal(st, p));
    if (!cands.length) return null;
    const victim = cands[Math.floor(pick * cands.length)];
    const np = globalThis[factoryName](color, victim.x, victim.y);
    st.pieces[st.pieces.indexOf(victim)] = np;
    return JSONfn.stringify(st);
}`;

function factoryNames() {
    const names = [];
    for (const f of ['classic', 'bugs', 'animals', 'cats', 'medieval', 'machines', 'rpg', 'misc']) {
        const src = fs.readFileSync(path.join(__dirname, '..', '..', 'pieces', f + '.js'), 'utf8');
        const m = src.match(/module\.exports\s*=\s*\{([\s\S]*?)\}/);
        if (!m) continue;
        for (const n of m[1].split(',').map(s => s.trim().split(':')[0].trim()).filter(Boolean)) names.push({ name: n, file: f });
    }
    return names;
}

function seedFor(key) { let h = 2166136261; for (const c of key) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }

function buildTasks() {
    const setup = createContext({ worker: null, extra: ['/boardGeneration.js'], seed: 99 });
    setup.run(UI_STUBS); setup.run(ENGINE_HELPERS); setup.run(MUTATE_JS);
    const positions = loadPositions().filter(p => BASE_POSITIONS.includes(p.id));
    const bots = [...LEVELS, ...evolutionConfigs(), ...CHALLENGER_BOTS].filter(b => BOT_NAMES.includes(b.name));
    const tasks = [], skipped = [];
    for (const { name, file } of liveFactoryNames()) {
        for (const color of ['white', 'black']) {
            for (const p of positions) {
                const key0 = `${name}:${color}@${p.id}`;
                let state;
                try {
                    state = setup.run(`__mutate(${JSON.stringify(liveState(p))}, ${JSON.stringify(name)}, ${JSON.stringify(color)}, ${(seedFor(key0) % 1000) / 1000})`);
                } catch (e) { tasks.push({ key: key0 + ' :: build', piece: name, file, kind: 'build-error', error: String(e.message || e) }); continue; }
                if (!state) { skipped.push(key0); continue; }
                const position = { id: key0, turn: p.turn, state };
                for (const bot of bots) tasks.push({ key: `${key0} :: ${bot.name}`, piece: name, file, kind: 'ai', position, bot });
                tasks.push({ key: `${key0} :: play`, piece: name, file, kind: 'play', position });
            }
        }
    }
    return { tasks, skipped };
}

// ---- worker side ----
serve(async (task) => {
    if (task.kind === 'build-error') return { error: task.error };
    const seed = seedFor(task.key);
    const ctx = createContext({ seed });
    ctx.run(UI_STUBS); ctx.run(ENGINE_HELPERS);
    const stateLit = JSON.stringify(task.position.state);
    if (task.kind === 'play') {
        try {
            const r = ctx.run(`(function(){ const st = JSONfn.parse(${stateLit}); st.turn = ${JSON.stringify(task.position.turn)};
                let plies = 0; for (; plies < 8 && !st.won; plies++) { if (!__advance(st, 1, 0.7)) { plies++; break; } }
                return {plies: plies, won: st.won || null}; })()`);
            return { ok: true, ...r };
        } catch (e) { return { error: 'game loop: ' + String(e.message || e).slice(0, 200) }; }
    }
    let legal;
    try { legal = ctx.run(`__legalMoves(Object.assign(JSONfn.parse(${stateLit}), {turn: ${JSON.stringify(task.position.turn)}}))`).map(m => m.join ? m : [m.pieceCounter, m.xClicked, m.yClicked].join(',')); }
    catch (e) { return { error: 'legal move listing: ' + String(e.message || e).slice(0, 200) }; }
    const r = await runCase(task.position, task.bot, seed, { ctx });
    if (r.error) return { error: r.error, legalCount: legal.length };
    if (r.noReply) return { error: 'no reply', legalCount: legal.length };
    const mv = r.move.join(',');
    if (!legal.includes(mv)) return { illegal: `move ${mv} not in engine legal set (${legal.length} moves)` };
    const accepted = ctx.run(`(function(){ const st = JSONfn.parse(${stateLit}); st.turn = ${JSON.stringify(task.position.turn)};
        return __applyMove(st, {pieceCounter:${r.move[0]}, xClicked:${r.move[1]}, yClicked:${r.move[2]}}); })()`);
    if (!accepted) return { illegal: `move ${mv} rejected by playerMove` };
    return { ok: true, ms: Math.round(r.ms) };
});

if (isMainThread && require.main === module) {
    const args = process.argv.slice(2);
    const jobs = args.includes('--jobs') ? +args[args.indexOf('--jobs') + 1] : Math.max(1, os.cpus().length - 2);
    const capMs = (args.includes('--cap') ? +args[args.indexOf('--cap') + 1] : 30) * 1000;
    const outFile = args.includes('--json') ? args[args.indexOf('--json') + 1] : path.join(__dirname, 'data', 'fuzz-report.json');
    (async () => {
        const t0 = Date.now();
        const { tasks, skipped } = buildTasks();
        console.error(`${tasks.length} fuzz tasks over ${new Set(tasks.map(t => t.piece)).size} pieces`);
        const results = await runPool(__filename, tasks, { jobs, capMs,
            onProgress: (d, n) => { if (d % 200 === 0 || d === n) process.stderr.write(`  ${d}/${n} (${((Date.now() - t0) / 1000).toFixed(0)}s)\n`); } });
        const byPiece = {};
        const problems = [];
        for (const t of tasks) {
            const r = results.get(t.key);
            const e = byPiece[t.piece] || (byPiece[t.piece] = { file: t.file, ok: 0, error: 0, illegal: 0, slow: 0 });
            if (r.ok) e.ok++;
            else { if (r.slow) e.slow++; else if (r.illegal) e.illegal++; else e.error++; problems.push({ key: t.key, ...r }); }
        }
        fs.writeFileSync(outFile, JSON.stringify({ byPiece, problems, skipped }, null, 1));
        const rows = Object.entries(byPiece).filter(([, e]) => e.error || e.illegal || e.slow);
        console.log(`\n${tasks.length} tasks, ${problems.length} problems, ${skipped.length} placements skipped (no non-royal piece to replace) in ${((Date.now() - t0) / 1000).toFixed(0)}s`);
        console.log('piece'.padEnd(26), 'file'.padEnd(9), 'ok  error illegal slow');
        for (const [n, e] of rows) console.log(n.padEnd(26), e.file.padEnd(9), String(e.ok).padStart(3), String(e.error).padStart(5), String(e.illegal).padStart(7), String(e.slow).padStart(4));
        const kinds = {};
        for (const p of problems) { const k = (p.error || p.illegal || (p.slow ? 'timeout' : p.harnessError) || '?').replace(/\d+/g, 'N').slice(0, 90); kinds[k] = (kinds[k] || 0) + 1; }
        console.log('\nproblem kinds:'); for (const [k, n] of Object.entries(kinds).sort((a, b) => b[1] - a[1])) console.log(String(n).padStart(5), k);
        console.log('report ->', outFile);
        // Known problems of the current engine/bots live in data/fuzz-baseline.json;
        // only NEW problems fail the run (timeouts are machine-dependent and never fail it).
        const baseFile = path.join(__dirname, 'data', 'fuzz-baseline.json');
        if (args.includes('--record-baseline')) { fs.writeFileSync(baseFile, JSON.stringify(problems.filter(p => !p.slow).map(p => p.key).sort(), null, 1)); console.log('baseline ->', baseFile); }
        else if (fs.existsSync(baseFile)) {
            const known = new Set(JSON.parse(fs.readFileSync(baseFile, 'utf8')));
            const fresh = problems.filter(p => !p.slow && !known.has(p.key));
            for (const p of fresh.slice(0, 30)) console.log('NEW PROBLEM', p.key, p.error || p.illegal || p.harnessError);
            console.log(`${fresh.length} new problems vs baseline`);
            process.exitCode = fresh.length ? 1 : 0;
        }
    })();
}
module.exports = { buildTasks, factoryNames };
