// Phase 3: suspected bugs in the EXISTING AI (verify only).
//
// Each `test.failing` asserts the behaviour the code appears to intend; it
// FAILS today, which Jest reports as a pass. If one of these ever starts
// "failing" in CI, an old bot's behaviour changed: the golden master must
// then fail as well, and that change needs an explicit decision.
// Fixes, if approved, go only into the challenger's own copy.
const { createContext } = require('../tools/ai/harness');
const { loadPositions } = require('../tools/ai/cases');
const { liveState } = require('../tools/ai/live-pieces');

const positions = new Map(loadPositions().map(p => [p.id, p]));

function sandboxWith(positionId) {
    const ctx = createContext({ seed: 1 });
    const p = positions.get(positionId);
    ctx.run(`var __pos = JSONfn.parse(${JSON.stringify(liveState(p))}); __pos.turn = ${JSON.stringify(p.turn)};`);
    return { ctx, turn: p.turn };
}

describe('Bug 1: generateMovesFromPieces ignores filters (minimaxDeep levels 1, 2, -2, -4, -5)', () => {
    test('baseline: without filters the classic opening has 20 moves', () => {
        const { ctx } = sandboxWith('classic-vs-classic/opening');
        expect(ctx.run(`generateMovesFromPieces(__pos, 'white').length`)).toBe(20);
    });
    test.failing('a filter keeping one move per piece should leave 10 moves (8 pawns + 2 knights)', () => {
        const { ctx } = sandboxWith('classic-vs-classic/opening');
        const n = ctx.run(`generateMovesFromPieces(__pos, 'white', [{method: (o) => o.allowedMoves.slice(0, 1), options: {}}]).length`);
        expect(n).toBe(10);
    });
    test('the alpha-beta generator does apply the same filter', () => {
        const { ctx } = sandboxWith('classic-vs-classic/opening');
        const n = ctx.run(`generateMovesFromPiecesAlphaBeta(__pos, 'white', [{method: (o) => o.allowedMoves.slice(0, 1), options: {}}]).length`);
        expect(n).toBe(10);
    });
});

describe('Bug 2: minimaxDeep at depth >= 4 ignores the magnifiers it is given (level 6)', () => {
    test.failing('doubling the piece-value weight should double the root score at depth 4', () => {
        const { ctx, turn } = sandboxWith('classic-vs-classic/late-endgame');
        const v1 = ctx.run(`minimaxDeep(__pos, ${JSON.stringify(turn)}, 4, [], [{method: evaluationMagnifierPiece, options: {pieceValue: 1}}], []).value`);
        const { ctx: ctx2 } = sandboxWith('classic-vs-classic/late-endgame');
        const v2 = ctx2.run(`minimaxDeep(__pos, ${JSON.stringify(turn)}, 4, [], [{method: evaluationMagnifierPiece, options: {pieceValue: 2}}], []).value`);
        expect(v2).not.toBe(v1);
    });
    test('at depth 3 the magnifiers are used (control)', () => {
        const { ctx, turn } = sandboxWith('classic-vs-classic/late-endgame');
        const v1 = ctx.run(`minimaxDeep(__pos, ${JSON.stringify(turn)}, 3, [], [{method: evaluationMagnifierPiece, options: {pieceValue: 1}}], []).value`);
        const { ctx: ctx2 } = sandboxWith('classic-vs-classic/late-endgame');
        const v2 = ctx2.run(`minimaxDeep(__pos, ${JSON.stringify(turn)}, 3, [], [{method: evaluationMagnifierPiece, options: {pieceValue: 2}}], []).value`);
        expect(v2).not.toBe(v1);
    });
});

describe('Bug 3: maxNumberOfMovesPerPieceFilter empties pieces that have <= maximum moves', () => {
    const run = (n, maximum) => {
        const ctx = createContext({ seed: 1 });
        return ctx.run(`maxNumberOfMovesPerPieceFilter({allowedMoves: Array.from({length: ${n}}, (_, i) => ({x: i, y: 0})), maximum: ${maximum}, exceptions: []}).length`);
    };
    test('a piece with more than `maximum` moves is cut down to `maximum`', () => {
        expect(run(5, 2)).toBe(2);
    });
    test.failing('a piece with exactly `maximum` moves should keep them', () => {
        expect(run(2, 2)).toBe(2);
    });
    test.failing('a piece with fewer than `maximum` moves should keep them', () => {
        expect(run(1, 2)).toBe(1);
    });
});

describe('Bug 4: minimaxDeep removedTurns excludes nothing once 2+ turns are removed', () => {
    // Remove every root move except one; the remaining one should then be played.
    function setup() {
        const { ctx } = sandboxWith('classic-vs-classic/opening');
        const all = ctx.run(`generateMovesFromPieces(__pos, 'white').map(m => ({pieceCounter: m.pieceCounter, xClicked: m.xClicked, yClicked: m.yClicked}))`);
        const normal = ctx.run(`(function(){ const m = minimaxDeep(JSONfn.parse(JSONfn.stringify(__pos)), 'white', 1, undefined, defaultCharacter(0), []); return [m.pieceCounter, m.xClicked, m.yClicked]; })()`);
        const keep = all.find(m => !(m.pieceCounter === normal[0] && m.xClicked === normal[1] && m.yClicked === normal[2]));
        const removed = all.filter(m => m !== keep);
        return { ctx, keep, removed, normal };
    }
    test('with a single removed turn, that move is excluded', () => {
        const { ctx, normal } = setup();
        const r = ctx.run(`(function(){ const m = minimaxDeep(__pos, 'white', 1, [{pieceCounter: ${normal[0]}, xClicked: ${normal[1]}, yClicked: ${normal[2]}}], defaultCharacter(0), []); return [m.pieceCounter, m.xClicked, m.yClicked]; })()`);
        expect(r).not.toEqual(normal);
    });
    test.failing('with all moves but one removed, the remaining move should be played', () => {
        const { ctx, keep, removed } = setup();
        const r = ctx.run(`(function(){ const m = minimaxDeep(__pos, 'white', 1, ${JSON.stringify(removed)}, defaultCharacter(0), []); return [m.pieceCounter, m.xClicked, m.yClicked]; })()`);
        expect(r).toEqual([keep.pieceCounter, keep.xClicked, keep.yClicked]);
    });
});
