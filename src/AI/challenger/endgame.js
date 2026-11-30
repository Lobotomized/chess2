// =============================================================================
// Challenger endgame knowledge (mates / Shroom module). Challenger only; the
// existing forcedAlgorithms.js is untouched. Everything is detected by
// behaviour, never by piece name:
//   royal    = a piece whose value is >= 100 (every piece whose capture ends
//              the game has such a value and no other does: checked for the
//              whole pool by tools/ai/hook-audit.js);
//   immobile = a royal piece with no moves at all (moves empty, no
//              conditionalMoves): Shroom-like lose-condition targets.
// Both terms are evaluation magnifiers ({method, options}, summed per piece
// like the existing ones), so the search and the reference see the same
// numbers. They are appended to the challenger's magnifiers only when the
// search options ask for them (mateSqueeze / siege): going live is the
// owner's decision.
//
// Lone-royal squeeze (mateSqueeze): when one side has nothing but royal
// pieces left, its royal is worse off the fewer squares it can move to and
// the closer it is to the board edge, and the attacking side's royal is
// better off the closer it is (mates need the own royal's help). The search
// then finds the actual mate through the game's own rules (state.won).
// Board size comes from the real board.
//
// Siege (siege): every immobile royal target is worth perTarget to its owner.
// Needed because value bookkeeping hides the loss: when the first of two
// Shrooms is taken, the last one's value doubles (1000 -> 2000), so material
// alone says the capture gained nothing. For every target, attackers (enemy pieces
// whose moves reach its square, the engine's own attack test) against
// defenders (its own side's pieces that reach the square). More attackers
// than defenders is good for the attacker; the owner wants defenders.
// =============================================================================

var CHALLENGER_ROYAL_VALUE = 100;

function challengerIsRoyal(p) { return typeof p.value === 'number' && p.value >= CHALLENGER_ROYAL_VALUE; }
function challengerIsImmobile(p) { return (!p.moves || p.moves.length === 0) && !p.conditionalMoves; }

// board geometry, cached per board array
var challengerBoardInfoCache = new WeakMap();
function challengerBoardInfo(board) {
    let info = challengerBoardInfoCache.get(board);
    if (info) return info;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < board.length; i++) {
        const s = board[i];
        if (s.x < minX) minX = s.x; if (s.x > maxX) maxX = s.x;
        if (s.y < minY) minY = s.y; if (s.y > maxY) maxY = s.y;
    }
    info = { minX, maxX, minY, maxY, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2 };
    challengerBoardInfoCache.set(board, info);
    return info;
}

function challengerOnlyRoyals(pieces, color) {
    let any = false;
    for (let j = 0; j < pieces.length; j++) {
        const p = pieces[j];
        if (p.color !== color) continue;
        any = true;
        if (!challengerIsRoyal(p)) return false;
    }
    return any;
}

// Number of squares a piece can move to (the engine's own move lighting).
function challengerMobility(piece, pieces, board) {
    lightBoardFE(piece, { pieces: pieces, board: board, turn: piece.color }, 'counted', undefined, true);
    let n = 0;
    for (let i = 0; i < board.length; i++) if (board[i].counted) n++;
    closeLights(board, 'counted');
    return n;
}

// Magnifier: value of a royal piece for its owner in a lone-royal ending.
function challengerMagnifierLoneRoyal(piece, pieces, board, colorPerspective, options) {
    if (!challengerIsRoyal(piece) || challengerIsImmobile(piece)) return 0;
    const enemy = piece.color === 'white' ? 'black' : 'white';
    const info = challengerBoardInfo(board);
    if (challengerOnlyRoyals(pieces, piece.color) && !challengerOnlyRoyals(pieces, enemy)) {
        // the lone side: mobility and centrality are good for it
        const mob = challengerMobility(piece, pieces, board);
        const edge = Math.min(piece.x - info.minX, info.maxX - piece.x, piece.y - info.minY, info.maxY - piece.y);
        return options.mobility * mob + options.center * edge;
    }
    if (challengerOnlyRoyals(pieces, enemy) && !challengerOnlyRoyals(pieces, piece.color)) {
        // the attacking side: own royal close to the enemy royal
        let best = Infinity;
        for (let j = 0; j < pieces.length; j++) {
            const e = pieces[j];
            if (e.color !== enemy) continue;
            const d = Math.max(Math.abs(e.x - piece.x), Math.abs(e.y - piece.y));
            if (d < best) best = d;
        }
        return best === Infinity ? 0 : -options.proximity * best;
    }
    return 0;
}

// count pieces of `side` whose moves reach (x, y)
function challengerCountReaching(pieces, board, side, x, y) {
    let n = 0;
    for (let j = 0; j < pieces.length; j++) {
        const a = pieces[j];
        if (a.color !== side) continue;
        // only this attacker of its colour; its team mates stay on the board as
        // neutral blockers (no moves, no colour), so lines through them stay blocked
        const sub = [];
        for (let k = 0; k < pieces.length; k++) {
            const q = pieces[k];
            if (q === a || q.color !== side) sub.push(q);
            else sub.push({ x: q.x, y: q.y, color: 'neutral', icon: '', moves: [], value: 0 });
        }
        if (areYouCheckedWithoutTempMoves({ pieces: sub, board: board, turn: side }, side, { x: x, y: y, color: side === 'white' ? 'black' : 'white' })) n++;
    }
    return n;
}

// Magnifier: safety of an immobile royal target for its owner.
function challengerMagnifierSiege(piece, pieces, board, colorPerspective, options) {
    if (!challengerIsRoyal(piece) || !challengerIsImmobile(piece)) return 0;
    const enemy = piece.color === 'white' ? 'black' : 'white';
    const attackers = challengerCountReaching(pieces, board, enemy, piece.x, piece.y);
    if (!attackers) return options.perTarget + (options.safe || 0);
    const defenders = challengerCountReaching(pieces, board, piece.color, piece.x, piece.y);
    return options.perTarget + options.perPiece * (defenders - attackers) - (defenders < attackers ? options.hanging : 0);
}

// King safety (kingSafety): for every mobile royal piece, enemy non-royal
// pieces close to it are danger and its own non-royal pieces close to it are
// shelter. Closeness is the Chebyshev distance d: weight max(0, reach + 1 - d) / reach
// (1 next to it, falling to 0 beyond reach). Piece values are capped so one
// huge piece does not dominate. Danger counts quadratically (one attacker is
// rarely a threat, several are), shelter linearly:
//   value = -attack * danger^2 / scale + shelter * min(shelterSum, shelterCap)
// The evaluation is symmetric, so the same term rewards bringing pieces close
// to the enemy royal. Pure geometry (no move generation): cheap enough to run at
// every leaf.
function challengerMagnifierKingSafety(piece, pieces, board, colorPerspective, options) {
    if (!challengerIsRoyal(piece) || challengerIsImmobile(piece)) return 0;
    const reach = options.reach, cap = options.valueCap;
    let danger = 0, shelter = 0;
    for (let j = 0; j < pieces.length; j++) {
        const q = pieces[j];
        if (q === piece || challengerIsRoyal(q)) continue;
        const v = typeof q.value === 'number' && q.value === q.value ? (q.value > cap ? cap : q.value > 0 ? q.value : 0) : 0;
        if (!v) continue;
        const dx = q.x - piece.x, dy = q.y - piece.y;
        const d = Math.max(dx < 0 ? -dx : dx, dy < 0 ? -dy : dy);
        if (d > reach) continue;
        const w = (reach + 1 - d) / reach;
        if (q.color === piece.color) shelter += v * w; else danger += v * w;
    }
    return -options.attack * danger * danger / options.scale + options.shelter * (shelter < options.shelterCap ? shelter : options.shelterCap);
}

var CHALLENGER_ENDGAME_OPTIONS = {
    kingSafety: { reach: 3, valueCap: 10, attack: 0.15, scale: 10, shelter: 0.05, shelterCap: 6 },
    loneRoyal: { mobility: 0.3, center: 0.6, proximity: 0.4 },
    siege: { perTarget: 40, perPiece: 1.5, hanging: 3, safe: 0 },
};

// Extra magnifiers for the given search options (empty when both are off).
function challengerEndgameMagnifiers(so) {
    const out = [];
    if (so && so.mateSqueeze) out.push({ method: challengerMagnifierLoneRoyal, options: CHALLENGER_ENDGAME_OPTIONS.loneRoyal });
    if (so && so.siege) out.push({ method: challengerMagnifierSiege, options: CHALLENGER_ENDGAME_OPTIONS.siege });
    if (so && so.kingSafety) out.push({ method: challengerMagnifierKingSafety, options: Object.assign({}, CHALLENGER_ENDGAME_OPTIONS.kingSafety, typeof so.kingSafety === 'object' ? so.kingSafety : {}) });
    return out;
}
