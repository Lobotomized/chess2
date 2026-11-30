// =============================================================================
// Challenger core search v1 (build steps 2, 3 and 4).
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
// Build step 5: threat extension (option threatExtension, not exact). Near
// the leaves (depthLeft <= extensionMaxDepthLeft), a side whose royal piece is
// attacked gets one more ply of full search instead of the static evaluation /
// stand pat, up to extensionMaxPly.
//
// Build step 4: selective search (options nullMove, lmr, futility). These
// trade exactness for depth and are judged by the arena, not by the reference:
//   null move: at depthLeft >= nullMinDepth, when the side to move's static
//     evaluation is already past beta (alpha for the minimizing side), let it
//     pass; if a search reduced by nullReduction still fails high (low), cut.
//     Not twice in a row, not when the side has no non-pawn, non-royal piece
//     (zugzwang guard), and never cut on a win/loss score.
//   late-move reductions: from the lmrMinIndex-th move on, at depthLeft >=
//     lmrMinDepth, a quiet move (piece set unchanged, game not ended) is first
//     searched one ply shallower; it is searched again at full depth when it
//     improves the window.
//   futility: at depthLeft 1, when static evaluation + futilityMargin cannot
//     reach alpha (or - margin cannot reach beta for the minimizer), quiet
//     moves are skipped; noisy moves are still searched.
// With all three off the search is exact (tests compare against the reference).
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
    // Build step 4: selective search (not exact; judged in the arena).
    nullMove: false,        // pass the move; if still >= beta, cut (needs depthLeft >= nullMinDepth)
    nullMinDepth: 2,
    nullReduction: 1,
    lmr: false,             // late quiet moves searched 1 ply less first, re-searched if they look good
    lmrMinDepth: 2,
    lmrMinIndex: 3,
    futility: false,        // at depthLeft 1, skip quiet moves that cannot reach the window
    futilityMargin: 3,      // in evaluation units (defaultCharacter: a pawn is worth 1.5)
    // Build step 8 (speed, exact): cache static evaluations by position key
    // (the same key as the TT, so the same number comes back).
    // Mates / Shroom module (endgame.js): extra evaluation terms, off until
    // the owner decides they go live.
    mateSqueeze: false,
    siege: false,
    // King safety (endgame.js challengerMagnifierKingSafety): enemy pieces near
    // a mobile royal piece are danger, own pieces near it shelter. true or an
    // object overriding CHALLENGER_ENDGAME_OPTIONS.kingSafety.
    kingSafety: false,
    // Keep the TT / history tables between the turns of one game (see
    // challengerV1PersistentTables). Off until measured.
    persistentTT: false,
    // Build step 7: time management. softTimeMs (0 = off) is the normal
    // thinking time; the hard cap is the caller's timeLimitMs.
    softTimeMs: 0,
    nextIterationFactor: 0.5,   // do not start depth d+1 after this share of the soft time
    instabilityExtend: 2,       // best move changed / score dropped: soft time x this (still <= hard cap)
    scoreDropMargin: 0.75,      // "score dropped" = by more than this (half a pawn with defaultCharacter)
    // Build step 6: repetition avoidance with contempt (see challengerV1History).
    repetition: true,
    contempt: 0.5,              // a repeated position scores -contempt for the root side
    // Build step 5: threat extension (see challengerV1RoyalAttacked).
    threatExtension: false,     // measured -44 Elo [-90, 1] at 500 ms: off
    extensionMaxPly: 12,        // no extension beyond this ply (bounds the search)
    extensionMaxDepthLeft: 1,   // extend only near the leaves, where the threat would be missed
    // Build step 8: lazy evaluation in quiescence (not exact). The cheap
    // material terms are computed first; if they are already lazyMargin
    // outside the window, the expensive terms (mobility...) are skipped.
    lazyEval: true,             // measured +56 Elo [14, 101] at 500 ms
    lazyMargin: 4,
    evalCache: false,       // measured: the key costs more than the evaluation it saves (0.36x)
    evalCacheMaxEntries: 300000,
};

function challengerV1TerminalScore(won, rootColor, ply) {
    if (won === 'tie') return 0;
    return won === rootColor ? CHALLENGER_V1_WIN - ply : -(CHALLENGER_V1_WIN - ply);
}

function challengerV1IsWinScore(v) {
    return v > CHALLENGER_V1_WIN - CHALLENGER_V1_MATE_BAND || v < -(CHALLENGER_V1_WIN - CHALLENGER_V1_MATE_BAND);
}

// Leaf evaluation used by the search AND the reference (identical numbers).
// Same sum as challengerEvaluate, except that a term which is not a number
// (NaN, undefined) counts as 0 for that piece only. Piece data can be
// incomplete: the Dragon has no posValue, so the mobility term gives NaN, and
// summing it turned EVERY evaluation with a Dragon on the board into NaN (then
// 0 below): the challenger played blind in all Promoters armies (measured
// -226 to -439 Elo against the stored Promoters bots).
function challengerV1EvaluateTerms(colorPerspective, pieces, board, magnifierMethods) {
    let valueCounter = 0;
    const len = pieces.length, magLen = magnifierMethods.length;
    for (let i = 0; i < len; i++) {
        const piece = pieces[i];
        const mine = colorPerspective === piece.color;
        let magnifier = 0;
        for (let j = 0; j < magLen; j++) {
            const magObj = magnifierMethods[j];
            const opt = magObj.options;
            if (opt && (mine ? opt.onlyForEnemy : opt.onlyForMe)) continue;
            const t = magObj.method(piece, pieces, board, piece.color, opt);
            if (typeof t === 'number' && t === t) magnifier += t;
        }
        if (mine) valueCounter += magnifier; else valueCounter -= magnifier;
    }
    return valueCounter;
}

function challengerV1Evaluate(rootColor, pieces, board, magnifiers) {
    const v = challengerV1EvaluateTerms(rootColor, pieces, board, magnifiers);
    if (v > CHALLENGER_V1_EVAL_LIMIT) return CHALLENGER_V1_EVAL_LIMIT;
    if (v < -CHALLENGER_V1_EVAL_LIMIT) return -CHALLENGER_V1_EVAL_LIMIT;
    if (v !== v) return 0; // a broken magnifier: NaN would make whole subtrees +-Infinity
    return v;
}

// Static evaluation through the searcher's cache (o._evalCache, set by
// challengerV1MakeSearcher when evalCache is on). Exact: the key covers every
// field the evaluation reads (see challengerV1Key), so a hit returns the
// number the evaluation would compute. The reference passes no cache.
function challengerV1EvalCached(o, rootColor, pieces, board, magnifiers, stats) {
    const cache = o._evalCache;
    if (!cache) return challengerV1Evaluate(rootColor, pieces, board, magnifiers);
    const key = challengerV1Key(pieces, '');
    let v = cache.get(key);
    if (v !== undefined) { if (stats) stats.evalHits++; return v; }
    v = challengerV1Evaluate(rootColor, pieces, board, magnifiers);
    if (cache.size >= o.evalCacheMaxEntries) cache.clear();
    cache.set(key, v);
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
            + JSON.stringify(p.moves) + ',' + (p.weakMoves ? JSON.stringify(p.weakMoves) : '') + challengerV1ExtraKeyPart(p);
    }
    let h1 = 0x811c9dc5, h2 = 0x01000193 ^ 0x5bd1e995;
    for (let i = 0; i < s.length; i++) {
        const c = s.charCodeAt(i);
        h1 = Math.imul(h1 ^ c, 16777619);
        h2 = Math.imul(h2 ^ c, 2246822519) ^ (h2 >>> 15);
    }
    return (h1 >>> 0).toString(36) + ':' + (h2 >>> 0).toString(36) + ':' + s.length.toString(36);
}

// Extra primitive data fields (beyond the standard ones) take part in the key,
// since hooks read them (e.g. death ranks). Cached per piece kind.
var CHALLENGER_V1_STD_KEYS = new Set(['icon', 'name', 'id', 'initialX', 'initialY', 'customDef', 'moves', 'specialMoves', 'weakMoves', 'x', 'y', 'color',
    'value', 'posValue', 'moved', 'enPassantMove', 'direction', 'options', 'centerBoard']);
function challengerV1ExtraKeyPart(p) {
    let out = '';
    for (const k in p) {
        if (CHALLENGER_V1_STD_KEYS.has(k)) continue;
        const v = p[k];
        const t = typeof v;
        if (t === 'number' || t === 'string' || t === 'boolean') out += ';' + k + '=' + v;
    }
    return out;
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

var CHALLENGER_V1_NULL_EPS = 1e-6;

// Step 6. The game has no repetition rule and the AI gets no move history, so
// the challenger remembers, per game, the positions it has seen at its turns
// and after its own moves (the worker lives for the whole game). Inside the
// search, reaching one of them again scores -contempt for the root side: a
// side that is ahead stops shuffling and makes progress; one that is behind
// still prefers a repetition to a loss. The game rules are unchanged.
// Keys are independent of piece order (the UI shuffles pieces before every AI
// move); a cheap commutative hash filters before the exact sorted key.
var challengerV1History = { cheap: new Map(), size: 0, rootCount: -1, boardLen: -1 };
function challengerV1CheapHash(pieces, toMove) {
    let h = toMove === 'white' ? 0x9e3779b9 : 0x7f4a7c15;
    for (let j = 0; j < pieces.length; j++) {
        const p = pieces[j];
        let x = Math.imul(challengerV1KindHash(p) ^ Math.imul((p.x | 0) + 1, 73856093) ^ Math.imul((p.y | 0) + 1, 19349663), 0x85ebca6b);
        x ^= x >>> 13;
        h = (h + x) | 0;
    }
    return h;
}
function challengerV1HistoryKey(pieces, toMove) {
    const parts = new Array(pieces.length);
    for (let j = 0; j < pieces.length; j++) {
        const p = pieces[j];
        parts[j] = p.icon + ',' + p.name + ',' + p.color + ',' + p.x + ',' + p.y + ',' + p.value + ',' + (p.moved ? 1 : 0) + ','
            + (p.enPassantMove ? 1 : 0) + ',' + p.direction + ',' + JSON.stringify(p.moves) + ',' + (p.weakMoves ? JSON.stringify(p.weakMoves) : '');
    }
    parts.sort();
    return toMove + '|' + parts.join('|');
}
function challengerV1HistoryHas(pieces, toMove) {
    if (!challengerV1History.size) return false;
    const list = challengerV1History.cheap.get(challengerV1CheapHash(pieces, toMove));
    if (!list) return false;
    return list.includes(challengerV1HistoryKey(pieces, toMove));
}
function challengerV1HistoryAdd(pieces, toMove) {
    const H = challengerV1History;
    if (H.size > 4000) { H.cheap.clear(); H.size = 0; }
    const ch = challengerV1CheapHash(pieces, toMove), k = challengerV1HistoryKey(pieces, toMove);
    let list = H.cheap.get(ch);
    if (!list) H.cheap.set(ch, list = []);
    if (!list.includes(k)) { list.push(k); H.size++; }
}
// Step 11 groundwork: tables kept across the turns of one game, per colour
// and settings (one worker may serve both sides with different settings).
// TT values are from the root side's view, so the colour is part of the key.
var challengerV1Persistent = new Map();
function challengerV1PersistentTables(rootColor, magnifiers, filters, o) {
    let sig = rootColor + '|';
    for (const m of magnifiers) sig += (m.method && m.method.name) + JSON.stringify(m.options || {}) + ';';
    for (const f of filters || []) sig += (f.method && f.method.name) + JSON.stringify(f.options || {}) + (f.allowEnemy ? '!' : '') + ';';
    for (const k of ['quiescence', 'qMaxPly', 'see', 'nullMove', 'lmr', 'futility', 'threatExtension', 'repetition', 'contempt', 'lazyEval', 'lazyMargin', 'mateSqueeze', 'siege'])
        sig += k + '=' + o[k] + ',';
    let t = challengerV1Persistent.get(sig);
    if (!t) {
        if (challengerV1Persistent.size > 8) challengerV1Persistent.clear();
        challengerV1Persistent.set(sig, t = { tt: new Map(), history: new Map(), counter: new Map() });
    }
    if (t.tt.size >= o.ttMaxEntries) t.tt.clear();
    return t;
}

// A new game: clearly more pieces than at the last root (pieces that spawn
// new pieces add one or two per turn, so a small increase is not a new game),
// or another board.
function challengerV1HistoryNewRoot(pieces, board) {
    const H = challengerV1History;
    if (pieces.length > H.rootCount + 3 || board.length !== H.boardLen) { H.cheap.clear(); H.size = 0; challengerV1Persistent.clear(); }
    H.rootCount = pieces.length; H.boardLen = board.length;
}

// Step 5. Royal pieces are found by value, not by name: in the pool, every
// piece whose loss can end the game (kings, Shrooms, ...) has value >= 100 and
// no other piece does (the arena's adjudication uses the same rule). A side is
// "under threat" when one of its royal pieces stands on a square the opponent
// attacks (the rules engine's own attack test).
var CHALLENGER_V1_ROYAL_VALUE = 100;
function challengerV1RoyalAttacked(pieces, board, color) {
    const opp = challengerV1Enemy(color);
    let st = null;
    for (let j = 0; j < pieces.length; j++) {
        const p = pieces[j];
        if (p.color !== color || !(challengerV1PieceValue(p) >= CHALLENGER_V1_ROYAL_VALUE)) continue;
        if (!st) st = { pieces: pieces, board: board, turn: opp };
        if (areYouCheckedWithoutTempMoves(st, opp, { x: p.x, y: p.y, color: color })) return true;
    }
    return false;
}

// Zugzwang guard for the null move: the side must have a piece that is
// neither a pawn-like piece (value < 2) nor royal (value >= 100).
function challengerV1HasNullMaterial(pieces, color) {
    for (let j = 0; j < pieces.length; j++) {
        const p = pieces[j];
        if (p.color !== color) continue;
        const v = challengerV1PieceValue(p);
        if (v >= 2 && v < 100) return true;
    }
    return false;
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
// Step 8: split magnifiers into cheap (plain piece value) and the rest.
function challengerV1SplitMagnifiers(magnifiers) {
    const cheap = [], rest = [];
    for (const m of magnifiers) {
        if (typeof evaluationMagnifierPiece === 'function' && m.method === evaluationMagnifierPiece && !(m.options && m.options.whoHasMorePieces)) cheap.push(m);
        else rest.push(m);
    }
    return { cheap, rest };
}
function challengerV1LazyStand(o, rootColor, pieces, board, magnifiers, alpha, beta, maximizing, stats) {
    let sp = o._split;
    if (!sp || sp.of !== magnifiers) { sp = o._split = challengerV1SplitMagnifiers(magnifiers); sp.of = magnifiers; }
    if (!sp.cheap.length || !sp.rest.length) return challengerV1EvalCached(o, rootColor, pieces, board, magnifiers, stats);
    const c = challengerV1Evaluate(rootColor, pieces, board, sp.cheap);
    if (maximizing ? c - o.lazyMargin >= beta : c + o.lazyMargin <= alpha) { if (stats) stats.lazyCuts++; return c; }
    const v = c + challengerV1EvaluateTerms(rootColor, pieces, board, sp.rest);
    if (v > CHALLENGER_V1_EVAL_LIMIT) return CHALLENGER_V1_EVAL_LIMIT;
    if (v < -CHALLENGER_V1_EVAL_LIMIT) return -CHALLENGER_V1_EVAL_LIMIT;
    return v === v ? v : 0;
}

function challengerV1Quiesce(pieces, board, toMove, rootColor, qply, ply, alpha, beta, magnifiers, filters, flags, o, clock, stats) {
    if (clock && clock.check()) throw new ChallengerTimeout();
    const stand = o.lazyEval ? challengerV1LazyStand(o, rootColor, pieces, board, magnifiers, alpha, beta, toMove === rootColor, stats)
                             : challengerV1EvalCached(o, rootColor, pieces, board, magnifiers, stats);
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
    o._evalCache = o.evalCache ? new Map() : null;
    // persistentTT: reuse the TT and the history/countermove tables of the
    // previous turns of the same game (same colour and settings)
    const kept = (o.persistentTT && o.transpositionTable) ? challengerV1PersistentTables(rootColor, magnifiers, filters, o) : null;
    const tt = o.transpositionTable ? (kept ? kept.tt : new Map()) : null;
    const killers = [];          // per ply: [key1, key2]
    const history = kept ? kept.history : new Map();   // moveKey -> score
    const counter = kept ? kept.counter : new Map();   // previous moveKey -> reply moveKey
    const stats = { ttHits: 0, ttBoundHits: 0, ttClears: 0, noMovesErrors: 0, lastNoMovesError: null, qNodes: 0, seeSkips: 0,
        nullTries: 0, nullCuts: 0, lmrReductions: 0, lmrResearches: 0, futilitySkips: 0, evalHits: 0, extensions: 0, repetitions: 0, lazyCuts: 0 };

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
        // step 5: a side whose royal piece is attacked searches one ply more
        // (never stands pat in quiescence while under threat)
        if (o.threatExtension && ply > 0 && ply < o.extensionMaxPly && depthLeft <= o.extensionMaxDepthLeft
            && challengerV1RoyalAttacked(pieces, board, toMove)) {
            stats.extensions++;
            depthLeft++;
        }
        if (depthLeft === 0) {
            if (o.quiescence) return challengerV1Quiesce(pieces, board, toMove, rootColor, 0, ply, o.alphaBeta ? alpha : -Infinity, o.alphaBeta ? beta : Infinity, magnifiers, filters, flags, o, clock, stats);
            return challengerV1EvalCached(o, rootColor, pieces, board, magnifiers, stats);
        }
        if (o.alphaBeta && o.mateDistancePruning) {
            const lo = -(CHALLENGER_V1_WIN - ply), hi = CHALLENGER_V1_WIN - ply;
            if (alpha < lo) alpha = lo;
            if (beta > hi) beta = hi;
            if (alpha >= beta) return alpha;
        }
        const alpha0 = alpha, beta0 = beta;
        let key = null, ttBestKey = null;
        if (o.repetition && ply > 0 && prevKey !== 'null' && challengerV1HistoryHas(pieces, toMove)) { stats.repetitions++; return -o.contempt; }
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
        // ---- step 4: selective search (only with alpha-beta, never at the root)
        const selective = o.alphaBeta && ply > 0;
        let staticEval = null;
        const getStatic = () => (staticEval === null ? (staticEval = challengerV1EvalCached(o, rootColor, pieces, board, magnifiers, stats)) : staticEval);
        if (selective && o.nullMove && depthLeft >= o.nullMinDepth && prevKey !== 'null' && challengerV1HasNullMaterial(pieces, toMove)) {
            const se = getStatic();
            if (maximizing ? se >= beta : se <= alpha) {
                stats.nullTries++;
                const d = Math.max(0, depthLeft - 1 - o.nullReduction);
                const v = maximizing ? search(pieces, next, d, ply + 1, beta - CHALLENGER_V1_NULL_EPS, beta, 'null')
                                     : search(pieces, next, d, ply + 1, alpha, alpha + CHALLENGER_V1_NULL_EPS, 'null');
                if (!challengerV1IsWinScore(v) && (maximizing ? v >= beta : v <= alpha)) { stats.nullCuts++; return v; }
            }
        }
        let futile = false;
        if (selective && o.futility && depthLeft === 1) {
            const se = getStatic();
            futile = maximizing ? se + o.futilityMargin <= alpha : se - o.futilityMargin >= beta;
        }
        const useLmr = selective && o.lmr && depthLeft >= o.lmrMinDepth;
        const sigParent = (futile || useLmr) ? challengerV1Signature(pieces) : null;
        for (let i = 0; i < children.length; i++) {
            const c = children[i];
            let v;
            if (c.won) v = challengerV1TerminalScore(c.won, rootColor, ply + 1);
            else {
                const quiet = sigParent !== null && !challengerV1IsNoisyChange(sigParent, challengerV1Signature(c.pieces));
                if (futile && quiet && i > 0) {
                    stats.futilitySkips++;
                    // fail-soft bound for the skipped move
                    const bound = maximizing ? getStatic() + o.futilityMargin : getStatic() - o.futilityMargin;
                    if (maximizing ? bound > best : bound < best) best = bound;
                    continue;
                }
                if (useLmr && quiet && i >= o.lmrMinIndex) {
                    stats.lmrReductions++;
                    v = search(c.pieces, next, depthLeft - 2, ply + 1, alpha, beta, c._v1key);
                    if (maximizing ? v > alpha : v < beta) { stats.lmrResearches++; v = search(c.pieces, next, depthLeft - 1, ply + 1, alpha, beta, c._v1key); }
                } else {
                    v = search(c.pieces, next, depthLeft - 1, ply + 1, alpha, beta, c._v1key);
                }
            }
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
    let result = null, depthCompleted = 0, timedOut = false, researches = 0, softStop = false, timeExtended = 0;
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
            const prev = result;
            result = r;
            depthCompleted = d;
            // step 7: decide whether to start the next iteration
            if (o.softTimeMs > 0 && clock.elapsed && d < depth) {
                let soft = o.softTimeMs;
                const unstable = prev && (prev.best !== r.best || (isFinite(prev.bestScore) && isFinite(r.bestScore) && r.bestScore < prev.bestScore - o.scoreDropMargin));
                if (unstable) { soft *= o.instabilityExtend; timeExtended++; }
                if (clock.elapsed() > soft * o.nextIterationFactor) { softStop = true; break; }
            }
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
        best: result ? result.best : null, score: result ? result.bestScore : undefined, rootScores: result ? result.scores : null,
        depthCompleted, timedOut, softStop, timeExtended, ttEntries: S.tt ? S.tt.size : 0, researches, stats: S.stats,
    };
}

function challengerV1ChooseMove(state, color, opts, flags, rootMoves, depth, magnifiers, filters, clock) {
    const so = Object.assign({}, CHALLENGER_V1_DEFAULT_OPTIONS, opts.search || {});
    if (opts.softTimeMs !== undefined && (!opts.search || opts.search.softTimeMs === undefined)) so.softTimeMs = opts.softTimeMs;
    if (so.repetition || so.persistentTT) challengerV1HistoryNewRoot(state.pieces, state.board);
    if (so.repetition) challengerV1HistoryAdd(state.pieces, color);
    if ((so.mateSqueeze || so.siege || so.kingSafety) && typeof challengerEndgameMagnifiers === 'function') magnifiers = magnifiers.concat(challengerEndgameMagnifiers(so));
    const r = challengerV1Search(state, color, rootMoves, depth, magnifiers, filters, flags, clock, so);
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
    // step 12: deliberate small mistake (lower difficulty levels only)
    let mistakeInfo = null;
    const mk = opts.mistake;
    // Candidates come from the deep search: a non-best root move's score is an
    // upper bound (fail-soft), so a move whose bound is below best - margin, or
    // a loss, is certainly not acceptable. The picked candidate is then
    // verified with an exact search one ply shallower below it (same total
    // depth), under its own short time cap; if it is not within the margin
    // (or time runs out), the best move is kept.
    if (mk && mk.chance > 0 && rootMoves.length > 1 && r.rootScores && r.depthCompleted >= 1 && Math.random() < mk.chance) {
        const best = r.score;
        const pool = rootMoves.filter(m => {
            if (m === move || !r.rootScores.has(m)) return false;
            const v = r.rootScores.get(m);
            return v === v && v >= best - mk.margin && !(challengerV1IsWinScore(v) && v < 0);
        });
        if (pool.length) {
            const pick = pool[Math.floor(Math.random() * pool.length)];
            let v;
            try {
                const vclock = challengerMakeClock(mk.verifyMs || 300, 0);
                const S2 = challengerV1MakeSearcher(color, state.board, magnifiers, filters, flags, vclock, Object.assign({}, so, { persistentTT: false }));
                v = pick.won ? challengerV1TerminalScore(pick.won, color, 1)
                             : S2.search(pick.pieces, challengerV1Enemy(color), Math.max(0, r.depthCompleted - 1), 1, -Infinity, Infinity, null);
            } catch (e) { v = undefined; }
            if (v !== undefined && v === v && v >= best - mk.margin && !(challengerV1IsWinScore(v) && v < 0)) {
                mistakeInfo = { from: move.xClicked + ',' + move.yClicked, score: v, best: best };
                pick.value = v;
                move = pick;
            } else {
                mistakeInfo = { rejected: true };
            }
        }
    }
    if (so.repetition && move.pieces) challengerV1HistoryAdd(move.pieces, challengerV1Enemy(color));
    move.challengerInfo = { version: CHALLENGER_VERSION, engine: 'v1', rootMoves: rootMoves.length, nodes: clock.nodes(),
        depthCompleted: r.depthCompleted, timedOut: r.timedOut, softStop: r.softStop, timeExtended: r.timeExtended, ttEntries: r.ttEntries, ttHits: r.stats.ttHits,
        ttBoundHits: r.stats.ttBoundHits, ttClears: r.stats.ttClears, researches: r.researches,
        noMovesErrors: r.stats.noMovesErrors, lastNoMovesError: r.stats.lastNoMovesError,
        mistake: mistakeInfo, qNodes: r.stats.qNodes, seeSkips: r.stats.seeSkips, nullCuts: r.stats.nullCuts, lmrReductions: r.stats.lmrReductions,
        lmrResearches: r.stats.lmrResearches, futilitySkips: r.stats.futilitySkips, evalHits: r.stats.evalHits, extensions: r.stats.extensions, repetitions: r.stats.repetitions, lazyCuts: r.stats.lazyCuts };
    return move;
}
