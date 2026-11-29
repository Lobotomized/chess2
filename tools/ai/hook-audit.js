// Hook audit (Phase 6). Tool only: it changes no bot and no piece.
//
//   node tools/ai/hook-audit.js [--md out.md] [--json out.json]
//
// For every piece factory in pieces/*.js, finds the things a search engine can
// get wrong about that piece's hooks, by running the real hooks:
//   * which hooks it has, and whether afterEnemyPlayerMove exists (the search
//     only runs it when a side has no legal move);
//   * crashes while generating / simulating its moves (both colours);
//   * global variables leaked by its hooks (assignments without let/const);
//   * properties its hooks add to pieces that the challenger's position copy
//     (challengerClonePieces) does not keep, so the search forgets them;
//   * board changes (squares added/removed), Math.random use, setTimeout use;
//   * royal pieces (losing them ends the game, detected through
//     afterThisPieceTaken) versus the challenger's "value >= 100 is royal"
//     rule: any mismatch is listed.
'use strict';
const fs = require('fs');
const path = require('path');
const { createContext } = require('./harness');
const { factoryNames } = require('./live-pieces');

const UI_STUBS = 'var buildPieceModal = function(){}; var aiPowers = {}; var buildModal = function(){};';
const HOOKS = ['conditionalMoves', 'afterPieceMove', 'afterThisPieceTaken', 'friendlyPieceInteraction', 'afterEnemyPieceTaken', 'afterPlayerMove', 'afterEnemyPlayerMove'];
const CLONE_FIELDS = ['icon', 'name', 'id', 'initialX', 'initialY', 'customDef', 'moves', 'specialMoves', 'weakMoves', 'x', 'y', 'color', 'value', 'posValue',
    'moved', 'enPassantMove', 'direction', ...HOOKS];

const AUDIT_JS = `
function __board(){ const b = []; for (let x = 0; x <= 7; x++) for (let y = 0; y <= 7; y++) b.push({light: false, x: x, y: y}); return b; }
function __audit(name, color, cloneFields){
    const out = {name, color, errors: [], leakedGlobals: [], droppedProps: [], boardChanged: false, rng: 0, timeouts: 0, moves: 0, royal: null, value: null, hooks: []};
    const enemy = color === 'white' ? 'black' : 'white';
    let piece;
    try { piece = globalThis[name](color, 3, 4); } catch (e) { out.errors.push('factory: ' + (e && e.message || e)); return out; }
    if (!piece || typeof piece !== 'object' || !piece.moves) { out.errors.push('factory returned no piece'); return out; }
    out.value = piece.value;
    out.hooks = ${JSON.stringify(HOOKS)}.filter(h => piece[h]);
    // royal: does taking it end the game?
    try {
        const p2 = globalThis[name](color, 3, 3); const other = kingFactory(enemy, 7, 0);
        const st = {pieces: [p2, other], board: __board(), turn: enemy};
        if (typeof p2.afterThisPieceTaken === 'function') { p2.afterThisPieceTaken(st); out.royal = !!st.won; } else out.royal = false;
    } catch (e) { out.royal = 'error: ' + (e && e.message || e); }
    // a small position with targets to capture
    const pieces = [kingFactory('white', 7, 7), kingFactory('black', 0, 0), piece,
        pawnFactory(enemy, 2, 3), knightFactory(enemy, 4, 3), rookFactory(enemy, 3, 1), pawnFactory(color, 5, 5), bishopFactory(color, 2, 6)];
    const board = __board();
    const boardBefore = JSON.stringify(board.map(s => [s.x, s.y]));
    const globalsBefore = new Set(Object.keys(globalThis));
    const rngBefore = __rngCalls();
    let timeouts = 0; const realST = globalThis.setTimeout; globalThis.setTimeout = function(){ timeouts++; };
    try {
        const kids = challengerGenerateMoves({pieces, board, turn: color}, color, [], false, CHALLENGER_DEFAULT_FLAGS);
        out.moves = kids.filter(k => k.pieceCounter === pieces.filter(p => p.color === color).indexOf(piece)).length;
        const dropped = new Set();
        for (const k of kids) for (const p of k.pieces) for (const key of Object.keys(p)) {
            if (!cloneFields.includes(key) && typeof p[key] !== 'function') dropped.add(key);
        }
        out.droppedProps = [...dropped];
        // the enemy replies (its hooks may react to our piece)
        for (const k of kids.slice(0, 6)) challengerGenerateMoves({pieces: k.pieces, board, turn: enemy}, enemy, [], true, CHALLENGER_DEFAULT_FLAGS);
    } catch (e) { out.errors.push('moves: ' + (e && e.message || e)); }
    globalThis.setTimeout = realST;
    out.timeouts = timeouts;
    out.rng = __rngCalls() - rngBefore;
    out.leakedGlobals = Object.keys(globalThis).filter(k => !globalsBefore.has(k));
    out.boardChanged = JSON.stringify(board.map(s => [s.x, s.y])) !== boardBefore;
    return out;
}`;

function main() {
    const args = process.argv.slice(2);
    const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
    // a fresh sandbox per factory, so leaked globals are attributed correctly;
    // leaks of the setup pieces themselves (baseline: a plain rook) are subtracted
    const fresh = () => { const c = createContext({ seed: 7, worker: null }); c.run(UI_STUBS); c.ctx.__rngCalls = () => c.rng.calls; c.run(AUDIT_JS); return c; };
    const baseRows = ['white', 'black'].map(color => fresh().run(`__audit('rookFactory', ${JSON.stringify(color)}, ${JSON.stringify(CLONE_FIELDS)})`));
    const baseLeaks = new Set(baseRows.flatMap(r => r.leakedGlobals));
    const rows = [];
    const seen = new Set();
    for (const { name, file } of factoryNames()) {
        if (seen.has(name)) continue; seen.add(name);
        for (const color of ['white', 'black']) {
            const ctx = fresh();
            if (ctx.run(`typeof ${name}`) !== 'function') break;
            const r = ctx.run(`__audit(${JSON.stringify(name)}, ${JSON.stringify(color)}, ${JSON.stringify(CLONE_FIELDS)})`);
            r.leakedGlobals = r.leakedGlobals.filter(g => !baseLeaks.has(g) || name === 'pawnFactory');
            r.file = file;
            rows.push(r);
        }
    }
    // merge colours
    const by = new Map();
    for (const r of rows) {
        const k = r.name;
        const m = by.get(k) || { name: r.name, file: r.file, value: r.value, royal: r.royal, hooks: r.hooks, moves: {}, errors: [], leakedGlobals: new Set(), droppedProps: new Set(), boardChanged: false, rng: 0, timeouts: 0 };
        m.moves[r.color] = r.moves;
        for (const e of r.errors) m.errors.push(r.color + ': ' + e);
        r.leakedGlobals.forEach(g => m.leakedGlobals.add(g));
        r.droppedProps.forEach(g => m.droppedProps.add(g));
        m.boardChanged = m.boardChanged || r.boardChanged;
        m.rng += r.rng; m.timeouts += r.timeouts;
        by.set(k, m);
    }
    const list = [...by.values()].map(m => ({ ...m, leakedGlobals: [...m.leakedGlobals], droppedProps: [...m.droppedProps] }));
    const royalMismatch = list.filter(m => (m.royal === true) !== (typeof m.value === 'number' && m.value >= 100));
    const flagged = list.filter(m => m.errors.length || m.leakedGlobals.length || m.droppedProps.length || m.boardChanged || m.rng || m.timeouts || m.hooks.includes('afterEnemyPlayerMove'));

    const md = [];
    md.push('# Piece hook audit', '', `Generated by \`node tools/ai/hook-audit.js\` over ${list.length} piece factories (both colours).`, '');
    md.push('## Royal pieces vs the challenger\'s "value >= 100 is royal" rule', '');
    if (!royalMismatch.length) md.push('No mismatch: every piece whose capture ends the game has value >= 100, and no other piece does.', '');
    else { md.push('| piece | file | value | capture ends the game |', '|---|---|---|---|'); for (const m of royalMismatch) md.push(`| ${m.name} | ${m.file} | ${m.value} | ${m.royal} |`); md.push(''); }
    md.push('## Pieces with findings', '');
    md.push('| piece | file | hooks | errors | leaked globals | props the search copy drops | board changed | Math.random calls | setTimeout calls |', '|---|---|---|---|---|---|---|---|---|');
    for (const m of flagged) {
        md.push(`| ${m.name} | ${m.file} | ${m.hooks.join(', ')} | ${m.errors.join('; ').replace(/\|/g, '/') || ''} | ${m.leakedGlobals.join(', ')} | ${m.droppedProps.join(', ')} | ${m.boardChanged ? 'yes' : ''} | ${m.rng || ''} | ${m.timeouts || ''} |`);
    }
    md.push('', `Setup pieces (kings, classic pawns, knight, rook, bishop) leak these globals on their own: ${[...baseLeaks].join(', ') || 'none'}.`);
    md.push('', 'Notes:', '- afterEnemyPlayerMove hooks are only run by the challenger when the side to move has no legal move (checkmate/stalemate tests); other effects of such hooks are not simulated in the search.',
        '- "Props the search copy drops": properties added by hooks that challengerClonePieces does not copy, so later positions in the search forget them. Known harmless: centerBoard (QueenBug, BrainBug) is a cache recomputed from the board when missing.',
        '- Leaked globals: values written to the global scope by hook code (a missing let/const); they can leak between pieces and between searches.');
    const text = md.join('\n') + '\n';
    console.log(text);
    if (opt('--md')) fs.writeFileSync(opt('--md'), text);
    if (opt('--json')) fs.writeFileSync(opt('--json'), JSON.stringify({ pieces: list, royalMismatch: royalMismatch.map(m => m.name) }, null, 1));
}

if (require.main === module) main();
module.exports = { CLONE_FIELDS };
