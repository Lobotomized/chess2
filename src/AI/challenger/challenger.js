// =============================================================================
// Challenger bot (v0). A separate bot: it never changes the existing levels.
// Shared, read-only dependencies: the rules engine (lightBoardFE, playerMove,
// piece hooks) and the existing magnifier functions/characters.
// Everything else is the challenger's own copy, and every behaviour change is
// behind a flag in CHALLENGER_DEFAULT_FLAGS.
//
// v0 = the exact alpha-beta form of minimaxDeep plus the four fixes the owner
// approved (Phase 3), a fallback move and a hard time cap. With all fix flags
// off and no time cap it returns exactly what minimaxDeep returns.
// =============================================================================

var CHALLENGER_VERSION = 'v1';

var CHALLENGER_DEFAULT_FLAGS = {
    // Search engine: 'v1' = core search of build step 2 (search-v1.js);
    // 'v0' = exact alpha-beta form of minimaxDeep (the flags-off invariant).
    engine: 'v1',
    // Bug 1: apply move filters in move generation (2023 semantics: only the
    // searching side's own moves, unless a filter sets allowEnemy).
    fixFilters: true,
    // Bug 2: use the given magnifiers and the requested depth at every depth
    // (minimaxDeep uses defaultCharacter(0) and 4 plies for any depth >= 4).
    fixDeepMagnifiers: true,
    // Bug 3: maxNumberOfMovesPerPiece keeps pieces that have <= maximum moves.
    fixMaxMovesFilter: true,
    // Bug 4: removedTurns excludes every listed turn (not only with one entry).
    fixRemovedTurns: true,
    // Step 1: never lose for free.
    safetyFallback: true,   // any error -> fall back to a legal move instead of no reply
};

var CHALLENGER_WIN = 9999999999999999999;

// Build step 12: difficulty levels made from the challenger (the old levels are
// untouched). 201 = full strength. Lower levels think less and sometimes make a
// deliberate small mistake: with probability `chance`, a random move whose
// quick (quiescence) score is within `margin` of the best one, never a move
// that loses the game on the spot.
var CHALLENGER_LEVEL_PRESETS = {
    // Step 4 (null move, LMR, futility) only for the real hard level: +37 Elo
    // [6, 68] at 1.5 s/move, +10 [-20, 41] at 500 ms; it pays off with more time.
    201: { depth: 64, timeLimitMs: 8000, softTimeMs: 3000, search: { nullMove: true, lmr: true, futility: true } },
    203: { depth: 4, timeLimitMs: 3000, softTimeMs: 1000, mistake: { chance: 0.1, margin: 1.5 } },
    202: { depth: 2, timeLimitMs: 1500, softTimeMs: 400, mistake: { chance: 0.3, margin: 3 } },
};

// ---- Filters (challenger copies) --------------------------------------------
function challengerMaxNumberOfMovesPerPieceFilter(options) {
    let { allowedMoves, maximum } = options;
    if (exceptionsChecker(options)) {
        return allowedMoves;
    }
    if (allowedMoves.length > maximum) {
        allowedMoves.length = maximum;
    }
    return allowedMoves; // fixed: pieces with <= maximum moves keep them
}

// ---- Evaluation (copy of evaluateBoard) --------------------------------------
function challengerEvaluate(colorPerspective, pieces, board, magnifierMethods) {
    let valueCounter = 0;
    const len = pieces.length;
    const magLen = magnifierMethods.length;
    for (let i = 0; i < len; i++) {
        const piece = pieces[i];
        let magnifier = 0;
        for (let j = 0; j < magLen; j++) {
            const magObj = magnifierMethods[j];
            if (colorPerspective === piece.color) {
                if (!(magObj.options && magObj.options.onlyForEnemy)) {
                    magnifier += magObj.method(piece, pieces, board, piece.color, magObj.options);
                }
            } else {
                if (!(magObj.options && magObj.options.onlyForMe)) {
                    magnifier += magObj.method(piece, pieces, board, piece.color, magObj.options);
                }
            }
        }
        if (colorPerspective === piece.color) valueCounter += magnifier;
        else valueCounter -= magnifier;
    }
    return valueCounter;
}

// ---- Move generation (copy of generateMovesFromPieces) ----------------------
function challengerClonePieces(src) {
    const out = new Array(src.length);
    for (let k = 0; k < src.length; k++) {
        const p = src[k];
        const n = {
            icon: p.icon, name: p.name, id: p.id, initialX: p.initialX, initialY: p.initialY, customDef: p.customDef,
            moves: p.moves, specialMoves: p.specialMoves, weakMoves: p.weakMoves,
            x: p.x, y: p.y, color: p.color, value: p.value, posValue: p.posValue,
            moved: p.moved, enPassantMove: p.enPassantMove, direction: p.direction,
            conditionalMoves: p.conditionalMoves, afterPieceMove: p.afterPieceMove, afterThisPieceTaken: p.afterThisPieceTaken,
            friendlyPieceInteraction: p.friendlyPieceInteraction, afterEnemyPieceTaken: p.afterEnemyPieceTaken,
            afterPlayerMove: p.afterPlayerMove, afterEnemyPlayerMove: p.afterEnemyPlayerMove,
        };
        // any other data field a piece carries (e.g. Northern King / Plague
        // Doctor death ranks, the Shroom's isWeakened): kept, so the search
        // simulates the same rules as the game. Objects are shared (read-only
        // in practice: options callbacks); arrays are copied one level.
        for (const key in p) {
            if (key in n) continue;
            const v = p[key];
            if (typeof v === 'function') continue;
            n[key] = Array.isArray(v) ? v.slice() : v;
        }
        if (p.moves) {
            const m = new Array(p.moves.length);
            for (let i = 0; i < m.length; i++) { const mv = p.moves[i]; m[i] = (mv && typeof mv === 'object') ? { ...mv } : mv; }
            n.moves = m;
        }
        if (p.weakMoves) {
            const m = new Array(p.weakMoves.length);
            for (let i = 0; i < m.length; i++) { const mv = p.weakMoves[i]; m[i] = (mv && typeof mv === 'object') ? { ...mv } : mv; }
            n.weakMoves = m;
        }
        out[k] = n;
    }
    return out;
}

// enemy: true when generating the opponent's replies inside the search.
// squareFilter (optional, quiescence search): (piece, square) -> false skips
// simulating that move; with it, an empty result is a valid answer (no retry
// without filters).
function challengerGenerateMoves(state, color, filters, enemy, flags, squareFilter) {
    if (!filters) filters = [];
    const applyFilters = flags.fixFilters && filters.length > 0;
    const myPieces = applyFilters ? state.pieces.filter(p => p.color === color) : null;
    const result = [];
    let piecesCounter = 0;
    for (let i = 0; i < state.pieces.length; i++) {
        const piece = state.pieces[i];
        if (piece.color !== color) continue;
        lightBoardFE(piece, { pieces: state.pieces, board: state.board, turn: state.turn }, 'allowedMove', undefined, true);
        let allowedMoves = state.board.filter(sq => sq.allowedMove);
        if (applyFilters) {
            for (let f = 0; f < filters.length; f++) {
                const filter = filters[f];
                if (!enemy || filter.allowEnemy) {
                    let method = filter.method;
                    // Fix 3: the shared maxNumberOfMovesPerPieceFilter empties pieces with
                    // <= maximum moves; the challenger uses its corrected copy instead.
                    if (flags.fixMaxMovesFilter && typeof maxNumberOfMovesPerPieceFilter === 'function' && method === maxNumberOfMovesPerPieceFilter) {
                        method = challengerMaxNumberOfMovesPerPieceFilter;
                    }
                    allowedMoves = method({ state, allowedMoves, myPieces, piecesCounter, piece, color, ...filter.options });
                }
            }
        }
        for (let mc = 0; mc < allowedMoves.length; mc++) {
            const square = allowedMoves[mc];
            if (squareFilter && !squareFilter(piece, square)) continue;
            const newPieces = challengerClonePieces(state.pieces);
            const tempState = { board: state.board, pieces: newPieces, pieceSelected: newPieces[i], turn: color };
            if (playerMove({ x: square.x, y: square.y }, tempState, true, undefined, 'allowedMove')) {
                result.push({ pieceCounter: piecesCounter, pieces: newPieces, xClicked: square.x, yClicked: square.y, won: tempState.won });
            }
        }
        piecesCounter++;
    }
    if (result.length === 0 && filters.length > 0 && !squareFilter) {
        return challengerGenerateMoves(state, color, [], enemy, flags);
    }
    return result;
}

// ---- Search -----------------------------------------------------------------
function ChallengerTimeout() { this.name = 'ChallengerTimeout'; this.message = 'challenger time cap'; }
ChallengerTimeout.prototype = Object.create(Error.prototype);
ChallengerTimeout.prototype.constructor = ChallengerTimeout;

// Exact minimax value with strict alpha-beta cuts (same semantics as the old
// minimaxDeep tree, see minimaxDeepExactSearch in src/coreAlgorithms.js).
function challengerSearchRoot(rootMoves, maximizer, enemy, board, filters, plies, leafMagnifiers, flags, clock) {
    function material(c) {
        if (c.won) return c.won === maximizer ? 1e9 : -1e9;
        let m = 0;
        const ps = c.pieces;
        for (let j = 0; j < ps.length; j++) {
            const v = ps[j].value;
            const pv = (typeof v === 'number' && v === v) ? v : 0;
            m += ps[j].color === maximizer ? pv : -pv;
        }
        return m;
    }
    function order(children, weakest) {
        // keep the original first child first (exactness with NaN), order the rest
        const keyed = [];
        for (let i = 1; i < children.length; i++) keyed.push({ c: children[i], k: weakest ? -material(children[i]) : material(children[i]), i });
        keyed.sort((a, b) => (b.k - a.k) || (a.i - b.i));
        const out = [children[0]];
        for (const e of keyed) out.push(e.c);
        return out;
    }
    function nodeValue(node, gen, alpha, beta) {
        if (clock.check()) throw new ChallengerTimeout();
        if (gen === plies) return challengerEvaluate(maximizer, node.pieces, board, leafMagnifiers);
        if (node.won) return node.won === maximizer ? CHALLENGER_WIN : -CHALLENGER_WIN;
        const weakest = (gen % 2) === 1;
        const color = weakest ? enemy : maximizer;
        let children = challengerGenerateMoves({ pieces: node.pieces, board: board, turn: color }, color, filters, weakest, flags);
        if (children.length > 2) children = order(children, weakest);
        let value;
        for (let i = 0; i < children.length; i++) {
            const c = weakest
                ? nodeValue(children[i], gen + 1, alpha, value === undefined ? beta : (value < beta ? value : beta))
                : nodeValue(children[i], gen + 1, value === undefined ? alpha : (value > alpha ? value : alpha), beta);
            if (value === undefined) value = c;
            else if (!weakest && c > value) value = c;
            else if (weakest && c < value) value = c;
            if (weakest ? value < alpha : value > beta) return value;
        }
        if (value === undefined) value = weakest ? CHALLENGER_WIN : -CHALLENGER_WIN;
        return value;
    }
    let best;
    let completed = 0;
    try {
        for (let i = 0; i < rootMoves.length; i++) {
            const move = rootMoves[i];
            const alpha = best === undefined ? -Infinity : best.value;
            move.value = nodeValue(move, 1, alpha, Infinity);
            if (best === undefined || !(best.value > move.value)) best = move;
            completed++;
        }
    } catch (e) {
        if (!(e instanceof ChallengerTimeout)) throw e;
    }
    return { best, completed, timedOut: completed < rootMoves.length };
}

// clock: hard cap measured inside the search; maxNodes gives a deterministic cap for tests.
function challengerMakeClock(timeLimitMs, maxNodes) {
    const start = Date.now();
    let nodes = 0;
    return {
        nodes: () => nodes,
        elapsed: () => Date.now() - start,
        check() {
            nodes++;
            if (maxNodes && nodes > maxNodes) return true;
            // every 16 nodes: a node can cost a few ms with heavy piece hooks
            if (timeLimitMs && (nodes & 15) === 0 && Date.now() - start > timeLimitMs) return true;
            return false;
        },
    };
}

// Main entry. opts: {depth, magnifiers, filters, removedTurns, flags, timeLimitMs, maxNodes}
// Returns a move like the old bots ({pieceCounter, xClicked, yClicked, value, pieces})
// plus challengerInfo, or undefined when the side to move has no legal move.
function challengerChooseMove(state, color, opts) {
    opts = opts || {};
    const flags = Object.assign({}, CHALLENGER_DEFAULT_FLAGS, opts.flags || {});
    const depth = opts.depth === undefined ? 2 : opts.depth;
    const magnifiers = opts.magnifiers || defaultCharacter(0);
    const filters = opts.filters || [];
    const enemy = color === 'white' ? 'black' : 'white';
    const clock = challengerMakeClock(opts.timeLimitMs, opts.maxNodes);

    let rootMoves = challengerGenerateMoves(state, color, filters, false, flags);
    const removedTurns = opts.removedTurns;
    if (removedTurns && removedTurns.length) {
        const same = (a, b) => a.xClicked === b.xClicked && a.yClicked === b.yClicked && a.pieceCounter === b.pieceCounter;
        if (flags.fixRemovedTurns) {
            rootMoves = rootMoves.filter(m => !removedTurns.some(rt => same(m, rt)));
        } else {
            rootMoves = rootMoves.filter(m => removedTurns.find(rt => !same(m, rt)) !== undefined);
        }
    }
    if (!rootMoves.length) return undefined;

    let plies, leafMagnifiers;
    if (flags.fixDeepMagnifiers) {
        // the requested depth, floored ("3" and 3.5 -> 3); anything unusable -> 1 ply
        const d = Math.floor(Number(depth));
        plies = (Number.isFinite(d) && d >= 1) ? d : 1;
        leafMagnifiers = magnifiers;
    } else if (depth === 2 || depth === 3 || depth >= 4) {
        plies = depth >= 4 ? 4 : depth;
        leafMagnifiers = depth >= 4 ? defaultCharacter(0) : magnifiers;
    } else {
        plies = 1;
        leafMagnifiers = magnifiers;
    }

    // v1 lives in search-v1.js; if it is missing (e.g. a stale cached worker
    // script), fall back to the v0 search instead of failing.
    if (flags.engine === 'v1' && typeof challengerV1ChooseMove === 'function') {
        return challengerV1ChooseMove(state, color, opts, flags, rootMoves, plies, leafMagnifiers, filters, clock);
    }

    let move, info;
    if (plies < 2) {
        // 1 ply: evaluate every move; won moves score as wins/losses (as before)
        for (const m of rootMoves) {
            m.value = challengerEvaluate(color, m.pieces, state.board, leafMagnifiers);
            if (m.won) m.value = m.won === color ? CHALLENGER_WIN : -CHALLENGER_WIN;
        }
        move = rootMoves.reduce((a, b) => (a.value > b.value ? a : b));
        info = { completed: rootMoves.length, timedOut: false };
    } else {
        // With a time cap, first rank every root move at 1 ply, so a timeout
        // before any root move completes still plays a reasoned move. This only
        // evaluates; the deep search below is unchanged and still decides.
        let ranked;
        if (opts.timeLimitMs || opts.maxNodes) {
            for (const m of rootMoves) {
                let v = m.won ? (m.won === color ? CHALLENGER_WIN : -CHALLENGER_WIN)
                              : challengerEvaluate(color, m.pieces, state.board, leafMagnifiers);
                if (!ranked || !(ranked.v > v)) ranked = { m, v };
            }
        }
        const r = challengerSearchRoot(rootMoves, color, enemy, state.board, filters, plies, leafMagnifiers, flags, clock);
        if (r.best) move = r.best;
        else { move = ranked ? ranked.m : rootMoves[0]; if (ranked) move.value = ranked.v; }
        info = { completed: r.completed, timedOut: r.timedOut, usedOnePlyFallback: !r.best };
    }
    move.challengerInfo = { version: CHALLENGER_VERSION, rootMoves: rootMoves.length, nodes: clock.nodes(), ...info };
    return move;
}

// Never lose for free: if the search throws (an unexpected hook, a bad custom
// piece...), still answer with a legal move. Returns undefined only when the
// side to move truly has no legal move.
function challengerSafeMove(state, color, opts) {
    const flags = Object.assign({}, CHALLENGER_DEFAULT_FLAGS, (opts && opts.flags) || {});
    if (!flags.safetyFallback) return challengerChooseMove(state, color, opts);
    let snapshot = null;
    try {
        snapshot = JSONfn.stringify({ pieces: state.pieces, board: state.board, turn: state.turn });
        return challengerChooseMove(state, color, opts);
    } catch (err) {
        // fresh copy of the position as it was before the failed search
        let fresh;
        try { fresh = snapshot ? JSONfn.parse(snapshot) : state; } catch (e1) { fresh = state; }
        let moves = [];
        try { moves = challengerGenerateMoves(fresh, color, [], false, flags); } catch (e2) { moves = []; }
        if (!moves.length) {
            // last resort: per own piece, each lit square that playerMove accepts on a copy
            let counter = 0;
            for (let i = 0; i < fresh.pieces.length; i++) {
                const p = fresh.pieces[i];
                if (p.color !== color) continue;
                try {
                    lightBoardFE(p, { pieces: fresh.pieces, board: fresh.board, turn: color }, 'allowedMove', undefined, true);
                    const lit = fresh.board.filter(s => s.allowedMove).map(s => ({ x: s.x, y: s.y }));
                    for (const sq of lit) {
                        try {
                            const copy = challengerClonePieces(fresh.pieces);
                            const temp = { board: fresh.board, pieces: copy, pieceSelected: copy[i], turn: color };
                            if (playerMove({ x: sq.x, y: sq.y }, temp, true, undefined, 'allowedMove')) {
                                return { pieceCounter: counter, xClicked: sq.x, yClicked: sq.y, value: undefined,
                                         challengerInfo: { version: CHALLENGER_VERSION, fallback: 'first-accepted-square', error: String(err && err.message || err) } };
                            }
                        } catch (e4) { /* try the next square */ }
                    }
                } catch (e3) { /* try the next piece */ }
                counter++;
            }
            return undefined;
        }
        const m = moves[0];
        m.challengerInfo = { version: CHALLENGER_VERSION, fallback: 'first-legal-move', error: String(err && err.message || err) };
        return m;
    }
}
