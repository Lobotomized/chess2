// Chess Lords: one battle on the chess board. It uses the game's own rules
// engine (lightBoardFE and playerMove, plus the piece factories in /pieces) and
// adds what a Heroes-style battle needs: armies, reserves, deployment, castle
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
    const ROUT = 1 / 3;        // neutral creatures run once this little is left
    const QUIET_LIMIT = 60;    // moves without a capture before the battle is called off
    const FRONT = [4, 3, 5, 2, 6, 1, 7, 0];
    const WALLS = { 0: [], 1: [1, 2, 5, 6], 2: [0, 1, 2, 5, 6, 7], 3: [0, 1, 2, 4, 5, 6, 7] };
    const BREACH_ORDER = [4, 5, 2, 6, 1, 7, 0];
    const other = c => (c === 'white' ? 'black' : 'white');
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
        keepFrozen(B);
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
            state: { board: [], pieces: [], turn: attColor, white: 'player1', black: 'player2' },
            sides: {}, attColor, phase: 'deploy', ply: 0, nextUid: 1, wards: {}, frozen: {}, walls: [], breaches: 0, attMoves: 0,
            sinceCapture: 0, quiet: 0, result: null, log: [], terrain: opts.terrain || 0,
        };
        const setup = (s, role) => {
            return {
                role, name: s.name, hero: s.hero || null, led: !!s.led, leader: s.led ? (s.hero && s.hero.leader) || s.leader || 'king' : null, human: !!s.human, army: s.army.filter(Boolean).map(a => ({ ...a })),
                reserves: [], fallen: [], opening: C.openingMoves(s.hero), rows: C.deployRows(s.hero), castPly: -9,
                startValue: 0, march: false,
            };
        };
        B.sides[attColor] = setup(att, 'att');
        B.sides[other(attColor)] = setup(def, 'def');

        const wallRow = attColor === 'white' ? 3 : 4;
        const cols = WALLS[opts.walls || 0];
        for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
            if (y === wallRow && cols.includes(x)) B.walls.push({ x, y });
            else B.state.board.push({ x, y, light: false });
        }
        for (const color of ['white', 'black']) deploy(B, color);
        return B;
    }

    function deploy(B, color) {
        const s = B.sides[color];
        const list = [];
        for (const a of s.army) for (let i = 0; i < a.n; i++) list.push(a.cid);
        list.sort((a, b) => valueOf(b) - valueOf(a));
        const taken = s.led ? D.LEADERS[s.leader].slots : [], seats = FRONT.filter(x => !taken.includes(x));
        const rows = homeRows(B, color, 2);
        // the best pieces take the back row; frontline stands before them and fills gaps
        const back = list.filter(c => !isFront(c)), front = list.filter(isFront);
        // Shrooms cannot step aside, so Ants shield them first
        const shielded = s.leader === 'shrooms' ? taken.filter(() => {
            const i = front.indexOf('ant');
            return i >= 0 && front.splice(i, 1);
        }) : [];
        const inBack = back.splice(0, seats.length), inFront = front.splice(0, SIZE - shielded.length);
        inBack.push(...front.splice(0, seats.length - inBack.length));
        s.reserves = [...back, ...front].sort((a, b) => valueOf(b) - valueOf(a));
        if (s.led) placeLeaders(B, color);
        for (const x of shielded) B.state.pieces.push(makePiece(B, color, 'ant', x, rows[1]));
        const open = FRONT.filter(x => !shielded.includes(x));
        inFront.reverse().forEach((cid, i) => B.state.pieces.push(makePiece(B, color, cid, open[i], rows[1])));
        inBack.forEach((cid, i) => B.state.pieces.push(makePiece(B, color, cid, seats[i], rows[0])));
        s.startValue = list.reduce((t, c) => t + valueOf(c), 0);
    }

    // Only frontline pieces may start, or join, in front of the back row.
    const isFront = cid => cid !== 'hero' && !!D.CREATURES[cid].front;
    const mayStand = (B, color, cid, y) => isFront(cid) || y === homeRows(B, color, 1)[0];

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
    // Puts a reserve on a square during deployment; whoever stood there steps back.
    function deployReserve(B, color, cid, to) {
        const s = B.sides[color];
        if (B.phase !== 'deploy' || !inHome(B, color, to.x, to.y) || !s.reserves.includes(cid) || !mayStand(B, color, cid, to.y)) return false;
        const old = at(B, to.x, to.y);
        if (old && old.cid === 'hero') return false;
        if (!old && mine(B, color).length >= 2 * SIZE) return false;
        if (old) { B.state.pieces.splice(B.state.pieces.indexOf(old), 1); s.reserves.push(old.cid); }
        s.reserves.splice(s.reserves.indexOf(cid), 1);
        s.reserves.sort((a, b) => valueOf(b) - valueOf(a));
        B.state.pieces.push(makePiece(B, color, cid, to.x, to.y));
        return true;
    }

    function start(B) {
        B.phase = 'fight';
        // nobody can lose their hero in the very first round
        for (const color of ['white', 'black']) { catchUp(B, color); for (const k of heroPieces(B, color)) ward(B, k, 2); }
        B.quiet = B.sides[B.attColor].opening;
        announceOpening(B);
        return B;
    }
    // Extra quiet moves at the start of each side's first turn.
    function announceOpening(B) {
        if (B.quiet) say(B, `${B.sides[B.state.turn].name} opens with ${B.quiet} extra ${B.quiet === 1 ? 'move' : 'moves'}.`);
    }
    const say = (B, text) => { B.log.push({ ply: B.ply, text }); };

    // ---- Wards and frost: both last until a given ply ----
    function ward(B, p, until) {
        const w = B.wards[p.uid];
        if (w) { w.until = Math.max(w.until, until); return; }
        B.wards[p.uid] = { until, orig: p.afterThisPieceTaken };
        p.afterThisPieceTaken = neverTaken;
    }
    function freeze(B, p, until) {
        const f = B.frozen[p.uid];
        if (f) { f.until = Math.max(f.until, until); return; }
        B.frozen[p.uid] = { until, moves: p.moves, cond: p.conditionalMoves };
        p.moves = []; p.conditionalMoves = undefined;
    }
    // Hero pieces hand out new moves during a battle; frozen pieces get them later.
    function keepFrozen(B) {
        for (const p of B.state.pieces) {
            const f = B.frozen[p.uid];
            if (f && (p.moves.length || p.isWeakened)) { f.moves = p.isWeakened ? p.weakMoves : p.moves; p.moves = []; }
        }
    }
    function expire(B) {
        for (const uid in B.wards) {
            if (B.wards[uid].until > B.ply) continue;
            const p = B.state.pieces.find(q => q.uid === +uid);
            if (p) { if (B.wards[uid].orig) p.afterThisPieceTaken = B.wards[uid].orig; else delete p.afterThisPieceTaken; }
            delete B.wards[uid];
        }
        for (const uid in B.frozen) {
            if (B.frozen[uid].until > B.ply) continue;
            const p = B.state.pieces.find(q => q.uid === +uid);
            if (p) { p.moves = B.frozen[uid].moves; if (B.frozen[uid].cond) p.conditionalMoves = B.frozen[uid].cond; }
            delete B.frozen[uid];
        }
    }
    const isWarded = (B, p) => !!B.wards[p.uid];
    const isFrozen = (B, p) => !!B.frozen[p.uid];

    // ---- Moves ----
    // Squares the engine lights for a piece, before our own restrictions.
    function reach(B, p) {
        light(p, B.state, 'probe', undefined, true);
        const out = B.state.board.filter(s => s.probe).map(s => ({ x: s.x, y: s.y }));
        for (const s of B.state.board) delete s.probe;
        return out;
    }
    function movesOf(B, p) {
        if (B.phase !== 'fight' || p.color !== B.state.turn) return [];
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
        const ks = heroPieces(B, color).filter(k => !isWarded(B, k));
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
        const ok = play({ x: to.x, y: to.y }, B.state, true);
        B.state.pieceSelected = undefined;
        if (!ok) return null;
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
            if (heir) { heir.uid = g.uid; heir.cid = g.cid; continue; }
            captured.push(g);
        }
        for (const q of spawned) if (q.uid === undefined) { q.uid = B.nextUid++; q.cid = null; } // summoned, gone after the battle
        for (const g of captured) {
            if (g.cid === 'hero') { if (!B.state.won) say(B, heroLost(B, g.color)); } else if (g.cid) B.sides[g.color].fallen.push(g.cid);
        }
        keepFrozen(B);
        B.sinceCapture = captured.length ? 0 : B.sinceCapture + 1;
        const report = { from, to, captured, spawned };
        const side = B.sides[color];
        if (!B.state.won) {
            // opening moves come before the real move, the marching one after it
            if (B.quiet > 0 && !B.marching) { B.quiet--; return report; }
            if (side.march) {
                side.march = false;
                settle(B);
                if (!B.result) { B.quiet = 1; B.marching = true; return report; }
            }
        }
        report.breach = endPly(B, color);
        report.over = !!B.result;
        return report;
    }
    function heroLost(B, color) {
        const s = B.sides[color];
        return `${s.name} loses ${s.leader === 'shrooms' ? 'a Shroom. The big bugs grow weaker.' : 'one of two hero pieces.'}`;
    }
    function endPly(B, color) {
        let breach = null;
        B.quiet = 0; B.marching = false;
        settle(B);
        if (B.result) return null;
        if (color === B.attColor) { B.attMoves++; if (B.walls.length && B.attMoves % 2 === 0) breach = breachWall(B); }
        B.ply++;
        B.state.turn = other(color);
        expire(B);
        if (B.ply === 1) { B.quiet = B.sides[B.state.turn].opening; announceOpening(B); }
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
    // Uses the turn to bring a reserve onto an empty home square.
    function callReserve(B, color, cid, to) {
        const s = B.sides[color];
        if (B.phase !== 'fight' || B.result || B.state.turn !== color || B.quiet || !s.reserves.includes(cid)) return null;
        if (!reserveSquares(B, color, cid).some(q => q.x === to.x && q.y === to.y)) return null;
        s.reserves.splice(s.reserves.indexOf(cid), 1);
        const p = makePiece(B, color, cid, to.x, to.y);
        B.state.pieces.push(p); catchUp(B, color, p);
        say(B, `${s.name} calls up a ${D.CREATURES[cid].name}.`);
        return { breach: endPly(B, color), to, over: !!B.result };
    }
    function reserveSquares(B, color, cid) {
        return B.state.board.filter(s => homeRows(B, color, 2).includes(s.y) && mayStand(B, color, cid, s.y) && !at(B, s.x, s.y)).map(s => ({ x: s.x, y: s.y }));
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
            const left = boardValue(B, color) + s.reserves.reduce((t, c) => t + valueOf(c), 0);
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
            return (boardValue(B, c) + (s.leader ? D.LEADERS[s.leader].worth : 0) + s.reserves.reduce((t, k) => t + valueOf(k) * 0.15, 0)) * C.heroFactor(s.hero);
        };
        const w = power('white') * (0.92 + rnd() * 0.16), b = power('black') * (1 + (B.attColor === 'white' ? 0.04 * B.walls.length : 0));
        const winner = w >= b ? 'white' : 'black';
        const r = Math.min(w, b) / Math.max(w, b, 0.01);
        const list = mine(B, winner).filter(p => p.cid && p.cid !== 'hero').map(p => p.cid).sort((p, q) => valueOf(p) - valueOf(q));
        let budget = 0.7 * Math.pow(r, 1.6) * list.reduce((t, c) => t + valueOf(c), 0);
        for (const c of list) { budget -= valueOf(c); if (budget < 0) break; B.sides[winner].fallen.push(c); }
        finish(B, winner, `${B.sides[other(winner)].name} is beaten.`);
    }

    // ---- Spells: one per side and round, cast before moving ----
    function canCast(B, color, id) {
        const s = B.sides[color], h = s.hero;
        if (!h) return 'No hero';
        if (B.phase !== 'fight' || B.state.turn !== color) return 'Not your turn';
        if (B.quiet) return 'Not during extra moves';
        if (s.castPly === B.ply) return 'One spell per turn';
        if (h.mana < C.spellCost(h, id)) return 'Not enough mana';
        if (id === 'rally' && !rallyPick(B, color)) return 'Nobody to bring back';
        if (id === 'march' && s.march) return 'Already marching';
        return null;
    }
    function rallyPick(B, color) {
        const s = B.sides[color], limit = 1 + C.stat(s.hero, 'pow');
        return s.fallen.filter(c => valueOf(c) <= limit && reserveSquares(B, color, c).length).sort((a, b) => valueOf(b) - valueOf(a))[0];
    }
    const pieceValue = p => (p.cid ? valueOf(p.cid) : 1);
    // Which squares a spell can be aimed at. `first` is the piece picked for Blink.
    function targets(B, color, id, first) {
        const h = B.sides[color].hero, pow = C.stat(h, 'pow');
        const spots = ps => ps.map(p => ({ x: p.x, y: p.y }));
        if (id === 'bolt') return spots(mine(B, other(color)).filter(p => p.cid !== 'hero' && pieceValue(p) <= D.boltLimit(pow)));
        if (id === 'frost') return spots(mine(B, other(color)).filter(p => p.cid !== 'hero' && !isFrozen(B, p)));
        if (id === 'ward') return spots(mine(B, color).filter(p => !isWarded(B, p)));
        if (id === 'meteor') return B.state.board.map(s => ({ x: s.x, y: s.y }));
        if (id === 'blink') {
            if (!first) return spots(mine(B, color).filter(p => p.cid !== 'hero' && !isFrozen(B, p)));
            return B.state.board.filter(s => (color === 'white' ? s.y >= 4 : s.y <= 3) && !at(B, s.x, s.y)).map(s => ({ x: s.x, y: s.y }));
        }
        return [];
    }
    function kill(B, p) {
        B.state.pieces.splice(B.state.pieces.indexOf(p), 1);
        if (p.cid && p.cid !== 'hero') B.sides[p.color].fallen.push(p.cid);
        B.sinceCapture = 0;
    }
    // Returns {text, hits: [{x, y}]} or null.
    function cast(B, color, id, target, second) {
        if (canCast(B, color, id)) return null;
        const s = B.sides[color], h = s.hero, pow = C.stat(h, 'pow'), spell = D.SPELLS[id];
        const aim = target && targets(B, color, id).some(t => t.x === target.x && t.y === target.y);
        if (spell.target !== 'none' && !aim) return null;
        const p = target && at(B, target.x, target.y);
        let hits = target ? [{ x: target.x, y: target.y }] : [];
        if (id === 'bolt') kill(B, p);
        else if (id === 'ward') ward(B, p, B.ply + 2 * D.wardTurns(pow));
        else if (id === 'frost') freeze(B, p, B.ply + 2 * D.frostTurns(pow));
        else if (id === 'march') s.march = true;
        else if (id === 'blink') {
            if (!second || !targets(B, color, id, target).some(t => t.x === second.x && t.y === second.y)) return null;
            p.x = second.x; p.y = second.y; hits.push(second);
        } else if (id === 'meteor') {
            const area = B.state.pieces.filter(q => Math.abs(q.x - target.x) <= 1 && Math.abs(q.y - target.y) <= 1 && q.cid !== 'hero' && pieceValue(q) <= D.meteorLimit(pow));
            area.forEach(q => kill(B, q));
            hits = B.state.board.filter(q => Math.abs(q.x - target.x) <= 1 && Math.abs(q.y - target.y) <= 1).map(q => ({ x: q.x, y: q.y }));
        } else if (id === 'rally') {
            const cid = rallyPick(B, color), spot = reserveSquares(B, color, cid).sort((a, b) => Math.abs(a.x - 4) - Math.abs(b.x - 4))[0];
            s.fallen.splice(s.fallen.indexOf(cid), 1);
            const back = makePiece(B, color, cid, spot.x, spot.y);
            B.state.pieces.push(back); catchUp(B, color, back);
            hits = [spot];
        }
        h.mana -= C.spellCost(h, id);
        s.castPly = B.ply;
        const text = `${s.name} casts ${spell.name}.`;
        say(B, text);
        settle(B);
        return { text, hits };
    }
    // Simple spell sense for computer heroes: shoot the best target, freeze a
    // strong piece, protect a hero in danger.
    function aiCast(B, color) {
        const s = B.sides[color], h = s.hero;
        if (!h) return null;
        const worth = t => pieceValue(at(B, t.x, t.y));
        const best = id => targets(B, color, id).sort((a, b) => worth(b) - worth(a))[0];
        const has = id => h.spells.includes(id) && !canCast(B, color, id);
        const k = has('ward') && heroesInDanger(B, color)[0];
        if (k) { return cast(B, color, 'ward', { x: k.x, y: k.y }); }
        if (has('bolt')) { const t = best('bolt'); if (t && worth(t) >= Math.min(2.5, D.boltLimit(C.stat(h, 'pow')) * 0.7)) return cast(B, color, 'bolt', t); }
        if (has('rally')) return cast(B, color, 'rally');
        if (has('frost') && B.ply > 3) { const t = best('frost'); if (t && worth(t) >= 5) return cast(B, color, 'frost', t); }
        return null;
    }

    // ---- The computer's moves come from the game's own AI worker ----
    // The search would think a ward lasts forever, so wards that run out before
    // the next move are left out of its copy.
    function aiRequest(B, color, level) {
        const pieces = B.state.pieces.map(p => {
            const w = B.wards[p.uid];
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
    // A computer army that is running thin calls up its reserves now and then.
    function aiReserve(B, color) {
        const s = B.sides[color];
        if (!s.reserves.length || B.quiet || B.ply % 3 || mine(B, color).length > 9 || heroInDanger(B, color)) return null;
        const cid = s.reserves.find(c => reserveSquares(B, color, c).length);
        return cid ? callReserve(B, color, cid, reserveSquares(B, color, cid).sort((a, b) => Math.abs(a.x - 4) - Math.abs(b.x - 4))[0]) : null;
    }

    const api = {
        SIZE, create, start, deployMove, deployReserve, inHome, homeRows, movesOf, allMoves, reach, move, pass, callReserve, reserveSquares, mayStand,
        heroInDanger, heroesInDanger, heroPieces, at, square, mine, isWarded, isFrozen, boardValue, retreat, surrender, quickFinish,
        canCast, targets, cast, aiCast, aiRequest, aiPlay, aiReserve, rallyPick, other,
    };
    if (node) module.exports = api;
    else root.HeroesBattle = api;
})(typeof self !== 'undefined' ? self : this);
