// Shared by the puzzle suite and the blunder finder: an "oracle" that scores
// EVERY root move exactly at a fixed depth with the challenger's search
// (full window per move, quiescence + SEE; all inexact options off: no lazy
// evaluation, pruning or extensions; no time limit, no repetition memory),
// so scores are deterministic and comparable.
// Also: rebuilding a derived position from {position id, seed, plies}.
'use strict';
const { createContext } = require('./harness');
const { ENGINE_HELPERS } = require('./positions');
const { liveState } = require('./live-pieces');

const UI_STUBS = 'var buildPieceModal = function(){}; var aiPowers = {}; var buildModal = function(){};';

const ORACLE_JS = `
function __moveKey(state, color, m){
    const mine = state.pieces.filter(p => p.color === color);
    const p = mine[m.pieceCounter];
    return (p ? p.x + ',' + p.y : '?') + '>' + m.xClicked + ',' + m.yClicked;
}
// [{key, score}] for every legal root move, best first.
function __oracle(state, color, depth){
    const flags = Object.assign({}, CHALLENGER_DEFAULT_FLAGS);
    const mags = defaultCharacter(0);
    const moves = challengerGenerateMoves(state, color, [], false, flags);
    const S = challengerV1MakeSearcher(color, state.board, mags, [], flags, challengerMakeClock(0, 0),
        {repetition: false, lazyEval: false, nullMove: false, lmr: false, futility: false, threatExtension: false, persistentTT: false});
    const enemy = color === 'white' ? 'black' : 'white';
    const out = [];
    for (const m of moves) {
        const v = m.won ? challengerV1TerminalScore(m.won, color, 1) : S.search(m.pieces, enemy, depth - 1, 1, -Infinity, Infinity, null);
        out.push({key: __moveKey(state, color, m), score: v});
    }
    out.sort((a, b) => b.score - a.score);
    return out;
}
// Detects drift of a rebuilt position: placement, values and move sets of
// every piece (a changed piece definition makes the stored answers stale).
function __fingerprint(state){
    return state.pieces.map(p => p.icon + '@' + p.x + ',' + p.y + ':' + p.value + ':' + JSON.stringify(p.moves) + ':' + (p.weakMoves ? JSON.stringify(p.weakMoves) : ''))
        .sort().join(';') + '|' + state.turn;
}`;

// A fresh sandbox holding the derived position as __state (or null if it ended).
function derivedContext(position, seed, plies) {
    const ctx = createContext({ seed, worker: null });
    ctx.run(UI_STUBS);
    ctx.run(ENGINE_HELPERS);
    ctx.run(ORACLE_JS);
    ctx.run(`var __state = JSONfn.parse(${JSON.stringify(liveState(position))}); __state.turn = ${JSON.stringify(position.turn)};
             var __ok = ${plies} > 0 ? __advance(__state, ${plies}, 0.5) !== false : true;
             if (!__ok || __state.won) __state = null;`);
    return ctx;
}

// The derived position as a webworker message string (for any bot).
function messageForState(ctx, botMessageParts) {
    const stateStr = ctx.run('JSONfn.stringify({pieces: __state.pieces, board: __state.board, turn: __state.turn})');
    const color = ctx.run('__state.turn');
    return { msg: '{' + [`"state":${stateStr}`, `"color":${JSON.stringify(color)}`, ...botMessageParts].join(',') + '}', color };
}

module.exports = { ORACLE_JS, UI_STUBS, derivedContext, messageForState };
