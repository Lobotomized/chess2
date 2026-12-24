// Puzzle suite (Phase 6). Tool only.
//
//   node tools/ai/puzzles.js build [--depth 3] [--gap 3] [--per 6] [--jobs N] [--out tools/ai/data/puzzles.json]
//   node tools/ai/puzzles.js check --bot <bot> [--jobs N] [--file tools/ai/data/puzzles.json] [--json out.json]
//
// build: from every stored position (all races, all phases) derive several
//   positions by seeded play (positions.js __advance: random + greedy moves),
//   score every legal move with the oracle (tools/ai/oracle.js: the
//   challenger's exact search at a fixed depth). A position is a puzzle when
//   one move is clearly best: it wins the game (kind "win") or beats every
//   other move by >= gap evaluation units (kind "tactic"; with defaultCharacter
//   a pawn is 1.5). Accepted answers: every move scoring within 0.5 of the
//   best (wins: every winning move). A position is stored as {source id,
//   seed, plies} plus a fingerprint, so it is rebuilt with the current pieces;
//   a puzzle whose rebuilt position no longer matches is skipped.
// check: asks a bot (any level, evolution config or challenger, see arena.js
//   for the syntax) for a move in every puzzle, through src/webworker.js.
//   Reports the solve rate overall, per kind and per race.
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { isMainThread } = require('worker_threads');
const { createContext } = require('./harness');
const { loadPositions, evolutionConfigs, LEVELS, CHALLENGER_BOTS } = require('./cases');
const { derivedContext, messageForState } = require('./oracle');
const { runPool, serve } = require('./pool');

const DEFAULT_FILE = path.join(__dirname, 'data', 'puzzles.json');

function resolveBot(spec) {
    const all = [...LEVELS, ...evolutionConfigs(), ...CHALLENGER_BOTS];
    const named = all.find(b => b.name === spec);
    if (named) return named;
    const b = JSON.parse(spec); b.name = b.name || spec; return b;
}
function botParts(bot) {
    const parts = [];
    if (bot.cfg) {
        const s = JSON.stringify(JSON.stringify(bot.cfg));
        parts.push(`"AIPower":"customEvolution"`, `"customEvolutionWhite":${s}`, `"customEvolutionBlack":${s}`);
    } else parts.push(`"AIPower":${JSON.stringify(bot.AIPower)}`);
    if (bot.AICharacter) parts.push(`"AICharacter":${JSON.stringify(bot.AICharacter)}`);
    if (bot.challengerOptions) parts.push(`"challengerOptions":${JSON.stringify(bot.challengerOptions)}`);
    return parts;
}

// ---------------------------------------------------------------- worker side
let POS = null;
async function task(t) {
    if (!POS) POS = new Map(loadPositions().map(p => [p.id, p]));
    const position = POS.get(t.source);
    if (t.mode === 'build') {
        const ctx = derivedContext(position, t.seed, t.plies);
        if (!ctx.run('__state')) return { skip: true };
        const scores = ctx.run(`__oracle(__state, __state.turn, ${t.depth})`);
        const fp = ctx.run('__fingerprint(__state)');
        return { scores, fp, turn: ctx.run('__state.turn') };
    }
    // check
    const ctx = derivedContext(position, t.seed, t.plies);
    if (!ctx.run('__state') || ctx.run('__fingerprint(__state)') !== t.fp) return { drift: true };
    const { msg, color } = messageForState(ctx, botParts(t.bot));
    const key = ctx.run(`(function(){ const s = __state; return function(m){ return __moveKey(s, ${JSON.stringify(color)}, m); }; })()`);
    const w = createContext({ seed: 1 });
    const t0 = Date.now();
    const res = await w.message(msg);
    const ms = Date.now() - t0;
    if (res.error || !res.posted.length) return { failed: res.error ? String(res.error.message || res.error) : 'no reply', ms };
    const mv = w.get('JSONfn').parse(res.posted[0]);
    return { key: key({ pieceCounter: mv.pieceCounter, xClicked: mv.xClicked, yClicked: mv.yClicked }), ms };
}
serve(task);

// ---------------------------------------------------------------- main
async function build(opts) {
    const positions = loadPositions();
    const tasks = [];
    let s = 1000;
    for (const p of positions.slice(0, opts.limit || Infinity)) for (let k = 0; k < opts.per; k++) {
        const plies = k === 0 ? 0 : 2 + (k * 3) % 11;
        tasks.push({ key: `${p.id}#${s}`, mode: 'build', source: p.id, seed: s++, plies, depth: opts.depth });
    }
    const puzzles = [];
    const stat = { skip: 0, error: 0, oneMove: 0, scored: 0, firstError: null };
    let done = 0;
    await runPool(__filename, tasks, {
        jobs: opts.jobs, capMs: 600000,
        onResult(t, r) {
            done++;
            if (done % 50 === 0) console.log(`  ${done}/${tasks.length}  puzzles so far: ${puzzles.length}`);
            if (!r || r.skip) { stat.skip++; return; }
            if (r.slow || r.harnessError) { stat.error++; if (!stat.firstError) stat.firstError = r.harnessError || 'slow'; return; }
            if (!r.scores || r.scores.length < 2) { stat.oneMove++; return; }
            stat.scored++;
            const [best, second] = r.scores;
            const WIN = 1e9 - 1e6;
            let kind = null;
            if (best.score > WIN && !(second.score > WIN)) kind = 'win';
            else if (!(best.score > WIN) && !(best.score < -WIN) && best.score - second.score >= opts.gap) kind = 'tactic';
            if (!kind) return;
            const accept = kind === 'win' ? r.scores.filter(e => e.score > WIN).map(e => e.key) : r.scores.filter(e => e.score >= best.score - 0.5).map(e => e.key);
            puzzles.push({ id: t.key, source: t.source, seed: t.seed, plies: t.plies, turn: r.turn, fp: r.fp, kind, gap: kind === 'win' ? null : +(best.score - second.score).toFixed(3), best: best.key, accept, moves: r.scores.length });
        },
    });
    puzzles.sort((a, b) => a.id < b.id ? -1 : 1);
    fs.writeFileSync(opts.out, JSON.stringify({ depth: opts.depth, gap: opts.gap, created: new Date().toISOString(), puzzles }, null, 1));
    const kinds = puzzles.reduce((m, p) => (m[p.kind] = (m[p.kind] || 0) + 1, m), {});
    console.log(`${puzzles.length} puzzles from ${tasks.length} positions ${JSON.stringify(kinds)} -> ${opts.out}`);
    console.log(`positions: scored ${stat.scored}, game over / skipped ${stat.skip}, one legal move ${stat.oneMove}, errors ${stat.error}${stat.firstError ? ' (first: ' + String(stat.firstError).slice(0, 300) + ')' : ''}`);
}

async function check(opts) {
    const file = JSON.parse(fs.readFileSync(opts.file, 'utf8'));
    const bot = resolveBot(opts.bot);
    const tasks = file.puzzles.map(p => ({ key: p.id, mode: 'check', source: p.source, seed: p.seed, plies: p.plies, fp: p.fp, bot }));
    const res = await runPool(__filename, tasks, { jobs: opts.jobs, capMs: 600000 });
    const agg = { all: [0, 0] }; const fails = []; let drift = 0, failed = 0, ms = 0;
    const add = (k, ok) => { agg[k] = agg[k] || [0, 0]; agg[k][1]++; if (ok) agg[k][0]++; };
    for (const p of file.puzzles) {
        const r = res.get(p.id);
        if (!r || r.drift) { drift++; continue; }
        if (r.failed || r.slow || r.harnessError) { failed++; add('all', false); continue; }
        ms += r.ms || 0;
        const ok = p.accept.includes(r.key);
        const race = p.source.split('/')[0];
        add('all', ok); add('kind:' + p.kind, ok); add('race:' + race, ok);
        if (!ok) fails.push({ id: p.id, kind: p.kind, played: r.key, best: p.best });
    }
    const pct = (a) => `${a[0]}/${a[1]} (${(100 * a[0] / Math.max(1, a[1])).toFixed(1)}%)`;
    console.log(`${bot.name}: solved ${pct(agg.all)}   drifted (skipped): ${drift}   failed to answer: ${failed}   avg ${(ms / Math.max(1, agg.all[1])).toFixed(0)} ms/puzzle`);
    for (const k of Object.keys(agg).filter(k => k !== 'all').sort()) console.log(`  ${k.padEnd(40)} ${pct(agg[k])}`);
    if (opts.json) fs.writeFileSync(opts.json, JSON.stringify({ bot: bot.name, agg, drift, failed, fails }, null, 1));
    return agg;
}

if (isMainThread && require.main === module) {
    const args = process.argv.slice(2);
    const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
    const jobs = +opt('--jobs', Math.max(1, os.cpus().length - 2));
    (async () => {
        if (args[0] === 'build') await build({ depth: +opt('--depth', 3), gap: +opt('--gap', 3), per: +opt('--per', 6), limit: +opt('--limit', 0), jobs, out: opt('--out', DEFAULT_FILE) });
        else if (args[0] === 'check') await check({ bot: opt('--bot'), jobs, file: opt('--file', DEFAULT_FILE), json: opt('--json') });
        else console.log(fs.readFileSync(__filename, 'utf8').split('\n').slice(0, 20).join('\n'));
    })();
}
module.exports = { build, check };
