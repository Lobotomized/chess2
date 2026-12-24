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

describe('king safety (kingSafety option)', () => {
    test('enemy pieces near a royal are danger, own pieces shelter, distant pieces nothing', () => {
        const ctx = createContext({ seed: 1 });
        const r = ctx.run(`(function(){
            const b = ${BOARD}; const o = CHALLENGER_ENDGAME_OPTIONS.kingSafety; const k = simpleKingFactory('black', 0, 0);
            const far = [k, dragonFactory('white', 7, 7)];
            const near = [k, dragonFactory('white', 1, 2), dragonFactory('white', 2, 1)];
            const one = [k, dragonFactory('white', 1, 2)];
            const shelter = [k, swordsMen('black', 1, 1)];
            const f = ps => challengerMagnifierKingSafety(k, ps, b, 'black', o);
            return [f(far), f(near), f(one), f(shelter), challengerMagnifierKingSafety(dragonFactory('white', 1, 2), near, b, 'white', o)];
        })()`);
        expect(r[0]).toBe(0);
        expect(r[1]).toBeLessThan(r[2]);          // two attackers are worse than twice one (quadratic)
        expect(r[1]).toBeLessThan(2 * r[2]);
        expect(r[2]).toBeLessThan(0);
        expect(r[3]).toBeGreaterThan(0);
        expect(r[4]).toBe(0);                     // non-royal pieces get no term
    });
    test('off by default; on adds one magnifier', () => {
        const ctx = createContext({ seed: 1 });
        expect(ctx.run('CHALLENGER_V1_DEFAULT_OPTIONS.kingSafety')).toBe(false);
        expect(ctx.run('challengerEndgameMagnifiers({kingSafety: true}).length')).toBe(1);
        expect(ctx.run('challengerEndgameMagnifiers({kingSafety: {attack: 0.4}})[0].options.attack')).toBe(0.4);
    });
});

describe('evaluation with incomplete piece data (Dragon has no posValue)', () => {
    test('one NaN term no longer blinds the whole evaluation', () => {
        const ctx = createContext({ seed: 1 });
        const r = ctx.run(`(function(){
            const b = ${BOARD}; const mags = defaultCharacter(0);
            const ps = [simpleKingFactory('white', 0, 7), simpleKingFactory('black', 0, 0), dragonFactory('white', 4, 4), rookFactory('black', 7, 0)];
            return [challengerEvaluate('white', ps, b, mags), challengerV1Evaluate('white', ps, b, mags)];
        })()`);
        expect(Number.isNaN(r[0])).toBe(true);    // the shared sum: NaN
        expect(r[1]).toBeGreaterThan(3);          // v1: Dragon 8 vs Rook 5, times 1.5
    });
    test('the challenger sees a hanging Dragon', () => {
        const ctx = createContext({ seed: 1 });
        const m = ctx.run(`(function(){
            const b = ${BOARD};
            // black Dragon on c8 can jump to a7, where the white Dragon on a2 takes it down the file
            const s = {board: b, turn: 'black', pieces: [simpleKingFactory('white', 7, 7), simpleKingFactory('black', 7, 0),
                dragonFactory('white', 0, 6), dragonFactory('black', 2, 0), swordsMen('white', 5, 6), swordsMen('black', 5, 1)]};
            const legal = challengerGenerateMoves(s, 'black', [], false, CHALLENGER_DEFAULT_FLAGS);
            const mine = s.pieces.filter(p => p.color === 'black');
            const S = challengerV1MakeSearcher('black', b, defaultCharacter(0), [], Object.assign({}, CHALLENGER_DEFAULT_FLAGS), challengerMakeClock(0, 0),
                {repetition: false, lazyEval: false, nullMove: false, lmr: false, futility: false, threatExtension: false});
            const score = x => S.search(x.pieces, 'white', 1, 1, -Infinity, Infinity, null);
            const hang = legal.find(x => mine[x.pieceCounter].icon === 'blackDragon.png' && x.xClicked === 0 && x.yClicked === 1);
            const quiet = legal.find(x => mine[x.pieceCounter].icon === 'blackSwordsmen.png');
            return [score(hang), score(quiet)];
        })()`);
        expect(m[0]).toBeLessThan(m[1] - 5);
    });
});
