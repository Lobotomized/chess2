// King + Horse vs king (horseAndKingMate in src/AI/forcedAlgorithms.js),
// played through src/webworker.js with the game's own rules.
const { createContext } = require('../tools/ai/harness');
const { ENGINE_HELPERS } = require('../tools/ai/positions');

const STARTS = 12;
const LONGEST_MATE = 11; // moves, with best defence on the 8x8 board

describe('horseAndKingMate', () => {
    let c;

    beforeAll(() => {
        c = createContext({ seed: 7 });
        c.run(ENGINE_HELPERS);
        c.run(`
            var buildPieceModal = function(){};
            var forced = forcedAlgorithms.find(a => a.name === 'horseAndKingMate');
            function makeBoard(w, h){ const b = []; for (let x = 0; x < w; x++) for (let y = 0; y < h; y++) b.push({light: false, x, y}); return b; }
            function makeState(color, king, horse, enemy, w = 8, h = 8){
                const other = giveOppositeColor(color);
                const pieces = [kingFactory(color, ...king), horseFactory(color, ...horse), kingFactory(other, ...enemy)];
                pieces.forEach(p => { p.moved = true; });
                return {pieces, board: makeBoard(w, h), turn: color};
            }
            function randomStart(color, w, h){
                for (;;) {
                    const sq = () => [Math.floor(Math.random() * w), Math.floor(Math.random() * h)];
                    const [k, x, e] = [sq(), sq(), sq()];
                    if (new Set([k, x, e].map(String)).size < 3) continue;
                    if (Math.max(Math.abs(k[0] - e[0]), Math.abs(k[1] - e[1])) <= 1) continue;
                    const st = makeState(color, k, x, e, w, h);
                    if (!areYouChecked(st, color, st.pieces[2])) return st;
                }
            }
            function movesLeft(st, color){
                const f = findHorseMatePieces(st.pieces, color);
                return f ? getHorseMateSolution(st.board).attackerToMove(f.king, f.horse, f.enemyKing) : 0;
            }
            // The lone king picks the legal move that holds out longest (taking the Horse if it can)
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

    test.each([['white', 8, 8], ['black', 8, 8], ['white', 6, 7]])('%s mates on %ix%i in the promised number of moves against best defence', async (color, w, h) => {
        for (let i = 0; i < STARTS; i++) {
            c.run(`var st = randomStart('${color}', ${w}, ${h})`);
            const promised = c.run(`movesLeft(st, '${color}')`);
            expect(promised).toBeGreaterThan(0);
            expect(promised).toBeLessThanOrEqual(LONGEST_MATE);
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

    test('every legal 8x8 position with the attacker to move is a forced mate', () => {
        const { unsolved, longest } = c.run(`(() => {
            const board = makeBoard(8, 8);
            const solution = getHorseMateSolution(board);
            let unsolved = 0, longest = 0;
            for (const k of board) for (const x of board) for (const e of board) {
                if (k === x || x === e || Math.max(Math.abs(k.x - e.x), Math.abs(k.y - e.y)) <= 1) continue;
                const left = solution.attackerToMove(k, x, e);
                if (!left) unsolved++;
                longest = Math.max(longest, left);
            }
            return {unsolved, longest};
        })()`);
        expect(unsolved).toBe(0);
        expect(longest).toBe(LONGEST_MATE);
    });

    test('only runs for king + Horse vs a lone classic king', () => {
        const check = (js) => c.run(`(() => { const s = makeState('white', [2, 2], [4, 4], [6, 7]); ${js}; return forced.checkCondition(s, 'white'); })()`);
        expect(check('')).toBe(true);
        expect(check(`s.pieces.push(pawnFactory('black', 0, 1))`)).toBe(false);
        expect(check(`s.pieces[1] = knightFactory('white', 4, 4)`)).toBe(false);
        expect(check(`s.pieces[1] = queenFactory('white', 4, 4)`)).toBe(false);
        expect(check(`s.pieces[2] = northernKing('black', 6, 7)`)).toBe(false);
        expect(c.run(`forced.checkCondition(makeState('white', [2, 2], [4, 4], [6, 7]), 'black')`)).toBe(false);
    });
});
