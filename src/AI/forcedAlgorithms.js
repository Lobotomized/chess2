function isKing(p) {
    if (p.icon && p.icon.includes('King')) return true;
    if (p.icon && p.icon.includes('Crystal')) return true;
    if (!p.value || p.value <= 500) return false;
    
    if (!p.moves) return true;
    if (p.moves.length > 8) return false;
    for (let m of p.moves) {
        if (m.repeat) return false;
        let mx = m.x || 0;
        let my = m.y || 0;
        if (Math.abs(mx) > 1 || Math.abs(my) > 1) return false;
        if (m.limit && m.limit > 1) return false;
    }
    return true;
}

function isRook(p) {
    if (p.icon && p.icon.includes('Rook')) return true;
    if (!p.moves) return false;
    
    let hasUp = false;
    let hasDown = false;
    let hasLeft = false;
    let hasRight = false;
    
    for (let m of p.moves) {
        if (m.repeat && (!m.limit || m.limit >= 7) && !m.impotent) {
            if (m.x === 0 && m.y === -1) hasUp = true;
            if (m.x === 0 && m.y === 1) hasDown = true;
            if (m.x === -1 && m.y === 0) hasLeft = true;
            if (m.x === 1 && m.y === 0) hasRight = true;
        }
    }
    
    return hasUp && hasDown && hasLeft && hasRight;
}

const EIGHT_DIRECTIONS = [[0, -1], [0, 1], [-1, 0], [1, 0], [-1, -1], [1, 1], [-1, 1], [1, -1]];

// How far a queen-like piece slides in each of EIGHT_DIRECTIONS, or null for any other piece.
// Queen-like pieces slide in all eight directions and do nothing else; only the distance
// differs, such as the Queen (no limit), the Horse (3) or the Scary Cat (2).
function queenLikeReach(p) {
    if (!p.moves || p.moves.length !== 8 || p.conditionalMoves) return null;
    const reach = EIGHT_DIRECTIONS.map(([x, y]) => {
        const slide = p.moves.find(m =>
            m.x === x && m.y === y && m.type === 'blockable' && m.repeat &&
            !m.impotent && !m.offsetX && !m.offsetY && !m.missedSquareX && !m.missedSquareY
        );
        return slide ? slide.limit || Infinity : 0;
    });
    return reach.includes(0) ? null : reach;
}

function isQueenLike(p) {
    return queenLikeReach(p) !== null;
}

// The classic King. Other royal pieces have no checkmate or have extra ways to win.
function isClassicKing(p) {
    return p.icon === p.color + 'King.png' && !!p.moves && p.moves.length === 8 &&
        EIGHT_DIRECTIONS.every(([x, y]) => p.moves.some(m => m.x === x && m.y === y && m.type === 'absolute' && !m.impotent));
}

// Solves king + queen-like piece vs king for a whole board, working backwards from every checkmate.
// Squares are numbered by their place in the list of squares; a position is (my king, my queen-like piece, enemy king).
//   attackerToMove[position] = moves until mate with best play, 0 if there is no forced mate
//   defenderToMove[position] = the same after the attacker has moved, 1 being checkmate on the board
function solveQueenLikeMate(squares, reach) {
    const n = squares.length;
    const numberOf = new Map(squares.map((sq, i) => [sq.x + ',' + sq.y, i]));
    const position = (king, queenLike, enemy) => (king * n + queenLike) * n + enemy;

    // raysOf(reach)[square] = for each direction, the squares a slider passes through in order
    const raysOf = (reach) => squares.map(sq => EIGHT_DIRECTIONS.map(([dx, dy], direction) => {
        const ray = [];
        for (let step = 1; step <= reach[direction]; step++) {
            const next = numberOf.get((sq.x + dx * step) + ',' + (sq.y + dy * step));
            if (next === undefined) break;
            ray.push(next);
        }
        return ray;
    }));
    const rays = raysOf(reach);
    const kingSteps = raysOf(EIGHT_DIRECTIONS.map(() => 1)).map(fromSquare => fromSquare.filter(ray => ray.length).map(ray => ray[0]));
    const touching = new Uint8Array(n * n);
    kingSteps.forEach((steps, from) => steps.forEach(to => { touching[from * n + to] = 1; }));

    // Squares the queen-like piece attacks when only the attacking king can stand in its way
    const attacks = new Uint8Array(n * n * n);
    for (let king = 0; king < n; king++) {
        for (let queenLike = 0; queenLike < n; queenLike++) {
            for (const ray of rays[queenLike]) {
                for (const to of ray) {
                    if (to === king) break;
                    attacks[position(king, queenLike, to)] = 1;
                }
            }
        }
    }

    const attackerToMove = new Uint8Array(n * n * n);
    const defenderToMove = new Uint8Array(n * n * n);

    // Moves until mate if every defender move is already solved, otherwise 0
    function solveDefender(king, queenLike, enemy, round) {
        let canMove = false;
        for (const to of kingSteps[enemy]) {
            if (touching[king * n + to] || attacks[position(king, queenLike, to)]) continue;
            canMove = true;
            if (to === queenLike || !attackerToMove[position(king, queenLike, to)]) return 0;
        }
        if (canMove) return round;
        return attacks[position(king, queenLike, enemy)] ? round : 0; // no move and no check is a stalemate
    }

    function solveAttacker(king, queenLike, enemy) {
        for (const to of kingSteps[king]) {
            if (to !== queenLike && to !== enemy && !touching[to * n + enemy] && defenderToMove[position(to, queenLike, enemy)]) return true;
        }
        for (const ray of rays[queenLike]) {
            for (const to of ray) {
                if (to === king || to === enemy) break;
                if (defenderToMove[position(king, to, enemy)]) return true;
            }
        }
        return false;
    }

    // Round r finds every position that is mate in r
    for (let round = 1, changed = true; changed && round < 255; round++) {
        changed = false;
        for (const defending of [true, false]) {
            const table = defending ? defenderToMove : attackerToMove;
            for (let king = 0; king < n; king++) {
                for (let queenLike = 0; queenLike < n; queenLike++) {
                    if (queenLike === king) continue;
                    for (let enemy = 0; enemy < n; enemy++) {
                        const at = position(king, queenLike, enemy);
                        if (table[at] || enemy === king || enemy === queenLike || touching[king * n + enemy]) continue;
                        const solved = defending ? solveDefender(king, queenLike, enemy, round) : solveAttacker(king, queenLike, enemy);
                        if (solved) {
                            table[at] = round;
                            changed = true;
                        }
                    }
                }
            }
        }
    }

    const lookup = (table) => (king, queenLike, enemy) => {
        const at = [king, queenLike, enemy].map(p => numberOf.get(p.x + ',' + p.y));
        return at.includes(undefined) ? 0 : table[position(...at)];
    };
    return { attackerToMove: lookup(attackerToMove), defenderToMove: lookup(defenderToMove) };
}

// Solving takes a moment, so the last board and piece are kept for the rest of the game
const QUEEN_LIKE_MATE_MAX_SQUARES = 100;
let queenLikeMateKey = null;
let queenLikeMateSolution = null;
function getQueenLikeMateSolution(board, queenLike) {
    const reach = queenLikeReach(queenLike);
    const key = reach.join(',') + ' ' + board.map(sq => sq.x + ',' + sq.y).join(' ');
    if (key !== queenLikeMateKey) {
        queenLikeMateSolution = solveQueenLikeMate(board, reach);
        queenLikeMateKey = key;
    }
    return queenLikeMateSolution;
}

// The three pieces of king + queen-like piece vs king, or null if the board holds anything else
function findQueenLikeMatePieces(pieces, color) {
    if (pieces.length !== 3) return null;
    const king = pieces.find(p => p.color === color && isClassicKing(p));
    const queenLike = pieces.find(p => p.color === color && isQueenLike(p));
    const enemyKing = pieces.find(p => p.color !== color && isClassicKing(p));
    return king && queenLike && enemyKing ? { king, queenLike, enemyKing } : null;
}

const forcedAlgorithms = [
    {
        name: 'ladderMateTwoRooks',
        checkCondition: function(state, color) { 
            let myPieces = state.pieces.filter(p => p.color === color);
            let enemyPieces = state.pieces.filter(p => p.color !== color);
            
            let myRooks = myPieces.filter(p => isRook(p));
            let enemyKing = enemyPieces.filter(p => isKing(p));
            
            if (myRooks.length < 2 || enemyKing.length !== 1) return false;
            
            let r1 = myRooks[0];
            let r2 = myRooks[1];
            let k = enemyKing[0];
            
            let targetY = k.y < 4 ? 0 : 7;
            
            let minY = Math.min(r1.y, r2.y, k.y, targetY);
            let maxY = Math.max(r1.y, r2.y, k.y, targetY);
            let minX = Math.min(r1.x, r2.x, k.x);
            let maxX = Math.max(r1.x, r2.x, k.x);
            
            let otherPieces = state.pieces.filter(p => p !== r1 && p !== r2 && p !== k);
            
            let isBlocked = otherPieces.some(p => 
                p.x >= minX && p.x <= maxX && 
                p.y >= minY && p.y <= maxY
            );
            
            return !isBlocked;
        },
        execute: function(state, color, depth, removedTurns, mags, filters) { 
            // Use alpha-beta move generator to get all legal moves
            let moves = generateMovesFromPiecesAlphaBeta(state, color, filters);
            if (!moves || moves.length === 0) return null;
            
            let myPieces = state.pieces.filter(p => p.color === color);
            let oldEnemyKing = state.pieces.find(p => p.color !== color && isKing(p));
            
            let targetY = oldEnemyKing.y < 4 ? 0 : 7;
            let pushDirection = targetY === 0 ? -1 : 1;
            
            let bestMove = moves[0];
            let bestScore = -Infinity;
            
            for (let m of moves) {
                if (m.won === color) return m; // Immediate checkmate
                if (m.won) continue; // Skip moves that draw or lose
                
                let newMyPieces = m.pieces.filter(p => p.color === color);
                let newEnemyPieces = m.pieces.filter(p => p.color !== color);
                
                let newMyRooks = newMyPieces.filter(p => isRook(p));
                let newEnemyKing = newEnemyPieces.find(p => isKing(p));
                
                if (!newEnemyKing || newMyRooks.length < 2) continue;
                
                let wallY = newEnemyKing.y - pushDirection;
                let checkY = newEnemyKing.y;
                
                let score = 0;
                
                // Penalty if any rook is under attack by the king (distance <= 1)
                let isRook1Attacked = Math.abs(newMyRooks[0].x - newEnemyKing.x) <= 1 && Math.abs(newMyRooks[0].y - newEnemyKing.y) <= 1;
                let isRook2Attacked = Math.abs(newMyRooks[1].x - newEnemyKing.x) <= 1 && Math.abs(newMyRooks[1].y - newEnemyKing.y) <= 1;
                if (isRook1Attacked) score -= 10000;
                if (isRook2Attacked) score -= 10000;
                
                // Reward rooks being on different X files to avoid blocking
                if (newMyRooks[0].x !== newMyRooks[1].x) score += 1000;
                
                // Evaluate formation cost (how many Y-steps away from perfect wall+check formation)
                let costFormation1 = Math.abs(newMyRooks[0].y - wallY) + Math.abs(newMyRooks[1].y - checkY);
                let costFormation2 = Math.abs(newMyRooks[1].y - wallY) + Math.abs(newMyRooks[0].y - checkY);
                let bestFormationCost = Math.min(costFormation1, costFormation2);
                
                // Heavily penalize being out of formation, smoothly pulling them into position
                score -= bestFormationCost * 500;
                
                // Reward forming the wall
                let hasWall = (newMyRooks[0].y === wallY || newMyRooks[1].y === wallY);
                if (hasWall) score += 5000;
                
                // Reward delivering check (best if wall is already present)
                let hasCheck = (newMyRooks[0].y === checkY || newMyRooks[1].y === checkY);
                if (hasWall && hasCheck) score += 4000; 
                else if (hasCheck) score += 2000; 
                
                // Tiebreaker 1: maximize distance from King on X axis to stay safe
                let distX = Math.abs(newMyRooks[0].x - newEnemyKing.x) + Math.abs(newMyRooks[1].x - newEnemyKing.x);
                score += distX * 10;
                
                // Discourage moving the King unless necessary
                let pieceMoved = myPieces[m.pieceCounter];
                if (pieceMoved && isKing(pieceMoved)) {
                    score -= 500;
                }
                
                if (score > bestScore) {
                    bestScore = score;
                    bestMove = m;
                }
            }
            
            return bestMove;
        }
    },
    {
        name: 'queenLikeAndKingMate',
        checkCondition: function(state, color) {
            const found = findQueenLikeMatePieces(state.pieces, color);
            if (!found || state.board.length > QUEEN_LIKE_MATE_MAX_SQUARES) return false;
            return getQueenLikeMateSolution(state.board, found.queenLike).attackerToMove(found.king, found.queenLike, found.enemyKing) > 0;
        },
        execute: function(state, color, depth, removedTurns, mags, filters) {
            // The bot's filters are left out on purpose: they could remove the only move that keeps the mate
            const moves = generateMovesFromPiecesAlphaBeta(state, color);
            const solution = getQueenLikeMateSolution(state.board, findQueenLikeMatePieces(state.pieces, color).queenLike);

            let bestMove = moves[0];
            let bestDistance = Infinity;
            for (let m of moves) {
                if (m.won === color) return m;
                const found = findQueenLikeMatePieces(m.pieces, color);
                const distance = found && solution.defenderToMove(found.king, found.queenLike, found.enemyKing);
                if (distance && distance < bestDistance) {
                    bestDistance = distance;
                    bestMove = m;
                }
            }
            return bestMove;
        }
    },
];
