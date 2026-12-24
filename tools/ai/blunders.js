// Blunder finder (Phase 6). Tool only.
//
//   node tools/ai/blunders.js --bot <bot> [--depth 3] [--threshold 3] [--per 3] [--jobs N] [--json out.json]
//
// Asks a bot (any level / evolution config / challenger, arena.js syntax) for a
// move in many positions: every stored position plus positions derived from
// them by seeded play (the same derivation as the puzzle suite). The oracle
// (tools/ai/oracle.js, the challenger's exact fixed-depth search) scores every
// legal move. The bot's move is a blunder when it scores >= threshold below the
// best move (defaultCharacter: a pawn is 1.5), or misses a forced win, or walks
// into a forced loss that another move avoids. Reports the blunder rate and
// the worst cases (position, move played, best move), per race and per kind.
// The oracle has its own horizon: treat a reported blunder as a lead to check,
// not proof; with a deeper --depth the list gets more reliable.
'use strict';
const fs = require('fs');
const os = require('os');
const { isMainThread } = require('worker_threads');
const { createContext } = require('./harness');
const { loadPositions, evolutionConfigs, LEVELS, CHALLENGER_BOTS } = require('./cases');
const { derivedContext, messageForState } = require('./oracle');
const { runPool, serve } = require('./pool');

const WIN = 1e9 - 1e6;
let POS = null;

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

async function task(t) {
    if (!POS) POS = new Map(loadPositions().map(p => [p.id, p]));
    const ctx = derivedContext(POS.get(t.source), t.seed, t.plies);
    if (!ctx.run('__state')) return { skip: true };
    const { msg, color } = messageForState(ctx, botParts(t.bot));
    const w = createContext({ seed: t.seed });
    const t0 = Date.now();
    const res = await w.message(msg);
    const ms = Date.now() - t0;
    if (res.error || !res.posted.length) return { failed: res.error ? String(res.error.message || res.error) : 'no reply', ms };
    const mv = w.get('JSONfn').parse(res.posted[0]);
    const played = ctx.run(`__moveKey(__state, ${JSON.stringify(color)}, ${JSON.stringify({ pieceCounter: mv.pieceCounter, xClicked: mv.xClicked, yClicked: mv.yClicked })})`);
    const scores = ctx.run(`__oracle(__state, ${JSON.stringify(color)}, ${t.depth})`);
    const pieceAt = ctx.run(`(function(){ const [f] = ${JSON.stringify(played)}.split('>'); const [x, y] = f.split(',').map(Number); const p = __state.pieces.find(q => q.x === x && q.y === y); return p ? p.icon : '?'; })()`);
    return { played, pieceAt, scores, ms };
}
serve(task);

async function main(opts) {
    const bot = resolveBot(opts.bot);
    const tasks = [];
    let s = 5000;
    for (const p of loadPositions().slice(0, opts.limit || Infinity)) for (let k = 0; k < opts.per; k++) {
        tasks.push({ key: `${p.id}#${s}`, source: p.id, seed: s++, plies: k === 0 ? 0 : 3 + k * 4, depth: opts.depth, bot });
    }
    const res = await runPool(__filename, tasks, { jobs: opts.jobs, capMs: 900000 });
    const rows = []; let n = 0, failed = 0, unmatched = 0;
    const agg = {};
    const add = (k, b) => { agg[k] = agg[k] || [0, 0]; agg[k][1]++; if (b) agg[k][0]++; };
    for (const t of tasks) {
        const r = res.get(t.key);
        if (!r || r.skip) continue;
        if (r.failed || r.slow || r.harnessError) { failed++; continue; }
        n++;
        const best = r.scores[0];
        const mine = r.scores.find(e => e.key === r.played);
        if (!mine) { unmatched++; continue; } // move key not in the oracle's list (e.g. two moves share a key): not judged
        let kind = null, loss = best.score - mine.score;
        if (best.score > WIN && !(mine.score > WIN)) kind = 'missed win';
        else if (mine.score < -WIN && !(best.score < -WIN)) kind = 'walked into a loss';
        else if (!(best.score > WIN) && loss >= opts.threshold) kind = 'material/positional';
        const race = t.source.split('/')[0];
        add('all', !!kind); add('race:' + race, !!kind);
        if (kind) { add('kind:' + kind, true); rows.push({ id: t.key, kind, piece: r.pieceAt, played: r.played, best: best.key, loss: kind === 'material/positional' ? +loss.toFixed(2) : null }); }
    }
    rows.sort((a, b) => (b.loss === null ? 1e9 : b.loss) - (a.loss === null ? 1e9 : a.loss));
    const pct = (a) => `${a[0]}/${a[1]} (${(100 * a[0] / Math.max(1, a[1])).toFixed(1)}%)`;
    console.log(`${bot.name}: blunders ${pct(agg.all || [0, 0])} of ${n} positions (oracle depth ${opts.depth}, threshold ${opts.threshold}); failed to answer: ${failed}; moves not matched to the oracle (not judged): ${unmatched}`);
    for (const k of Object.keys(agg).filter(k => k !== 'all').sort()) console.log(`  ${k.padEnd(36)} ${k.startsWith('kind:') ? agg[k][0] : pct(agg[k])}`);
    const byPiece = {};
    for (const r of rows) if (r.piece) byPiece[r.piece] = (byPiece[r.piece] || 0) + 1;
    console.log('  moving piece in blunders:', Object.entries(byPiece).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => `${k} ${v}`).join(', '));
    console.log('worst cases:');
    for (const r of rows.slice(0, 15)) console.log(`  ${r.id.padEnd(44)} ${r.kind.padEnd(20)} played ${r.played} (${r.piece || ''})  best ${r.best}  ${r.loss !== null ? 'loss ' + r.loss : ''}`);
    if (opts.json) fs.writeFileSync(opts.json, JSON.stringify({ bot: bot.name, depth: opts.depth, threshold: opts.threshold, agg, blunders: rows }, null, 1));
}

if (isMainThread && require.main === module) {
    const args = process.argv.slice(2);
    const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
    if (!opt('--bot')) { console.log(fs.readFileSync(__filename, 'utf8').split('\n').slice(0, 15).join('\n')); process.exit(1); }
    main({ bot: opt('--bot'), depth: +opt('--depth', 3), threshold: +opt('--threshold', 3), per: +opt('--per', 3), limit: +opt('--limit', 0), jobs: +opt('--jobs', Math.max(1, os.cpus().length - 2)), json: opt('--json') });
}
module.exports = { main };
