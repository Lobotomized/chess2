// Slides marked takeOnly: they pass over empty squares but can only end by capturing
const { lightBoardFE, isPositionAttacked } = require('../helperFunctions.js');
const { createContext } = require('../tools/ai/harness');

const board = () => Array.from({ length: 64 }, (_, i) => ({ x: i % 8, y: Math.floor(i / 8) }));
const piece = (color, x, y, moves = []) => ({ color, x, y, moves, icon: color + 'Pawn.png' });
const up = extra => ({ type: 'blockable', repeat: true, x: 0, y: -1, takeOnly: true, ...extra });
const flagged = (state, flag) => state.board.filter(sq => sq[flag]).map(sq => [sq.x, sq.y].join());

function reach(slider, others, minimal = true) {
    const state = { board: board(), pieces: [slider, ...others], turn: slider.color };
    lightBoardFE(slider, state, 'light', undefined, minimal);
    return flagged(state, 'light');
}

describe('slides that only capture', () => {
    it('can take the first enemy in line but never stop on an empty square', () => {
        const slider = piece('white', 3, 6, [up()]);
        expect(reach(slider, [])).toEqual([]);
        for (const minimal of [true, false]) {
            expect(reach(slider, [piece('black', 3, 3), piece('black', 3, 1)], minimal)).toEqual(['3,3']);
            expect(reach(slider, [piece('white', 3, 4), piece('black', 3, 3)], minimal)).toEqual([]);
        }
    });

    it('respects the limit', () => {
        const slider = piece('white', 3, 6, [up({ limit: 3 })]);
        expect(reach(slider, [piece('black', 3, 3)])).toEqual(['3,3']);
        expect(reach(slider, [piece('black', 3, 2)])).toEqual([]);
    });

    it('marks the empty squares it passes as attacked, not as moves', () => {
        const slider = piece('white', 3, 2, [up()]);
        const state = { board: board(), pieces: [slider], turn: 'white' };
        lightBoardFE(slider, state, 'red', 'grey');
        expect(flagged(state, 'red')).toEqual([]);
        expect(flagged(state, 'grey').sort()).toEqual(['3,0', '3,1']);
        expect(isPositionAttacked(state, 'black', 3, 0)).toBe(true);
    });

    it('is not taken for a rook or a queen by the computer player', () => {
        const c = createContext({ seed: 1 });
        const check = takeOnly => c.run(`(() => {
            const p = { icon: 'x', color: 'white', moves: EIGHT_DIRECTIONS.map(([x, y]) => ({ type: 'blockable', repeat: true, x, y, takeOnly: ${takeOnly} })) };
            return [isRook(p), isQueenLike(p)];
        })()`);
        expect(check(false)).toEqual([true, true]);
        expect(check(true)).toEqual([false, false]);
    });
});
