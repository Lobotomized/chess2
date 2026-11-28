// =============================================================================
// Challenger core search v1 (build step 2).
// Minimax from the ROOT side's perspective (the evaluation is not symmetric
// between colours, so no negamax), with optional:
//   alpha-beta, iterative deepening, transposition table, killer / history /
//   countermove ordering, aspiration windows, mate-distance pruning.
// None of these may change the root score at a fixed depth: with every option
// on, the root score equals challengerReferenceMinimax (plain full-width
// minimax with the same evaluation and the same ending rules).
//
// Ending rules (follow the game, not the old bots):
//   - a position with state.won: win/loss for the root side, scored
//     +-(CHALLENGER_V1_WIN - ply) so faster wins / slower losses are preferred;
//     'tie' scores 0;
//   - no legal move for the side to move: run the game's own end-of-turn rules
//     on a copy (checkRemi -> tie, then the side's afterEnemyPlayerMove hooks,
//     e.g. the classic King's checkmate/stalemate test); nothing decided -> 0.
// Evaluations are clamped below the win band, so no evaluation can be mistaken
// for a win score, and a NaN evaluation (a broken magnifier) counts as 0.
// =============================================================================

var CHALLENGER_V1_WIN = 1e9;
var CHALLENGER_V1_MATE_BAND = 1e6; // |score| > WIN - BAND  <=>  a win/loss score
var CHALLENGER_V1_EVAL_LIMIT = CHALLENGER_V1_WIN - CHALLENGER_V1_MATE_BAND - 1;

var CHALLENGER_V1_DEFAULT_OPTIONS = {
    alphaBeta: true,
    iterativeDeepening: true,
    transpositionTable: true,
    killers: true,
    history: true,
    countermove: true,
    aspiration: true,
    aspirationWindow: 50,
    mateDistancePruning: true,
    ttMaxEntries: 200000,
};

function challengerV1TerminalScore(won, rootColor, ply) {
    if (won === 'tie') return 0;
    return won === rootColor ? CHALLENGER_V1_WIN - ply : -(CHALLENGER_V1_WIN - ply);
}

function challengerV1IsWinScore(v) {
    return v > CHALLENGER_V1_WIN - CHALLENGER_V1_MATE_BAND || v < -(CHALLENGER_V1_WIN - CHALLENGER_V1_MATE_BAND);
}

// Leaf evaluation used by the search AND the reference (identical numbers).
function challengerV1Evaluate(rootColor, pieces, board, magnifiers) {
    const v = challengerEvaluate(rootColor, pieces, board, magnifiers);
    if (v > CHALLENGER_V1_EVAL_LIMIT) return CHALLENGER_V1_EVAL_LIMIT;
    if (v < -CHALLENGER_V1_EVAL_LIMIT) return -CHALLENGER_V1_EVAL_LIMIT;
    if (v !== v) return 0; // a broken magnifier: NaN would make whole subtrees +-Infinity
    return v;
}

// Side to move has no legal move: apply the game's end-of-turn rules on a copy.
// stats (optional) counts hook errors instead of hiding them.
function challengerV1NoMovesScore(pieces, board, colorToMove, rootColor, ply, stats) {
    try {
        const copy = challengerClonePieces(pieces);
        const st = { pieces: copy, board: board, turn: colorToMove };
        if (checkRemi(st)) return 0;
        for (let i = copy.length - 1; i >= 0; i--) {
            const p = copy[i];
            if (p.color === colorToMove && typeof p.afterEnemyPlayerMove === 'function') {
                p.afterEnemyPlayerMove(st, playerMove);
            }
        }
        if (st.won) return challengerV1TerminalScore(st.won, rootColor, ply);
    } catch (e) {
        if (stats) { stats.noMovesErrors++; if (!stats.lastNoMovesError) stats.lastNoMovesError = String(e && e.message || e); }
    }
    return 0;
}

// Transposition key: a 64-bit hash (two independent 32-bit FNV-1a hashes) of
// exactly the fields the move simulation keeps per piece (challengerClonePieces)
// and that move generation / evaluation read, in array order (evaluation sums
// in array order, so order matters for floating point), plus the side to move.
// Hook-added properties that the clone drops (e.g. isWeakened) are not part of
// the simulated state, so they are not part of the key either.
function challengerV1Key(pieces, colorToMove) {
    let s = colorToMove;
    for (let i = 0; i < pieces.length; i++) {
        const p = pieces[i];
        s += '|' + p.icon + ',' + p.name + ',' + p.color + ',' + p.x + ',' + p.y + ',' + p.value + ',' + p.posValue + ','
            + (p.moved ? 1 : 0) + ',' + (p.enPassantMove ? 1 : 0) + ',' + p.direction + ',' + p.id + ','
            + JSON.stringify(p.moves) + ',' + (p.weakMoves ? JSON.stringify(p.weakMoves) : '');
    }
    let h1 = 0x811c9dc5, h2 = 0x01000193 ^ 0x5bd1e995;
    for (let i = 0; i < s.length; i++) {
        const c = s.charCodeAt(i);
        h1 = Math.imul(h1 ^ c, 16777619);
        h2 = Math.imul(h2 ^ c, 2246822519) ^ (h2 >>> 15);
    }
    return (h1 >>> 0).toString(36) + ':' + (h2 >>> 0).toString(36) + ':' + s.length.toString(36);
}

function challengerV1MoveKey(parentPieces, child, colorToMove) {
    // identify a move by piece kind, origin and target (stable across positions)
    let n = -1, from = null;
    for (let i = 0; i < parentPieces.length; i++) {
        if (parentPieces[i].color === colorToMove && ++n === child.pieceCounter) { from = parentPieces[i]; break; }
    }
    return (from ? from.icon + ':' + from.x + ',' + from.y : '?') + '>' + child.xClicked + ',' + child.yClicked;
}

function challengerV1Material(pieces, rootColor) {
    let m = 0;
    for (let j = 0; j < pieces.length; j++) {
        const v = pieces[j].value;
        const pv = (typeof v === 'number' && v === v && Math.abs(v) !== Infinity) ? v : 0;
        m += pieces[j].color === rootColor ? pv : -pv;
    }
    return m;
}

function challengerV1Enemy(c) { return c === 'white' ? 'black' : 'white'; }

// Plain full-width minimax with the v1 ending rules. Reference for tests only.
function challengerReferenceMinimax(pieces, board, colorToMove, rootColor, depthLeft, ply, magnifiers, filters, flags) {
    function rec(ps, toMove, d, p, won) {
        if (won) return challengerV1TerminalScore(won, rootColor, p);
        if (d === 0) return challengerV1Evaluate(rootColor, ps, board, magnifiers);
        const children = challengerGenerateMoves({ pieces: ps, board: board, turn: toMove }, toMove, filters, toMove !== rootColor, flags);
        if (!children.length) return challengerV1NoMovesScore(ps, board, toMove, rootColor, p);
        const maximizing = toMove === rootColor;
        let best = maximizing ? -Infinity : Infinity;
        for (const c of children) {
            const v = rec(c.pieces, challengerV1Enemy(toMove), d - 1, p + 1, c.won);
            if (maximizing ? v > best : v < best) best = v;
        }
        return best;
    }
    return rec(pieces, colorToMove, depthLeft, ply, undefined);
}

// A searcher holds the TT and ordering tables for one root colour/position set.
// search(pieces, toMove, depthLeft, ply, alpha, beta, prevKey) returns a
// fail-soft value from the root side's view: exact if alpha < v < beta,
// an upper bound if v <= alpha, a lower bound if v >= beta.
function challengerV1MakeSearcher(rootColor, board, magnifiers, filters, flags, clock, options) {
    const o = Object.assign({}, CHALLENGER_V1_DEFAULT_OPTIONS, options || {});
    const tt = o.transpositionTable ? new Map() : null;
    const killers = [];          // per ply: [key1, key2]
    const history = new Map();   // moveKey -> score
    const counter = new Map();   // previous moveKey -> reply moveKey
    const stats = { ttHits: 0, ttBoundHits: 0, ttClears: 0, noMovesErrors: 0, lastNoMovesError: null };

    function ttStore(key, depthLeft, ply, value, flag, bestKey) {
        if (!tt) return;
        if (tt.size >= o.ttMaxEntries) { tt.clear(); stats.ttClears++; }
        let v = value; // store wins/losses relative to this node
        if (v > CHALLENGER_V1_WIN - CHALLENGER_V1_MATE_BAND) v += ply;
        else if (v < -(CHALLENGER_V1_WIN - CHALLENGER_V1_MATE_BAND)) v -= ply;
        const old = tt.get(key);
        if (old && old.depth > depthLeft) { if (bestKey) old.bestKeyHint = bestKey; return; }
        tt.set(key, { depth: depthLeft, value: v, flag: flag, bestKey: bestKey });
    }
    function ttValue(e, ply) {
        let v = e.value;
        if (v > CHALLENGER_V1_WIN - CHALLENGER_V1_MATE_BAND) v -= ply;
        else if (v < -(CHALLENGER_V1_WIN - CHALLENGER_V1_MATE_BAND)) v += ply;
        return v;
    }

    function orderChildren(children, parentPieces, toMove, ply, ttBestKey, prevKey) {
        const maximizing = toMove === rootColor;
        const base = challengerV1Material(parentPieces, rootColor);
        const scored = new Array(children.length);
        for (let i = 0; i < children.length; i++) {
            const c = children[i];
            const key = challengerV1MoveKey(parentPieces, c, toMove);
            c._v1key = key;
            let s = 0;
            if (ttBestKey && key === ttBestKey) s = 4e9;
            else if (c.won) s = (c.won === toMove ? 3e9 : (c.won === 'tie' ? 0 : -3e9));
            else {
                const gain = (challengerV1Material(c.pieces, rootColor) - base) * (maximizing ? 1 : -1);
                if (gain > 0) s = 1e9 + gain * 1000;
                else {
                    const k = killers[ply];
                    if (o.killers && k && (k[0] === key || k[1] === key)) s = 9e8;
                    else if (o.countermove && prevKey && counter.get(prevKey) === key) s = 8e8;
                    else if (o.history) s = history.get(key) || 0;
                }
            }
            scored[i] = { c, s, i };
        }
        scored.sort((a, b) => (b.s - a.s) || (a.i - b.i));
        return scored.map(e => e.c);
    }

    function search(pieces, toMove, depthLeft, ply, alpha, beta, prevKey) {
        if (clock.check()) throw new ChallengerTimeout();
        if (depthLeft === 0) return challengerV1Evaluate(rootColor, pieces, board, magnifiers);
        if (o.alphaBeta && o.mateDistancePruning) {
            const lo = -(CHALLENGER_V1_WIN - ply), hi = CHALLENGER_V1_WIN - ply;
            if (alpha < lo) alpha = lo;
            if (beta > hi) beta = hi;
            if (alpha >= beta) return alpha;
        }
        const alpha0 = alpha, beta0 = beta;
        let key = null, ttBestKey = null;
        if (tt) {
            key = challengerV1Key(pieces, toMove);
            const e = tt.get(key);
            if (e) {
                ttBestKey = e.bestKeyHint || e.bestKey;
                if (e.depth === depthLeft) {
                    const v = ttValue(e, ply);
                    if (e.flag === 0) { stats.ttHits++; return v; }
                    if (o.alphaBeta) {
                        if (e.flag === 1 && v >= beta) { stats.ttHits++; stats.ttBoundHits++; return v; }
                        if (e.flag === -1 && v <= alpha) { stats.ttHits++; stats.ttBoundHits++; return v; }
                    }
                }
            }
        }
        let children = challengerGenerateMoves({ pieces: pieces, board: board, turn: toMove }, toMove, filters, toMove !== rootColor, flags);
        if (!children.length) {
            const v = challengerV1NoMovesScore(pieces, board, toMove, rootColor, ply, stats);
            if (tt) ttStore(key, depthLeft, ply, v, 0, null);
            return v;
        }
        if (children.length > 1) children = orderChildren(children, pieces, toMove, ply, ttBestKey, prevKey);
        else children[0]._v1key = challengerV1MoveKey(pieces, children[0], toMove);
        const maximizing = toMove === rootColor;
        const next = challengerV1Enemy(toMove);
        let best = maximizing ? -Infinity : Infinity, bestKey = null;
        for (let i = 0; i < children.length; i++) {
            const c = children[i];
            const v = c.won ? challengerV1TerminalScore(c.won, rootColor, ply + 1)
                            : search(c.pieces, next, depthLeft - 1, ply + 1, alpha, beta, c._v1key);
            if (maximizing ? v > best : v < best) { best = v; bestKey = c._v1key; }
            if (o.alphaBeta) {
                if (maximizing) { if (best > alpha) alpha = best; }
                else { if (best < beta) beta = best; }
                if (alpha >= beta) {
                    const quiet = !c.won && challengerV1Material(c.pieces, rootColor) === challengerV1Material(pieces, rootColor);
                    if (quiet) {
                        if (o.killers) { const k = killers[ply] || (killers[ply] = [null, null]); if (k[0] !== c._v1key) { k[1] = k[0]; k[0] = c._v1key; } }
                        if (o.history) history.set(c._v1key, (history.get(c._v1key) || 0) + depthLeft * depthLeft);
                        if (o.countermove && prevKey) counter.set(prevKey, c._v1key);
                    }
                    break;
                }
            }
        }
        if (tt) {
            // bound type relative to the window this node was searched with
            let flag = 0;
            if (o.alphaBeta) {
                if (best <= alpha0) flag = -1;      // upper bound
                else if (best >= beta0) flag = 1;   // lower bound
            }
            ttStore(key, depthLeft, ply, best, flag, bestKey);
        }
        return best;
    }

    return { search, stats, options: o, tt };
}

// Root search: returns {best, score, depthCompleted, timedOut, nodes, ...}
function challengerV1Search(rootState, rootColor, rootMoves, depth, magnifiers, filters, flags, clock, options) {
    const S = challengerV1MakeSearcher(rootColor, rootState.board, magnifiers, filters, flags, clock, options);
    const o = S.options;

    // Root: maximizing over root moves; exact score of the best move when the
    // window [lo, hi] contains it. NaN scores are ignored (as min/max do inside).
    function rootSearch(d, moves, lo, hi) {
        let alpha = lo, best = null, bestScore = -Infinity;
        const scores = new Map();
        for (const m of moves) {
            const v = m.won ? challengerV1TerminalScore(m.won, rootColor, 1)
                            : S.search(m.pieces, challengerV1Enemy(rootColor), d - 1, 1, o.alphaBeta ? alpha : -Infinity, o.alphaBeta ? hi : Infinity, m._v1key);
            scores.set(m, v);
            if (v > bestScore) { best = m; bestScore = v; }
            if (o.alphaBeta && bestScore > alpha) alpha = bestScore;
            if (o.alphaBeta && alpha >= hi) break;
        }
        if (best === null) best = moves[0]; // every score NaN or -Infinity: same value as the reference
        return { best, bestScore, scores };
    }

    for (const m of rootMoves) m._v1key = challengerV1MoveKey(rootState.pieces, m, rootColor);
    let order = rootMoves.slice();
    let result = null, depthCompleted = 0, timedOut = false, researches = 0;
    const firstDepth = o.iterativeDeepening ? 1 : depth;
    const sortKey = (v) => (v === v ? v : -Infinity);
    try {
        for (let d = firstDepth; d <= depth; d++) {
            let r;
            if (o.alphaBeta && o.aspiration && result && isFinite(result.bestScore) && !challengerV1IsWinScore(result.bestScore)) {
                const w = o.aspirationWindow;
                const lo = result.bestScore - w, hi = result.bestScore + w;
                r = rootSearch(d, order, lo, hi);
                if (!(r.bestScore > lo && r.bestScore < hi)) { researches++; r = rootSearch(d, order, -Infinity, Infinity); }
            } else {
                r = rootSearch(d, order, -Infinity, Infinity);
            }
            result = r;
            depthCompleted = d;
            // next iteration: best move first, then by this iteration's scores
            order = order.slice().sort((a, b) => {
                if (a === r.best) return -1;
                if (b === r.best) return 1;
                const sa = r.scores.has(a) ? sortKey(r.scores.get(a)) : -Infinity, sb = r.scores.has(b) ? sortKey(r.scores.get(b)) : -Infinity;
                return (sb - sa) || 0;
            });
        }
    } catch (e) {
        if (!(e instanceof ChallengerTimeout)) throw e;
        timedOut = true;
    }
    return {
        best: result ? result.best : null, score: result ? result.bestScore : undefined,
        depthCompleted, timedOut, ttEntries: S.tt ? S.tt.size : 0, researches, stats: S.stats,
    };
}

function challengerV1ChooseMove(state, color, opts, flags, rootMoves, depth, magnifiers, filters, clock) {
    const r = challengerV1Search(state, color, rootMoves, depth, magnifiers, filters, flags, clock, opts.search);
    let move = r.best;
    if (!move) {
        // timed out before depth 1 finished: best 1-ply evaluation (NaN ignored)
        let ranked = null;
        for (const m of rootMoves) {
            const v = m.won ? challengerV1TerminalScore(m.won, color, 1) : challengerV1Evaluate(color, m.pieces, state.board, magnifiers);
            if (!ranked || v > ranked.v || ranked.v !== ranked.v) ranked = { m, v };
        }
        move = ranked.m;
        move.value = ranked.v;
    } else {
        move.value = r.score;
    }
    move.challengerInfo = { version: CHALLENGER_VERSION, engine: 'v1', rootMoves: rootMoves.length, nodes: clock.nodes(),
        depthCompleted: r.depthCompleted, timedOut: r.timedOut, ttEntries: r.ttEntries, ttHits: r.stats.ttHits,
        ttBoundHits: r.stats.ttBoundHits, ttClears: r.stats.ttClears, researches: r.researches,
        noMovesErrors: r.stats.noMovesErrors, lastNoMovesError: r.stats.lastNoMovesError };
    return move;
}
