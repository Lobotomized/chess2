const { applyCustomEffects } = require('../customEffects.js');
const { playerMove } = require('../moveMethods.js');
const { JSONfn } = require('../helperFunctions.js');
const { queenbugFactory, antFactory } = require('../pieces/bugs.js');

const spawnBehind = (pieceType) => ({ name: 'spawn', settings: { target: 'previousSquare', pieceType } });

function game(specialMoves, color, ...others) {
    const piece = { icon: color + 'Knight.png', name: 'Custom', color, x: 4, y: 4, moves: [] };
    applyCustomEffects(piece, { specialMoves });
    const board = [];
    for (let x = 0; x < 8; x++) for (let y = 0; y < 8; y++) board.push({ x, y, light: false });
    // Games copy the state through JSONfn, so the hooks have to survive that
    const state = JSONfn.parse(JSONfn.stringify({ board, pieces: [piece, ...others], turn: color }));
    state.pieceSelected = state.pieces[0];
    return state;
}

const summary = state => state.pieces.map(p => `${p.icon} ${p.x},${p.y}`).sort();
const enemy = (color, x, y) => ({ icon: color + 'Rook.png', color, x, y, moves: [] });

describe('spawn on the square the piece moved from', () => {
    beforeAll(() => Object.assign(global, { queenbugFactory, antFactory }));
    afterAll(() => { delete global.queenbugFactory; delete global.antFactory; });

    ['white', 'black'].forEach(color => {
        [[4, 3], [4, 5], [3, 4], [5, 4]].forEach(([x, y]) => {
            it(`Queen Bug recipe: ${color} lays an ant on ${x},${y}`, () => {
                const state = game([
                    { hook: 'afterPieceMove', effect: spawnBehind('queenbugFactory') },
                    { hook: 'afterPieceMove', effect: { name: 'morph', settings: { pieceType: 'antFactory' } } }
                ], color);
                expect(playerMove({ x, y }, state, true)).toBe(true);
                expect(summary(state)).toEqual([`${color}Ant.png ${x},${y}`, `${color}QueenBug.png 4,4`]);
            });
        });
    });

    it('Brain Bug recipe: only spawns after a capture', () => {
        const recipe = [{ hook: 'afterEnemyPieceTaken', effect: spawnBehind('queenbugFactory') }];
        const capture = game(recipe, 'white', enemy('black', 5, 3));
        playerMove({ x: 5, y: 3 }, capture, true);
        expect(summary(capture)).toEqual(['whiteKnight.png 5,3', 'whiteQueenBug.png 4,4']);

        const quiet = game(recipe, 'white');
        playerMove({ x: 5, y: 3 }, quiet, true);
        expect(summary(quiet)).toEqual(['whiteKnight.png 5,3']);
    });

    it('does not put two pieces on one square', () => {
        const state = game([
            { hook: 'afterPieceMove', effect: spawnBehind('antFactory') },
            { hook: 'afterPieceMove', effect: spawnBehind('queenbugFactory') }
        ], 'white');
        playerMove({ x: 4, y: 3 }, state, true);
        expect(summary(state)).toEqual(['whiteAnt.png 4,4', 'whiteKnight.png 4,3']);
    });

    it('spawning by offset still works, with several on one hook', () => {
        const spawn = offsetX => ({ hook: 'afterPieceMove', effect: { name: 'spawn', settings: { offsetX, offsetY: 1, pieceType: 'antFactory' } } });
        const state = game([spawn(0), spawn(1), spawn(2)], 'white');
        playerMove({ x: 4, y: 3 }, state, true);
        expect(summary(state)).toEqual(['whiteAnt.png 4,2', 'whiteAnt.png 5,2', 'whiteAnt.png 6,2', 'whiteKnight.png 4,3']);
    });
});
