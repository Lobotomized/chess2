const M = require('../src/editor/pieceModel.js');

const brush = { tool: 'jump', kind: 'both', reach: 'far', mirror: 'none' };
const spots = moves => moves.map(m => [m.x, m.y].join()).sort();

describe('easy editor piece model', () => {
    it('adds and removes ready-made moves without touching the others', () => {
        const [rook, , , knight] = M.PRESETS;
        const both = M.togglePreset(M.togglePreset([], rook), knight);
        expect(both).toHaveLength(12);
        expect(M.togglePreset(both, rook)).toEqual(knight.moves);
    });

    it('paints jumps, mirrors them and clears them on a second click', () => {
        const all = M.paint([], 1, -2, { ...brush, mirror: 'all' }, 4);
        expect(spots(all)).toEqual(spots(M.PRESETS[3].moves));
        expect(M.paint(all, 1, -2, { ...brush, mirror: 'all' }, 4)).toEqual([]);
        expect(M.paint([], 0, -1, { ...brush, kind: 'take' }, 4)).toEqual([{ type: 'takeMove', x: 0, y: -1 }]);
    });

    it('paints slides the game accepts', () => {
        const slide = { ...brush, tool: 'slide', reach: 'here', kind: 'move' };
        expect(M.paint([], 3, -3, slide, 4)).toEqual([{ type: 'blockable', repeat: true, x: 1, y: -1, limit: 3, impotent: true }]);
        expect(M.paint([], 1, 2, slide, 4)).toBeNull();
    });

    it('paints slides that only capture, in place of an ordinary slide the same way', () => {
        const take = { ...brush, tool: 'slide', reach: 'here', kind: 'take' };
        const moves = M.paint([], 0, -3, take, 4);
        expect(moves).toEqual([{ type: 'blockable', repeat: true, x: 0, y: -1, limit: 3, takeOnly: true }]);
        expect(M.kindOf(moves[0])).toBe('take');
        expect(M.describeMoves(moves)).toEqual(['Slides up to 3 squares forward, only to capture']);
        expect(M.paint(moves, 0, -3, { ...take, kind: 'both' }, 4)).toEqual([{ type: 'blockable', repeat: true, x: 0, y: -1, limit: 3 }]);
        expect(M.paint(moves, 0, -3, take, 4)).toEqual([]);
    });

    it('erases every move that reaches a square', () => {
        const queen = M.PRESETS[2].moves;
        expect(M.paint(queen, 0, -3, { ...brush, tool: 'erase' }, 4)).toHaveLength(7);
    });

    it('settles powers that would no longer make sense', () => {
        const power = { hook: 'afterThisPieceTaken', condition: [], effect: { name: 'morph', settings: { pieceType: 'queenFactory', target: 'previousSquare' } } };
        M.tidyPower(power);
        expect(power.effect).toEqual({ name: 'spawn', settings: { pieceType: 'queenFactory', offsetX: 0, offsetY: 1 } });
        expect(M.freeCheck(power)).toBe(0);
    });

    it('opens pieces from the original editor and saves the same format', () => {
        const saved = {
            _id: 'x', id: 'custom_1', name: 'Old', imageName: 'knightImage', value: 3, posValue: 2,
            moves: [{ type: 'absolute', x: 1, y: 2 }],
            specialMoves: [{ hook: 'afterPieceMove', condition: { name: 'Rank', settings: { rank: 2, axis: 'Vertical' } }, effect: { name: 'morph', settings: { pieceType: 'ladyBugFactory' } } }]
        };
        const piece = M.fromSaved(saved);
        expect(M.describePower(piece.specialMoves[0])).toBe('When this piece moves, if it is 2 squares or more from its start, forward or back, it turns into: Lady Bug');
        const again = M.toSaved(piece, saved.id);
        expect(again).toMatchObject({ id: 'custom_1', name: 'Old', imageName: 'knightImage', moves: saved.moves });
        expect(again.specialMoves[0].condition).toEqual([saved.specialMoves[0].condition]);
        expect(again._id).toBeUndefined();
    });

    it('never copies moves onto your own pieces', () => {
        const { piece, note } = M.copyOf(M.byKey('blindCatImage'), { moves: [{ type: 'allMine' }], friendlyPieceInteraction() {} });
        expect(piece.moves).toEqual([]);
        expect(note).toMatch(/add your own/);
    });

    it('undoes and redoes', () => {
        const history = M.createHistory();
        history.record({ n: 1 });
        expect(history.undo({ n: 2 })).toEqual({ n: 1 });
        expect(history.redo({ n: 1 })).toEqual({ n: 2 });
        expect(history.canRedo).toBe(false);
    });
});
