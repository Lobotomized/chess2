// Chess Lords: one battle on the chess board. It uses the game's own rules
// engine (lightBoardFE and playerMove, plus the piece factories in /pieces) and
// adds what a Heroes-style battle needs: armies, deployment, castle
// walls, spells, wards and routing. No DOM in here.
//
// White is always at the bottom. The human player is always White.
(function (root) {
    'use strict';
    const node = typeof module !== 'undefined' && module.exports;
    const D = node ? require('./data.js') : root.HeroesData;
    const C = node ? require('./core.js') : root.HeroesCore;
    // In the browser the engine is a set of plain global functions.
    const engine = node ? {
        ...require('../../helperFunctions.js'), ...require('../../moveMethods.js'), pieces: require('../../pieceDefinitions.js'),
    } : null;
    const light = (...a) => (engine ? engine.lightBoardFE : root.lightBoardFE)(...a);
    const play = (...a) => (engine ? engine.playerMove : root.playerMove)(...a);
    const factory = name => (engine ? engine.pieces[name] : root[name]);
    const toText = o => (engine ? engine.JSONfn : root.JSONfn || JSONfn).stringify(o);

    const SIZE = 8;
    const SAFE_PLIES = 4;      // heroes cannot be captured before both sides moved twice
    const MAX_ROWS = 3;        // home rows an army can fill
    const ROUT = 1 / 3;        // neutral creatures run once this little is left
    const QUIET_LIMIT = 60;    // moves without a capture before the battle is called off
    const FRONT = [4, 3, 5, 2, 6, 1, 7, 0];
    const WALLS = { 0: [], 1: [1, 2, 5, 6], 2: [0, 1, 2, 5, 6, 7], 3: [0, 1, 2, 4, 5, 6, 7] };
    const BREACH_ORDER = [4, 5, 2, 6, 1, 7, 0];
    const other = c => (c === 'white' ? 'black' : 'white');
    const LINES = [[0, -1], [0, 1], [-1, 0], [1, 0], [-1, -1], [1, 1], [-1, 1], [1, -1]];
    const HASTE_MOVES = LINES.map(([x, y]) => ({ type: 'blockable', repeat: true, x, y, impotent: true, haste: true }));
    const neverTaken = function () { return true; };

    function makePiece(B, color, cid, x, y) {
        // Ladybugs only count Shrooms when a Bug hero leads them
        const alone = cid === 'ladybug' && B.sides[color].leader !== 'shrooms';
        const p = factory(alone ? 'strongladybugFactory' : D.CREATURES[cid].factory)(color, x, y);
        p.uid = B.nextUid++;
        p.cid = cid;
        return p;
    }
    // The one or two pieces a hero (or a town's captain) is on the board.
    function placeLeaders(B, color) {
        const s = B.sides[color], L = D.LEADERS[s.leader];
        L.factories.forEach((f, i) => {
            const p = factory(f)(color, L.slots[i], homeRows(B, color, 1)[0]);
            p.uid = B.nextUid++;
            p.cid = 'hero';
            // Dragons wait for both kings. With only one, the missing one counts as arrived.
            const middle = color === 'white' ? 4 : 3;
            if (s.leader === 'doctor') p.northernKingDeathRank = middle;
            if (s.leader === 'northking') p.plagueDoctorDeathRank = middle;
            B.state.pieces.push(p);
        });
    }
    // Pieces that join late are as strong or weak as those already there.
    function catchUp(B, color, p) {
        const s = B.sides[color], heroes = heroPieces(B, color);
        if (s.leader === 'shrooms' && heroes.length < 2 && p && p.weakMoves) { p.isWeakened = true; p.moves = p.weakMoves; }
        for (const k of heroes) if (/PlagueDoctor|NorthernKing/.test(k.icon)) k.afterPieceMove(B.state, { x: k.x, y: k.y }, { x: k.x, y: k.y });
        keepHasted(B);
    }
    const valueOf = cid => D.CREATURES[cid].value;
    const at = (B, x, y) => B.state.pieces.find(p => p.x === x && p.y === y);
    const square = (B, x, y) => B.state.board.find(s => s.x === x && s.y === y);
    const mine = (B, color) => B.state.pieces.filter(p => p.color === color);
    const heroPieces = (B, color) => B.state.pieces.filter(p => p.color === color && p.cid === 'hero');
    const homeRows = (B, color, n) => {
        const k = n || B.sides[color].rows;
        return Array.from({ length: k }, (_, i) => (color === 'white' ? SIZE - 1 - i : i));
    };

    // side: {name, army: [{cid, n}], hero: hero object or null, led: has hero
    // pieces, leader: which ones when there is no hero, human}
    function create(att, def, opts) {
        opts = opts || {};
        const attColor = def.human ? 'black' : 'white';
        const B = {
            state: { board: [], pieces: [], turn: opts.first === 'def' ? other(attColor) : attColor, white: 'player1', black: 'player2' },
            sides: {}, attColor, phase: 'deploy', ply: 0, nextUid: 1, wards: {}, hasted: {}, frozen: {}, resting: {}, silenced: {}, martyrs: {}, morphs: {}, stones: [], history: [], rewound: {}, walls: [], breaches: 0, attMoves: 0,
            sinceCapture: 0, quiet: 0, result: null, log: [], terrain: opts.terrain || 0,
        };
        const setup = (s, role) => {
            return {
                role, name: s.name, hero: s.hero || null, led: !!s.led, leader: s.led ? (s.hero && s.hero.leader) || s.leader || 'king' : null, human: !!s.human, army: s.army.filter(Boolean).map(a => ({ ...a })),
                waiting: [], fallen: [], opening: C.openingMoves(s.hero), rows: 2, backRows: 1, castPly: -9,
                startValue: 0,
            };
        };
        B.sides[attColor] = setup(att, 'att');
        B.sides[other(attColor)] = setup(def, 'def');

        // the fifth rank as the defender counts, so the attacker has little room
        const wallRow = attColor === 'white' ? 4 : 3;
        const cols = WALLS[opts.walls || 0];
        for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
            if (y === wallRow && cols.includes(x)) B.walls.push({ x, y });
            else B.state.board.push({ x, y, light: false });
        }
        for (const color of ['white', 'black']) deploy(B, color);
        untangle(B);
        return B;
    }

    function deploy(B, color) {
        const s = B.sides[color];
        const list = [];
        for (const a of s.army) for (let i = 0; i < a.n; i++) list.push(a.cid);
        list.sort((a, b) => valueOf(b) - valueOf(a));
        const taken = s.led ? D.LEADERS[s.leader].slots : [], seats = FRONT.filter(x => !taken.includes(x));
        // Everyone starts on the board, on up to three rows: the best pieces at the back,
        // the frontline before them. More rows are used only when these are full.
        const heavy = list.filter(c => !isFront(c)), front = list.filter(isFront), cells = [[], [], []];
        // Shrooms cannot step aside, so Ants shield them first
        const shielded = s.leader === 'shrooms' ? taken.filter(() => {
            const i = front.indexOf('ant');
            return i >= 0 && front.splice(i, 1);
        }) : [];
        const open = [seats, FRONT.filter(x => !shielded.includes(x)), FRONT];
        const fill = (row, group) => { while (group.length && cells[row].length < open[row].length) cells[row].push(group.shift()); };
        s.backRows = 0;
        while (s.backRows < MAX_ROWS && (heavy.length || !s.backRows)) fill(s.backRows++, heavy);
        if (s.backRows < MAX_ROWS) {
            // the weakest of the first line stand in the middle, before the hero
            const line = front.splice(0, open[s.backRows].length).reverse();
            fill(s.backRows, line);
        }
        for (const row of [s.backRows - 1, 0, 1, 2]) fill(row, front);
        s.waiting = [...heavy, ...front].sort((a, b) => valueOf(b) - valueOf(a));
        const used = cells.reduce((n, c, i) => (c.length ? i + 1 : n), shielded.length ? 2 : 1);
        s.rows = Math.max(used, 2);
        if (s.led) placeLeaders(B, color);
        const rows = homeRows(B, color, MAX_ROWS);
        for (const x of shielded) B.state.pieces.push(makePiece(B, color, 'ant', x, rows[1]));
        cells.forEach((c, row) => c.forEach((cid, i) => B.state.pieces.push(makePiece(B, color, cid, open[row][i], rows[row]))));
        s.startValue = boardValue(B, color);
    }

    // Pieces that aim at a hero from where they start.
    function aims(B) {
        const out = [];
        for (const color of ['white', 'black']) {
            const ks = heroPieces(B, other(color));
            for (const p of mine(B, color)) if (reach(B, p).some(s => ks.some(k => k.x === s.x && k.y === s.y))) out.push(p);
        }
        return out;
    }
    // Full rows bring the armies close. Nobody should start with a hero in the line
    // of fire, so a piece that aims at one swaps places within its own army.
    function untangle(B) {
        let threats = aims(B);
        for (let tries = 0; threats.length && tries < 12; tries++) {
            let best = null;
            for (const p of threats) {
                if (p.cid === 'hero') continue;
                const from = { x: p.x, y: p.y };
                for (const y of homeRows(B, p.color)) for (let x = 0; x < SIZE; x++) {
                    const q = at(B, x, y);
                    // the Ants before the Shrooms stay where they are
                    if (q === p || (q && (q.cid === 'hero' || q.cid === 'ant')) || !square(B, x, y) || !mayStand(B, p.color, p.cid, y) || (q && !mayStand(B, p.color, q.cid, from.y))) continue;
                    p.x = x; p.y = y; if (q) { q.x = from.x; q.y = from.y; }
                    const left = aims(B).length;
                    p.x = from.x; p.y = from.y; if (q) { q.x = x; q.y = y; }
                    if (left < (best ? best.left : threats.length)) best = { p, q, x, y, from, left };
                    if (!left) break;
                }
                if (best && !best.left) break;
            }
            if (!best) return;
            best.p.x = best.x; best.p.y = best.y;
            if (best.q) { best.q.x = best.from.x; best.q.y = best.from.y; }
            threats = aims(B);
        }
    }

    // Only frontline pieces may start, or join, in front of the rows the others fill.
    const isFront = cid => cid !== 'hero' && !!D.CREATURES[cid].front;
    const mayStand = (B, color, cid, y) => isFront(cid) || (cid === 'hero' ? 1 : B.sides[color].backRows) > homeRows(B, color, MAX_ROWS).indexOf(y) && homeRows(B, color, MAX_ROWS).includes(y);

    // ---- Deployment (human side only) ----
    const inHome = (B, color, x, y) => homeRows(B, color).includes(y) && !!square(B, x, y);
    function deployMove(B, color, from, to) {
        if (B.phase !== 'deploy' || !inHome(B, color, to.x, to.y)) return false;
        const a = at(B, from.x, from.y), b = at(B, to.x, to.y);
        if (!a || a.color !== color || !mayStand(B, color, a.cid, to.y) || (b && !mayStand(B, color, b.cid, from.y))) return false;
        a.x = to.x; a.y = to.y;
        if (b) { b.x = from.x; b.y = from.y; }
        return true;
    }
    // An army of more than three rows leaves some pieces out of the battle. While
    // arranging, one of those can take the place of a piece on the board.
    function deployWaiting(B, color, cid, to) {
        const s = B.sides[color];
        if (B.phase !== 'deploy' || !inHome(B, color, to.x, to.y) || !s.waiting.includes(cid) || !mayStand(B, color, cid, to.y)) return false;
        const old = at(B, to.x, to.y);
        if (!old || old.color !== color || old.cid === 'hero') return false;
        B.state.pieces.splice(B.state.pieces.indexOf(old), 1);
        s.waiting.splice(s.waiting.indexOf(cid), 1, old.cid);
        s.waiting.sort((a, b) => valueOf(b) - valueOf(a));
        B.state.pieces.push(makePiece(B, color, cid, to.x, to.y));
        return true;
    }

    function start(B, rnd) {
        B.phase = 'fight';
        // Pieces from artifacts may move at once. Queens stand anywhere, on both halves, the others on their own half
        const ownHalf = (color, s) => (color === 'white' ? s.y >= SIZE / 2 : s.y < SIZE / 2);
        const join = (color, key, name, fits) => {
            const s = B.sides[color];
            for (let n = s.hero ? C.sumArt(s.hero, key) : 0; n > 0; n--) {
                const free = B.state.board.filter(q => !at(B, q.x, q.y) && fits(color, q));
                if (!free.length) break;
                summon(B, color, name.toLowerCase() + 'Factory', randomOf(free, rnd));
                B.resting = {};
                say(B, `A ${name} joins ${s.name} for this battle.`);
            }
        };
        for (const color of ['white', 'black']) { join(color, 'queens', 'Queen', () => true); join(color, 'ghosts', 'Ghost', ownHalf); join(color, 'spiders', 'Spider', ownHalf); }
        for (const color of ['white', 'black']) B.sides[color].startValue = boardValue(B, color);
        // nobody can lose their hero in the first two rounds
        for (const color of ['white', 'black']) { catchUp(B, color); for (const k of heroPieces(B, color)) ward(B, k, SAFE_PLIES); }
        B.quiet = B.sides[B.state.turn].opening;
        announceOpening(B);
        remember(B);
        return B;
    }
    // Extra quiet moves at the start of each side's first turn.
    function announceOpening(B) {
        if (B.quiet) say(B, `${B.sides[B.state.turn].name} opens with ${B.quiet} extra ${B.quiet === 1 ? 'move' : 'moves'}.`);
    }
    const say = (B, text) => { B.log.push({ ply: B.ply, text }); };

    // What the computer's search sees when a martyr is taken: the taker is lost, unless a
    // hero. It stays on the board as good as worthless, since the engine still moves it.
    const martyrTaken = function (state) {
        const taker = state.pieces.find(p => p.x === this.x && p.y === this.y && p.color !== this.color);
        if (taker && taker.value < 100) { taker.value = 0.01; taker.moves = []; }
    };

    // ---- Wards and haste: both last until a given ply ----
    function ward(B, p, until) {
        const w = B.wards[p.uid];
        if (w) { w.until = Math.max(w.until, until); return; }
        B.wards[p.uid] = { until, orig: p.afterThisPieceTaken };
        p.afterThisPieceTaken = neverTaken;
    }
    function freeze(B, p) { B.frozen[p.uid] = B.ply + 2 * D.FREEZE_TURNS; }
    function haste(B, p, until) {
        B.hasted[p.uid] = { until };
        keepHasted(B);
    }
    // Pieces change their moves during a battle (weaker bugs, promotions); a hasted
    // one keeps its extra moves on top of the new ones.
    function keepHasted(B) {
        for (const p of B.state.pieces) if (B.hasted[p.uid] && !p.moves.some(m => m.haste)) p.moves = p.moves.concat(HASTE_MOVES);
    }
    // An enemy piece plays as a Knight for a while. The real one waits in B.morphs.
    function morph(B, p, until) {
        const k = factory('knightFactory')(p.color, p.x, p.y);
        delete B.hasted[p.uid];
        p.moves = p.moves.filter(m => !m.haste);
        k.uid = p.uid; k.cid = p.cid; k.worth = pieceValue(p);
        B.morphs[p.uid] = { until, orig: p };
        B.state.pieces[B.state.pieces.indexOf(p)] = k;
    }
    function unmorph(B, uid) {
        const p = B.morphs[uid].orig, i = B.state.pieces.findIndex(q => q.uid === uid);
        delete B.morphs[uid];
        if (i < 0) return;
        p.x = B.state.pieces[i].x; p.y = B.state.pieces[i].y;
        B.state.pieces[i] = p;
        // a Pawn or an Ant that reached its last row as a Knight still promotes
        if (/(Pawn|Ant)\.png$/.test(p.icon) && p.y === lastRow(p.color)) {
            edges(B, () => p.afterPieceMove(B.state, { x: p.x, y: p.y }, { x: p.x, y: p.y }));
            const q = at(B, p.x, p.y);
            q.uid = p.uid; q.cid = p.cid;
        }
        catchUp(B, p.color, p); // what happened to its heroes in the meantime
    }
    // The engine reads the last row off the board, so stones there must not hide it.
    function edges(B, act) {
        const hidden = B.stones.filter(s => s.y === 0 || s.y === SIZE - 1).map(s => ({ x: s.x, y: s.y, light: false }));
        B.state.board.push(...hidden);
        const r = act();
        for (const h of hidden) B.state.board.splice(B.state.board.indexOf(h), 1);
        return r;
    }

    // ---- Clairvoyance: every turn starts with a copy of the battle ----
    const FLAT = ['ply', 'breaches', 'attMoves', 'sinceCapture', 'quiet'];
    const copyPiece = p => Object.assign({}, p, { moves: p.moves.slice() });
    const copyEach = (o, f) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, f(v)]));
    const copyBattle = B => ({
        ...Object.fromEntries(FLAT.map(k => [k, B[k]])), turn: B.state.turn,
        oldMove: B.state.oldMove && { ...B.state.oldMove },
        board: B.state.board.map(s => ({ x: s.x, y: s.y, light: false })), pieces: B.state.pieces.map(copyPiece),
        walls: B.walls.map(w => ({ ...w })), stones: B.stones.map(s => ({ ...s })),
        wards: copyEach(B.wards, w => ({ ...w })), hasted: copyEach(B.hasted, h => ({ ...h })), frozen: { ...B.frozen }, resting: { ...B.resting }, silenced: { ...B.silenced }, martyrs: { ...B.martyrs },
        morphs: copyEach(B.morphs, m => ({ until: m.until, orig: copyPiece(m.orig) })),
        sides: copyEach(B.sides, s => ({ fallen: s.fallen.slice(), mana: s.hero ? s.hero.mana : 0 })),
    });
    function remember(B) {
        B.history = B.history.filter(h => h.ply < B.ply && h.ply >= B.ply - 4);
        B.history.push(copyBattle(B));
    }
    const earlier = (B, turns) => B.history.find(h => h.ply === B.ply - 2 * turns);
    // Back to an earlier turn of the caster. The enemy's spells in between never
    // happened, so their mana returns; the caster's own does not.
    function rewind(B, color, turns) {
        const old = earlier(B, turns), h = copyBattle({ ...B, ...old, state: old, sides: B.sides });
        for (const k of FLAT) B[k] = h[k];
        for (const k of ['walls', 'stones', 'wards', 'hasted', 'frozen', 'resting', 'silenced', 'martyrs', 'morphs']) B[k] = h[k];
        Object.assign(B.state, { board: h.board, pieces: h.pieces, turn: h.turn, oldMove: h.oldMove, pieceSelected: undefined });
        for (const c of ['white', 'black']) {
            B.sides[c].fallen = old.sides[c].fallen.slice();
            if (c !== color && B.sides[c].hero) B.sides[c].hero.mana = old.sides[c].mana;
        }
        B.sides[other(color)].castPly = -9;
        B.history = B.history.filter(q => q.ply <= B.ply);
        B.rewound[color] = { ply: B.ply, move: old.move };
    }
    function expire(B) {
        for (const uid in B.wards) {
            if (B.wards[uid].until > B.ply) continue;
            const p = B.state.pieces.find(q => q.uid === +uid);
            if (p) { if (B.wards[uid].orig) p.afterThisPieceTaken = B.wards[uid].orig; else delete p.afterThisPieceTaken; }
            delete B.wards[uid];
        }
        for (const uid in B.hasted) {
            if (B.hasted[uid].until > B.ply) continue;
            const p = B.state.pieces.find(q => q.uid === +uid);
            if (p) p.moves = p.moves.filter(m => !m.haste);
            delete B.hasted[uid];
        }
        for (const uid in B.martyrs) if (B.martyrs[uid] <= B.ply) delete B.martyrs[uid];
        for (const uid in B.frozen) if (B.frozen[uid] <= B.ply) delete B.frozen[uid];
        for (const s of B.stones.filter(q => q.until <= B.ply)) {
            B.stones.splice(B.stones.indexOf(s), 1);
            B.state.board.push({ x: s.x, y: s.y, light: false });
        }
        for (const uid in B.morphs) if (B.morphs[uid].until <= B.ply) unmorph(B, +uid);
    }
    const isMartyr = (B, p) => B.martyrs[p.uid] > B.ply;
    const isWarded = (B, p) => !!B.wards[p.uid];
    // How many more of its own turns a piece is hasted, 0 when it is not
    const hasteLeft = (B, p) => (B.hasted[p.uid] ? Math.ceil((B.hasted[p.uid].until - B.ply) / 2) : 0);
    // The real piece behind a Knight made by Polymorph, and for how many enemy turns
    const morphOf = (B, p) => B.morphs[p.uid] && { piece: B.morphs[p.uid].orig, turns: Math.ceil((B.morphs[p.uid].until - B.ply) / 2) };
    const stoneAt = (B, x, y) => { const s = B.stones.find(q => q.x === x && q.y === y); return s && { turns: Math.ceil((s.until - B.ply) / 2) }; };
    // For how many more enemy turns a piece is frozen, 0 when it is not
    const frozenLeft = (B, p) => (B.frozen[p.uid] ? Math.ceil((B.frozen[p.uid] - B.ply) / 2) : 0);
    // Pieces a spell has just placed act from their side's next turn on
    const isResting = (B, p) => B.resting[p.uid] === B.ply;

    // ---- Moves ----
    // Squares the engine lights for a piece, before our own restrictions.
    function reach(B, p) {
        if (frozenLeft(B, p)) return [];
        light(p, B.state, 'probe', undefined, true);
        const out = B.state.board.filter(s => s.probe).map(s => ({ x: s.x, y: s.y }));
        for (const s of B.state.board) delete s.probe;
        return out;
    }
    function movesOf(B, p) {
        if (B.phase !== 'fight' || p.color !== B.state.turn || isResting(B, p)) return [];
        return reach(B, p).filter(s => {
            const t = at(B, s.x, s.y);
            if (!t) return true;
            if (t.color === p.color) return !(p.cid === 'clown' && t.icon.includes('King'));
            return !isWarded(B, t) && !B.quiet;
        });
    }
    function allMoves(B, color) {
        const out = [];
        for (const p of mine(B, color)) for (const m of movesOf(B, p)) out.push({ from: { x: p.x, y: p.y }, to: m, piece: p });
        return out;
    }
    // Hero pieces the other side could capture next.
    function heroesInDanger(B, color) {
        // a ward that runs out before the other side's next move is no help
        const next = B.state.turn === color ? B.ply + 1 : B.ply;
        const ks = heroPieces(B, color).filter(k => !isWarded(B, k) || B.wards[k.uid].until <= next);
        if (!ks.length) return [];
        const hits = mine(B, other(color)).flatMap(p => reach(B, p));
        return ks.filter(k => hits.some(s => s.x === k.x && s.y === k.y));
    }
    function heroInDanger(B, color) {
        return heroesInDanger(B, color).length > 0;
    }

    // Plays a move. Returns null when it is not legal, else
    // {from, to, captured: [pieces], spawned: [pieces], breach, over}
    function move(B, from, to) {
        const p = at(B, from.x, from.y);
        if (B.result || !p || !movesOf(B, p).some(s => s.x === to.x && s.y === to.y)) return null;
        const before = B.state.pieces.map(q => ({ q, color: q.color, uid: q.uid, cid: q.cid, x: q.x, y: q.y }));
        B.state.pieceSelected = p;
        const ok = edges(B, () => play({ x: to.x, y: to.y }, B.state, true));
        B.state.pieceSelected = undefined;
        if (!ok) return null;
        const now = B.history.find(h => h.ply === B.ply);
        if (now) now.move = { from, to };
        return afterMove(B, p.color, before, from, to);
    }

    function afterMove(B, color, before, from, to) {
        const now = B.state.pieces, known = new Set(before.map(b => b.q));
        const spawned = now.filter(q => !known.has(q));
        const gone = before.filter(b => !now.includes(b.q));
        const captured = [];
        for (const g of gone) {
            // a piece that turned into another one (Cyborg, Ant) keeps its identity
            const heir = spawned.find(q => q.uid === undefined && q.color === g.color && q.x === g.q.x && q.y === g.q.y);
            if (heir) { heir.uid = g.uid; heir.cid = g.cid; if (g.q.stolen) heir.stolen = g.q.stolen; continue; }
            captured.push(g);
        }
        for (const q of spawned) if (q.uid === undefined) { q.uid = B.nextUid++; q.cid = null; } // summoned, gone after the battle
        for (const g of captured) {
            if (g.cid === 'hero') { if (!B.state.won) say(B, heroLost(B, g.color)); } else fell(B, g.q, g.color);
        }
        keepHasted(B);
        const avenged = avenge(B, color, before, from, captured);
        B.sinceCapture = captured.length ? 0 : B.sinceCapture + 1;
        const report = { from, to, captured, spawned };
        if (avenged) report.martyr = avenged;
        if (!B.state.won) {
            // opening moves come before the real move
            if (B.quiet > 0) { B.quiet--; return report; }
        }
        report.breach = endPly(B, color);
        report.over = !!B.result;
        return report;
    }
    // A piece under Mind Control has no `cid`, so it counts for neither army on the board.
    // `stolen` says what it is, and it is its owner who loses it, or has it back after the battle.
    function fell(B, p, color) {
        if (p.stolen) B.sides[other(color)].fallen.push(p.stolen);
        else if (p.cid && p.cid !== 'hero') B.sides[color].fallen.push(p.cid);
    }
    // What a piece is now, promotions included
    const kindNow = p => { const icon = p.icon.replace(/^(white|black)/, '').replace('.png', ''); return Object.keys(D.CREATURES).find(k => D.CREATURES[k].icon === icon); };
    function control(B, color, p) {
        if (B.morphs[p.uid]) { const { uid } = p; unmorph(B, uid); p = B.state.pieces.find(q => q.uid === uid); }
        // made anew, since many pieces march the way their color does
        const q = makePiece(B, color, kindNow(p), p.x, p.y), back = p.stolen, own = p.cid || null;
        q.uid = p.uid; q.moved = true;
        q.cid = back || null; // taken back by its owner, or a stranger
        if (!back && own) q.stolen = own;
        if (p.isWeakened && q.weakMoves) { q.isWeakened = true; q.moves = q.weakMoves; }
        for (const k of ['wards', 'hasted', 'frozen', 'martyrs']) delete B[k][p.uid];
        B.state.pieces[B.state.pieces.indexOf(p)] = q;
        B.resting[q.uid] = B.ply;
        catchUp(B, color, q);
    }
    // Whoever captures a martyr falls with it, but never a hero. Returns what to tell.
    function avenge(B, color, before, from, captured) {
        const m = captured.find(g => g.color !== color && isMartyr(B, g));
        const mover = m && before.find(b => b.x === from.x && b.y === from.y);
        const taker = mover && mover.cid !== 'hero' && B.state.pieces.find(q => q.uid === mover.uid);
        if (!taker) return null;
        captured.push({ q: taker, color: taker.color, uid: taker.uid, cid: taker.cid, x: taker.x, y: taker.y });
        kill(B, taker);
        const text = `The Martyr takes the ${D.CREATURES[taker.cid || taker.stolen] ? D.CREATURES[taker.cid || taker.stolen].name : 'summoned piece'} that captured it along.`;
        say(B, text);
        return text;
    }
    function heroLost(B, color) {
        const s = B.sides[color];
        return `${s.name} loses ${s.leader === 'shrooms' ? 'a Shroom. The big bugs grow weaker.' : 'one of two hero pieces.'}`;
    }
    function endPly(B, color) {
        let breach = null;
        B.quiet = 0;
        settle(B);
        if (B.result) return null;
        if (color === B.attColor) { B.attMoves++; if (B.walls.length && B.attMoves % 2 === 0) breach = breachWall(B); }
        B.ply++;
        B.state.turn = other(color);
        expire(B);
        if (B.ply === 1) { B.quiet = B.sides[B.state.turn].opening; announceOpening(B); }
        remember(B);
        if (B.sinceCapture >= QUIET_LIMIT) finish(B, 'draw', 'Neither side can make progress. Both armies withdraw.');
        return breach;
    }
    function breachWall(B) {
        const col = BREACH_ORDER.find(x => B.walls.some(w => w.x === x));
        const w = B.walls.find(q => q.x === col);
        B.walls.splice(B.walls.indexOf(w), 1);
        B.state.board.push({ x: w.x, y: w.y, light: false });
        B.breaches++;
        say(B, 'The catapult breaks through a wall.');
        return w;
    }
    function pass(B) {
        const color = B.state.turn;
        B.sinceCapture++;
        say(B, `${B.sides[color].name} cannot move and waits.`);
        return endPly(B, color);
    }

    // ---- The end of a battle ----
    function boardValue(B, color) { return mine(B, color).reduce((t, p) => t + (p.cid && p.cid !== 'hero' ? valueOf(p.cid) : 0), 0); }
    function settle(B) {
        if (B.result) return;
        if (B.state.won) {
            const w = B.state.won, goal = w === 'white' ? 0 : SIZE - 1;
            const arrived = heroPieces(B, w).some(p => p.y === goal && /PlagueDoctor|NorthernKing/.test(p.icon));
            finish(B, w, arrived ? `${B.sides[w].name} reached the last row and wins.` : `${B.sides[other(w)].name} has fallen.`);
            return;
        }
        for (const color of ['white', 'black']) {
            const s = B.sides[color];
            const left = boardValue(B, color);
            if (left === 0) { finish(B, other(color), `${s.name}: the whole army is gone.`); return; }
            if (!s.led && left < s.startValue * ROUT) { finish(B, other(color), `${s.name} break and run.`); return; }
        }
    }
    const tally = list => list.reduce((o, c) => { o[c] = (o[c] || 0) + 1; return o; }, {});
    const whole = s => s.army.reduce((o, a) => { o[a.cid] = (o[a.cid] || 0) + a.n; return o; }, {});
    // winner: 'white', 'black' or 'draw'
    function finish(B, winner, text, extra) {
        B.phase = 'over';
        const lost = c => (winner !== 'draw' && winner !== c ? whole(B.sides[c]) : tally(B.sides[c].fallen));
        const defColor = other(B.attColor);
        B.result = Object.assign({
            winner: winner === 'draw' ? 'draw' : B.sides[winner].role,
            attLost: lost(B.attColor), defLost: lost(defColor), text, color: winner,
        }, extra);
    }
    function retreat(B, color) { finish(B, other(color), `${B.sides[color].name} flees the field.`, { fled: B.sides[color].role }); }
    function surrender(B, color) { finish(B, other(color), `${B.sides[color].name} pays and walks away with the army.`, { surrendered: B.sides[color].role, attLost: tally(B.sides[B.attColor].fallen), defLost: tally(B.sides[other(B.attColor)].fallen) }); }

    // Plays the rest of the battle by strength alone.
    function quickFinish(B, rnd) {
        const power = c => {
            const s = B.sides[c];
            const walls = c === B.attColor ? 0 : B.walls.length; // the defender fights behind them
            return (boardValue(B, c) + (s.leader ? D.LEADERS[s.leader].worth : 0)) * C.heroFactor(s.hero) * (1 + 0.04 * walls);
        };
        const w = power('white') * (0.92 + rnd() * 0.16), b = power('black');
        const winner = w >= b ? 'white' : 'black';
        const r = Math.min(w, b) / Math.max(w, b, 0.01);
        const list = mine(B, winner).filter(p => p.cid && p.cid !== 'hero').map(p => p.cid).sort((p, q) => valueOf(p) - valueOf(q));
        let budget = 0.7 * Math.pow(r, 1.6) * list.reduce((t, c) => t + valueOf(c), 0);
        for (const c of list) { budget -= valueOf(c); if (budget < 0) break; B.sides[winner].fallen.push(c); }
        finish(B, winner, `${B.sides[other(winner)].name} is beaten.`);
    }

    // ---- Spells: one per side and round, cast before moving ----
    const foeHero = (B, color) => B.sides[other(color)].hero;
    // `silenced` holds the one ply on which a side cannot cast
    const isSilenced = (B, color) => B.silenced[color] === B.ply;
    const costOf = (B, color, id) => C.spellCost(B.sides[color].hero, id, foeHero(B, color));
    function canCast(B, color, id) {
        const s = B.sides[color], h = s.hero;
        if (!h) return 'No hero';
        if (B.phase !== 'fight' || B.state.turn !== color) return 'Not your turn';
        if (B.quiet) return 'Not during extra moves';
        if (s.castPly === B.ply) return 'One spell per turn';
        if (isSilenced(B, color)) return 'Silenced this turn';
        if (C.abilityOf(foeHero(B, color)).silences === D.SPELLS[id].level) return `${foeHero(B, color).name} blocks level ${D.SPELLS[id].level} spells`;
        if (C.wisdomFor(h, id)) return C.wisdomFor(h, id);
        if (h.mana < costOf(B, color, id)) return 'Not enough mana';
        if ((id === 'haste' || id === 'masshaste') && !targets(B, color, id).length) return `No piece worth ${D.HASTE_FROM} points`;
        if (id === 'silence' && !foeHero(B, color)) return 'No enemy hero to silence';
        if (id === 'leak' && !(foeHero(B, color) && foeHero(B, color).mana > 0)) return foeHero(B, color) ? 'The enemy hero has no mana' : 'No enemy hero to drain';
        if (id === 'martyr' && !targets(B, color, id).length) return 'No piece to choose';
        if (id === 'swap' && !targets(B, color, id).length) return 'No two pieces to swap';
        if (id === 'clairvoyance' && !earlier(B, 1)) return 'You have no earlier turn yet';
        if (id === 'astrology' && !earlier(B, 2)) return 'You need two earlier turns';
        if (id === 'revive' && !B.sides[color].fallen.length) return 'Nobody to bring back';
        if ((id === 'ants' || id === 'swarm' || id === 'revive') && !antSquares(B, color).length) return 'No empty squares';
        return null;
    }
    // Summoned and promoted pieces count as what they are on the board.
    const pieceValue = p => {
        if (p.worth) return p.worth; // a Knight by Polymorph is still what it was
        const c = p.cid !== 'hero' ? D.CREATURES[p.cid || p.stolen] : null;
        return c && p.icon.includes(c.icon) ? c.pts : p.value;
    };
    const lastRow = color => (color === 'white' ? 0 : SIZE - 1);
    // Where pieces may appear at random: not on their last row, where many would be stuck.
    const antSquares = (B, color) => B.state.board.filter(s => s.y !== lastRow(color) && !at(B, s.x, s.y));
    // Pieces that only march forward would be stuck on their last row
    const stuckOn = (p, y) => /(Pawn|Ant|Cyborg|Ghost|Pig|Swordsmen)\.png$/.test(p.icon) && y === lastRow(p.color);
    // The pieces a piece can trade places with
    const swapsFor = (B, p) => mine(B, p.color).filter(q => q !== p && q.cid !== 'hero' && p.cid !== 'hero' && !stuckOn(p, q.y) && !stuckOn(q, p.y));
    // Up to `range` squares along a queen's lines, over anything. Blink alone cannot
    // promote a piece or leave one stuck at the end of its road, nor carry a king who wins by arriving into the enemy half.
    function blinkSquares(B, p, range) {
        const runner = p.cid === 'hero' && /PlagueDoctor|NorthernKing/.test(p.icon);
        const out = [];
        for (const [dx, dy] of LINES) for (let i = 1; i <= Math.min(range, SIZE); i++) {
            const x = p.x + dx * i, y = p.y + dy * i;
            if (!square(B, x, y) || at(B, x, y) || stuckOn(p, y) || (runner && (p.color === 'white' ? y < 4 : y > 3))) continue;
            out.push({ x, y });
        }
        return out;
    }
    // Spells that destroy one enemy piece, and up to what worth
    const KILLS = { bolt: D.boltLimit, fireball: D.fireLimit, sword: D.swordLimit, incinerate: D.burnLimit, death: D.deathLimit };
    const rounded = n => Math.round(n * 100) / 100; // so that fractions add up exactly
    const killLimit = (h, id) => rounded(KILLS[id](C.stat(h, 'pow')) + C.spellBonus(h, id));
    // Spells that strike every enemy piece up to a worth in a square of `size` by `size`
    const AREAS = {
        storm: { size: 2, limit: D.boltLimit }, swords: { size: 2, limit: D.swordLimit },
        apocalypse: { size: 4, limit: D.boltLimit }, winter: { size: 3, limit: D.freezeLimit, freezes: true },
    };
    // Up to what worth a spell works on a creature when `h` casts it: a number, Infinity
    // for creatures of any worth, or null when it is not cast on a creature.
    function worthLimit(h, id) {
        if (KILLS[id]) return killLimit(h, id);
        if (AREAS[id]) return rounded(AREAS[id].limit(C.stat(h, 'pow')) + C.spellBonus(h, id));
        if (id === 'control') return rounded(D.controlLimit(C.stat(h, 'pow')));
        if (id === 'freeze') return rounded(D.freezeLimit(C.stat(h, 'pow')));
        return ['haste', 'masshaste', 'polymorph', 'blink', 'flash', 'swap', 'martyr'].includes(id) ? Infinity : null;
    }
    // The same in words, as it stands on the spell. Haste is the one with a least worth instead.
    function worthText(h, id) {
        const n = worthLimit(h, id);
        if (n === null) return '';
        if (id === 'haste' || id === 'masshaste') return `${D.HASTE_FROM}+ points`;
        return n === Infinity ? 'Any points' : `Up to ${n} ${n === 1 ? 'point' : 'points'}`;
    }
    // The squares such a spell covers when aimed at x, y. The area always fits on the board.
    function areaOf(id, x, y) {
        const n = AREAS[id].size, from = v => Math.min(SIZE - n, Math.max(0, v - ((n - 1) >> 1)));
        return Array.from({ length: n * n }, (_, i) => ({ x: from(x) + i % n, y: from(y) + Math.floor(i / n) }));
    }
    function areaHits(B, color, id, t) {
        const a = AREAS[id], h = B.sides[color].hero, limit = worthLimit(h, id), area = areaOf(id, t.x, t.y);
        return mine(B, other(color)).filter(p => p.cid !== 'hero' && pieceValue(p) <= limit && !(a.freezes && frozenLeft(B, p)) && area.some(s => s.x === p.x && s.y === p.y));
    }
    // Which squares a spell can be aimed at. `first` is the piece picked for Blink, Flash or Swap.
    function targets(B, color, id, first) {
        const h = B.sides[color].hero, pow = C.stat(h, 'pow');
        const spots = ps => ps.map(p => ({ x: p.x, y: p.y }));
        const upTo = limit => spots(mine(B, other(color)).filter(p => p.cid !== 'hero' && pieceValue(p) <= limit));
        if (KILLS[id]) return upTo(killLimit(h, id));
        if (id === 'freeze') return upTo(worthLimit(h, id)).filter(t => !frozenLeft(B, at(B, t.x, t.y)));
        if (id === 'control') return upTo(worthLimit(h, id)).filter(t => !stuckOn({ icon: at(B, t.x, t.y).icon, color }, t.y));
        if (id === 'haste' || id === 'masshaste') return spots(mine(B, color).filter(p => p.cid !== 'hero' && !isResting(B, p) && pieceValue(p) >= D.HASTE_FROM));
        if (id === 'polymorph') return spots(mine(B, other(color)).filter(p => p.cid !== 'hero' && !/Knight\.png$/.test(p.icon)));
        if (id === 'stone' || id === 'brood') return spots(B.state.board.filter(s => !at(B, s.x, s.y)));
        if (AREAS[id]) return spots(B.state.board.filter(s => areaHits(B, color, id, s).length));
        if (id === 'martyr') return spots(mine(B, color).filter(p => p.cid !== 'hero' && !isMartyr(B, p)));
        if (id === 'swap') {
            const p = first && at(B, first.x, first.y);
            return first ? (p ? spots(swapsFor(B, p)) : []) : spots(mine(B, color).filter(q => swapsFor(B, q).length));
        }
        if (id === 'blink' || id === 'flash') {
            const range = D.blinkRange(pow), p = first && at(B, first.x, first.y);
            return first ? (p ? blinkSquares(B, p, range) : []) : spots(B.state.pieces.filter(q => (q.color === color || (id === 'flash' && q.cid !== 'hero')) && blinkSquares(B, q, range).length));
        }
        return [];
    }
    function kill(B, p) {
        B.state.pieces.splice(B.state.pieces.indexOf(p), 1);
        fell(B, p, p.color);
        B.sinceCapture = 0;
    }
    const randomOf = (list, rnd) => list[Math.floor((rnd || Math.random)() * list.length)];
    const strongestFallen = (B, color) => B.sides[color].fallen.slice().sort((a, b) => D.CREATURES[b].pts - D.CREATURES[a].pts)[0];
    // A piece that joins from the caster's next turn on and is gone after the battle.
    function summon(B, color, name, spot) {
        const p = factory(name)(color, spot.x, spot.y);
        p.uid = B.nextUid++; p.cid = null;
        B.resting[p.uid] = B.ply;
        B.state.pieces.push(p);
    }
    // Returns {text, hits: [{x, y}]} or null.
    function cast(B, color, id, target, second, rnd) {
        if (canCast(B, color, id)) return null;
        const s = B.sides[color], h = s.hero, pow = C.stat(h, 'pow'), spell = D.SPELLS[id];
        const aim = target && targets(B, color, id).some(t => t.x === target.x && t.y === target.y);
        if (spell.target !== 'none' && !aim) return null;
        const p = target && at(B, target.x, target.y);
        let hits = target ? [{ x: target.x, y: target.y }] : [];
        if (KILLS[id]) kill(B, p);
        else if (AREAS[id]) {
            areaHits(B, color, id, target).forEach(q => { if (AREAS[id].freezes) freeze(B, q); else kill(B, q); });
            hits = areaOf(id, target.x, target.y);
        } else if (id === 'haste') haste(B, p, B.ply + 2 * D.hasteTurns(pow) - 1);
        else if (id === 'masshaste') {
            const until = B.ply + 2 * D.massHasteTurns(pow) - 1;
            hits = targets(B, color, id);
            for (const t of hits) { const q = at(B, t.x, t.y); haste(B, q, Math.max(until, B.hasted[q.uid] ? B.hasted[q.uid].until : 0)); }
        } else if (id === 'polymorph') morph(B, p, B.ply + 2 * (D.morphTurns(pow) + C.spellBonus(h, id)));
        else if (id === 'stone') {
            B.state.board.splice(B.state.board.indexOf(square(B, target.x, target.y)), 1);
            B.stones.push({ x: target.x, y: target.y, until: B.ply + 2 * D.wallTurns(pow) });
        } else if (id === 'clairvoyance') rewind(B, color, 1);
        else if (id === 'astrology') rewind(B, color, 2);
        else if (id === 'freeze') freeze(B, p);
        else if (id === 'control') control(B, color, p);
        else if (id === 'ants' || id === 'swarm' || id === 'brood') {
            let n = (id === 'brood' ? D.broodCount : D.antCount)(pow) + C.spellBonus(h, id);
            if (id === 'brood') { summon(B, color, 'queenbugFactory', target); n--; } // the others land anywhere
            for (; n > 0 && antSquares(B, color).length; n--) {
                const spot = randomOf(antSquares(B, color), rnd);
                summon(B, color, id === 'ants' ? 'antFactory' : 'queenbugFactory', spot);
                hits.push({ x: spot.x, y: spot.y });
            }
        } else if (id === 'revive') {
            const cid = strongestFallen(B, color), spot = randomOf(antSquares(B, color), rnd);
            s.fallen.splice(s.fallen.indexOf(cid), 1);
            const back = makePiece(B, color, cid, spot.x, spot.y);
            B.state.pieces.push(back);
            B.resting[back.uid] = B.ply;
            catchUp(B, color, back);
            hits = [{ x: spot.x, y: spot.y }];
        } else if (id === 'martyr') B.martyrs[p.uid] = B.ply + 2;
        else if (id === 'silence' || id === 'leak') {
            if (id === 'silence') B.silenced[other(color)] = B.ply + 1;
            else foeHero(B, color).mana = Math.max(0, foeHero(B, color).mana - D.leakMana(pow));
            hits = heroPieces(B, other(color)).map(k => ({ x: k.x, y: k.y }));
        } else if (id === 'swap') {
            if (!second || !targets(B, color, id, target).some(t => t.x === second.x && t.y === second.y)) return null;
            const q = at(B, second.x, second.y);
            q.x = p.x; q.y = p.y;
            p.x = second.x; p.y = second.y; hits.push({ x: second.x, y: second.y });
            for (const r of [p, q]) B.resting[r.uid] = B.ply; // no attack on the same turn
        } else if (id === 'blink' || id === 'flash') {
            if (!second || !targets(B, color, id, target).some(t => t.x === second.x && t.y === second.y)) return null;
            p.x = second.x; p.y = second.y; hits.push(second);
            // no attack on the same turn: the caster's piece rests, an enemy's is safe
            if (p.color === color) B.resting[p.uid] = B.ply; else ward(B, p, B.ply + 1);
            catchUp(B, p.color); // kings who advance wake their army
        }
        h.mana -= costOf(B, color, id);
        s.castPly = B.ply;
        const text = `${s.name} casts ${spell.name}.`;
        say(B, text);
        settle(B);
        return { text, hits };
    }
    // Did the last rounds go so badly that it is worth undoing? A hero piece or 5 points.
    function lostMuch(B, color, turns) {
        const old = earlier(B, turns), foe = other(color);
        const heroes = (list, c) => list.filter(p => p.color === c && p.cid === 'hero').length;
        const army = (list, c) => list.filter(p => p.color === c && p.cid && p.cid !== 'hero').reduce((t, p) => t + valueOf(p.cid), 0);
        const lead = list => army(list, color) - army(list, foe);
        return heroes(B.state.pieces, color) < heroes(old.pieces, color) || lead(old.pieces) - lead(B.state.pieces) >= 5;
    }
    // Simple spell sense for computer heroes: undo a disaster, get a hero out of danger,
    // speed up a piece that can then threaten a hero, shoot or summon.
    function hasteThreat(B, p) {
        const foes = heroPieces(B, other(p.color)), from = { x: p.x, y: p.y };
        const attacks = () => reach(B, p).some(s => foes.some(k => k.x === s.x && k.y === s.y));
        const old = reach(B, p), guarded = mine(B, other(p.color)).flatMap(q => reach(B, q));
        const has = (list, x, y) => list.some(s => s.x === x && s.y === y);
        let found = attacks();
        if (found) return false;
        for (const [dx, dy] of LINES) for (let x = from.x + dx, y = from.y + dy; !found && square(B, x, y) && !at(B, x, y); x += dx, y += dy) {
            if (has(old, x, y) || has(guarded, x, y)) continue;
            p.x = x; p.y = y;
            found = attacks();
            p.x = from.x; p.y = from.y;
        }
        return found;
    }
    // The swap that saves most: a good piece about to fall trades places with one that is
    // safe there, or that is worth far less. Never one that puts a hero in danger.
    function bestSwap(B, color) {
        const army = mine(B, color).filter(p => p.cid !== 'hero');
        const struck = () => { const hit = mine(B, other(color)).flatMap(p => reach(B, p)); return p => !isWarded(B, p) && hit.some(t => t.x === p.x && t.y === p.y); };
        const loss = () => { const falls = struck(); return Math.max(0, ...army.filter(falls).map(pieceValue)); };
        const trade = (p, q) => { const { x, y } = p; p.x = q.x; p.y = q.y; q.x = x; q.y = y; };
        const now = loss(), danger = heroesInDanger(B, color).length, falls = struck();
        if (now < 5) return null;
        let best = null;
        for (const p of army.filter(q => falls(q) && pieceValue(q) === now)) for (const q of swapsFor(B, p)) {
            trade(p, q);
            const saved = heroesInDanger(B, color).length > danger ? 0 : now - loss();
            trade(p, q);
            if (saved >= 4 && (!best || saved > best.saved)) best = { saved, from: { x: p.x, y: p.y }, to: { x: q.x, y: q.y } };
        }
        return best;
    }
    // A good piece that only other pieces of some worth can take: they will think twice
    function bestMartyr(B, color) {
        const foes = mine(B, other(color)).map(p => ({ p, hits: reach(B, p) }));
        return targets(B, color, 'martyr').map(t => at(B, t.x, t.y)).sort((a, b) => pieceValue(b) - pieceValue(a)).find(p => {
            if (pieceValue(p) < 3 || isWarded(B, p)) return false;
            const takers = foes.filter(f => f.hits.some(t => t.x === p.x && t.y === p.y)).map(f => f.p);
            return takers.length && takers.every(q => q.cid !== 'hero' && pieceValue(q) >= 2);
        });
    }
    const shouldSilence = (B, color) => !(B.silenced[other(color)] >= B.ply - 3) && couldCast(B, color); // not turn after turn
    // Could the enemy hero of `color` cast something next turn?
    function couldCast(B, color) {
        const foe = other(color), h = B.sides[foe].hero;
        return C.knownSpells(h).some(id => D.SPELLS[id].where === 'battle' && !C.wisdomFor(h, id) && h.mana >= costOf(B, foe, id)
            && C.abilityOf(B.sides[color].hero).silences !== D.SPELLS[id].level);
    }
    function aiCast(B, color) {
        const s = B.sides[color], h = s.hero;
        if (!h) return null;
        const pow = C.stat(h, 'pow'), worth = t => pieceValue(at(B, t.x, t.y));
        const known = C.knownSpells(h), has = id => known.includes(id) && !canCast(B, color, id);
        for (const [id, turns] of [['clairvoyance', 1], ['astrology', 2]]) if (has(id) && !B.rewound[color] && lostMuch(B, color, turns)) return cast(B, color, id);
        const danger = heroesInDanger(B, color).length;
        // the cheapest help first: a wall in the way, then a harmless attacker
        if (danger && has('stone')) {
            const spot = targets(B, color, 'stone').find(t => {
                const s = square(B, t.x, t.y), i = B.state.board.indexOf(s);
                B.state.board.splice(i, 1);
                const better = heroesInDanger(B, color).length < danger;
                B.state.board.splice(i, 0, s);
                return better;
            });
            if (spot) return cast(B, color, 'stone', spot);
        }
        const hits = p => reach(B, p).map(t => at(B, t.x, t.y)).filter(q => q && q.color === color);
        for (const id of ['freeze', 'polymorph']) if (has(id)) {
            const worst = targets(B, color, id).map(t => at(B, t.x, t.y)).sort((a, b) => pieceValue(b) - pieceValue(a))
                .find(p => { const h = hits(p); return danger ? h.some(q => q.cid === 'hero' && !isWarded(B, q)) : pieceValue(p) >= (id === 'freeze' ? 2.5 : 5) && h.some(q => pieceValue(q) >= 3 && q.cid !== 'hero'); });
            if (worst) return cast(B, color, id, { x: worst.x, y: worst.y });
        }
        // move a hero out of the line of fire, or with Flash the attacker
        for (const id of ['blink', 'flash']) if (danger && has(id)) {
            const attackers = id === 'flash' ? mine(B, other(color)).filter(p => p.cid !== 'hero' && hits(p).some(q => q.cid === 'hero')) : [];
            for (const k of [...heroesInDanger(B, color), ...attackers]) {
                const from = { x: k.x, y: k.y };
                const safe = targets(B, color, id, from).filter(t => {
                    k.x = t.x; k.y = t.y;
                    const better = heroesInDanger(B, color).length < danger;
                    k.x = from.x; k.y = from.y;
                    return better;
                }).sort((a, b) => Math.abs(a.y - from.y) - Math.abs(b.y - from.y));
                if (safe.length) return cast(B, color, id, from, safe[0]);
            }
        }
        if (has('haste')) {
            const t = targets(B, color, 'haste').find(q => !hasteLeft(B, at(B, q.x, q.y)) && hasteThreat(B, at(B, q.x, q.y)));
            if (t) return cast(B, color, 'haste', { x: t.x, y: t.y });
        } else if (has('masshaste') && targets(B, color, 'masshaste').some(q => !hasteLeft(B, at(B, q.x, q.y)) && hasteThreat(B, at(B, q.x, q.y)))) return cast(B, color, 'masshaste');
        if (has('revive') && D.CREATURES[strongestFallen(B, color)].pts >= 5) return cast(B, color, 'revive');
        // the most any of the killing spells can take, for the least mana
        const total = (id, t) => areaHits(B, color, id, t).reduce((n, p) => n + pieceValue(p), 0);
        const best = (id, least) => targets(B, color, id).map(t => ({ id, t, worth: AREAS[id] ? total(id, t) : worth(t) })).filter(q => q.worth >= least);
        const shot = [...Object.keys(KILLS).filter(has).flatMap(id => best(id, killLimit(h, id) * 0.5)), ...Object.keys(AREAS).filter(id => has(id) && !AREAS[id].freezes).flatMap(id => best(id, 2))]
            .sort((a, b) => b.worth - a.worth || costOf(B, color, a.id) - costOf(B, color, b.id))[0];
        // a piece that changes sides counts twice
        const grab = has('control') && best('control', 3).sort((a, b) => b.worth - a.worth)[0];
        if (grab && grab.worth * 2 > (shot ? shot.worth : 0)) return cast(B, color, 'control', grab.t);
        const ants = has('ants') ? (D.antCount(pow) + C.spellBonus(h, 'ants')) * 0.6 : 0, queens = mine(B, color).filter(p => /QueenBug/.test(p.icon)).length;
        if (shot && shot.worth >= ants) return cast(B, color, shot.id, shot.t);
        const swap = has('swap') && bestSwap(B, color);
        if (swap) return cast(B, color, 'swap', swap.from, swap.to);
        const martyr = has('martyr') && bestMartyr(B, color);
        if (martyr) return cast(B, color, 'martyr', { x: martyr.x, y: martyr.y });
        const cold = has('winter') && best('winter', 6).sort((a, b) => b.worth - a.worth)[0];
        if (cold) return cast(B, color, 'winter', cold.t);
        if (has('swarm') && queens < 2) return cast(B, color, 'swarm');
        // a Queen Bug in the middle of the board, safe and with room for her Ants to march
        if (has('brood') && ants < 2.5 && queens < 2) {
            const [y, dy] = color === 'white' ? [4, -1] : [3, 1], hit = mine(B, other(color)).flatMap(p => reach(B, p));
            const spot = targets(B, color, 'brood').find(t => t.y === y && square(B, t.x, y + dy) && !at(B, t.x, y + dy) && !hit.some(q => q.x === t.x && q.y === y));
            if (spot) return cast(B, color, 'brood', spot);
        }
        if (ants) return cast(B, color, 'ants');
        if (has('leak') && pow >= 5 && foeHero(B, color).mana >= D.leakMana(pow) && couldCast(B, color)) return cast(B, color, 'leak');
        return has('silence') && shouldSilence(B, color) ? cast(B, color, 'silence') : null;
    }

    // ---- The computer's moves come from the game's own AI worker ----
    // The search would think a ward lasts forever, so wards that run out before
    // the next move are left out of its copy.
    function aiRequest(B, color, level) {
        // after Clairvoyance the piece that went wrong stays put this time
        const again = B.rewound[color], undone = again && again.ply === B.ply && !B.quiet && again.move;
        const pieces = B.state.pieces.map(p => {
            const w = B.wards[p.uid];
            if (isMartyr(B, p) && !p.afterThisPieceTaken) p = Object.assign({}, p, { afterThisPieceTaken: martyrTaken });
            if (isResting(B, p) || frozenLeft(B, p) || (undone && p.color === color && p.x === undone.from.x && p.y === undone.from.y)) return Object.assign({}, p, { moves: [], conditionalMoves: undefined, willMoveAgain: true });
            if (!w || w.until > (p.color === color ? B.ply + 1 : B.ply)) return p;
            const q = Object.assign({}, p);
            if (w.orig) q.afterThisPieceTaken = w.orig; else delete q.afterThisPieceTaken;
            return q;
        });
        return toText({
            state: { board: B.state.board.map(s => ({ x: s.x, y: s.y, light: false })), pieces, turn: color },
            color, AIPower: level,
        });
    }
    // Plays the worker's answer, or any legal move when it is missing or odd.
    function aiPlay(B, color, answer, rnd) {
        const own = mine(B, color);
        if (answer && own[answer.pieceCounter]) {
            const p = own[answer.pieceCounter], to = { x: answer.xClicked, y: answer.yClicked };
            if (B.quiet && at(B, to.x, to.y)) B.quiet = 0;
            const r = move(B, { x: p.x, y: p.y }, to);
            if (r) return r;
        }
        const all = allMoves(B, color).sort((a, b) => {
            const v = m => { const t = at(B, m.to.x, m.to.y); return t && t.color !== color ? (t.cid === 'hero' ? 99 : pieceValue(t)) : 0; };
            return v(b) - v(a) || rnd() - 0.5;
        });
        for (const m of all) { const r = move(B, m.from, m.to); if (r) return r; }
        return { passed: true, breach: pass(B), over: !!B.result };
    }
    const api = {
        SIZE, create, start, costOf, deployMove, deployWaiting, inHome, homeRows, movesOf, allMoves, reach, move, pass, mayStand,
        heroInDanger, heroesInDanger, heroPieces, at, square, mine, isWarded, hasteLeft, frozenLeft, morphOf, stoneAt, isResting, isSilenced, isMartyr, pieceValue, boardValue, retreat, surrender, quickFinish,
        canCast, worthLimit, worthText, targets, areaOf, cast, aiCast, aiRequest, aiPlay, other,
    };
    if (node) module.exports = api;
    else root.HeroesBattle = api;
})(typeof self !== 'undefined' ? self : this);
