// =============================================================================
// Challenger core search v1 (build steps 2 and 3).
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
//
// Build step 3: quiescence search (option `quiescence`). At depth 0 the search
// does not stop in the middle of an exchange: the side to move may "stand pat"
// (take the static evaluation) or play a NOISY move, and so on up to qMaxPly
// extra plies. A move is noisy when its real effect, as played by the rules
// engine (all hooks included), ends the game or changes the piece set (a
// piece taken, converted or promoted). That covers ordinary captures,
// promotions and hook-driven captures made by the moving piece (explosions,
// ranged takes, conversions...) without naming pieces. Value-only changes (a
// pawn whose value grows as it advances) and spawns are quiet.
// Known limits (the same in the search and the reference): quiescence has no
// check handling and does not detect "no legal moves" (it stands pat), and
// the exchange check asks whether the square is attacked, not whether the
// recapture is legal (a pawn defended only by a king that cannot recapture
// counts as defended).
// Static exchange check (option `see`): a capture of a piece worth less than
// the mover, on a square the opponent attacks, is a losing capture and is
// skipped inside quiescence (before it is even simulated). Captures where the
// mover or the victim has a capture/move hook are never skipped this way: they
// are always searched for real. Noisy moves are tried biggest gain first,
// cheapest mover first.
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
    quiescence: true,
    qMaxPly: 8,
    see: true,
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

// Piece-set summary: per colour, the count and a hash of the piece kinds.
// challengerV1IsNoisyChange(before, after) is true when a piece of either
// colour disappeared (captured, exploded, converted to the other colour) or,
// with equal counts, a piece changed kind (promotion, transformation). Pieces
// that only move, value-only changes (a pawn whose value depends on its rank)
// and pure additions (a piece spawning a new piece every move) are quiet:
// counting spawns as noisy made quiescence run to qMaxPly in every position
// of armies with spawners.
var challengerV1KindHashCache = new Map();
function challengerV1KindHash(p) {
    const k = p.icon + '|' + p.name;
    let h = challengerV1KindHashCache.get(k);
    if (h === undefined) {
        h = 0x811c9dc5;
        for (let i = 0; i < k.length; i++) h = Math.imul(h ^ k.charCodeAt(i), 16777619);
        h = h >>> 0;
        if (challengerV1KindHashCache.size < 10000) challengerV1KindHashCache.set(k, h);
    }
    return h;
}
function challengerV1Signature(pieces) {
    let wn = 0, bn = 0, wh = 0, bh = 0;
    for (let j = 0; j < pieces.length; j++) {
        const p = pieces[j];
        if (p.color === 'white') { wn++; wh = (wh + challengerV1KindHash(p)) >>> 0; }
        else { bn++; bh = (bh + challengerV1KindHash(p)) >>> 0; }
    }
    return { wn: wn, wh: wh, bn: bn, bh: bh };
}
function challengerV1IsNoisyChange(a, b) {
    if (b.wn < a.wn || b.bn < a.bn) return true;
    return b.wn === a.wn && b.bn === a.bn && (b.wh !== a.wh || b.bh !== a.bh);
}

function challengerV1PieceValue(p) {
    const v = p && p.value;
    return (typeof v === 'number' && v === v && Math.abs(v) !== Infinity) ? v : 0;
}

// Noisy moves of the side to move (see the header), ordered for quiescence.
// Squares are pre-selected cheaply, before any simulation: a move is
// simulated when its target square holds a piece, or when the moving piece
// has a hook that can act at a distance or change how it moves
// (afterPieceMove, afterPlayerMove, conditionalMoves: e.g. en passant,
// special captures, promotions). Known gap: a move to an empty square by a
// piece without such hooks is not simulated, so a capture made only by
// ANOTHER piece's afterPlayerMove reaction to it is missed (no current piece
// does this; a test checks all stored positions).
// Whether a simulated move is kept is decided by what the simulation actually
// did: the game ended, or challengerV1IsNoisyChange (a piece taken, converted
// or promoted -- by the move or by any hook).
// Static exchange check (see = true), also before simulation, so a losing
// capture costs nothing: a capture of an enemy piece worth less than the mover,
// on a square the opponent attacks, is skipped -- unless the mover or the
// victim has a capture/move hook (afterPieceMove, afterEnemyPieceTaken,
// afterThisPieceTaken): those are always simulated and searched for real.
// stats (optional) counts SEE skips.
function challengerV1NoisyMoves(pieces, board, toMove, rootColor, filters, flags, see, stats) {
    const at = new Map();
    for (let i = 0; i < pieces.length; i++) at.set(pieces[i].x + ',' + pieces[i].y, pieces[i]);
    const opp = challengerV1Enemy(toMove);
    const attackState = { pieces: pieces, board: board, turn: opp };
    const attackedCache = new Map();
    const squareFilter = (piece, sq) => {
        const k = sq.x + ',' + sq.y;
        const victim = at.get(k);
        if (!victim) return !!piece.afterPieceMove || !!piece.afterPlayerMove || !!piece.conditionalMoves;
        if (see && victim.color === opp && !piece.afterPieceMove && !piece.afterEnemyPieceTaken && !victim.afterThisPieceTaken
            && challengerV1PieceValue(piece) > challengerV1PieceValue(victim)) {
            let attacked = attackedCache.get(k);
            if (attacked === undefined) {
                attacked = areYouCheckedWithoutTempMoves(attackState, opp, { x: sq.x, y: sq.y, color: toMove });
                attackedCache.set(k, attacked);
            }
            if (attacked) { if (stats) stats.seeSkips++; return false; }
        }
        return true;
    };
    const children = challengerGenerateMoves({ pieces: pieces, board: board, turn: toMove }, toMove, filters, toMove !== rootColor, flags, squareFilter);
    if (!children.length) return children;
    let ownBefore = 0, oppBefore = 0;
    const ownPieces = [];
    for (let j = 0; j < pieces.length; j++) {
        if (pieces[j].color === toMove) { ownBefore += challengerV1PieceValue(pieces[j]); ownPieces.push(pieces[j]); }
        else oppBefore += challengerV1PieceValue(pieces[j]);
    }
    const sigBefore = challengerV1Signature(pieces);
    const out = [];
    for (let i = 0; i < children.length; i++) {
        const c = children[i];
        const moverValue = challengerV1PieceValue(ownPieces[c.pieceCounter]);
        if (c.won) { out.push({ c, gain: Infinity, mover: moverValue }); continue; }
        let own = 0, oppM = 0;
        const ps = c.pieces;
        for (let j = 0; j < ps.length; j++) {
            if (ps[j].color === toMove) own += challengerV1PieceValue(ps[j]); else oppM += challengerV1PieceValue(ps[j]);
        }
        if (!challengerV1IsNoisyChange(sigBefore, challengerV1Signature(ps))) continue; // quiet
        out.push({ c, gain: (own - ownBefore) - (oppM - oppBefore), mover: moverValue });
    }
    out.sort((a, b) => (b.gain - a.gain) || (a.mover - b.mover));
    return out.map(e => e.c);
}

// Quiescence value of a position (fail-soft, root side's view), shared by the
// search and the reference: with alpha = -Infinity, beta = Infinity it is the
// plain minimax over {stand pat} + noisy moves, so both agree exactly.
function challengerV1Quiesce(pieces, board, toMove, rootColor, qply, ply, alpha, beta, magnifiers, filters, flags, o, clock, stats) {
    if (clock && clock.check()) throw new ChallengerTimeout();
    const stand = challengerV1Evaluate(rootColor, pieces, board, magnifiers);
    if (qply >= o.qMaxPly) return stand;
    const maximizing = toMove === rootColor;
    let best = stand;
    if (maximizing) { if (best >= beta) return best; if (best > alpha) alpha = best; }
    else { if (best <= alpha) return best; if (best < beta) beta = best; }
    if (stats) stats.qNodes++;
    const noisy = challengerV1NoisyMoves(pieces, board, toMove, rootColor, filters, flags, o.see, stats);
    const next = challengerV1Enemy(toMove);
    for (let i = 0; i < noisy.length; i++) {
        const c = noisy[i];
        const v = c.won ? challengerV1TerminalScore(c.won, rootColor, ply + 1)
                        : challengerV1Quiesce(c.pieces, board, next, rootColor, qply + 1, ply + 1, alpha, beta, magnifiers, filters, flags, o, clock, stats);
        if (maximizing) { if (v > best) best = v; if (best > alpha) alpha = best; }
        else { if (v < best) best = v; if (best < beta) beta = best; }
        if (alpha >= beta) break;
    }
    return best;
}

// Plain full-width minimax with the v1 ending rules. Reference for tests only.
// qOptions (optional, {qMaxPly, see}): leaves take the quiescence value with a
// full window (plain minimax over stand pat + noisy moves) instead of the
// static evaluation.
function challengerReferenceMinimax(pieces, board, colorToMove, rootColor, depthLeft, ply, magnifiers, filters, flags, qOptions) {
    const qo = qOptions ? Object.assign({ qMaxPly: CHALLENGER_V1_DEFAULT_OPTIONS.qMaxPly, see: CHALLENGER_V1_DEFAULT_OPTIONS.see }, qOptions) : null;
    function rec(ps, toMove, d, p, won) {
        if (won) return challengerV1TerminalScore(won, rootColor, p);
        if (d === 0) {
            if (qo) return challengerV1Quiesce(ps, board, toMove, rootColor, 0, p, -Infinity, Infinity, magnifiers, filters, flags, qo, null, null);
            return challengerV1Evaluate(rootColor, ps, board, magnifiers);
        }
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
    const stats = { ttHits: 0, ttBoundHits: 0, ttClears: 0, noMovesErrors: 0, lastNoMovesError: null, qNodes: 0, seeSkips: 0 };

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
        if (depthLeft === 0) {
            if (o.quiescence) return challengerV1Quiesce(pieces, board, toMove, rootColor, 0, ply, o.alphaBeta ? alpha : -Infinity, o.alphaBeta ? beta : Infinity, magnifiers, filters, flags, o, clock, stats);
            return challengerV1Evaluate(rootColor, pieces, board, magnifiers);
        }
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
        noMovesErrors: r.stats.noMovesErrors, lastNoMovesError: r.stats.lastNoMovesError,
        qNodes: r.stats.qNodes, seeSkips: r.stats.seeSkips };
    return move;
}
