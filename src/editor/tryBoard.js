// A small game for trying out a piece before saving it. It plays with the
// game's own move and effect code, so a piece behaves here as it will in a real game.
(function () {
    const SIZE = 8;

    // Same steps the game takes when it loads a custom piece from a map
    function makeCustomPiece(def, color, x, y) {
        let moves = PieceModel.clone(def.moves);
        if (color === 'black' && def.flipForBlack !== false) {
            moves = moves.map(move => {
                ['x', 'y', 'offsetX', 'offsetY'].forEach(k => { if (move[k] !== undefined) move[k] = -move[k]; });
                return move;
            });
        }
        const picture = PieceModel.byKey(def.imageName);
        const uploaded = color === 'black' && def.blackImageUrl ? def.blackImageUrl : def.imageUrl;
        const piece = {
            x, y, initialX: x, initialY: y, color, moves, name: def.name, isTested: true,
            icon: uploaded || (picture ? color + picture.file : color + 'Pawn.png'),
            value: def.value, posValue: def.posValue
        };
        applyCustomEffects(piece, def);
        return piece;
    }

    function createTryBoard(def) {
        const past = [];
        const board = [];
        for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) board.push({ x, y, light: false });
        const pieces = [
            makeCustomPiece(def, 'white', 3, 5), makeCustomPiece(def, 'black', 4, 1),
            pawnFactory('white', 1, 6), pawnFactory('white', 6, 6), knightFactory('white', 6, 7),
            pawnFactory('black', 1, 2), pawnFactory('black', 3, 2), pawnFactory('black', 6, 3), knightFactory('black', 1, 0)
        ];
        const state = { board, pieces, turn: 'white', won: undefined, message: '', pieceSelected: undefined };

        const at = (x, y) => state.pieces.find(p => p.x === x && p.y === y);
        const snapshot = () => ({
            pieces: state.pieces.map(p => ({ ...p, moves: PieceModel.clone(p.moves) })),
            turn: state.turn, oldMove: state.oldMove
        });

        function clearSelection() {
            closeLights(state.board);
            state.pieceSelected = undefined;
        }

        // Follows the game's own turn order
        function move(x, y) {
            const before = snapshot();
            state.message = '';
            if (!playerMove({ x, y }, state)) {
                clearSelection();
                return false;
            }
            past.push(before);
            changeTurn(state);
            for (let i = state.pieces.length - 1; i >= 0; i--) {
                const piece = state.pieces[i];
                if (piece && piece.color === state.turn && piece.afterEnemyPlayerMove) piece.afterEnemyPlayerMove(state, playerMove);
            }
            return true;
        }

        function legalMoves(color) {
            const found = [];
            state.pieces.filter(p => p.color === color).forEach(piece => {
                lightBoardFE(piece, state, 'light', undefined, true);
                state.board.forEach(sq => { if (sq.light) found.push({ from: { x: piece.x, y: piece.y }, x: sq.x, y: sq.y }); });
            });
            closeLights(state.board);
            return found;
        }

        return {
            size: SIZE, state, at,
            get canUndo() { return past.length > 0; },
            // Returns true when a move was made
            click(x, y) {
                if (state.won) return false;
                const piece = at(x, y);
                const square = state.board.find(sq => sq.x === x && sq.y === y);
                if (state.pieceSelected && square.light) return move(x, y);
                const again = piece && piece === state.pieceSelected;
                clearSelection();
                if (piece && !again) selectPiece({ x, y }, state);
                return false;
            },
            // One random move for whoever's turn it is
            autoMove() {
                if (state.won) return false;
                const options = legalMoves(state.turn);
                while (options.length) {
                    const [pick] = options.splice(Math.floor(Math.random() * options.length), 1);
                    selectPiece(pick.from, state);
                    if (move(pick.x, pick.y)) return true;
                }
                changeTurn(state);
                return false;
            },
            passTurn() { if (!state.won) changeTurn(state); },
            undo() {
                if (!past.length) return;
                Object.assign(state, past.pop(), { won: undefined, message: '' });
                clearSelection();
            }
        };
    }

    window.createTryBoard = createTryBoard;
})();
