// Challenger endgame module (src/AI/challenger/endgame.js): behaviour-based
// royal / immobile detection, lone-royal squeeze and Shroom siege terms.
const { createContext } = require('../tools/ai/harness');

const BOARD = `(function(){ const b = []; for (let x = 0; x <= 7; x++) for (let y = 0; y <= 7; y++) b.push({light: false, x: x, y: y}); return b; })()`;
const SIEGE = { siege: true, repetition: false };

describe('detection by behaviour', () => {
    test('royal = value >= 100; immobile = no moves at all', () => {
        const ctx = createContext({ seed: 1 });
        const r = ctx.run(`[challengerIsRoyal(kingFactory('white', 0, 0)), challengerIsRoyal(queenFactory('white', 0, 0)), challengerIsRoyal(shroomFactory('white', 0, 0)),
            challengerIsImmobile(shroomFactory('white', 0, 0)), challengerIsImmobile(kingFactory('white', 0, 0))]`);
        expect(r).toEqual([true, false, true, true, false]);
    });
    test('both terms are off by default (owner decides go-live)', () => {
        const ctx = createContext({ seed: 1 });
        expect(ctx.run('CHALLENGER_V1_DEFAULT_OPTIONS.mateSqueeze || CHALLENGER_V1_DEFAULT_OPTIONS.siege')).toBe(false);
        expect(ctx.run('challengerEndgameMagnifiers({}).length')).toBe(0);
        expect(ctx.run('challengerEndgameMagnifiers({mateSqueeze: true, siege: true}).length')).toBe(2);
    });
});

describe('lone-royal squeeze', () => {
    test('the lone king in the corner scores worse (for its owner) than in the centre', () => {
        const ctx = createContext({ seed: 1 });
        const r = ctx.run(`(function(){
            const b = ${BOARD}; const o = CHALLENGER_ENDGAME_OPTIONS.loneRoyal;
            const corner = [kingFactory('white', 4, 5), rookFactory('white', 6, 6), kingFactory('black', 0, 0)];
            const centre = [kingFactory('white', 4, 5), rookFactory('white', 6, 6), kingFactory('black', 3, 3)];
            return [challengerMagnifierLoneRoyal(corner[2], corner, b, 'white', o), challengerMagnifierLoneRoyal(centre[2], centre, b, 'white', o)];
        })()`);
        expect(r[0]).toBeLessThan(r[1]);
    });
    test('with the squeeze, K+Q vs K is mated from a central start', () => {
        const ctx = createContext({ seed: 1 });
        ctx.run(require('../tools/ai/positions').ENGINE_HELPERS);
        const won = ctx.run(`(function(){
            const pieces = [kingFactory('white', 1, 6), queenFactory('white', 6, 6), kingFactory('black', 4, 3)];
            for (const p of pieces) p.moved = true;
            const st = {pieces, board: ${BOARD}, turn: 'white'};
            for (let ply = 0; ply < 80 && !st.won; ply++) {
                const m = challengerSafeMove(st, st.turn, {depth: 4, search: {mateSqueeze: true}});
                if (!m || !__applyMove(st, m)) break;
            }
            return st.won || null;
        })()`);
        expect(won).toBe('white');
    });
});

describe('Shroom siege', () => {
    // black: two Shrooms (the bug lose condition), white: king + rook
    const pos = (extra) => `(function(){
        const pieces = [kingFactory('white', 7, 7), shroomFactory('black', 3, 0), shroomFactory('black', 5, 0), ${extra}];
        for (const p of pieces) p.moved = true;
        return {pieces, board: ${BOARD}, turn: 'white'};
    })()`;
    test('an undefended Shroom is captured', () => {
        const ctx = createContext({ seed: 1 });
        const m = ctx.run(`(function(){ const s = ${pos("rookFactory('white', 3, 5), rookFactory('black', 0, 6)")}; const m = challengerChooseMove(s, 'white', {depth: 2, search: ${JSON.stringify(SIEGE)}}); return [m.xClicked, m.yClicked]; })()`);
        expect(m).toEqual([3, 0]);
    });
    test('the Shroom side does not leave a Shroom hanging', () => {
        const ctx = createContext({ seed: 1 });
        const r = ctx.run(`(function(){
            const s = ${pos("rookFactory('white', 3, 5), rookFactory('black', 6, 4)")};
            s.turn = 'black';
            const m = challengerChooseMove(s, 'black', {depth: 3, search: ${JSON.stringify(SIEGE)}});
            // after black's move, can white take a Shroom?
            const after = m.pieces; const st = {pieces: after, board: s.board, turn: 'white'};
            const replies = challengerGenerateMoves(st, 'white', [], false, CHALLENGER_DEFAULT_FLAGS);
            const shroomsBefore = after.filter(p => p.icon.includes('Shroom')).length;
            return replies.some(c => c.pieces.filter(p => p.icon.includes('Shroom')).length < shroomsBefore);
        })()`);
        expect(r).toBe(false);
    });
    test('siege term: an attacked, undefended Shroom is bad for its owner, a defended one less so', () => {
        const ctx = createContext({ seed: 1 });
        const CHALLENGER_SIEGE_TARGET = ctx.run('CHALLENGER_ENDGAME_OPTIONS.siege.perTarget');
        const r = ctx.run(`(function(){
            const b = ${BOARD}; const o = CHALLENGER_ENDGAME_OPTIONS.siege;
            const hang = [kingFactory('white', 7, 7), shroomFactory('black', 3, 0), rookFactory('white', 3, 5)];
            const held = [kingFactory('white', 7, 7), shroomFactory('black', 3, 0), rookFactory('white', 3, 5), rookFactory('black', 0, 0)];
            return [challengerMagnifierSiege(hang[1], hang, b, 'black', o), challengerMagnifierSiege(held[1], held, b, 'black', o)];
        })()`);
        expect(r[0]).toBeLessThan(CHALLENGER_SIEGE_TARGET);
        expect(r[1]).toBeGreaterThan(r[0]);
    });
});
