// Challenger bot tests (src/AI/challenger/challenger.js).
const { createContext } = require('../tools/ai/harness');
const { loadPositions } = require('../tools/ai/cases');
const { liveState } = require('../tools/ai/live-pieces');

const positions = new Map(loadPositions().map(p => [p.id, p]));
const ALL_FIXES_OFF = '{engine:"v0", fixFilters:false, fixDeepMagnifiers:false, fixMaxMovesFilter:false, fixRemovedTurns:false, safetyFallback:false}';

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

describe('exact invariant, more shapes: depth 1, removedTurns and filters present', () => {
    const filterJs = `[{method: (o) => o.allowedMoves.slice(0, 1), options: {}}]`;
    for (const pid of ['classic-vs-classic/opening', 'cat-vs-cat/middlegame', 'cyborgs-vs-cat/endgame']) {
        test(`${pid} depth 1`, () => {
            const ctx = sandbox(pid);
            const old = ctx.run(`__mv(minimaxDeep(__fresh(), __turn, 1, undefined, defaultCharacter(0), []))`);
            const neu = ctx.run(`__mv(challengerChooseMove(__fresh(), __turn, {depth: 1, magnifiers: defaultCharacter(0), flags: ${ALL_FIXES_OFF}}))`);
            expect(neu).toEqual(old);
        });
        test(`${pid} depth 2 with one removed turn and filters`, () => {
            const ctx = sandbox(pid);
            const first = ctx.run(`(function(){ const m = challengerGenerateMoves(__fresh(), __turn, [], false, CHALLENGER_DEFAULT_FLAGS)[0]; return {pieceCounter: m.pieceCounter, xClicked: m.xClicked, yClicked: m.yClicked}; })()`);
            const rt = JSON.stringify([first]);
            const old = ctx.run(`__mv(minimaxDeep(__fresh(), __turn, 2, ${rt}, defaultCharacter(0), ${filterJs}))`);
            const neu = ctx.run(`__mv(challengerChooseMove(__fresh(), __turn, {depth: 2, removedTurns: ${rt}, filters: ${filterJs}, magnifiers: defaultCharacter(0), flags: ${ALL_FIXES_OFF}}))`);
            expect(neu).toEqual(old);
        });
    }
});

describe('approved fixes reach the search', () => {
    test('fix 3 is wired in: the shared maxNumberOfMovesPerPieceFilter keeps pieces with <= maximum moves', () => {
        // The filter works on lit squares before playerMove, so compare against
        // reference filters with the intended / the old semantics.
        const ctx = sandbox('cat-vs-cat/middlegame');
        const max = 2;
        const gen = (filterJs, flagsJs) => ctx.run(`challengerGenerateMoves(__fresh(), __turn, ${filterJs}, false, ${flagsJs}).map(m => m.pieceCounter + ',' + m.xClicked + ',' + m.yClicked)`);
        const shared = `[{method: maxNumberOfMovesPerPieceFilter, options: {maximum: ${max}, exceptions: []}}]`;
        const intended = `[{method: (o) => o.allowedMoves.slice(0, ${max}), options: {}}]`;
        const oldSem = `[{method: (o) => o.allowedMoves.length > ${max} ? o.allowedMoves.slice(0, ${max}) : [], options: {}}]`;
        const fixed = gen(shared, 'CHALLENGER_DEFAULT_FLAGS');
        const unfixed = gen(shared, 'Object.assign({}, CHALLENGER_DEFAULT_FLAGS, {fixMaxMovesFilter: false})');
        expect(fixed).toEqual(gen(intended, 'CHALLENGER_DEFAULT_FLAGS'));
        expect(unfixed).toEqual(gen(oldSem, 'CHALLENGER_DEFAULT_FLAGS'));
        expect(fixed).not.toEqual(unfixed); // the position has pieces with few moves
    });
    test('fix 1 reaches challengerChooseMove: a filter allowing one piece only decides the move', () => {
        const ctx = sandbox('cat-vs-cat/middlegame');
        const target = ctx.run(`(function(){ const ms = challengerGenerateMoves(__fresh(), __turn, [], false, CHALLENGER_DEFAULT_FLAGS); return ms[ms.length - 1].pieceCounter; })()`);
        const f = `[{method: (o) => o.piecesCounter === ${target} ? o.allowedMoves : [], options: {}}]`;
        const r = ctx.run(`__mv(challengerChooseMove(__fresh(), __turn, {depth: 2, filters: ${f}}))`);
        expect(r[0]).toBe(target);
    });
    test('depth given as a string or fraction is floored when fixDeepMagnifiers is on', () => {
        const ctx = sandbox('cyborgs-vs-cat/endgame');
        const a = ctx.run(`__mv(challengerChooseMove(__fresh(), __turn, {depth: 3, search: {repetition: false}}))`); // same position thrice: no repetition memory
        const b = ctx.run(`__mv(challengerChooseMove(__fresh(), __turn, {depth: "3", search: {repetition: false}}))`); // same position thrice: no repetition memory
        const c = ctx.run(`__mv(challengerChooseMove(__fresh(), __turn, {depth: 3.5, search: {repetition: false}}))`); // same position thrice: no repetition memory
        expect(b).toEqual(a);
        expect(c).toEqual(a);
    });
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
    test('a piece hook that throws during move generation still yields a move playerMove accepts', () => {
        const ctx = sandbox('cat-vs-cat/middlegame');
        // make the first own piece that has a move throw from afterPieceMove
        const r = ctx.run(`(function(){
            const s = __fresh();
            const own = s.pieces.filter(p => p.color === __turn);
            let victim = null;
            for (const p of own) { lightBoardFE(p, {pieces: s.pieces, board: s.board, turn: __turn}, 'allowedMove', undefined, true); if (s.board.some(q => q.allowedMove)) { victim = p; break; } }
            victim.afterPieceMove = function(){ throw new Error('hook boom'); };
            const m = challengerSafeMove(s, __turn, {depth: 2});
            const moverOk = m && own[m.pieceCounter] !== victim;
            return {info: m.challengerInfo, moverOk: moverOk};
        })()`);
        expect(r.info.fallback).toBe('first-accepted-square');
        expect(r.info.error).toMatch(/hook boom/);
        expect(r.moverOk).toBe(true);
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
        expect(mv.challengerInfo.version).toBe('v1');
        expect(mv.challengerInfo.engine).toBe('v1');
    });
    test('an unknown AICharacter still gets a reply (falls back to defaultCharacter)', async () => {
        const ctx = createContext({ seed: 1 });
        const p = positions.get('cyborgs-vs-cat/endgame');
        const msg = `{"state":${liveState(p)},"color":${JSON.stringify(p.turn)},"AIPower":201,"AICharacter":"noSuchCharacter","challengerOptions":{"depth":2}}`;
        const res = await ctx.message(msg);
        expect(res.error).toBeUndefined();
        expect(res.posted.length).toBe(1);
    });
});

describe('difficulty levels from the challenger (build step 12)', () => {
    test.each([202, 203])('level %i answers with a legal move', async (level) => {
        const ctx = createContext({ seed: 3 });
        const p = positions.get('classic-vs-classic/middlegame');
        const msg = `{"state":${liveState(p)},"color":${JSON.stringify(p.turn)},"AIPower":"${level}","challengerOptions":{"timeLimitMs":800,"softTimeMs":300}}`;
        const res = await ctx.message(msg);
        expect(res.error).toBeUndefined();
        const mv = ctx.get('JSONfn').parse(res.posted[0]);
        ctx.run(`var __s = JSONfn.parse(${JSON.stringify(liveState(p))}); __s.turn = ${JSON.stringify(p.turn)};`);
        const legal = ctx.run(`challengerGenerateMoves(__s, __s.turn, [], false, CHALLENGER_DEFAULT_FLAGS).map(x => x.pieceCounter + ',' + x.xClicked + ',' + x.yClicked)`);
        expect(legal).toContain(mv.pieceCounter + ',' + mv.xClicked + ',' + mv.yClicked);
    });
    test('a forced mistake picks another move verified within the margin, never a losing one', () => {
        const ctx = sandbox('medieval-vs-medieval/middlegame');
        const r = ctx.run(`(function(){
            const best = challengerChooseMove(__fresh(), __turn, {depth: 2, search: {repetition: false}});
            const m = challengerChooseMove(__fresh(), __turn, {depth: 2, search: {repetition: false}, mistake: {chance: 1, margin: 3}});
            return {info: m.challengerInfo.mistake, same: m.xClicked === best.xClicked && m.yClicked === best.yClicked && m.pieceCounter === best.pieceCounter};
        })()`);
        expect(r.info).not.toBeNull();
        if (!r.info.rejected) {
            expect(r.info.score).toBeGreaterThanOrEqual(r.info.best - 3);
            expect(r.same).toBe(false);
        } else {
            expect(r.same).toBe(true); // verification failed: the best move is kept
        }
    });
    test('level 201 never makes deliberate mistakes', () => {
        const ctx = createContext({ seed: 1 });
        expect(ctx.run('CHALLENGER_LEVEL_PRESETS[201].mistake')).toBeUndefined();
    });
    test('level 201 from the menu (preset only, step 4 on) answers with a legal move', async () => {
        const ctx = createContext({ seed: 5 });
        expect(ctx.run('JSON.stringify(CHALLENGER_LEVEL_PRESETS[201].search)')).toBe('{"nullMove":true,"lmr":true,"futility":true}');
        const p = positions.get('cyborgs-vs-cat/endgame');
        const msg = `{"state":${liveState(p)},"color":${JSON.stringify(p.turn)},"AIPower":201}`;
        const res = await ctx.message(msg);
        expect(res.error).toBeUndefined();
        const mv = ctx.get('JSONfn').parse(res.posted[0]);
        ctx.run(`var __s = JSONfn.parse(${JSON.stringify(liveState(p))}); __s.turn = ${JSON.stringify(p.turn)};`);
        const legal = ctx.run(`challengerGenerateMoves(__s, __s.turn, [], false, CHALLENGER_DEFAULT_FLAGS).map(x => x.pieceCounter + ',' + x.xClicked + ',' + x.yClicked)`);
        expect(legal).toContain(mv.pieceCounter + ',' + mv.xClicked + ',' + mv.yClicked);
        expect(mv.challengerInfo.depthCompleted).toBeGreaterThanOrEqual(1);
    }, 20000);
});
