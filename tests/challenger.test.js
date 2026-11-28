// Challenger bot tests (src/AI/challenger/challenger.js).
const { createContext } = require('../tools/ai/harness');
const { loadPositions } = require('../tools/ai/cases');
const { liveState } = require('../tools/ai/live-pieces');

const positions = new Map(loadPositions().map(p => [p.id, p]));
const ALL_FIXES_OFF = '{fixFilters:false, fixDeepMagnifiers:false, fixMaxMovesFilter:false, fixRemovedTurns:false, safetyFallback:false}';

function sandbox(positionId) {
    const ctx = createContext({ seed: 1 });
    const p = positions.get(positionId);
    ctx.run(`var __str = ${JSON.stringify(liveState(p))}; var __turn = ${JSON.stringify(p.turn)};
             function __fresh(){ const s = JSONfn.parse(__str); s.turn = __turn; return s; }
             function __mv(m){ return m ? [m.pieceCounter, m.xClicked, m.yClicked, String(m.value)] : null; }`);
    return ctx;
}

describe('exact invariant: all fixes off == minimaxDeep (same move, same score)', () => {
    const cases = [
        ['classic-vs-classic/opening', 2], ['bug-vs-classic/middlegame', 2], ['cat-vs-cat/middlegame', 2],
        ['medieval-vs-medieval/middlegame', 2], ['cyborgs-vs-cyborgs/middlegame', 2], ['promoters-vs-bug/endgame', 3],
        ['classic-vs-classic/endgame', 3], ['cat-vs-medieval/endgame', 3], ['cyborgs-vs-cat/endgame', 3],
        ['classic-vs-classic/late-endgame', 4], ['medieval-vs-classic/late-endgame', 4], ['miniChess/start', 3],
        ['mongolianChess/start', 2], ['grandRandomChess/start', 2],
    ];
    for (const [pid, depth] of cases) {
        for (const ch of ['defaultCharacter', 'positionalCharacter']) {
            test(`${pid} depth ${depth} ${ch}`, () => {
                const ctx = sandbox(pid);
                const old = ctx.run(`__mv(minimaxDeep(__fresh(), __turn, ${depth}, undefined, ${ch}(0), []))`);
                const neu = ctx.run(`__mv(challengerChooseMove(__fresh(), __turn, {depth: ${depth}, magnifiers: ${ch}(0), flags: ${ALL_FIXES_OFF}}))`);
                expect(neu).toEqual(old);
            });
        }
    }
});

describe('approved fixes (flags on by default)', () => {
    test('fix 1: filters are applied to the searching side (one move per piece -> 10 moves)', () => {
        const ctx = sandbox('classic-vs-classic/opening');
        const f = `[{method: (o) => o.allowedMoves.slice(0, 1), options: {}}]`;
        expect(ctx.run(`challengerGenerateMoves(__fresh(), 'white', ${f}, false, CHALLENGER_DEFAULT_FLAGS).length`)).toBe(10);
        // ...but not to the opponent's replies (2023 semantics), unless allowEnemy is set
        expect(ctx.run(`challengerGenerateMoves(__fresh(), 'white', ${f}, true, CHALLENGER_DEFAULT_FLAGS).length`)).toBe(20);
        expect(ctx.run(`challengerGenerateMoves(__fresh(), 'white', [{method: (o) => o.allowedMoves.slice(0, 1), options: {}, allowEnemy: true}], true, CHALLENGER_DEFAULT_FLAGS).length`)).toBe(10);
    });
    test('fix 2: depth 4 uses the given magnifiers (doubling the weight doubles the score)', () => {
        const ctx = sandbox('classic-vs-classic/late-endgame');
        const v = (w) => ctx.run(`challengerChooseMove(__fresh(), __turn, {depth: 4, magnifiers: [{method: evaluationMagnifierPiece, options: {pieceValue: ${w}}}]}).value`);
        const v1 = v(1), v2 = v(2);
        expect(v1).not.toBe(0);
        expect(v2).toBeCloseTo(2 * v1, 9);
    });
    test('fix 2: depth 5 really searches 5 plies (more nodes than depth 4)', () => {
        const ctx = sandbox('cyborgs-vs-cat/late-endgame');
        const n = (d) => ctx.run(`challengerChooseMove(__fresh(), __turn, {depth: ${d}, magnifiers: [{method: evaluationMagnifierPiece, options: {pieceValue: 1}}]}).challengerInfo.nodes`);
        expect(n(5)).toBeGreaterThan(n(4));
    });
    test('fix 3: maxNumberOfMovesPerPiece keeps pieces with <= maximum moves', () => {
        const ctx = createContext({ seed: 1 });
        const run = (n, max) => ctx.run(`challengerMaxNumberOfMovesPerPieceFilter({allowedMoves: Array.from({length: ${n}}, (_, i) => i), maximum: ${max}, exceptions: []}).length`);
        expect(run(5, 2)).toBe(2);
        expect(run(2, 2)).toBe(2);
        expect(run(1, 2)).toBe(1);
    });
    test('fix 4: removedTurns excludes every listed move', () => {
        const ctx = sandbox('classic-vs-classic/opening');
        const all = ctx.run(`challengerGenerateMoves(__fresh(), 'white', [], false, CHALLENGER_DEFAULT_FLAGS).map(m => ({pieceCounter: m.pieceCounter, xClicked: m.xClicked, yClicked: m.yClicked}))`);
        const keep = all[5];
        const removed = all.filter(m => m !== keep);
        const r = ctx.run(`__mv(challengerChooseMove(__fresh(), 'white', {depth: 1, removedTurns: ${JSON.stringify(removed)}}))`);
        expect(r.slice(0, 3)).toEqual([keep.pieceCounter, keep.xClicked, keep.yClicked]);
    });
});

describe('never lose for free', () => {
    function legalSet(ctx) {
        return ctx.run(`challengerGenerateMoves(__fresh(), __turn, [], false, CHALLENGER_DEFAULT_FLAGS).map(m => m.pieceCounter + ',' + m.xClicked + ',' + m.yClicked)`);
    }
    test('hard cap: a tiny node budget still returns a legal move and reports the timeout', () => {
        const ctx = sandbox('classic-vs-classic/opening');
        const r = ctx.run(`(function(){ const m = challengerSafeMove(__fresh(), __turn, {depth: 4, maxNodes: 50}); return {mv: __mv(m), info: m.challengerInfo}; })()`);
        expect(r.info.timedOut).toBe(true);
        expect(legalSet(ctx)).toContain(r.mv.slice(0, 3).join(','));
    });
    test('hard cap by time: depth 6 on the opening stops within the limit', () => {
        const ctx = sandbox('classic-vs-classic/opening');
        const t0 = Date.now();
        const r = ctx.run(`(function(){ const m = challengerSafeMove(__fresh(), __turn, {depth: 6, timeLimitMs: 300}); return {mv: __mv(m), info: m.challengerInfo}; })()`);
        expect(Date.now() - t0).toBeLessThan(3000);
        expect(r.info.timedOut).toBe(true);
        expect(legalSet(ctx)).toContain(r.mv.slice(0, 3).join(','));
    });
    test('a crashing evaluation falls back to a legal move instead of no reply', () => {
        const ctx = sandbox('cat-vs-cat/middlegame');
        const r = ctx.run(`(function(){ const bad = [{method: () => { throw new Error('boom'); }, options: {}}];
            const m = challengerSafeMove(__fresh(), __turn, {depth: 2, magnifiers: bad}); return {mv: __mv(m), info: m.challengerInfo}; })()`);
        expect(r.info.fallback).toBe('first-legal-move');
        expect(r.info.error).toMatch(/boom/);
        expect(legalSet(ctx)).toContain(r.mv.slice(0, 3).join(','));
    });
    test('no legal move: returns undefined without throwing', () => {
        const ctx = sandbox('bug-vs-bug/late-endgame');
        expect(ctx.run(`challengerSafeMove(__fresh(), __turn, {depth: 3}) === undefined`)).toBe(true);
    });
});

describe('worker registration (level 201)', () => {
    test('src/webworker.js answers level 201 with a legal move', async () => {
        const ctx = createContext({ seed: 1 });
        const p = positions.get('medieval-vs-medieval/middlegame');
        const msg = `{"state":${liveState(p)},"color":${JSON.stringify(p.turn)},"AIPower":201,"challengerOptions":{"depth":2}}`;
        const res = await ctx.message(msg);
        expect(res.error).toBeUndefined();
        const mv = ctx.get('JSONfn').parse(res.posted[0]);
        expect(typeof mv.pieceCounter).toBe('number');
        expect(mv.challengerInfo.version).toBe('v0');
    });
});
