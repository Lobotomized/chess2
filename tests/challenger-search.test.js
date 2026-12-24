// Challenger core search v1 (build step 2): exact invariants.
// At a fixed depth, alpha-beta, iterative deepening, transposition table,
// killer/history/countermove ordering, aspiration windows and mate-distance
// pruning must not change the ROOT SCORE: it must equal a plain full-width
// minimax (challengerReferenceMinimax) with the same evaluation and endings.
// Step 3: with quiescence on, the reference uses the same quiescence leaves
// (challengerReferenceMinimax(..., qOptions)); the static exchange skip is a
// fixed rule per position, so it is part of both.
const { createContext } = require('../tools/ai/harness');
const { loadPositions } = require('../tools/ai/cases');
const { liveState } = require('../tools/ai/live-pieces');

const positions = new Map(loadPositions().map(p => [p.id, p]));

// Step 4 selective search (null move, LMR, futility) and the step 5 threat
// extension are not exact: every
// exactness test switches it off; the arena judges it.
const EXACT = { nullMove: false, lmr: false, futility: false, threatExtension: false, repetition: false, lazyEval: false };
const OFF = { ...EXACT, alphaBeta: false, iterativeDeepening: false, transpositionTable: false, killers: false, history: false, countermove: false, aspiration: false, mateDistancePruning: false, quiescence: false };
const ABQ = { ...OFF, alphaBeta: true, quiescence: true }; // plain alpha-beta with quiescence
const VARIANTS = {
    'plain minimax (all off)': OFF,
    'alpha-beta': { ...OFF, alphaBeta: true },
    'alpha-beta + TT': { ...OFF, alphaBeta: true, transpositionTable: true },
    'alpha-beta + TT + ID': { ...OFF, alphaBeta: true, transpositionTable: true, iterativeDeepening: true },
    'alpha-beta + ordering (killers, history, countermove)': { ...OFF, alphaBeta: true, killers: true, history: true, countermove: true },
    'alpha-beta + ID + aspiration (narrow window)': { ...OFF, alphaBeta: true, iterativeDeepening: true, aspiration: true, aspirationWindow: 0.5 },
    'alpha-beta + mate-distance pruning': { ...OFF, alphaBeta: true, mateDistancePruning: true },
    'everything exact on except quiescence': { ...EXACT, quiescence: false },
    'TT without alpha-beta': { ...OFF, transpositionTable: true, iterativeDeepening: true },
    'quiescence (plain minimax)': { ...OFF, quiescence: true },
    'alpha-beta + quiescence': ABQ,
    'everything exact on (quiescence + SEE)': EXACT,
};
const usesQ = (opt) => opt.quiescence !== false;

// [position, depth]: depth chosen so the full-width reference stays affordable
const CASES = [
    ['classic-vs-classic/opening', 2], ['classic-vs-classic/middlegame', 2], ['bug-vs-classic/middlegame', 2],
    ['cat-vs-cat/middlegame', 2], ['medieval-vs-medieval/middlegame', 2], ['cyborgs-vs-cyborgs/middlegame', 2],
    ['promoters-vs-promoters/middlegame', 2], ['mongolianChess/start', 2], ['miniChess/start', 3],
    ['classic-vs-classic/endgame', 3], ['cat-vs-medieval/endgame', 3], ['cyborgs-vs-cat/endgame', 3],
    ['promoters-vs-bug/endgame', 3], ['classic-vs-classic/late-endgame', 4], ['medieval-vs-classic/late-endgame', 4],
    ['cyborgs-vs-cat/late-endgame', 4], ['classic-vs-bug/late-endgame', 4],
];
const MAGS = {
    defaultCharacter: 'defaultCharacter(0)',
    asymmetric: `[{method: evaluationMagnifierPiece, options: {pieceValue: 1.3, onlyForMe: true}}, {method: evaluationMagnifierPiece, options: {pieceValue: 0.7, onlyForEnemy: true}}, {method: evaluationMagnifierMaxOptions, options: {posValue: 0.1, onlyForMe: true}}, {method: evaluationMagnifierPieceDefended, options: {relativeValue: 0.1}}]`,
};

function sandbox(positionId) {
    const ctx = createContext({ seed: 1 });
    const p = positions.get(positionId);
    ctx.run(`var __str = ${JSON.stringify(liveState(p))}; var __turn = ${JSON.stringify(p.turn)};
             function __fresh(){ const s = JSONfn.parse(__str); s.turn = __turn; return s; }`);
    return ctx;
}

describe.each(CASES)('%s at depth %i', (pid, depth) => {
    for (const [magName, magJs] of Object.entries(MAGS)) {
        if (magName === 'asymmetric' && depth > 3) continue; // keeps the reference affordable
        test(`${magName}: every variant gives the reference root score`, () => {
            const ctx = sandbox(pid);
            const ref = ctx.run(`(function(){ const s = __fresh(); return String(challengerReferenceMinimax(s.pieces, s.board, __turn, __turn, ${depth}, 0, ${magJs}, [], CHALLENGER_DEFAULT_FLAGS)); })()`);
            const refQ = ctx.run(`(function(){ const s = __fresh(); return String(challengerReferenceMinimax(s.pieces, s.board, __turn, __turn, ${depth}, 0, ${magJs}, [], CHALLENGER_DEFAULT_FLAGS, {})); })()`);
            const got = {};
            for (const [name, opt] of Object.entries(VARIANTS)) {
                got[name] = ctx.run(`String(challengerChooseMove(__fresh(), __turn, {depth: ${depth}, magnifiers: ${magJs}, search: ${JSON.stringify(opt)}}).value)`);
            }
            const want = {};
            for (const [name, opt] of Object.entries(VARIANTS)) want[name] = usesQ(opt) ? refQ : ref;
            expect(got).toEqual(want);
        });
    }
});

// Deeper, where transpositions actually occur: TT/ID/aspiration/ordering must
// equal plain alpha-beta, which the tests above prove equal to the reference.
const DEEP_CASES = [
    ['classic-vs-classic/late-endgame', 5], ['medieval-vs-classic/late-endgame', 5], ['cyborgs-vs-cat/late-endgame', 5],
    ['classic-vs-bug/late-endgame', 5], ['promoters-vs-bug/late-endgame', 6], ['cat-vs-medieval/late-endgame', 5],
    ['classic-vs-cat/late-endgame', 5], ['cyborgs-vs-cat/endgame', 4], ['promoters-vs-bug/endgame', 4],
];
describe.each(DEEP_CASES)('%s at depth %i: TT variants equal plain alpha-beta', (pid, depth) => {
    test('same root score, and the TT is actually used', () => {
        const ctx = sandbox(pid);
        const run = (opt) => ctx.run(`(function(){ const m = challengerChooseMove(__fresh(), __turn, {depth: ${depth}, search: ${JSON.stringify(opt)}}); return {v: String(m.value), hits: m.challengerInfo.ttHits}; })()`);
        const ab = run({ ...OFF, alphaBeta: true }).v;
        const variants = {
            'TT': { ...OFF, alphaBeta: true, transpositionTable: true },
            'TT + ID': { ...OFF, alphaBeta: true, transpositionTable: true, iterativeDeepening: true },
            'TT + ID + aspiration (narrow)': { ...OFF, alphaBeta: true, transpositionTable: true, iterativeDeepening: true, aspiration: true, aspirationWindow: 0.5 },
            'everything exact on except quiescence': { ...EXACT, quiescence: false },
        };
        const got = {}, want = {};
        let hits = 0;
        for (const [name, opt] of Object.entries(variants)) { const r = run(opt); got[name] = r.v; want[name] = ab; hits += r.hits; }
        // with quiescence: everything on equals plain alpha-beta + quiescence
        const abq = run(ABQ).v, all = run(EXACT);
        got['everything exact on'] = all.v; want['everything exact on'] = abq; hits += all.hits;
        expect(got).toEqual(want);
        expect(hits).toBeGreaterThan(0);
    });
});

describe('search behaviour', () => {
    test('iterative deepening + TT searches fewer nodes than plain minimax at depth 3', () => {
        const ctx = sandbox('classic-vs-classic/endgame');
        const nodes = (opt) => ctx.run(`challengerChooseMove(__fresh(), __turn, {depth: 3, search: ${JSON.stringify(opt)}}).challengerInfo.nodes`);
        expect(nodes({ ...EXACT, quiescence: false })).toBeLessThan(nodes(OFF) / 2);
    });
    test('a timeout keeps the result of the last completed depth (node budget, deterministic)', () => {
        const ctx = sandbox('cat-vs-cat/middlegame');
        const r = ctx.run(`(function(){ const m = challengerChooseMove(__fresh(), __turn, {depth: 8, maxNodes: 4000, search: ${JSON.stringify(EXACT)}}); return {v: String(m.value), info: m.challengerInfo}; })()`);
        expect(r.info.timedOut).toBe(true);
        expect(r.info.depthCompleted).toBeGreaterThanOrEqual(2);
        const fixed = ctx.run(`String(challengerChooseMove(__fresh(), __turn, {depth: ${r.info.depthCompleted}, search: ${JSON.stringify(ABQ)}}).value)`);
        expect(r.v).toBe(fixed);
    });
    test('timeout before depth 1 completes: best 1-ply move, legal', () => {
        const ctx = sandbox('cat-vs-cat/middlegame');
        const r = ctx.run(`(function(){ const m = challengerChooseMove(__fresh(), __turn, {depth: 4, maxNodes: 1});
            const legal = challengerGenerateMoves(__fresh(), __turn, [], false, CHALLENGER_DEFAULT_FLAGS).map(x => x.pieceCounter + ',' + x.xClicked + ',' + x.yClicked);
            return {d: m.challengerInfo.depthCompleted, ok: legal.includes(m.pieceCounter + ',' + m.xClicked + ',' + m.yClicked)}; })()`);
        expect(r.d).toBe(0);
        expect(r.ok).toBe(true);
    });
    test('aspiration re-search runs and keeps the exact score', () => {
        const ctx = sandbox('cyborgs-vs-cat/endgame');
        const asp = ctx.run(`(function(){ const m = challengerChooseMove(__fresh(), __turn, {depth: 4, search: {...${JSON.stringify(EXACT)}, aspirationWindow: 0.0001}}); return {v: String(m.value), re: m.challengerInfo.researches}; })()`);
        const ab = ctx.run(`String(challengerChooseMove(__fresh(), __turn, {depth: 4, search: ${JSON.stringify(ABQ)}}).value)`);
        expect(asp.re).toBeGreaterThan(0);
        expect(asp.v).toBe(ab);
    });
    test('a tiny TT (cleared repeatedly) keeps the exact score', () => {
        const ctx = sandbox('classic-vs-classic/late-endgame');
        const t = ctx.run(`(function(){ const m = challengerChooseMove(__fresh(), __turn, {depth: 5, search: {...${JSON.stringify(EXACT)}, ttMaxEntries: 50}}); return {v: String(m.value), c: m.challengerInfo.ttClears}; })()`);
        const ab = ctx.run(`String(challengerChooseMove(__fresh(), __turn, {depth: 5, search: ${JSON.stringify(ABQ)}}).value)`);
        expect(t.c).toBeGreaterThan(0);
        expect(t.v).toBe(ab);
    });
});

describe('fail-soft contract of a single node (shared TT, random windows)', () => {
    // v inside (alpha, beta) must be exact; v <= alpha an upper bound; v >= beta a lower bound.
    const cases = [['classic-vs-classic/late-endgame', [1, 2, 3, 4]], ['cyborgs-vs-cat/endgame', [1, 2, 3]], ['promoters-vs-bug/late-endgame', [2, 3, 4]], ['cat-vs-medieval/endgame', [1, 2, 3]]];
    test.each(cases)('%s', (pid, depths) => {
        const ctx = sandbox(pid);
        const out = ctx.run(`(function(){
            const s = __fresh();
            const S = challengerV1MakeSearcher(__turn, s.board, defaultCharacter(0), [], CHALLENGER_DEFAULT_FLAGS, challengerMakeClock(0, 0), ${JSON.stringify(EXACT)});
            const refs = {}; for (const d of ${JSON.stringify(depths)}) refs[d] = challengerReferenceMinimax(s.pieces, s.board, __turn, __turn, d, 0, defaultCharacter(0), [], CHALLENGER_DEFAULT_FLAGS, {});
            const bad = []; let calls = 0, rnd = 12345;
            const rand = () => { rnd = (Math.imul(rnd, 1103515245) + 12345) >>> 0; return rnd / 4294967296; };
            const offs = [-Infinity, -50, -5, -1, -0.001, 0, 0.001, 1, 5, 50, Infinity];
            for (let k = 0; k < 120; k++) {
                const d = ${JSON.stringify(depths)}[Math.floor(rand() * ${depths.length})];
                const ref = refs[d];
                let a = ref + offs[Math.floor(rand() * offs.length)], b = ref + offs[Math.floor(rand() * offs.length)];
                if (!(a < b)) continue;
                const v = S.search(s.pieces, __turn, d, 0, a, b, null); calls++;
                const ok = (v > a && v < b) ? v === ref : (v <= a ? ref <= v : ref >= v);
                if (!ok) bad.push({d, a, b, v, ref});
            }
            return {bad: bad.slice(0, 5), calls, boundHits: S.stats.ttBoundHits};
        })()`);
        expect(out.bad).toEqual([]);
        expect(out.calls).toBeGreaterThan(40);
    });
});

describe('ending rules inside the search (hand-built positions)', () => {
    // 8x8, black king a8 (0,0), white king b6 (1,2), white queen c7 (2,1): Qb7 (1,1) is mate.
    const build = (whiteKing, queen) => `(function(){
        const board = []; for (let x = 0; x <= 7; x++) for (let y = 0; y <= 7; y++) board.push({light: false, x: x, y: y});
        const pieces = [kingFactory('black', 0, 0), kingFactory('white', ${whiteKing[0]}, ${whiteKing[1]}), queenFactory('white', ${queen[0]}, ${queen[1]})];
        return {board: board, pieces: pieces, turn: 'white'};
    })()`;
    test('checkmate found and scored as a win at ply 1', () => {
        const ctx = createContext({ seed: 1 });
        const r = ctx.run(`(function(){ const s = ${build([1, 2], [2, 1])}; const m = challengerChooseMove(s, 'white', {depth: 2});
            return {to: [m.xClicked, m.yClicked], v: m.value, win: CHALLENGER_V1_WIN}; })()`);
        expect(r.v).toBe(r.win - 1);
        expect([[1, 1], [2, 0], [0, 1]]).toContainEqual(r.to); // Qb7#, Qc8# or Qa7#
    });
    test('no-moves rules: mate is a loss for the side to move, stalemate is 0', () => {
        const ctx = createContext({ seed: 1 });
        const mate = ctx.run(`(function(){ const s = ${build([1, 2], [1, 1])}; return challengerV1NoMovesScore(s.pieces, s.board, 'black', 'white', 1, null); })()`);
        const stale = ctx.run(`(function(){ const s = ${build([7, 7], [1, 2])}; return challengerV1NoMovesScore(s.pieces, s.board, 'black', 'white', 1, null); })()`);
        const win = ctx.run('CHALLENGER_V1_WIN');
        expect(mate).toBe(win - 1);
        expect(stale).toBe(0);
    });
    test('the search prefers a mate over winning material later', () => {
        const ctx = createContext({ seed: 1 });
        const v = ctx.run(`(function(){ const s = ${build([1, 2], [2, 1])}; return challengerChooseMove(s, 'white', {depth: 4}).value; })()`);
        expect(v).toBe(ctx.run('CHALLENGER_V1_WIN') - 1);
    });
});

describe('invariant with filters, NaN and Infinity evaluations', () => {
    const FILTERS = `[{method: (o) => o.allowedMoves.slice(0, 2), options: {}}, {method: (o) => o.allowedMoves.slice(0, 1), options: {}, allowEnemy: true}]`;
    const WEIRD = `[{method: evaluationMagnifierPiece, options: {pieceValue: 1}}, {method: (p) => (p.x === 3 ? NaN : (p.x === 5 ? Infinity : 0)), options: {}}]`;
    for (const [pid, depth] of [['cat-vs-cat/middlegame', 2], ['classic-vs-classic/endgame', 3], ['cyborgs-vs-cat/endgame', 3]]) {
        test(`${pid} depth ${depth}: filters (one with allowEnemy)`, () => {
            const ctx = sandbox(pid);
            const ref = ctx.run(`(function(){ const s = __fresh(); return String(challengerReferenceMinimax(s.pieces, s.board, __turn, __turn, ${depth}, 0, defaultCharacter(0), ${FILTERS}, CHALLENGER_DEFAULT_FLAGS, {})); })()`);
            expect(ctx.run(`String(challengerChooseMove(__fresh(), __turn, {depth: ${depth}, filters: ${FILTERS}, search: ${JSON.stringify(EXACT)}}).value)`)).toBe(ref);
        });
        test(`${pid} depth ${depth}: NaN and Infinity in the evaluation`, () => {
            const ctx = sandbox(pid);
            const ref = ctx.run(`(function(){ const s = __fresh(); return String(challengerReferenceMinimax(s.pieces, s.board, __turn, __turn, ${depth}, 0, ${WEIRD}, [], CHALLENGER_DEFAULT_FLAGS, {})); })()`);
            const got = ctx.run(`String(challengerChooseMove(__fresh(), __turn, {depth: ${depth}, magnifiers: ${WEIRD}, search: ${JSON.stringify(EXACT)}}).value)`);
            expect(got).toBe(ref);
        });
    }
});

describe('evaluation clamp', () => {
    test('huge evaluations stay below the win band', () => {
        const ctx = createContext({ seed: 1 });
        expect(ctx.run(`challengerV1IsWinScore(challengerV1Evaluate('white', [{color: 'white', value: 1}], [], [{method: () => 5e9, options: {}}]))`)).toBe(false);
        expect(ctx.run(`challengerV1Evaluate('white', [{color: 'white'}], [], [{method: () => Infinity, options: {}}]) === CHALLENGER_V1_EVAL_LIMIT`)).toBe(true);
        expect(ctx.run(`challengerV1Evaluate('white', [{color: 'white'}], [], [{method: () => NaN, options: {}}])`)).toBe(0);
    });
    test('wins are scored by distance: a faster win scores higher', () => {
        const ctx = createContext({ seed: 1 });
        expect(ctx.run(`challengerV1TerminalScore('white', 'white', 1) > challengerV1TerminalScore('white', 'white', 3)`)).toBe(true);
        expect(ctx.run(`challengerV1TerminalScore('black', 'white', 1) < challengerV1TerminalScore('black', 'white', 3)`)).toBe(true);
        expect(ctx.run(`challengerV1TerminalScore('tie', 'white', 2)`)).toBe(0);
    });
});

describe('quiescence search (build step 3)', () => {
    // 8x8: white king h1, black king a8, white queen d1, black pawn d5
    // defended by a black pawn e6. Qxd5 wins a pawn but loses the queen.
    const poisoned = `(function(){
        const board = []; for (let x = 0; x <= 7; x++) for (let y = 0; y <= 7; y++) board.push({light: false, x: x, y: y});
        const pieces = [kingFactory('white', 7, 7), kingFactory('black', 0, 0), queenFactory('white', 3, 7), pawnFactory('black', 3, 3), pawnFactory('black', 4, 2)];
        for (const p of pieces) p.moved = true;
        return {board: board, pieces: pieces, turn: 'white'};
    })()`;
    test('at depth 1 the static search grabs the defended pawn; quiescence sees the recapture', () => {
        const ctx = createContext({ seed: 1 });
        const pick = (opt) => ctx.run(`(function(){ const m = challengerChooseMove(${poisoned}, 'white', {depth: 1, search: ${JSON.stringify(opt)}}); return [m.xClicked, m.yClicked]; })()`);
        expect(pick({ ...EXACT, quiescence: false })).toEqual([3, 3]);
        expect(pick(EXACT)).not.toEqual([3, 3]);
        expect(pick({ ...EXACT, see: false })).not.toEqual([3, 3]);
    });
    test('SEE skips the losing capture inside quiescence, and the score does not change here', () => {
        const ctx = createContext({ seed: 1 });
        const r = ctx.run(`(function(){
            const s = ${poisoned};
            const noisy = challengerV1NoisyMoves(s.pieces, s.board, 'white', 'white', [], CHALLENGER_DEFAULT_FLAGS, true, null);
            const noisyAll = challengerV1NoisyMoves(s.pieces, s.board, 'white', 'white', [], CHALLENGER_DEFAULT_FLAGS, false, null);
            const a = challengerChooseMove(${poisoned}, 'white', {depth: 2}).value;
            const b = challengerChooseMove(${poisoned}, 'white', {depth: 2, search: {see: false}}).value;
            return {n: noisy.length, nAll: noisyAll.length, same: a === b};
        })()`);
        expect(r.nAll).toBe(1);   // Qxd5 is the only capture
        expect(r.n).toBe(0);      // ...and it is a losing one
        expect(r.same).toBe(true);
    });
    // The cheap pre-selection of squares must not drop a noisy move: on stored
    // positions of every race, the noisy moves (no SEE) are exactly the moves
    // of the full move list that end the game, remove a piece or change a kind.
    const PIDS = [...positions.keys()].filter(id => /middlegame|endgame/.test(id));
    test.each(PIDS)('%s: noisy moves = piece-set-changing moves', (pid) => {
        const ctx = sandbox(pid);
        const r = ctx.run(`(function(){
            const s = __fresh();
            const key = (c) => c.pieceCounter + ':' + c.xClicked + ',' + c.yClicked;
            const out = {};
            for (const side of ['white', 'black']) {
                // independent check: a piece of either colour gone, or same counts and a changed kind multiset
                const kinds = (ps, col) => ps.filter(p => (p.color === 'white') === (col === 'white')).map(p => p.icon + '|' + p.name).sort().join();
                const isNoisy = (a, b) => { for (const col of ['white', 'black']) { const na = a.filter(p => (p.color === 'white') === (col === 'white')).length, nb = b.filter(p => (p.color === 'white') === (col === 'white')).length; if (nb < na) return true; }
                    return a.length === b.length && a.filter(p => p.color === 'white').length === b.filter(p => p.color === 'white').length && (kinds(a, 'white') !== kinds(b, 'white') || kinds(a, 'black') !== kinds(b, 'black')); };
                const all = challengerGenerateMoves({pieces: s.pieces, board: s.board, turn: side}, side, [], false, CHALLENGER_DEFAULT_FLAGS)
                    .filter(c => c.won || isNoisy(s.pieces, c.pieces)).map(key).sort();
                const noisy = challengerV1NoisyMoves(s.pieces, s.board, side, side, [], CHALLENGER_DEFAULT_FLAGS, false, null).map(key).sort();
                out[side] = {missing: all.filter(k => !noisy.includes(k)), extra: noisy.filter(k => !all.includes(k))};
            }
            return out;
        })()`);
        expect(r).toEqual({ white: { missing: [], extra: [] }, black: { missing: [], extra: [] } });
    });
});

describe('quiescence: spawning pieces are quiet', () => {
    test('a QueenBug move that only adds an ant is not noisy', () => {
        const ctx = createContext({ seed: 1 });
        const r = ctx.run(`(function(){
            const board = []; for (let x = 0; x <= 7; x++) for (let y = 0; y <= 7; y++) board.push({light: false, x: x, y: y});
            const pieces = [kingFactory('white', 7, 7), kingFactory('black', 0, 0), queenbugFactory('white', 3, 4)];
            const all = challengerGenerateMoves({pieces, board, turn: 'white'}, 'white', [], false, CHALLENGER_DEFAULT_FLAGS);
            const spawned = all.filter(c => c.pieces.length > pieces.length).length;
            const noisy = challengerV1NoisyMoves(pieces, board, 'white', 'white', [], CHALLENGER_DEFAULT_FLAGS, true, null).length;
            return {spawned, noisy};
        })()`);
        expect(r.spawned).toBeGreaterThan(0);
        expect(r.noisy).toBe(0);
    });
});

describe('selective search (build step 4)', () => {
    const PIDS = ['classic-vs-classic/middlegame', 'cat-vs-cat/middlegame', 'bug-vs-classic/middlegame', 'promoters-vs-bug/endgame', 'cyborgs-vs-cat/endgame', 'medieval-vs-medieval/middlegame'];
    test.each(PIDS)('%s: plays a legal move, prunes, and searches fewer nodes at depth 4', (pid) => {
        const ctx = sandbox(pid);
        const r = ctx.run(`(function(){
            const legal = challengerGenerateMoves(__fresh(), __turn, [], false, CHALLENGER_DEFAULT_FLAGS).map(x => x.pieceCounter + ',' + x.xClicked + ',' + x.yClicked);
            const sel = challengerChooseMove(__fresh(), __turn, {depth: 4, search: {nullMove: true, lmr: true, futility: true, threatExtension: false, repetition: false}});
            const ex = challengerChooseMove(__fresh(), __turn, {depth: 4, search: ${JSON.stringify(EXACT)}});
            const i = sel.challengerInfo;
            return {ok: legal.includes(sel.pieceCounter + ',' + sel.xClicked + ',' + sel.yClicked), pruned: i.nullCuts + i.lmrReductions + i.futilitySkips,
                    nSel: i.nodes, nEx: ex.challengerInfo.nodes};
        })()`);
        expect(r.ok).toBe(true);
        expect(r.pruned).toBeGreaterThan(0);
        expect(r.nSel).toBeLessThanOrEqual(r.nEx);
    });
    test('selective search still finds the mate in one and scores it exactly', () => {
        const ctx = createContext({ seed: 1 });
        const r = ctx.run(`(function(){
            const board = []; for (let x = 0; x <= 7; x++) for (let y = 0; y <= 7; y++) board.push({light: false, x: x, y: y});
            const pieces = [kingFactory('black', 0, 0), kingFactory('white', 1, 2), queenFactory('white', 2, 1), rookFactory('white', 7, 7)];
            const m = challengerChooseMove({board, pieces, turn: 'white'}, 'white', {depth: 5, search: {nullMove: true, lmr: true, futility: true}});
            return {v: m.value, win: CHALLENGER_V1_WIN};
        })()`);
        expect(r.v).toBe(r.win - 1);
    });
    test('zugzwang guard: no null move for a side with only pawns and royals', () => {
        const ctx = createContext({ seed: 1 });
        expect(ctx.run(`challengerV1HasNullMaterial([kingFactory('white', 0, 0), pawnFactory('white', 3, 6)], 'white')`)).toBe(false);
        expect(ctx.run(`challengerV1HasNullMaterial([kingFactory('white', 0, 0), rookFactory('white', 3, 6)], 'white')`)).toBe(true);
    });
});

describe('threat extension (build step 5)', () => {
    test('royal pieces are found by value and attacks by the rules engine', () => {
        const ctx = createContext({ seed: 1 });
        const r = ctx.run(`(function(){
            const board = []; for (let x = 0; x <= 7; x++) for (let y = 0; y <= 7; y++) board.push({light: false, x: x, y: y});
            const checked = [kingFactory('black', 0, 0), kingFactory('white', 7, 7), rookFactory('white', 0, 5)];
            const quiet = [kingFactory('black', 0, 0), kingFactory('white', 7, 7), rookFactory('white', 1, 5)];
            return [challengerV1RoyalAttacked(checked, board, 'black'), challengerV1RoyalAttacked(quiet, board, 'black'), challengerV1RoyalAttacked(checked, board, 'white')];
        })()`);
        expect(r).toEqual([true, false, false]);
    });
    test('extensions happen and the move stays legal', () => {
        const ctx = sandbox('classic-vs-classic/endgame');
        const r = ctx.run(`(function(){
            const legal = challengerGenerateMoves(__fresh(), __turn, [], false, CHALLENGER_DEFAULT_FLAGS).map(x => x.pieceCounter + ',' + x.xClicked + ',' + x.yClicked);
            const m = challengerChooseMove(__fresh(), __turn, {depth: 3, search: {threatExtension: true}}); // off by default (-44 Elo)
            return {ok: legal.includes(m.pieceCounter + ',' + m.xClicked + ',' + m.yClicked), ext: m.challengerInfo.extensions};
        })()`);
        expect(r.ok).toBe(true);
        expect(r.ext).toBeGreaterThan(0);
    });
});

describe('repetition memory (build step 6)', () => {
    test('history keys ignore piece order; a new game clears the memory', () => {
        const ctx = createContext({ seed: 1 });
        const r = ctx.run(`(function(){
            const board = []; for (let x = 0; x <= 7; x++) for (let y = 0; y <= 7; y++) board.push({light: false, x: x, y: y});
            const a = [kingFactory('black', 0, 0), kingFactory('white', 7, 7), rookFactory('white', 1, 5)];
            const b = [a[2], a[0], a[1]];
            challengerV1HistoryNewRoot(a, board);
            challengerV1HistoryAdd(a, 'white');
            const seen = [challengerV1HistoryHas(b, 'white'), challengerV1HistoryHas(b, 'black')];
            const more = a.concat([rookFactory('black', 5, 0), rookFactory('black', 6, 0), rookFactory('black', 7, 0), rookFactory('black', 4, 0)]);
            challengerV1HistoryNewRoot(more, board);
            seen.push(challengerV1HistoryHas(b, 'white'));
            return seen;
        })()`);
        expect(r).toEqual([true, false, false]);
    });
    test('a position seen earlier in the game is scored as a repetition inside the search', () => {
        const ctx = sandbox('classic-vs-classic/late-endgame');
        const r = ctx.run(`(function(){
            const s = __fresh();
            // remember every position after each of our moves: every root move now repeats
            challengerV1HistoryNewRoot(s.pieces, s.board);
            for (const c of challengerGenerateMoves(s, __turn, [], false, CHALLENGER_DEFAULT_FLAGS)) challengerV1HistoryAdd(c.pieces, __turn === 'white' ? 'black' : 'white');
            const m = challengerChooseMove(__fresh(), __turn, {depth: 2});
            return {v: m.value, reps: m.challengerInfo.repetitions};
        })()`);
        expect(r.reps).toBeGreaterThan(0);
    });
});

describe('time management (build step 7) and lazy evaluation (build step 8)', () => {
    test('a soft time target stops before the next iteration; the hard cap still holds', () => {
        const ctx = sandbox('medieval-vs-medieval/middlegame');
        const r = ctx.run(`(function(){ const t = Date.now(); const m = challengerChooseMove(__fresh(), __turn, {depth: 30, timeLimitMs: 5000, softTimeMs: 50, search: {repetition: false}});
            return {ms: Date.now() - t, soft: m.challengerInfo.softStop, d: m.challengerInfo.depthCompleted}; })()`);
        expect(r.soft).toBe(true);
        expect(r.d).toBeGreaterThanOrEqual(1);
        expect(r.ms).toBeLessThan(5000);
    });
    test('lazy evaluation skips expensive terms and still plays a legal move', () => {
        const ctx = sandbox('cat-vs-cat/middlegame');
        const r = ctx.run(`(function(){
            const legal = challengerGenerateMoves(__fresh(), __turn, [], false, CHALLENGER_DEFAULT_FLAGS).map(x => x.pieceCounter + ',' + x.xClicked + ',' + x.yClicked);
            const m = challengerChooseMove(__fresh(), __turn, {depth: 3, search: {lazyEval: true, repetition: false}});
            return {ok: legal.includes(m.pieceCounter + ',' + m.xClicked + ',' + m.yClicked), cuts: m.challengerInfo.lazyCuts};
        })()`);
        expect(r.ok).toBe(true);
        expect(r.cuts).toBeGreaterThan(0);
    });
});

describe('persistent tables across turns', () => {
    test('the second turn of the same game reuses the TT (far fewer nodes)', () => {
        const ctx = sandbox('classic-vs-classic/late-endgame');
        const r = ctx.run(`(function(){
            const o = {depth: 4, search: {persistentTT: true, repetition: false}};
            const a = challengerChooseMove(__fresh(), __turn, o);
            const b = challengerChooseMove(__fresh(), __turn, o);
            return {a: a.challengerInfo.nodes, b: b.challengerInfo.nodes};
        })()`);
        expect(r.b).toBeLessThan(r.a / 2); // the stored subtrees are not searched again
    });
});
