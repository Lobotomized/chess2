// Perft-style move-generation baseline.
//
//   node tools/ai/perft.js record   -> tools/ai/data/perft.json
//   node tools/ai/perft.js check    -> compare against the recording
//
// Counts nodes produced by the AI's own move generator (generateMovesFromPieces,
// the path minimaxDeep uses, with playerMove simulation and all piece hooks),
// recursing like minimaxDeep does: children of a move that ended the game are
// not generated. Also hashes every generated position (piece placement, owner,
// icon, value, moved flag, won flag) in generation order, so any change in
// which moves exist, their order, or their resulting positions is detected.
// Set AI_ENGINE_ROOT to measure another checkout.
'use strict';
const fs = require('fs');
const path = require('path');
const { createContext } = require('./harness');
const { loadPositions } = require('./cases');
const { liveState } = require('./live-pieces');

const PERFT_JS = `
function __fp(pieces, won){
    let s = won ? 'W' + won : '';
    for (const p of pieces) s += '|' + p.icon + ',' + p.color + ',' + p.x + ',' + p.y + ',' + p.value + ',' + (p.moved ? 1 : 0);
    return s;
}
function __h(h, str){ for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function __perft(pieces, board, color, depth, acc, level){
    const enemy = color === 'white' ? 'black' : 'white';
    const moves = generateMovesFromPieces({pieces: pieces, board: board, turn: color, id: 'p'}, color);
    acc.counts[level] += moves.length;
    for (const m of moves) {
        acc.hash[level] = __h(acc.hash[level], m.pieceCounter + ':' + m.xClicked + ',' + m.yClicked + __fp(m.pieces, m.won));
        if (m.won) acc.won[level]++;
        else if (depth > 1) __perft(m.pieces, board, enemy, depth - 1, acc, level + 1);
    }
}
function __runPerft(stateStr, color, depth){
    const st = JSONfn.parse(stateStr);
    const acc = {counts: new Array(depth).fill(0), hash: new Array(depth).fill(2166136261), won: new Array(depth).fill(0)};
    __perft(st.pieces, st.board, color, depth, acc, 0);
    return JSON.stringify(acc);
}`;

function depthFor(p) { return p.pieces <= 12 ? 3 : 2; }

function run() {
    const out = {};
    for (const p of loadPositions()) {
        const ctx = createContext({ seed: 1 });
        ctx.run(PERFT_JS);
        const t0 = Date.now();
        let r;
        try {
            r = JSON.parse(ctx.run(`__runPerft(${JSON.stringify(liveState(p))}, ${JSON.stringify(p.turn)}, ${depthFor(p)})`));
        } catch (e) { r = { error: String(e.message || e) }; }
        out[p.id] = r;
        console.error(p.id.padEnd(44), r.error ? 'ERROR ' + r.error : r.counts.join(' / '), `${Date.now() - t0}ms`);
    }
    return out;
}

if (require.main === module) {
    const file = path.join(__dirname, 'data', 'perft.json');
    const res = run();
    if (process.argv[2] === 'record') {
        fs.writeFileSync(file, JSON.stringify(res, null, 0).replace(/,"(?=[^"]+\/)/g, ',\n"'));
        console.log('recorded', Object.keys(res).length, 'positions ->', file);
    } else {
        const gold = JSON.parse(fs.readFileSync(file, 'utf8'));
        const bad = Object.keys(gold).filter(k => JSON.stringify(gold[k]) !== JSON.stringify(res[k]));
        for (const k of bad) console.log('MISMATCH', k, JSON.stringify(gold[k]), '->', JSON.stringify(res[k]));
        console.log(`${Object.keys(gold).length - bad.length}/${Object.keys(gold).length} positions identical`);
        process.exitCode = bad.length ? 1 : 0;
    }
}

module.exports = { PERFT_JS };
