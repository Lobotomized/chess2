// Deterministic test-position generator. Writes tools/ai/data/positions.json.
// Positions come from the game's own setups (boardGeneration.js) and are
// advanced with seeded play using the engine's own move generation and the same
// game loop as evolutionWorker.js. Tool code only.
'use strict';
const fs = require('fs');
const path = require('path');
const { createContext } = require('./harness');
const { tagFactoriesJs } = require('./live-pieces');

const RACES = ['classic', 'medieval', 'bug', 'promoters', 'cyborgs', 'cat'];

// Matchups: every race vs classic (both colours), every race mirrored, a few cross pairs.
function matchups() {
    const out = [];
    for (const r of RACES) out.push([r, r]);
    for (const r of RACES) if (r !== 'classic') { out.push([r, 'classic']); out.push(['classic', r]); }
    out.push(['bug', 'medieval'], ['cyborgs', 'cat'], ['promoters', 'bug'], ['cat', 'medieval']);
    return out;
}

const OTHER_BOARDS = [
    'classicChess', 'miniChess', 'hugeRandomChess', 'grandRandomChess', 'randomChess',
    'catchTheDragon', 'mongolianChess', 'missionClassicBugsOne', 'missionClassicMedievalOne',
    'missionClassicCyborgsOne', 'missionClassicPromotersOne',
];

// Same move-application sequence as the evolutionWorker.js game loop.
const ENGINE_HELPERS = `
function __legalMoves(state){
    const out=[]; let counter=0;
    for(const p of state.pieces){
        if(p.color!==state.turn) continue;
        lightBoardFE(p,{pieces:state.pieces,board:state.board,turn:state.turn},'allowedMove',undefined,true);
        for(const sq of state.board) if(sq.allowedMove) out.push({pieceCounter:counter,xClicked:sq.x,yClicked:sq.y});
        counter++;
    }
    return out;
}
function __applyMove(state, move){
    const mine = state.pieces.filter(p => p.color === state.turn);
    const piece = mine[move.pieceCounter];
    state.pieceSelected = piece;
    const ok = playerMove({x: move.xClicked, y: move.yClicked}, state, true);
    if(!ok){ state.pieceSelected = undefined; return false; }
    if (state.specialOnMoveEffects && state.specialOnMoveEffects.length) state.specialOnMoveEffects.forEach(e => e(state));
    changeTurn(state);
    if (!state.won && checkRemi(state)) { state.won = 'tie'; return true; }
    for (let i = state.pieces.length - 1; i >= 0; i--) {
        if (state.pieces[i].color === state.turn && state.pieces[i].afterEnemyPlayerMove) state.pieces[i].afterEnemyPlayerMove(state, playerMove);
    }
    return true;
}
// A piece is "royal" if capturing it ends the game (tested by behaviour on a copy).
function __isRoyal(state, piece){
    if(!piece.afterThisPieceTaken) return false;
    const copy = JSONfn.parse(JSONfn.stringify({pieces:state.pieces, board:state.board, turn:state.turn}));
    const cp = copy.pieces[state.pieces.indexOf(piece)];
    try { cp.afterThisPieceTaken(copy); } catch(e) { return true; }
    return !!copy.won;
}
// Remove random non-royal pieces until 'target' pieces remain (endgame material).
function __thin(state, target){
    while(state.pieces.length > target){
        const cand = state.pieces.filter(p => !__isRoyal(state, p));
        if(!cand.length) break;
        const p = cand[Math.floor(Math.random()*cand.length)];
        state.pieces.splice(state.pieces.indexOf(p), 1);
    }
    return state.pieces.length <= target && new Set(state.pieces.map(p=>p.color)).size === 2;
}
// Seeded play: mix of random legal moves and greedy 1-ply (material) moves.
function __advance(state, plies, greedyShare){
    for(let i=0;i<plies && !state.won;i++){
        let move;
        if(Math.random() < greedyShare){
            move = minimaxDeep(state, state.turn, 1, [], [{method:evaluationMagnifierPiece, options:{pieceValue:1}}], []);
        }
        if(!move){
            const ms = __legalMoves(state);
            if(!ms.length) return false;
            move = ms[Math.floor(Math.random()*ms.length)];
        }
        if(!__applyMove(state, move)) {
            const ms = __legalMoves(state);
            if(!__applyMove(state, ms[Math.floor(Math.random()*ms.length)])) return false;
        }
    }
    return !state.won;
}
`;

function snapshot(ctx) {
    // Strip transient fields the browser would also not care about
    return ctx.run(`(function(){
        const s = __state;
        const copy = {board:s.board.map(q=>({...q})), pieces:s.pieces, turn:s.turn, won:s.won,
                      specialOnMoveEffects:s.specialOnMoveEffects, gameType:s.gameType};
        return JSONfn.stringify(copy);
    })()`);
}

function generate() {
    const positions = [];
    const add = (ctx, id, desc) => {
        const n = ctx.run('__state.pieces.length');
        const w = ctx.run('__state.board.length');
        positions.push({ id, desc, turn: ctx.run('__state.turn'), pieces: n, squares: w, state: snapshot(ctx) });
    };
    let seed = 1000;
    for (const [w, b] of matchups()) {
        const ctx = createContext({ worker: null, extra: ['/boardGeneration.js'], seed: seed++ });
        ctx.run(ENGINE_HELPERS); ctx.run('var buildPieceModal = function(){}; var aiPowers = {}; var buildModal = function(){};'); ctx.run(tagFactoriesJs());
        ctx.run(`var __state={board:[],pieces:[],turn:'white'}; raceChoiceChess(__state, ${JSON.stringify(w)}, ${JSON.stringify(b)});`);
        const tag = `${w}-vs-${b}`;
        add(ctx, `${tag}/opening`, `${w} (white) vs ${b} (black), start`);
        if (ctx.run('__advance(__state, 1, 0)')) add(ctx, `${tag}/opening-black`, 'after 1 ply, black to move');
        if (ctx.run('__advance(__state, 15, 0.5)')) add(ctx, `${tag}/middlegame`, 'after 16 seeded plies');
        // Endgames: thin the middlegame by removing random non-royal pieces (seeded)
        ctx.run('__state.turn = "white"');
        if (!ctx.run('__state.won') && ctx.run('__thin(__state, 10)')) add(ctx, `${tag}/endgame`, 'middlegame thinned to 10 pieces');
        if (!ctx.run('__state.won') && ctx.run('__thin(__state, 5)')) add(ctx, `${tag}/late-endgame`, 'thinned to 5 pieces');
    }
    for (const fn of OTHER_BOARDS) {
        const ctx = createContext({ worker: null, extra: ['/boardGeneration.js'], seed: seed++ });
        ctx.run(ENGINE_HELPERS); ctx.run('var buildPieceModal = function(){}; var aiPowers = {}; var buildModal = function(){};'); ctx.run(tagFactoriesJs());
        try {
            ctx.run(`var __state={board:[],pieces:[],turn:'white'}; ${fn}(__state); __state.turn = __state.turn || 'white';`);
        } catch (e) {
            console.warn(`skip ${fn}: ${e.message}`);
            continue;
        }
        if (!ctx.run('__state.pieces.length')) { console.warn(`skip ${fn}: no pieces`); continue; }
        add(ctx, `${fn}/start`, `${fn} setup`);
        try {
            if (ctx.run('__advance(__state, 12, 0.5)')) add(ctx, `${fn}/middlegame`, 'after 12 seeded plies');
        } catch (e) { console.warn(`advance ${fn}: ${e.message}`); }
    }
    return positions;
}

if (require.main === module) {
    const positions = generate();
    const out = path.join(__dirname, 'data', 'positions.json');
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, JSON.stringify(positions, null, 1));
    for (const p of positions) console.log(p.id.padEnd(48), p.turn.padEnd(6), String(p.pieces).padStart(3), 'pieces', p.squares, 'squares');
    console.log(positions.length, 'positions ->', out);
}

module.exports = { generate, ENGINE_HELPERS, RACES };
