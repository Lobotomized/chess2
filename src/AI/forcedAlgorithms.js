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
        if (m.repeat && (!m.limit || m.limit >= 7) && !m.impotent && !m.takeOnly) {
            if (m.x === 0 && m.y === -1) hasUp = true;
            if (m.x === 0 && m.y === 1) hasDown = true;
            if (m.x === -1 && m.y === 0) hasLeft = true;
            if (m.x === 1 && m.y === 0) hasRight = true;
        }
    }
    
    return hasUp && hasDown && hasLeft && hasRight;
}

const EIGHT_DIRECTIONS = [[0, -1], [0, 1], [-1, 0], [1, 0], [-1, -1], [1, 1], [-1, 1], [1, -1]];

// How far a piece slides in each of EIGHT_DIRECTIONS, 0 where it can't,
// or null if it has any move that isn't a plain slide.
function sliderReach(p) {
    if (!p.moves || !p.moves.length || p.conditionalMoves) return null;
    const reach = EIGHT_DIRECTIONS.map(() => 0);
    for (let m of p.moves) {
        const direction = EIGHT_DIRECTIONS.findIndex(([x, y]) => m.x === x && m.y === y);
        const isPlainSlide = m.type === 'blockable' && m.repeat && !m.impotent && !m.takeOnly &&
            !m.offsetX && !m.offsetY && !m.missedSquareX && !m.missedSquareY;
        if (direction === -1 || !isPlainSlide) return null;
        reach[direction] = Math.max(reach[direction], m.limit || Infinity);
    }
    return reach;
}

// Slides in all eight directions, any distance: Queen, Horse (3), Scary Cat (2)...
function isQueenLike(p) {
    const reach = sliderReach(p);
    return !!reach && reach.every(distance => distance > 0);
}

// Slides in the four straight directions only, any distance: Rook, Shield (1 forward and back)...
function isRookLike(p) {
    const reach = sliderReach(p);
    return !!reach && reach.every((distance, i) => {
        const [x, y] = EIGHT_DIRECTIONS[i];
        return (distance > 0) === (x === 0 || y === 0);
    });
}

// A King that steps one square: the classic one, or the RPG and Chess Lords one that has to be captured.
// Other royal pieces have extra moves or extra ways to win.
function isClassicKing(p) {
    return p.icon === p.color + 'King.png' && !!p.moves && p.moves.length === 8 &&
        EIGHT_DIRECTIONS.every(([x, y]) => p.moves.some(m => m.x === x && m.y === y && m.type === 'absolute' && !m.impotent));
}

// ---- King + slider vs king, with every other piece standing still as a wall ----

// Hooks that can change a piece's moves or the board while other pieces move.
// These ones, recognised by their source, do nothing that matters to a piece that stands still:
// the pawns' double step and en passant, and hooks that only update a value.
let quietHookSources = null;
function isQuietHook(name, hook) {
    if (!quietHookSources) {
        const samples = [pawnFactory, rpgPawnFactory, unpromotablePawn, ricarFactory, kolbaFactory].map(make => make('white', 0, 0));
        quietHookSources = {};
        for (const hookName of ['conditionalMoves', 'afterPlayerMove', 'afterEnemyPlayerMove']) {
            quietHookSources[hookName] = new Set(samples.filter(p => p[hookName]).map(p => p[hookName].toString()));
        }
    }
    return quietHookSources[name].has(hook.toString());
}

function canStandAsWall(p) {
    return !!p.moves && !p.moves.some(m => m.friendlyPieces) &&
        ['conditionalMoves', 'afterPlayerMove', 'afterEnemyPlayerMove'].every(name => !p[name] || isQuietHook(name, p[name]));
}

// Describes the pieces other than the two kings and the slider, or null if they can't be
// treated as walls for the whole mate:
//   walls[square]  = 'mine' or 'enemy'
//   guards[square] = one entry per piece of mine attacking the square, listing the empty squares in between
//   danger[square] = true if an enemy wall would capture a piece of mine that goes there
// An enemy piece only counts as a wall if it has no move now and can't get one later, wherever
// the kings and the slider go. So it must be held by walls, not by one of those three.
function describeWalls(others, color, squareAt, squareCount) {
    const walls = new Array(squareCount).fill(null);
    const guards = Array.from({ length: squareCount }, () => []);
    const danger = new Array(squareCount).fill(false);
    for (let p of others) {
        const at = squareAt(p.x, p.y);
        if (at === undefined || !canStandAsWall(p)) return null;
        if (p.color !== color && p.willMoveAgain) return null; // only frozen for a few turns (Chess Lords)
        walls[at] = p.color === color ? 'mine' : 'enemy';
    }

    for (let p of others) {
        for (let m of p.moves) {
            const slides = m.type === 'blockable';
            if (slides && !m.repeat) continue; // the game ignores these
            const startX = p.x + (m.offsetX || 0), startY = p.y + (m.offsetY || 0);
            const first = slides ? squareAt(startX + m.x, startY + m.y) : squareAt(p.x + m.x, p.y + m.y);

            if (p.color !== color) {
                if (!['blockable', 'absolute', 'takeMove'].includes(m.type)) return null;
                if (first === undefined || walls[first] === 'enemy') continue;
                if (m.type === 'takeMove') {
                    if (walls[first] === 'mine') return null;
                    danger[first] = true;
                } else if (!(m.impotent && walls[first] === 'mine')) {
                    return null;
                }
                continue;
            }

            if (m.impotent) continue;
            if (m.type === 'absolute' || m.type === 'takeMove') {
                if (first !== undefined) guards[first].push([]);
            } else if (slides) {
                const between = [];
                let x = m.x, y = m.y;
                for (let step = 0; step < (m.limit || 100); step++) {
                    const to = squareAt(startX + x, startY + y);
                    if (to === undefined) break;
                    guards[to].push([...between]);
                    if (walls[to]) break;
                    between.push(to);
                    x += Math.sign(x) + (m.missedSquareX || 0);
                    y += Math.sign(y) + (m.missedSquareY || 0);
                }
            }
        }
    }
    return { walls, guards, danger };
}

// Solves king + slider vs king for a whole board, working backwards from every checkmate.
// Squares are numbered by their place in the list of squares; a position is (my king, my slider, enemy king).
//   attackerToMove(position) = moves until mate with best play, 0 if there is no forced mate
//   defenderToMove(position) = the same after the attacker has moved, 1 being checkmate on the board
// If the enemy king can capture one of my walls, that counts as an escape.
function solveSliderMate(squares, reach, wallInfo) {
    const n = squares.length;
    const numberOf = new Map(squares.map((sq, i) => [sq.x + ',' + sq.y, i]));
    const { walls, guards, danger } = wallInfo || { walls: [], guards: squares.map(() => []), danger: [] };
    const position = (king, slider, enemy) => (king * n + slider) * n + enemy;

    // squaresFrom(reach, sign)[square] = for each direction, the squares a piece passes through in order.
    // With sign -1 it walks backwards: the squares the piece could have come from.
    const squaresFrom = (distances, sign) => squares.map(sq => EIGHT_DIRECTIONS.map(([dx, dy], direction) => {
        const ray = [];
        for (let step = 1; step <= distances[direction]; step++) {
            const next = numberOf.get((sq.x + dx * step * sign) + ',' + (sq.y + dy * step * sign));
            if (next === undefined) break;
            ray.push(next);
            if (walls[next]) break;
        }
        return ray;
    }));
    const rays = squaresFrom(reach, 1);
    const raysBack = squaresFrom(reach, -1);
    const kingSteps = squaresFrom(EIGHT_DIRECTIONS.map(() => 1), 1).map(fromSquare => fromSquare.filter(ray => ray.length).map(ray => ray[0]));
    const touching = new Uint8Array(n * n);
    kingSteps.forEach((steps, from) => steps.forEach(to => { touching[from * n + to] = 1; }));

    // Squares the slider attacks when only walls and the attacking king can stand in its way
    const attacks = new Uint8Array(n * n * n);
    for (let king = 0; king < n; king++) {
        for (let slider = 0; slider < n; slider++) {
            for (const ray of rays[slider]) {
                for (const to of ray) {
                    if (to === king) break;
                    attacks[position(king, slider, to)] = 1;
                }
            }
        }
    }
    function isAttacked(king, slider, square) {
        return attacks[position(king, slider, square)] === 1 ||
            guards[square].length > 0 && guards[square].some(between => !between.includes(king) && !between.includes(slider));
    }

    const attackerToMove = new Uint8Array(n * n * n);
    const defenderToMove = new Uint8Array(n * n * n);

    // Is every defender move already solved, or is it checkmate?
    function isDefenderLost(king, slider, enemy) {
        let canMove = false;
        for (const to of kingSteps[enemy]) {
            if (walls[to] === 'enemy' || touching[king * n + to] || isAttacked(king, slider, to)) continue;
            canMove = true;
            if (to === slider || walls[to] || !attackerToMove[position(king, slider, to)]) return false;
        }
        return canMove || isAttacked(king, slider, enemy); // no move and no check is a stalemate
    }

    // Round r finds every position that is mate in r. The first round looks for checkmates everywhere,
    // later ones only at positions one king step before the ones just solved.
    let lost = [];
    const solveDefender = (king, slider, enemy, round) => {
        const at = position(king, slider, enemy);
        if (defenderToMove[at] || !isDefenderLost(king, slider, enemy)) return;
        defenderToMove[at] = round;
        lost.push(at);
    };
    for (let king = 0; king < n; king++) {
        if (walls[king] || danger[king]) continue;
        for (let slider = 0; slider < n; slider++) {
            if (slider === king || walls[slider] || danger[slider]) continue;
            for (let enemy = 0; enemy < n; enemy++) {
                if (enemy !== king && enemy !== slider && !walls[enemy] && !touching[king * n + enemy]) solveDefender(king, slider, enemy, 1);
            }
        }
    }
    for (let round = 1; lost.length && round < 255; round++) {
        const won = [];
        for (const at of lost) {
            const enemy = at % n, slider = Math.floor(at / n) % n, king = Math.floor(at / (n * n));
            const addWon = (kingFrom, sliderFrom) => {
                const from = position(kingFrom, sliderFrom, enemy);
                if (attackerToMove[from]) return;
                attackerToMove[from] = round;
                won.push(from);
            };
            for (const from of kingSteps[king]) {
                if (!walls[from] && from !== slider && from !== enemy && !touching[from * n + enemy]) addWon(from, slider);
            }
            for (const ray of raysBack[slider]) {
                for (const from of ray) {
                    if (from === king || from === enemy || walls[from]) break;
                    addWon(king, from);
                }
            }
        }
        lost = [];
        for (const at of won) {
            const enemy = at % n, slider = Math.floor(at / n) % n, king = Math.floor(at / (n * n));
            if (danger[king] || danger[slider]) continue;
            for (const from of kingSteps[enemy]) {
                if (!walls[from] && from !== king && from !== slider && !touching[king * n + from]) solveDefender(king, slider, from, round + 1);
            }
        }
    }

    const lookup = (table) => (king, slider, enemy) => {
        const at = [king, slider, enemy].map(p => numberOf.get(p.x + ',' + p.y));
        return at.includes(undefined) ? 0 : table[position(...at)];
    };
    return { attackerToMove: lookup(attackerToMove), defenderToMove: lookup(defenderToMove) };
}

// Solving takes a moment, so the last few are kept. They stay valid while only the two kings and the slider move.
const SLIDER_MATE_MAX_SQUARES = 100;
const SLIDER_MATES_KEPT = 6;
const sliderMateSolutions = new Map(); // the least recently used one comes first
function keepSliderMateSolution(key, solution) {
    sliderMateSolutions.delete(key);
    sliderMateSolutions.set(key, solution);
    if (sliderMateSolutions.size > SLIDER_MATES_KEPT) sliderMateSolutions.delete(sliderMateSolutions.keys().next().value);
}

// Both kings and each of my sliders that could mate with everything else standing still, or null
function findSliderMateCandidates(pieces, board, color) {
    if (board.length > SLIDER_MATE_MAX_SQUARES) return null;
    const king = pieces.find(p => p.color === color && isClassicKing(p));
    const enemyKing = pieces.find(p => p.color !== color && isClassicKing(p));
    if (!king || !enemyKing) return null;
    // Next to an unmoved rook, the enemy king may still jump two squares by castling
    if (!enemyKing.moved && pieces.some(p => p.icon === enemyKing.color + 'Rook.png' && !p.moved)) return null;

    const numberOf = new Map(board.map((sq, i) => [sq.x + ',' + sq.y, i]));
    const squareAt = (x, y) => numberOf.get(x + ',' + y);
    const boardKey = board.map(sq => sq.x + ',' + sq.y).join(' ');
    // The game shuffles the pieces every turn, so put them in a fixed order to recognise the same walls again
    const inOrder = [...pieces].sort((a, b) => a.x - b.x || a.y - b.y);
    const candidates = [];
    for (let slider of inOrder) {
        if (slider.color !== color || !(isQueenLike(slider) || isRookLike(slider)) || !canStandAsWall(slider)) continue;
        const wallInfo = describeWalls(inOrder.filter(p => p !== king && p !== enemyKing && p !== slider), color, squareAt, board.length);
        if (!wallInfo) continue;
        const reach = sliderReach(slider);
        candidates.push({ slider, reach, wallInfo, key: JSON.stringify([boardKey, reach.map(String), wallInfo]) });
    }

    return { king, enemyKing, candidates };
}

// The best forced mate with my king and one of my sliders, or null:
// { king, slider, enemyKing, solution, movesLeft }
function findSliderMate(pieces, board, color) {
    const setup = findSliderMateCandidates(pieces, board, color);
    if (!setup) return null;
    const { king, enemyKing, candidates } = setup;

    const best = (options) => {
        let found = null;
        for (let { slider, key } of options) {
            const solution = sliderMateSolutions.get(key);
            const movesLeft = solution.attackerToMove(king, slider, enemyKing);
            if (movesLeft && (!found || movesLeft < found.movesLeft)) found = { king, slider, enemyKing, solution, movesLeft };
        }
        return found;
    };
    // Finish a mate that is already under way before looking for another one
    const underWay = best(candidates.filter(c => sliderMateSolutions.has(c.key)));
    if (underWay) {
        keepSliderMateSolution(candidates.find(c => c.slider === underWay.slider).key, underWay.solution);
        return underWay;
    }

    // The longest reach first, and fewer tries on big boards, to keep the bot quick
    const totalReach = (c) => c.reach.reduce((sum, distance) => sum + Math.min(distance, 10), 0);
    const tries = candidates.sort((a, b) => totalReach(b) - totalReach(a)).slice(0, board.length > 64 ? 1 : 3);
    for (let { reach, wallInfo, key } of tries) {
        keepSliderMateSolution(key, sliderMateSolutions.get(key) || solveSliderMate(board, reach, wallInfo));
    }
    return best(tries);
}

// Would the game call this position a draw, with the lone king to move?
function isStalemate(pieces, board, kingColor) {
    const copy = JSONfn.parse(JSONfn.stringify({ pieces, board, turn: kingColor }));
    const king = copy.pieces.find(p => p.color === kingColor && isClassicKing(p));
    if (!king.afterEnemyPlayerMove) return false; // the RPG and Chess Lords King has no stalemate, it just gets captured
    king.options = undefined;
    king.afterEnemyPlayerMove(copy, {});
    return copy.won === 'tie';
}

// The RPG and Chess Lords King has to walk into an attack once it is mated. Take it then,
// but only to finish a mate that was solved here: spotting any other capture is up to the bot.
function captureMatedKing(state, color) {
    const setup = findSliderMateCandidates(state.pieces, state.board, color);
    if (!setup || setup.enemyKing.afterEnemyPlayerMove || !setup.candidates.some(c => sliderMateSolutions.has(c.key))) return null;
    return generateMovesFromPiecesAlphaBeta(state, color).find(m => m.won === color) || null;
}

// The next move of a forced king + slider mate, or null if there is none.
// The bot's filters are not used here: they could remove the only move that keeps the mate.
function findSliderMateMove(state, color) {
    const mate = findSliderMate(state.pieces, state.board, color);
    if (!mate) return captureMatedKing(state, color);
    const myPieces = state.pieces.filter(p => p.color === color);
    const options = [];
    for (let m of generateMovesFromPiecesAlphaBeta(state, color)) {
        if (m.won === color) return m;
        const moved = myPieces[m.pieceCounter];
        if (moved !== mate.king && moved !== mate.slider) continue;
        // Everything else has to be where it was, so no captures, castling or special effects
        const onlyThatMoved = m.pieces.length === state.pieces.length && state.pieces.every((p, i) =>
            p === moved ? m.pieces[i].x === m.xClicked && m.pieces[i].y === m.yClicked : m.pieces[i].x === p.x && m.pieces[i].y === p.y);
        if (!onlyThatMoved) continue;
        const to = { x: m.xClicked, y: m.yClicked };
        const distance = mate.solution.defenderToMove(moved === mate.king ? to : mate.king, moved === mate.slider ? to : mate.slider, mate.enemyKing);
        if (distance) options.push({ m, distance });
    }
    options.sort((a, b) => a.distance - b.distance);
    const choice = options.find(({ m }) => !isStalemate(m.pieces, state.board, mate.enemyKing.color));
    return choice ? choice.m : null;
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
        name: 'sliderAndKingMate',
        checkCondition: function(state, color) {
            return findSliderMateMove(state, color) !== null;
        },
        execute: function(state, color, depth, removedTurns, mags, filters) {
            return findSliderMateMove(state, color);
        }
    },
];
