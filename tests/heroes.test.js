// Chess Lords (/heroes): the adventure rules, the battle board, and the two together.
const C = require('../src/heroes/core.js');
const D = require('../src/heroes/data.js');
const R = require('../src/heroes/battle.js');
const pieces = require('../pieceDefinitions.js');
const { JSONfn } = require('../helperFunctions.js');
const { createContext } = require('../tools/ai/harness');

const game = (o) => C.newGame({ seed: 7, faction: 'crown', opponents: 1, difficulty: 'normal', ...o });
const first = G => C.heroesOf(G, 0)[0];
const side = (army, o) => ({ name: 'Side', army, led: true, hero: null, ...o });
const lord = o => ({ name: 'Lord', pow: 2, know: 5, mana: 50, skills: {}, worn: [], pack: [], spells: Object.keys(D.SPELLS), ...o });
const clearBoard = B => { B.state.pieces = B.state.pieces.filter(p => p.cid === 'hero'); };
const put = (B, color, cid, x, y) => {
    const p = pieces[D.CREATURES[cid].factory](color, x, y);
    p.uid = B.nextUid++; p.cid = cid;
    B.state.pieces.push(p);
    return p;
};

describe('data', () => {
    test('every creature has a working piece factory with the matching picture', () => {
        for (const c of Object.values(D.CREATURES)) {
            for (const color of ['white', 'black']) expect(pieces[c.factory](color, 0, 0).icon).toBe(color + c.icon + '.png');
        }
    });
    test('buildings only refer to buildings that exist', () => {
        for (const b of Object.values(D.BUILDINGS)) for (const r of [...b.req, b.replaces].filter(Boolean)) expect(D.BUILDINGS[r]).toBeDefined();
    });
});

describe('map', () => {
    test('the same seed gives the same map', () => {
        expect(JSON.stringify(game())).toBe(JSON.stringify(game()));
        expect(JSON.stringify(game())).not.toBe(JSON.stringify(game({ seed: 8 })));
    });
    test('every town, mine and treasure can be reached from the start', () => {
        for (const seed of [1, 2, 3, 4, 5, 6]) for (const size of [36, 48]) {
            const G = game({ seed, size, opponents: 1 + (seed % 3) });
            // Guards can be beaten and pickups taken; buildings end a walk.
            const gone = ['monster', 'resource', 'chest', 'campfire', 'artifact'], N = G.size;
            const seen = new Set(), todo = [[first(G).x, first(G).y]];
            while (todo.length) {
                const [x, y] = todo.pop(), i = y * N + x;
                if (x < 0 || y < 0 || x >= N || y >= N || seen.has(i) || G.obst[i]) continue;
                seen.add(i);
                const o = G.objects[G.grid[i]];
                if (o && !gone.includes(o.type) && seen.size > 1) continue;
                for (const dx of [-1, 0, 1]) for (const dy of [-1, 0, 1]) todo.push([x + dx, y + dy]);
            }
            for (const o of Object.values(G.objects)) expect([o.type, seed, size, seen.has(o.y * N + o.x)]).toEqual([o.type, seed, size, true]);
        }
    });
});

describe('adventure rules', () => {
    test('one building a day, paid for, and only when allowed', () => {
        const G = game(), t = C.townsOf(G, 0)[0], gold = G.players[0].res.gold;
        expect(C.buildStatus(G, t, 'hall3')).toBe('locked');
        expect(C.build(G, t, 'hall2')).toBe(true);
        expect(G.players[0].res.gold).toBe(gold - 2500);
        expect(C.build(G, t, 'market')).toBe(false);
        expect(C.hallIncome(t)).toBe(1000);
        expect(C.hasBuilding(t, 'hall1')).toBe(true); // upgraded, so still counts
    });
    test('heroes have Power and Knowledge only, and old saves are converted', () => {
        expect(Object.keys(D.STAT_NAMES)).toEqual(['pow', 'know']);
        const G = game(), h = first(G), sum = h.pow + h.know, site = Object.values(G.objects).filter(o => o.type === 'stat');
        expect(site.every(o => o.stat === 'pow' || o.stat === 'know')).toBe(true);
        C.gainXp(G, h, 1000);
        expect(h.level).toBe(2);
        expect(h.pow + h.know).toBe(sum + 1);
        for (const id of Object.keys(D.ARTIFACTS)) expect(D.artifactText(id)).toMatch(/\d/);
        const old = JSON.parse(JSON.stringify(G)), q = old.heroes[h.id];
        q.att = 5; q.def = 4; old.objects[site[0].id].stat = 'def';
        C.upgradeSave(old);
        expect(q).not.toHaveProperty('att'); expect(q).not.toHaveProperty('def');
        expect(old.objects[site[0].id].stat).toBe('know');
    });
    test('a week brings new creatures', () => {
        const G = game({ allAi: true }), t = C.townsOf(G, 0)[0], before = t.stock[0];
        for (let i = 0; i < 7 * G.players.length; i++) C.endTurn(G);
        expect(C.week(G)).toBe(2);
        expect(t.stock[0]).toBeGreaterThanOrEqual(before + 6);
    });
    test('walking spends movement and stops when it runs out', () => {
        const G = game(), h = first(G);
        const start = h.move;
        expect(C.stepHero(G, h, h.x, h.y + 1).kind).toBe('moved');
        expect(h.move).toBeLessThan(start);
        h.move = 10;
        expect(C.stepHero(G, h, h.x, h.y - 1).kind).toBe('tired');
    });
    test('stepping next to creatures starts a fight', () => {
        const G = game(), h = first(G), m = Object.values(G.objects).find(o => o.type === 'monster');
        h.x = m.x; h.y = m.y + 2; h.move = 1500;
        G.obst[C.idx(G, m.x, m.y + 1)] = 0;
        const ev = C.stepHero(G, h, m.x, m.y + 1);
        expect(ev.kind).toBe('battle');
        expect(ev.ctx.monster).toBe(m.id);
    });
    test('a beaten hero leaves the map and the winner takes the artifacts', () => {
        const G = game(), a = first(G), b = C.heroesOf(G, 1)[0];
        b.worn = ['gambit'];
        const ctx = C.battleContext(G, a, { hero: b });
        const all = {}; for (const s of C.stacks(b.army)) all[s.cid] = s.n;
        const r = C.finishBattle(G, ctx, { winner: 'att', attLost: { pawn: 1 }, defLost: all });
        expect(G.heroes[b.id]).toBeUndefined();
        expect([...a.worn, ...a.pack]).toContain('gambit');
        expect(r.xp).toBeGreaterThan(0);
    });
    test('a hero who wins a siege has the movement left to march in', () => {
        const G = game(), t = C.townsOf(G, 1)[0], h = first(G);
        for (const e of C.heroesOf(G, 1)) C.dismissHero(G, e, null);
        t.garrison = [{ cid: 'ant', n: 1 }];
        h.x = t.x; h.y = t.y + 1; h.move = 100;
        const ev = C.stepHero(G, h, t.x, t.y);
        expect(ev.kind).toBe('battle');
        C.finishBattle(G, ev.ctx, { winner: 'att', attLost: {}, defLost: { ant: 1 } });
        expect(C.stepHero(G, h, t.x, t.y)).toMatchObject({ kind: 'town', taken: true });
        expect(t.owner).toBe(0);
    });
    test('losing the last town and hero ends the game', () => {
        const G = game(), t = C.townsOf(G, 1)[0], h = first(G);
        for (const e of C.heroesOf(G, 1)) C.dismissHero(G, e, null);
        t.garrison = [];
        h.x = t.x; h.y = t.y + 1; h.move = 1500;
        expect(C.stepHero(G, h, t.x, t.y).kind).toBe('town');
        expect(G.over).toBe('won');
    });
    test('computer players finish whole games against each other, and saves survive JSON', async () => {
        for (const seed of [3, 4]) {
            let G = game({ seed, opponents: 2, allAi: true });
            for (let i = 0; i < 500 && !G.over; i++) { await C.aiTurn(G, G.turn); C.endTurn(G); if (i === 40) G = JSON.parse(JSON.stringify(G)); }
            expect(G.over).toBe('done');
        }
    });
});

describe('battle board', () => {
    test('armies are deployed on their home rows, the rest waits in reserve', () => {
        const B = R.create(side([{ cid: 'pawn', n: 20 }, { cid: 'queen', n: 1 }], { human: true }), side([{ cid: 'ant', n: 4 }]));
        expect(R.mine(B, 'white')).toHaveLength(16);
        expect(B.sides.white.reserves).toHaveLength(6);
        expect(R.mine(B, 'white').every(p => p.y >= 6)).toBe(true);
        const spots = B.state.pieces.map(p => p.x + ',' + p.y);
        expect(new Set(spots).size).toBe(spots.length);
    });
    test('the human is always White, also as the defender', () => {
        const B = R.start(R.create(side([{ cid: 'pawn', n: 3 }]), side([{ cid: 'ant', n: 4 }], { human: true })));
        expect(B.sides.white.role).toBe('def');
        expect(B.state.turn).toBe('black');
    });
    test('heroes are safe in the first round only, and capturing one wins', () => {
        const B = R.create(side([{ cid: 'queen', n: 1 }, { cid: 'pawn', n: 1 }], { human: true }), side([{ cid: 'pawn', n: 2 }]));
        clearBoard(B);
        put(B, 'white', 'queen', 4, 4); put(B, 'white', 'pawn', 0, 6); put(B, 'black', 'pawn', 0, 1);
        R.start(B);
        expect(R.move(B, { x: 4, y: 4 }, { x: 4, y: 0 })).toBeNull();
        expect(R.move(B, { x: 0, y: 6 }, { x: 0, y: 5 })).toBeTruthy();
        expect(R.move(B, { x: 0, y: 1 }, { x: 0, y: 2 })).toBeTruthy();
        expect(R.heroInDanger(B, 'black')).toBe(true);
        expect(R.move(B, { x: 4, y: 4 }, { x: 4, y: 0 }).over).toBe(true);
        expect(B.result).toMatchObject({ winner: 'att', attLost: {}, defLost: { pawn: 2 } });
    });
    test('neutral creatures run when two thirds are gone', () => {
        const B = R.start(R.create(side([{ cid: 'rook', n: 1 }], { human: true }), side([{ cid: 'pig', n: 3 }], { led: false })));
        clearBoard(B);
        put(B, 'white', 'rook', 0, 5); put(B, 'black', 'pig', 0, 2);
        B.sides.black.startValue *= 3; // two of nine will be left
        put(B, 'black', 'pig', 5, 0); put(B, 'black', 'pig', 6, 0);
        B.ply = 4;
        R.move(B, { x: 0, y: 5 }, { x: 0, y: 2 });
        expect(B.result.winner).toBe('att');
        expect(B.result.defLost).toEqual({ pig: 3 });
    });
    test('castle walls block slides until the catapult opens them', () => {
        const B = R.start(R.create(side([{ cid: 'rook', n: 2 }], { human: true }), side([{ cid: 'pawn', n: 3 }]), { walls: 1 }));
        expect(B.walls).toHaveLength(4);
        clearBoard(B);
        const rook = put(B, 'white', 'rook', 1, 5);
        put(B, 'black', 'pawn', 7, 1);
        expect(R.movesOf(B, rook).some(m => m.x === 1 && m.y < 4)).toBe(false);
        const n = B.state.board.length;
        R.move(B, { x: 1, y: 5 }, { x: 0, y: 5 }); R.move(B, { x: 7, y: 1 }, { x: 7, y: 2 });
        const r = R.move(B, { x: 0, y: 5 }, { x: 1, y: 5 });
        expect(r.breach).toBeTruthy();
        expect(B.state.board).toHaveLength(n + 1);
    });
    test('a Cyborg that turned into a Juggernaut comes home as a Cyborg', () => {
        const B = R.start(R.create(side([{ cid: 'cyborg', n: 1 }], { human: true }), side([{ cid: 'pawn', n: 3 }])));
        clearBoard(B);
        const c = put(B, 'white', 'cyborg', 0, 2);
        put(B, 'black', 'pawn', 7, 1);
        const r = R.move(B, { x: 0, y: 2 }, { x: 0, y: 0 });
        expect(r.captured).toHaveLength(0);
        expect(R.at(B, 0, 0)).toMatchObject({ cid: 'cyborg', uid: c.uid, icon: 'whiteJuggernaut.png' });
        expect(B.sides.white.fallen).toEqual([]);
    });
    test('spells: bolt, ward, frost and one spell per turn', () => {
        const B = R.start(R.create(side([{ cid: 'knight', n: 2 }], { human: true, hero: lord() }), side([{ cid: 'pawn', n: 5 }, { cid: 'rook', n: 1 }])));
        const pawn = R.mine(B, 'black').find(p => p.cid === 'pawn'), rook = R.mine(B, 'black').find(p => p.cid === 'rook');
        expect(R.targets(B, 'white', 'bolt').some(t => t.x === rook.x && t.y === rook.y)).toBe(false);
        expect(R.cast(B, 'white', 'bolt', { x: pawn.x, y: pawn.y })).toBeTruthy();
        expect(B.sides.black.fallen).toEqual(['pawn']);
        expect(R.cast(B, 'white', 'frost', { x: rook.x, y: rook.y })).toBeNull();
        const m = R.allMoves(B, 'white')[0]; R.move(B, m.from, m.to);
        const e = R.allMoves(B, 'black')[0]; R.move(B, e.from, e.to);
        const free = rook.moves;
        expect(R.cast(B, 'white', 'frost', { x: rook.x, y: rook.y })).toBeTruthy();
        expect(R.reach(B, rook)).toEqual([]);
        for (let i = 0; i < 2; i++) { const q = R.allMoves(B, B.state.turn)[0]; R.move(B, q.from, q.to); }
        expect(rook.moves).toBe(free);
    });
    test('opening moves cannot capture and do not pass the turn', () => {
        const B = R.start(R.create(side([{ cid: 'knight', n: 2 }], { human: true, hero: lord({ skills: { tactics: 3 } }) }), side([{ cid: 'pawn', n: 5 }])));
        expect(B.quiet).toBe(2);
        for (let i = 0; i < 2; i++) { const m = R.allMoves(B, 'white')[0]; R.move(B, m.from, m.to); expect(B.state.turn).toBe('white'); }
        const m = R.allMoves(B, 'white')[0]; R.move(B, m.from, m.to);
        expect(B.state.turn).toBe('black');
    });
    test('the game AI plays both sides to the end, and its moves are legal here', async () => {
        const ai = createContext({ seed: 5 });
        const f = Object.values(D.FACTIONS);
        for (let g = 0; g < 4; g++) {
            const army = t => t.tiers.map((cid, i) => ({ cid, n: [4, 2, 2, 1, 1, 1][i] }));
            const B = R.start(R.create(side(army(f[g]), { human: true, hero: lord() }), g % 2 ? side([{ cid: 'spider', n: 4 }], { led: false }) : side(army(f[(g + 1) % 4]), { hero: lord() }), { walls: g }));
            for (let i = 0; i < 300 && !B.result; i++) {
                const c = B.state.turn;
                R.aiCast(B, c);
                if (B.result) break;
                if (!R.allMoves(B, c).length) { R.pass(B); continue; }
                const quiet = B.quiet;
                const { posted, error } = await ai.message(R.aiRequest(B, c, 0));
                expect(error).toBeUndefined();
                const answer = JSONfn.parse(posted[0]);
                const r = R.aiPlay(B, c, answer, Math.random);
                if (!quiet) expect(r.to).toEqual({ x: answer.xClicked, y: answer.yClicked });
            }
            expect(B.result).toBeTruthy();
        }
    }, 60000);
});
