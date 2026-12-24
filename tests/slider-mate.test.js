// King + queen-like or rook-like piece vs king (sliderAndKingMate in src/AI/forcedAlgorithms.js),
// played through src/webworker.js with the game's own rules.
const { createContext } = require('../tools/ai/harness');
const { ENGINE_HELPERS } = require('../tools/ai/positions');

const STARTS = 6;

// Every queen-like and rook-like piece in the game: [factory, longest mate on 8x8 with best defence]
const PIECES = [
    ['queenFactory', 10],
    ['horseFactory', 11],
    ['cutecatFactory', 10],
    ['scarycatFactory', 14],
    ['starManWeakFactory', 18],
    ['starManMidFactory', 14],
    ['starManExpertFactory', 11],
    ['rookFactory', 16],
    ['shield', 22],
];

// Rooks that slide at most this many squares: [reach, longest 8x8 mate, legal 8x8 positions with no forced mate]
const SLOW_ROOKS = [
    [1, 0, 211368], // can never force mate
    [2, 29, 7860],
    [3, 20, 0],
    [4, 17, 0],
    [5, 17, 0],
    [6, 16, 0],
];

describe('sliderAndKingMate', () => {
    let c;

    beforeAll(() => {
        c = createContext({ seed: 7 });
        c.run(ENGINE_HELPERS);
        c.run(`
            var buildPieceModal = function(){};
            // A custom rook-like piece, built like customMap in boardGeneration.js builds one
            const slowRook = (reach) => (color, x, y) => {
                const piece = {color, x, y, initialX: x, initialY: y, name: 'Slow rook', icon: '/uploads/slow.png', value: 3, posValue: 2,
                    moves: [[0, -1], [0, 1], [-1, 0], [1, 0]].map(([mx, my]) => ({type: 'blockable', repeat: true, x: mx, y: my, limit: reach}))};
                applyCustomEffects(piece, {moves: piece.moves});
                return piece;
            };
            for (let reach = 1; reach <= 6; reach++) globalThis['slowRook' + reach] = slowRook(reach);
            var forced = forcedAlgorithms.find(a => a.name === 'sliderAndKingMate');
            function makeBoard(w, h){ const b = []; for (let x = 0; x < w; x++) for (let y = 0; y < h; y++) b.push({light: false, x, y}); return b; }
            function makeState(name, color, king, piece, enemy, w = 8, h = 8){
                const other = giveOppositeColor(color);
                const pieces = [kingFactory(color, ...king), globalThis[name](color, ...piece), kingFactory(other, ...enemy)];
                pieces.forEach(p => { p.moved = true; });
                return {pieces, board: makeBoard(w, h), turn: color};
            }
            function randomStart(name, color, w, h){
                for (;;) {
                    const sq = () => [Math.floor(Math.random() * w), Math.floor(Math.random() * h)];
                    const [k, x, e] = [sq(), sq(), sq()];
                    if (new Set([k, x, e].map(String)).size < 3) continue;
                    if (Math.max(Math.abs(k[0] - e[0]), Math.abs(k[1] - e[1])) <= 1) continue;
                    const st = makeState(name, color, k, x, e, w, h);
                    if (!areYouChecked(st, color, st.pieces[2]) && movesLeft(st, color)) return st;
                }
            }
            function movesLeft(st, color){
                const f = findSliderMatePieces(st.pieces, color);
                return f ? getSliderMateSolution(st.board, f.slider).attackerToMove(f.king, f.slider, f.enemyKing) : 0;
            }
            // The lone king picks the legal move that holds out longest (taking the piece if it can)
            function defend(st, color){
                let best = null, bestLeft = -1;
                for (const m of __legalMoves(st)) {
                    const copy = JSONfn.parse(JSONfn.stringify(st));
                    copy.pieceSelected = copy.pieces.find(p => p.color === st.turn);
                    if (!playerMove({x: m.xClicked, y: m.yClicked}, copy, true)) continue;
                    if (areYouChecked(copy, color, copy.pieces.find(p => p.color === st.turn))) continue;
                    const left = movesLeft(copy, color) || Infinity;
                    if (left > bestLeft) { best = m; bestLeft = left; }
                }
                return best;
            }
        `);
    });

    async function botMove(color) {
        const bot = JSON.stringify({ algorithm: 'minimaxAlphaBeta', depth: 1, useRandomlyRemove: true, magnifiers: [{ name: 'Piece', options: { pieceValue: 1 } }] });
        const msg = c.run(`JSONfn.stringify({state: st, color: '${color}', AIPower: 'customEvolution', customEvolutionWhite: ${JSON.stringify(bot)}, customEvolutionBlack: ${JSON.stringify(bot)}})`);
        const { posted, error } = await c.message(msg);
        if (error) throw error;
        const { pieceCounter, xClicked, yClicked } = JSON.parse(posted[0]);
        return JSON.stringify({ pieceCounter, xClicked, yClicked });
    }

    const games = [...PIECES, ...SLOW_ROOKS.slice(1).map(([reach]) => ['slowRook' + reach])].flatMap(([name]) => [[name, 'white', 8, 8], [name, 'black', 8, 8], [name, 'white', 6, 7]]);
    test.each(games)('%s: %s mates on %ix%i in the promised number of moves against best defence', async (name, color, w, h) => {
        for (let i = 0; i < STARTS; i++) {
            c.run(`var st = randomStart('${name}', '${color}', ${w}, ${h})`);
            const promised = c.run(`movesLeft(st, '${color}')`);
            expect(promised).toBeGreaterThan(0);
            let played = 0;
            while (!c.run('st.won') && played < promised) {
                c.run('st.pieces.sort(() => 0.5 - Math.random())'); // the game shuffles the pieces every turn
                expect(c.run(`__applyMove(st, ${await botMove(color)})`)).toBe(true);
                played++;
                if (!c.run('st.won')) expect(c.run(`__applyMove(st, defend(st, '${color}'))`)).toBe(true);
            }
            expect(c.run('st.won')).toBe(color);
            expect(played).toBe(promised);
        }
    }, 120000);

    // Counts every legal 8x8 position with the attacker to move
    function solveAll(name) {
        return c.run(`(() => {
            const board = makeBoard(8, 8);
            const st = {board, pieces: [${name}('white', 0, 0), kingFactory('white', 0, 0)]};
            const [piece, king] = st.pieces;
            const solution = getSliderMateSolution(board, ${name}('white', 0, 0));
            let unsolved = 0, longest = 0;
            for (const k of board) for (const x of board) for (const e of board) {
                if (k === x || x === e || Math.max(Math.abs(k.x - e.x), Math.abs(k.y - e.y)) <= 1) continue;
                piece.x = x.x; piece.y = x.y; king.x = k.x; king.y = k.y;
                if (areYouCheckedWithoutTempMoves(st, 'white', e)) continue; // not a legal position with white to move
                const left = solution.attackerToMove(k, x, e);
                if (!left) unsolved++;
                longest = Math.max(longest, left);
            }
            return {unsolved, longest};
        })()`);
    }

    test.each(PIECES)('%s: every legal 8x8 position is a forced mate, in %i moves at most', (name, longestMate) => {
        expect(solveAll(name)).toEqual({ unsolved: 0, longest: longestMate });
    });

    test.each(SLOW_ROOKS)('rook with reach %i: longest 8x8 mate is %i moves, %i positions have none', (reach, longestMate, noMate) => {
        expect(solveAll('slowRook' + reach)).toEqual({ unsolved: noMate, longest: longestMate });
    });

    test('leaves the move to the normal search when there is no forced mate', async () => {
        c.run(`var st = makeState('slowRook1', 'white', [2, 2], [4, 4], [6, 7])`);
        expect(c.run(`forced.checkCondition(st, 'white')`)).toBe(false);
        expect(c.run(`__applyMove(st, ${await botMove('white')})`)).toBe(true);
    });

    test('only runs for king + queen-like or rook-like piece vs a lone classic king', () => {
        const check = (js) => c.run(`(() => { const s = makeState('horseFactory', 'white', [2, 2], [4, 4], [6, 7]); ${js}; return forced.checkCondition(s, 'white'); })()`);
        expect(check('')).toBe(true);
        expect(check(`s.pieces.push(pawnFactory('black', 0, 1))`)).toBe(false);
        expect(check(`s.pieces[1] = knightFactory('white', 4, 4)`)).toBe(false);
        expect(check(`s.pieces[1] = queenFactory('white', 4, 4)`)).toBe(true);
        expect(check(`s.pieces[1] = rookFactory('white', 4, 4)`)).toBe(true);
        expect(check(`s.pieces[1] = bishopFactory('white', 4, 4)`)).toBe(false);
        expect(check(`s.pieces[1] = dragonFactory('white', 4, 4)`)).toBe(false);
        expect(check(`s.pieces[1].moves[0].limit = 1`)).toBe(true); // reach may differ per direction
        expect(check(`s.pieces[1].moves[0].impotent = true`)).toBe(false);
        expect(check(`s.pieces[2] = northernKing('black', 6, 7)`)).toBe(false);
        expect(c.run(`forced.checkCondition(makeState('horseFactory', 'white', [2, 2], [4, 4], [6, 7]), 'black')`)).toBe(false);
    });

    test('mates in time when the king and rook could still castle', async () => {
        c.run(`var st = makeState('rookFactory', 'white', [4, 7], [7, 7], [3, 3]); st.pieces.forEach(p => { p.moved = false; });`);
        const promised = c.run(`movesLeft(st, 'white')`);
        let played = 0;
        while (!c.run('st.won') && played < promised) {
            expect(c.run(`__applyMove(st, ${await botMove('white')})`)).toBe(true);
            played++;
            if (!c.run('st.won')) expect(c.run(`__applyMove(st, defend(st, 'white'))`)).toBe(true);
        }
        expect(c.run('st.won')).toBe('white');
    });
});
