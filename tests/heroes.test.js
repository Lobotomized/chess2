// Chess Lords (/heroes): the adventure rules, the battle board, and the two together.
const C = require('../src/heroes/core.js');
const D = require('../src/heroes/data.js');
const M = require('../src/heroes/templates.js');
const MAPS = require('../src/heroes/maps.js');
const PRESETS = require('../src/heroes/mapPresets.js');
const R = require('../src/heroes/battle.js');
const pieces = require('../pieceDefinitions.js');
const { JSONfn } = require('../helperFunctions.js');
const { createContext } = require('../tools/ai/harness');

const game = (o) => C.newGame({ seed: 7, faction: 'classic', opponents: 1, difficulty: 'normal', ...o });
const first = G => C.heroesOf(G, 0)[0];
const side = (army, o) => ({ name: 'Side', army, led: true, hero: null, ...o });
const lord = o => ({ name: 'Lord', leader: 'king', pow: 2, know: 5, lead: 60, log: 1, mana: 50, skills: { wisdom: 2 }, worn: [], pack: [], spells: Object.keys(D.SPELLS), ...o });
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
        for (const b of Object.values(D.BUILDINGS)) for (const r of [...b.req, b.replaces].filter(Boolean)) expect(D.BUILDINGS[r] || /^dwell[1-6]$/.test(r)).toBeTruthy();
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

describe('the sizes above Large', () => {
    const BIG = [72, 96, 120];
    // the part of the map a hero can walk to, pickups and fights included
    const reach = G => {
        const N = G.size, hit = new Uint8Array(N * N), start = first(G).y * N + first(G).x, todo = [start];
        while (todo.length) {
            const i = todo.pop(), o = G.objects[G.grid[i]];
            if (hit[i] || G.obst[i]) continue;
            hit[i] = 1;
            if (o && i !== start && !['monster', 'resource', 'chest', 'campfire', 'artifact'].includes(o.type)) continue;
            for (const [dx, dy] of C.DIRS) if (C.inside(G, i % N + dx, ((i / N) | 0) + dy)) todo.push(i + dy * N + dx);
        }
        return hit;
    };
    test('there are six sizes, the same for maps, templates and the editor', () => {
        expect(Object.keys(M.SIZES).map(Number)).toEqual([36, 48, 60, ...BIG]);
        expect(MAPS.SIZES).toBe(M.SIZES);
        for (const size of [36, 48, 60]) expect(M.standard(size)).toBeNull();
        for (const size of BIG) {
            expect(M.problems(M.standard(size))).toEqual([]);
            expect(M.normalize({ ...M.blank(), size }).size).toBe(size);
            expect(MAPS.normalize(MAPS.pack(MAPS.blank(size, 1))).terrain).toHaveLength(size * size);
        }
    });
    test.each(BIG)('%i: everybody has a corner, everything can be reached, and there is one Utopia', size => {
        for (let seed = 1; seed <= 4; seed++) {
            const G = game({ seed, size, opponents: 3 }), hit = reach(G), all = Object.values(G.objects);
            expect([G.size, G.players.length]).toEqual([size, 4]);
            for (const p of G.players) { const [t] = C.townsOf(G, p.id); for (const v of [t.x, t.y]) expect(Math.min(v, size - 1 - v)).toBeLessThan(size * 0.2); }
            expect([seed, all.filter(o => !hit[o.y * size + o.x]).map(o => o.type)]).toEqual([seed, []]);
            expect(all.filter(o => o.type === 'utopia')).toHaveLength(1);
            if (seed === 1) expect(JSON.stringify(game({ seed, size, opponents: 3 }))).toBe(JSON.stringify(G));
        }
    });
    test.each(BIG)('%i: a duel starts in opposite corners', size => {
        for (let seed = 1; seed <= 3; seed++) {
            const G = game({ seed, size }), [a, b] = [0, 1].map(p => C.townsOf(G, p)[0]);
            expect([G.players.length, Math.abs(a.x - b.x) > size / 2, Math.abs(a.y - b.y) > size / 2]).toEqual([2, true, true]);
        }
    });
    test('each size holds more than the one before, about as densely', () => {
        const count = size => Object.keys(game({ seed: 3, size, opponents: 3 }).objects).length;
        const counts = [60, ...BIG].map(count);
        counts.slice(1).forEach((n, i) => expect(n).toBeGreaterThan(counts[i]));
        const dense = counts.map((n, i) => n / [60, ...BIG][i] ** 2);
        for (const d of dense) expect(d / dense[0]).toBeGreaterThan(0.75);
    });
    test('a random Giant map goes through the editor and a file unharmed, and can be played', () => {
        const map = MAPS.fromGame(game({ seed: 2, size: 120, opponents: 3 })), again = MAPS.fromText(JSON.stringify(MAPS.pack(map)));
        expect(again.objects).toHaveLength(map.objects.length);
        expect(MAPS.problems(again).errors).toEqual([]);
        expect(game({ map: again }).size).toBe(120);
    });
    test('computer players take land on a Giant map', async () => {
        const G = game({ seed: 3, size: 120, opponents: 3, allAi: true });
        while (G.day < 22 && !G.over) { await C.aiTurn(G, G.turn); C.endTurn(G); }
        for (const p of G.players) expect(Object.values(G.objects).filter(o => o.type === 'mine' && o.owner === p.id).length).toBeGreaterThan(1);
    });
});

describe('Dragon Utopia', () => {
    const utopias = G => Object.values(G.objects).filter(o => o.type === 'utopia');
    const lair = n => { const m = MAPS.blank(36); for (const o of [{ type: 'town', x: 6, y: 18, owner: 0 }, { type: 'town', x: 29, y: 18, owner: 1 }, { type: 'utopia', x: 18, y: 18, n }]) m.objects.push(MAPS.makeObject(o)); return m; };

    test('every usual map has one, with 5 to 8 dragons, 10000 gold and 1 to 3 different artifacts of tier 4 or 5', () => {
        const sizes = new Set();
        for (let seed = 1; seed <= 40; seed++) for (const size of [36, 48]) {
            const all = utopias(game({ seed, size }));
            expect([seed, size, all.length]).toEqual([seed, size, 1]);
            const [{ army: [{ cid, n }], loot, arts }] = all;
            sizes.add(n);
            expect([cid, loot]).toEqual(['dragon', { gold: 10000 }]);
            expect(arts.length).toBe({ 5: 1, 6: 2, 7: 2, 8: 3 }[n]);
            expect(new Set(arts).size).toBe(arts.length);
            for (const a of arts) expect(D.ARTIFACTS[a].tier).toBeGreaterThanOrEqual(4);
        }
        expect([...sizes].sort()).toEqual([5, 6, 7, 8]);
    });
    test('it pays out once, to whoever beats the dragons', () => {
        const G = C.newGame({ seed: 5, faction: 'classic', map: lair(8) }), h = first(G), [o] = utopias(G), gold = G.players[0].res.gold, arts = o.arts.slice();
        h.x = 18; h.y = 19; h.move = 1500; h.army = [{ cid: 'queen', n: 20 }];
        const ev = C.stepHero(G, h, 18, 18);
        expect(ev).toMatchObject({ kind: 'vault', obj: { type: 'utopia' } });
        const ctx = C.battleContext(G, h, { vault: ev.obj });
        expect(C.defenderName(G, ctx)).toBe('Awakened Dragons');
        expect(C.neutralMood(G, ctx)).toBe('fight');
        const r = C.finishBattle(G, ctx, { winner: 'att', attLost: {}, defLost: { dragon: 8 } });
        expect(r).toMatchObject({ loot: { gold: 10000 }, arts });
        expect(G.players[0].res.gold).toBe(gold + 10000);
        expect([...h.worn, ...h.pack]).toEqual(expect.arrayContaining(arts));
        h.move = 1500;
        expect(C.stepHero(G, h, 18, 18)).toMatchObject({ kind: 'note' });
    });
    test('beaten heroes leave the treasure and the surviving dragons behind', () => {
        const G = C.newGame({ seed: 5, faction: 'classic', map: lair(6) }), h = first(G), [o] = utopias(G);
        C.finishBattle(G, C.battleContext(G, h, { vault: o }), { winner: 'def', attLost: {}, defLost: { dragon: 2 } });
        expect(o).toMatchObject({ army: [{ cid: 'dragon', n: 4 }], loot: { gold: 10000 } });
        expect([o.looted, o.arts.length]).toEqual([undefined, 2]);
    });
    test('the dragons are awake from the first move', () => {
        for (let n = 5; n <= 8; n++) {
            const B = R.start(R.create(side([{ cid: 'pawn', n: 8 }, { cid: 'rook', n: 2 }], { human: true, hero: lord() }), side([{ cid: 'dragon', n }], { led: false }), { first: 'def' }));
            const dragons = R.mine(B, 'black');
            expect(dragons.map(p => p.icon)).toEqual(Array(n).fill('blackDragon.png'));
            for (const p of dragons) expect(R.movesOf(B, p).length).toBeGreaterThan(0);
        }
    });
    test('chance puts Awakened Dragons nowhere else', () => {
        for (let seed = 1; seed <= 30; seed++) for (const o of Object.values(game({ seed, difficulty: 'hard' }).objects)) if (o.type !== 'utopia') expect([o.cid, ...(o.army || []).map(a => a.cid)]).not.toContain('dragon');
        for (const f of Object.values(D.FACTIONS)) expect(f.tiers).not.toContain('dragon');
    });
    test('a map made by hand can say how many dragons there are', () => {
        for (const n of [5, 6, 7, 8]) expect(utopias(C.newGame({ seed: 2, map: MAPS.normalize(MAPS.pack(lair(n))) }))[0].army[0].n).toBe(n);
        expect([3, 0, 'x', 99].map(n => lair(n).objects[2].n)).toEqual([0, 0, 0, 8]);
        const seen = new Set();
        for (let seed = 1; seed <= 40; seed++) seen.add(utopias(C.newGame({ seed, map: lair(0) }))[0].army[0].n);
        expect([...seen].sort()).toEqual([5, 6, 7, 8]);
        const G = game({ seed: 4 });
        expect(MAPS.fromGame(G).objects.find(o => o.type === 'utopia').n).toBe(utopias(G)[0].army[0].n);
        expect(MAPS.randomize(lair(7)).objects[2].n).toBe(0);
    });
});

describe('map templates', () => {
    const plans = Object.entries({ ...M.PRESETS, blank: M.blank() });
    // Every open tile reachable from (x, y) without coming near a monster in `shut`
    const walk = (G, from, shut) => {
        const N = G.size, hit = new Set(), todo = [from.y * N + from.x];
        while (todo.length) {
            const i = todo.pop(), x = i % N, y = (i / N) | 0;
            if (hit.has(i) || G.obst[i] || shut.some(m => C.cheb(m.x, m.y, x, y) <= 1)) continue;
            hit.add(i);
            const o = G.objects[G.grid[i]];
            if (o && !['monster', 'resource', 'chest', 'campfire', 'artifact'].includes(o.type) && hit.size > 1) continue;
            for (const [dx, dy] of C.DIRS) if (C.inside(G, x + dx, y + dy)) todo.push((y + dy) * N + x + dx);
        }
        return hit;
    };
    const centre = (T, id) => { const p = M.tileOf(T, T.zones.find(z => z.id === id)); return { x: p.x, y: p.y + 1 }; };

    test('the templates of the game can all be played', () => {
        for (const [, T] of plans) expect(M.problems(T)).toEqual([]);
        expect(plans.map(([k, T]) => [k, M.maxOpponents(T)])).toEqual([['crossroads', 3], ['longroad', 1], ['crownlands', 3], ['blank', 1]]);
    });
    test.each(plans)('%s: everything can be reached, and the same seed gives the same map', (k, T) => {
        for (let seed = 1; seed <= 8; seed++) {
            const G = game({ seed, template: T, opponents: 3 }), hit = walk(G, first(G), []);
            expect(G.size).toBe(T.size);
            expect(G.players.length).toBe(1 + M.maxOpponents(T));
            for (const p of G.players) expect(C.townsOf(G, p.id).length).toBe(1);
            for (const o of Object.values(G.objects)) expect([o.type, seed, hit.has(o.y * G.size + o.x)]).toEqual([o.type, seed, true]);
            expect(JSON.stringify(game({ seed, template: T, opponents: 3 }))).toBe(JSON.stringify(G));
        }
    });
    test.each(plans)('%s: only its connections lead from zone to zone, and guards block them', (k, T) => {
        for (let seed = 1; seed <= 3; seed++) {
            // one zone at a time gets guards on all its connections: then there is no way out
            for (const z of T.zones) {
                const G = game({ seed, template: { ...T, links: T.links.map(l => ({ ...l, guard: l.a === z.id || l.b === z.id ? 'strong' : 'none' })) }, opponents: 3 });
                const hit = walk(G, centre(T, z.id), Object.values(G.objects).filter(o => o.type === 'monster' && C.armyValue(o.army) > 25));
                for (const q of T.zones) if (q !== z) { const c = centre(T, q.id); expect([seed, z.id, q.id, hit.has(c.y * G.size + c.x)]).toEqual([seed, z.id, q.id, false]); }
            }
        }
    });
    test('zones hold what the template says', () => {
        const T = M.blank();
        Object.assign(T.zones[1], { town: false, land: 'bugs', treasure: 'poor', mines: { wood: 2, ore: 0, rare: 0, gold: 2 } });
        const G = game({ template: T, opponents: 3 }), mines = {};
        expect(Object.keys(G.towns).length).toBe(2);
        for (const o of Object.values(G.objects)) if (o.type === 'mine') mines[o.res] = (mines[o.res] || 0) + 1;
        expect(mines.wood).toBe(4); expect(mines.ore).toBe(2); expect(mines.gold).toBe(4);
        const c = M.tileOf(T, T.zones[1]);
        expect(G.terrain[C.idx(G, c.x, c.y)]).toBe(D.FACTIONS.bugs.terrain);
        // "You" and "A rival" are always who they say
        for (let seed = 1; seed < 9; seed++) { const Q = game({ seed, template: T }); expect(C.townsOf(Q, 0)[0].x).toBeLessThan(C.townsOf(Q, 1)[0].x); }
    });
    test('start zones without a player get a neutral town', () => {
        const G = game({ template: M.PRESETS.crossroads, opponents: 1 });
        expect(Object.values(G.towns).map(t => t.owner).sort()).toEqual([0, 1, null, null, null]);
    });
    test('a template that cannot be played says why, and starts no game', () => {
        const bad = f => { const T = M.blank(); f(T); expect(() => game({ template: T })).toThrow(); return M.problems(T).map(p => p.text).join(' '); };
        expect(bad(T => { T.zones[0].who = 'none'; })).toMatch(/place to start/);
        expect(bad(T => { T.zones[2].who = 'none'; })).toMatch(/rival/);
        expect(bad(T => { T.links.pop(); })).toMatch(/No connections/);
        expect(bad(T => { T.zones[1].x = 20; })).toMatch(/too little room/);
        expect(bad(T => { T.links.push({ a: 1, b: 3, guard: 'weak', road: true }); })).toMatch(/do not touch/);
    });
    test('a shared code gives the same template back, and nonsense gives nothing', () => {
        for (const [, T] of plans) expect(M.fromCode(M.toCode(T))).toEqual(T);
        for (const s of ['', 'hello', '[]', '{}', 'null', '{"zones":[]}', '{"zones":[null,4]}']) expect(M.fromCode(s)).toBeNull();
        const T = M.fromCode('{"size":9999,"name":7,"zones":[{"id":1,"x":1e9,"who":"<b>","mines":{"gold":500}},{"id":1},{"id":2}],"links":[{"a":1,"b":2,"guard":"x"},{"a":2,"b":1},{"a":1,"b":9},{"a":2,"b":2}]}');
        expect(T).toMatchObject({ size: 48, name: 'My template', links: [{ a: 1, b: 2, guard: 'normal', road: true }] });
        expect(T.zones.length).toBe(2);
        expect(T.zones[0]).toMatchObject({ x: 100, y: 50, who: 'none', mines: { gold: 3, wood: 1 } });
    });
    test('computer players can finish a game on a template', async () => {
        const G = game({ seed: 3, template: M.PRESETS.longroad, allAi: true });
        for (let i = 0; i < 500 && !G.over; i++) { await C.aiTurn(G, G.turn); C.endTurn(G); }
        expect(G.over).toBe('done');
    }, 30000);
});

describe('maps made by hand', () => {
    const thing = (type, x, y, o) => MAPS.makeObject({ type, x, y, owner: null, ...o });
    // two towns on open grass: Red on the left, Blue on the right
    const duel = (...more) => { const m = MAPS.blank(36); m.objects.push(thing('town', 6, 18, { owner: 0 }), thing('town', 29, 18, { owner: 1 }), ...more); return m; };
    const play = (map, o) => C.newGame({ seed: 5, faction: 'classic', difficulty: 'normal', map, ...o });
    const found = (G, type) => Object.values(G.objects).filter(o => o.type === type);

    test('the game has exactly what the map has', () => {
        const m = duel(thing('mine', 12, 9, { res: 'gold', owner: 1 }), thing('monster', 15, 15, { army: [{ cid: 'rook', n: 4 }], mood: 'never', still: true }), thing('artifact', 20, 20, { art: 'gambit' }),
            thing('resource', 3, 3, { res: 'gems', n: 7 }), thing('chest', 4, 30, { gold: 3000 }), thing('sign', 10, 25, { text: 'Turn back' }), thing('shrine', 22, 9, { spell: 'fireball' }), thing('vault', 25, 28, { gold: 9000, army: [{ cid: 'queen', n: 1 }] }));
        m.terrain[0] = 2; m.obst[5] = MAPS.WATER; m.road[700] = 1;
        const G = play(m);
        expect([G.size, G.terrain[0], G.obst[5], G.road[700]]).toEqual([36, 2, MAPS.WATER, 1]);
        expect(Object.keys(G.objects).length).toBe(m.objects.length);
        expect(found(G, 'mine')[0]).toMatchObject({ x: 12, y: 9, res: 'gold', owner: 1 });
        expect(found(G, 'monster')[0].army).toEqual([{ cid: 'rook', n: 4 }]);
        expect(found(G, 'artifact')[0].art).toBe('gambit');
        expect(found(G, 'resource')[0]).toMatchObject({ res: 'gems', n: 7 });
        expect(found(G, 'vault')[0]).toMatchObject({ loot: { gold: 9000 }, army: [{ cid: 'queen', n: 1 }] });
        expect(G.obst[C.idx(G, 12, 8)]).toBe(C.OB.STRUCTURE);
        const h = first(G); h.x = 10; h.y = 26;
        expect(C.stepHero(G, h, 10, 25)).toMatchObject({ kind: 'message', text: 'Turn back' });
        for (let i = 0; i < 14 * G.players.length; i++) C.endTurn(G);
        expect(found(G, 'monster')[0].army[0].n).toBe(4);
    });
    test('you play the color you pick, and the map can decide who plays what', () => {
        const m = duel();
        expect(play(m, { seat: 1 }).players.map(p => [p.color, p.human])).toEqual([[1, true], [0, false]]);
        m.seats[1] = 'ai';
        expect(play(m, { seat: 1 }).players[0].color).toBe(0);
        m.seats = ['both', 'you', 'both', 'both'];
        expect(play(m, { seat: 0 }).players[0].color).toBe(1);
        m.objects[1].race = 'bugs';
        const G = play(m, { hero: 'random' });
        expect(G.players[0].faction).toBe('bugs');
        expect(C.townsOf(G, 0)[0].faction).toBe('bugs');
    });
    test('towns and heroes keep their properties', () => {
        const m = duel(thing('hero', 10, 18, { owner: 0, name: 'Petra', level: 6, arts: ['gambit'], army: [{ cid: 'queen', n: 2 }] }), thing('hero', 12, 18, { owner: 0 }));
        Object.assign(m.objects[0], { name: 'Home', built: ['castle', 'dwell3'], army: [{ cid: 'pawn', n: 9 }] });
        const G = play(m, { hero: 'Ruy' }), t = C.townsOf(G, 0)[0], [a, b] = C.heroesOf(G, 0);
        expect(t).toMatchObject({ name: 'Home', garrison: [{ cid: 'pawn', n: 9 }] });
        expect(t.built).toContain('castle'); expect(t.built).not.toContain('fort'); expect(t.built).toContain('dwell1');
        expect(t.stock[0]).toBeGreaterThan(0); expect(t.stock[1]).toBe(0);
        expect(a).toMatchObject({ name: 'Petra', level: 6, x: 10, y: 18, army: [{ cid: 'queen', n: 2 }], worn: ['gambit'] });
        expect(a.xp).toBeLessThan(C.xpForLevel(7));
        expect(b.name).toBe('Ruy');
        expect(C.heroesOf(G, 1).length).toBe(1);
        expect(new Set([...Object.values(G.heroes), ...Object.values(G.heroes_off), ...G.pool].map(h => h.name)).size).toBe(Object.keys(MAPS.HEROES).length);
    });
    test('creatures can always join or always fight', () => {
        const mood = v => { const G = play(duel(thing('monster', 15, 15, { army: [{ cid: 'pawn', n: 1 }], mood: v }))), h = first(G); h.army = [{ cid: 'queen', n: 9 }]; return C.neutralMood(G, C.battleContext(G, h, { monster: found(G, 'monster')[0] })); };
        expect(mood('never')).toBe('fight');
        const G = play(duel(thing('monster', 15, 15, { army: [{ cid: 'pawn', n: 1 }], mood: 'friendly' }))), h = first(G);
        h.army = [{ cid: 'pawn', n: 1 }];
        expect(C.neutralMood(G, C.battleContext(G, h, { monster: found(G, 'monster')[0] }))).toBe('join');
    });
    test('a map can be won by a town or an artifact, and lost by time', () => {
        const m = duel(thing('town', 18, 8, { army: [], race: 'medieval' }), thing('artifact', 20, 20, { art: 'gambit' }));
        m.goal = { type: 'town', x: 18, y: 8 };
        let G = play(m), h = first(G);
        h.x = 18; h.y = 9; h.move = 1500; C.stepHero(G, h, 18, 8);
        expect([G.over, G.why]).toEqual(['won', 'goal']);
        m.goal = { type: 'art', art: 'gambit' };
        G = play(m); h = first(G); h.x = 20; h.y = 21; h.move = 1500; C.stepHero(G, h, 20, 20);
        expect([G.over, G.why]).toEqual(['won', 'goal']);
        m.goal = null; m.days = 3;
        G = play(m);
        for (let i = 0; i < 2 * 2; i++) C.endTurn(G);
        expect([G.day, G.over]).toEqual([3, null]);
        C.endTurn(G); C.endTurn(G);
        expect([G.over, G.why]).toEqual(['lost', 'days']);
    });
    test('the check finds what is wrong', () => {
        const say = m => { const p = MAPS.problems(m); return [p.errors, p.warnings].map(l => l.map(q => q.text).join(' ')); };
        expect(say(duel())).toEqual(['', '']);
        const alone = MAPS.blank(36);
        expect(say(alone)[0]).toMatch(/two players/);
        expect(() => play(alone)).toThrow();
        const twice = duel(thing('hero', 10, 10, { owner: 0, name: 'Petra' }), thing('hero', 12, 10, { owner: 1, name: 'Petra' }));
        expect(say(twice)[0]).toMatch(/twice/);
        expect(say(duel(thing('hero', 29, 18, { owner: 0 })))[0]).toMatch(/somebody else/);
        const wall = duel(thing('chest', 33, 3, {}));
        for (let y = 0; y < 36; y++) wall.obst[y * 36 + 17] = MAPS.WATER;
        expect(say(wall)).toEqual(['', expect.stringMatching(/Blue is cut off.*1 thing /)]);
        const never = duel(); never.seats = ['ai', 'ai', 'both', 'both'];
        expect(say(never)[0]).toMatch(/cannot play any/);
    });
    test('objects need room, and only a hero may share the gate of a town', () => {
        const m = duel();
        expect(MAPS.fits(m, 'chest', 6, 17)).toBe(false);
        expect(MAPS.fits(m, 'chest', 6, 18)).toBe(false);
        expect(MAPS.fits(m, 'hero', 6, 18)).toBe(true);
        expect(MAPS.fits(m, 'hero', 6, 17)).toBe(false);
        expect(MAPS.fits(m, 'chest', 6, 19)).toBe(true);
        expect(MAPS.fits(m, 'town', 0, 5)).toBe(false);
        expect(MAPS.fits(m, 'mine', 5, 0)).toBe(false);
        expect(MAPS.fits(m, 'town', 7, 18, m.objects[0])).toBe(true);
    });
    test('a saved map comes back the same, and broken files do no harm', () => {
        const m = MAPS.normalize(MAPS.pack(duel(thing('hero', 6, 18, { owner: 0 }))));
        expect(MAPS.fromText(JSON.stringify(MAPS.pack(m)))).toEqual(m);
        for (const s of ['', 'x', 'null', '[]', '{}', `{"kind":"${MAPS.KIND}","size":36,"objects":[]}`]) expect(MAPS.fromText(s)).toBeNull();
        const bad = MAPS.pack(m);
        bad.name = 5; bad.goal = { type: 'town', x: 1, y: 1 }; bad.seats = 'no'; bad.days = 'x'; bad.terrain = '9' + bad.terrain.slice(1);
        bad.objects = [null, { type: 'constructor', x: 1, y: 1 }, { type: 'town', x: 0, y: 0 }, { type: 'mine', x: 5, y: 5, res: '__proto__', owner: 77 }, { type: 'chest', x: 5, y: 5 }, { type: 'monster', x: 9, y: 9, army: [{ cid: 'toString', n: 5 }] }, { type: 'hero', x: 9, y: 9 }, { type: 'chest', x: 1.5, y: 2 }];
        const n = MAPS.normalize(bad);
        expect(n.objects.map(o => o.type)).toEqual(['mine', 'monster']);
        expect(n.objects[0]).toMatchObject({ res: 'wood', owner: null });
        expect(n).toMatchObject({ name: 'My map', goal: null, days: 0, seats: ['both', 'both', 'both', 'both'] });
        expect(n.terrain[0]).toBe(0);
    });
    test('a random map can be turned into one to edit, and computers finish it', async () => {
        for (const seed of [1, 2, 3]) {
            const R = game({ seed, opponents: 1 + (seed % 3) }), m = MAPS.fromGame(R);
            expect(MAPS.normalize(MAPS.pack(m)).objects.length).toBe(Object.keys(R.objects).length);
            expect(MAPS.problems(m)).toEqual({ errors: [], warnings: [] });
        }
        const G = play(MAPS.fromGame(game({ seed: 1 })), { allAi: true });
        for (let i = 0; i < 500 && !G.over; i++) { await C.aiTurn(G, G.turn); C.endTurn(G); }
        expect(G.over).toBe('done');
    }, 30000);
    test('random things become things of their level, different from game to game', () => {
        const at = i => [2 + (i % 11) * 3, 3 + 3 * Math.floor(i / 11)], far = (list, y) => list.map((o, i) => { const [x, b] = at(i); return thing(o.type, x, b + y, o); });
        const lv = [1, 2, 3, 4, 5], m = duel(...far([...lv.map(level => ({ type: 'monster', level, power: 30 })), ...lv.map(level => ({ type: 'dwelling', cid: 'any', level }))], 0),
            ...far([...lv.map(tier => ({ type: 'artifact', tier })), ...lv.map(level => ({ type: 'resource', res: 'any', level }))], 20), ...far([1, 2, 3].map(level => ({ type: 'place', level })), 25), ...far(lv.map(level => ({ type: 'treasure', level })), 28));
        expect(MAPS.fromText(JSON.stringify(MAPS.pack(MAPS.normalize(m)))).objects).toEqual(m.objects);
        const rolls = new Set();
        for (let seed = 1; seed <= 20; seed++) {
            const G = play(m, { seed }), get = (x, y) => Object.values(G.objects).find(o => o.x === x && o.y === y);
            expect(Object.keys(G.objects).length).toBe(m.objects.length);
            for (const o of m.objects) {
                const q = get(o.x, o.y);
                if (o.type === 'monster') { expect(D.levelOf(q.army[0].cid)).toBe(o.level); expect(D.CREATURES[q.army[0].cid].needs).toBeUndefined(); }
                if (o.type === 'dwelling') expect(D.levelOf(q.cid)).toBe(o.level);
                if (o.type === 'artifact') expect(D.ARTIFACTS[q.art].tier).toBe(o.tier);
                if (o.type === 'place') expect(MAPS.PLACES[o.level].some(p => p.type === q.type && p.stat === q.stat)).toBe(true);
                if (o.type === 'resource') expect(Math.abs(q.n * D.WORTH[q.res] - MAPS.LOOT[o.level])).toBeLessThanOrEqual(MAPS.LOOT[o.level] * 0.15 + Math.max(50, D.WORTH[q.res]));
                if (o.type === 'treasure') expect(['chest', 'campfire']).toContain(q.type);
            }
            rolls.add(JSON.stringify(Object.values(G.objects)));
            expect(G.obst[C.idx(G, 5, 18)]).toBe(C.OB.STRUCTURE); // the walls of a town
        }
        expect(rolls.size).toBe(20);
    });
    test('the map of random things gives every player the same kinds of mines, and land that suits them', () => {
        const map = MAPS.normalize(PRESETS.corners), was = JSON.stringify(map);
        expect(MAPS.problems(map)).toEqual({ errors: [], warnings: [] });
        expect(MAPS.active(map)).toEqual([0, 1, 2, 3]);
        for (const o of map.objects) if (o.type !== 'town') expect([o.army, o.art, o.res, o.cid].every(v => [undefined, null, 'any'].includes(v)) && !['chest', 'campfire', 'stat', 'hut'].includes(o.type)).toBe(true);
        for (let seed = 1; seed <= 12; seed++) {
            const G = play(map, { seed, faction: ['classic', 'bugs', 'cyborgs'][seed % 3] }), mines = found(G, 'mine'), towns = Object.values(G.towns);
            for (const p of G.players) {
                const t = C.townsOf(G, p.id)[0], own = mines.filter(o => towns.every(q => Math.hypot(q.x - o.x, q.y - o.y) >= Math.hypot(t.x - o.x, t.y - o.y))).map(o => o.res);
                expect(own).toEqual(expect.arrayContaining(['wood', 'ore', 'gold', D.FACTIONS[p.faction].rare]));
                expect(new Set(own).size).toBe(5);
                expect(G.terrain[C.idx(G, t.x, t.y)]).toBe(D.FACTIONS[p.faction].terrain);
            }
        }
        expect(JSON.stringify(map)).toBe(was);
    });
    test('any map can be made random, except for the players and what wins it', () => {
        const m = duel(thing('artifact', 20, 20, { art: 'gambit' }), thing('artifact', 24, 20, { art: 'crown8' }), thing('monster', 15, 15, { army: [{ cid: 'queen', n: 2 }], mood: 'never' }), thing('resource', 3, 3, { res: 'gems', n: 3 }), thing('sign', 10, 25, { text: 'Hi' }), thing('mine', 12, 9, { res: 'gold', owner: 1 }));
        m.objects[0].race = 'bugs'; m.goal = { type: 'art', art: 'gambit' };
        const [red, , a, b, mon, res, sign, mine] = MAPS.randomize(m).objects;
        expect(red).toMatchObject({ race: 'bugs', owner: 0, land: false });
        expect(a.art).toBe('gambit'); expect(b).toMatchObject({ art: 'any', tier: 3 });
        expect(mon).toMatchObject({ army: null, level: 5, power: 18, mood: 'never' });
        expect(res).toMatchObject({ res: 'any', n: 0, level: 2 }); expect(sign.text).toBe('Hi'); expect(mine).toMatchObject({ res: 'any', level: 3, owner: 1 });
    });
    test('computers finish a game on the map of random things', async () => {
        const G = play(PRESETS.corners, { allAi: true });
        for (let i = 0; i < 800 && !G.over; i++) { await C.aiTurn(G, G.turn); C.endTurn(G); }
        expect(G.over).toBe('done');
    }, 30000);
    test('a player with a hero but no town can begin', async () => {
        const m = MAPS.blank(36); m.objects.push(thing('hero', 6, 18, { owner: 0 }), thing('town', 29, 18, { owner: 1 }));
        const G = play(m, { allAi: true });
        for (let i = 0; i < 30 && !G.over; i++) { await C.aiTurn(G, G.turn); C.endTurn(G); }
        expect(G.over).toBe('done');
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
    test('heroes have five properties, and a level adds 1 to one of them, or 4 Leadership', () => {
        expect(Object.keys(D.STAT_NAMES)).toEqual(['pow', 'know', 'lead', 'log', 'init']);
        const keys = Object.keys(D.STAT_NAMES), seen = new Set();
        for (let seed = 1; seed <= 40; seed++) {
            const G = game({ seed }), h = first(G), was = keys.map(k => h[k]);
            const [up] = C.gainXp(G, h, 1000);
            expect(h.level).toBe(2);
            expect(keys.map((k, i) => h[k] - was[i])).toEqual(keys.map(k => (k !== up.stat ? 0 : k === 'lead' ? 4 : 1)));
            seen.add(up.stat);
        }
        expect(seen.size).toBe(5);
        for (const id of Object.keys(D.ARTIFACTS)) expect(D.artifactText(id)).toMatch(/\d/);
    });
    test('the higher Initiative plays first, and the attacker on a tie', () => {
        const G = game({ seed: 5 }), h = first(G), foe = C.heroesOf(G, 1)[0];
        const guard = Object.values(G.objects).find(o => o.type === 'monster');
        const ctx = C.battleContext(G, h, { monster: guard });
        guard.army = [{ cid: 'pawn', n: 30 }];
        h.init = 3;
        expect(C.initiatives(G, ctx)).toEqual({ att: 3, def: 3 });
        expect(C.playsFirst(G, ctx)).toBe('att');
        guard.army = [{ cid: 'pawn', n: 31 }];
        expect(C.playsFirst(G, ctx)).toBe('def');
        const duelCtx = C.battleContext(G, h, { hero: foe });
        foe.init = 4;
        expect(C.playsFirst(G, duelCtx)).toBe('def');
        h.worn = ['drum'];
        expect(C.playsFirst(G, duelCtx)).toBe('att');
        h.worn = [];
        h.init = 5;
        expect(C.playsFirst(G, duelCtx)).toBe('att');
        // a town without a hero goes by its captain
        const town = Object.values(G.towns)[0];
        expect(C.initiatives(G, { att: h.id, town: town.id }).def).toBe(D.LEADERS[D.FACTIONS[town.faction].captain].props.init);
        // heroes saved before Initiative existed
        delete h.init;
        C.renewSpells(G);
        expect(h.init).toBe(D.LEADERS[h.leader].props.init);
    });
    test('a defender who plays first gets the first turn, their own opening moves and safe heroes', () => {
        const army = [{ cid: 'pawn', n: 8 }, { cid: 'rook', n: 2 }];
        for (const human of [false, true]) {
            const B = R.create({ name: 'A', hero: lord({ skills: {} }), led: true, army, human: !human }, { name: 'D', hero: lord({ worn: ['hourglass'] }), led: true, army, human }, { first: 'def' });
            R.start(B);
            const def = B.attColor === 'white' ? 'black' : 'white';
            expect(B.state.turn).toBe(def);
            expect(B.quiet).toBe(1);
            expect(Object.keys(B.wards).length).toBe(2);
        }
    });
    test('artifacts are worth 1, 3, 7, 12 or 18 steps of a property by tier, and every kind has all five', () => {
        const step = { ...D.STAT_STEP, sight: 1, gold: 200 }, other = ['bandage', 'hourglass', 'magiccrown', 'sorcery', 'haunted', 'arachnid'];
        for (const [id, a] of Object.entries(D.ARTIFACTS)) {
            if (other.includes(id)) continue;
            const { name, slot, tier, ...gives } = a;
            expect([name, Object.keys(gives).reduce((n, k) => n + gives[k] / step[k], 0)]).toEqual([name, [0, 1, 3, 7, 12, 18][tier]]);
        }
        const pure = Object.values(D.ARTIFACTS).map(a => [a.tier, Object.keys(a).filter(k => step[k])]).filter(a => a[1].length === 1).map(a => a[1][0] + a[0]);
        for (const k of Object.keys(step)) for (let tier = 1; tier <= 5; tier++) expect(pure).toContain(k + tier);
        expect(D.ARTIFACTS.hourglass.tier).toBe(5);
    });
    test('Scouting doubles, and a removed skill becomes another at the same rank', () => {
        const G = game(), h = first(G);
        h.worn = [];
        expect([0, 1, 2, 3].map(r => { h.skills = r ? { scouting: r } : {}; return C.sightOf(h); })).toEqual([5, 8, 11, 14]);
        h.skills = { tactics: 3, diplomacy: 2, medic: 1 };
        C.renewSpells(G);
        expect(h.skills).toEqual({ learning: 3, diplomacy: 2, medic: 1 });
        h.skills = { learning: 1, tactics: 2 };
        C.renewSpells(G);
        expect(h.skills.learning).toBe(1);
        expect(Object.keys(h.skills).length).toBe(2);
        expect(Object.values(h.skills)).toContain(2);
        // every skill is some hero's first one, and nobody starts with anything else
        expect(new Set(Object.values(D.FACTIONS).flatMap(f => f.heroes.map(q => q.skill)))).toEqual(new Set(Object.keys(D.SKILLS)));
    });
    test('Wisdom opens level 2 and 3 spells, then makes all of them 20% cheaper', () => {
        const at = rank => lord({ skills: rank ? { wisdom: rank } : {} });
        expect([0, 1, 2, 3].map(r => ['bolt', 'fireball', 'death', 'portal'].map(s => !C.wisdomFor(at(r), s)))).toEqual([
            [true, false, false, false], [true, true, false, false], [true, true, true, true], [true, true, true, true],
        ]);
        expect(C.wisdomFor(at(0), 'fireball')).toBe('Needs Basic Wisdom');
        expect(C.wisdomFor(at(1), 'death')).toBe('Needs Advanced Wisdom');
        expect(['bolt', 'blink', 'death', 'portal', 'sight'].map(s => [C.spellCost(at(2), s), C.spellCost(at(3), s)])).toEqual([[10, 8], [5, 4], [50, 40], [14, 11], [4, 3]]);
        // learning is open to all, casting is not
        const G = game(), h = first(G);
        h.skills = {}; h.spells = ['fleet']; h.mana = 30;
        expect(C.castMapSpell(G, h, 'fleet')).toEqual({ ok: false, text: 'Needs Basic Wisdom.' });
        expect(h.mana).toBe(30);
        h.skills = { wisdom: 1 };
        expect(C.castMapSpell(G, h, 'fleet').ok).toBe(true);
        const B = R.start(R.create({ name: 'A', hero: lord({ skills: {} }), led: true, human: true, army: [{ cid: 'pawn', n: 4 }] }, { name: 'D', army: [{ cid: 'pawn', n: 4 }] }));
        expect(R.canCast(B, B.attColor, 'fireball')).toBe('Needs Basic Wisdom');
        expect(R.canCast(B, B.attColor, 'bolt')).toBeFalsy();
    });
    test('Mysticism brings back 10, 20 or 40 more mana a day, up to the maximum', () => {
        const next = (rank, mana) => {
            const G = game(), h = first(G);
            h.skills = rank ? { mysticism: rank } : {}; h.worn = []; h.know = 10; h.mana = mana; h.x = 1; h.y = 1;
            for (let i = 0; i < G.players.length; i++) C.endTurn(G);
            return h.mana;
        };
        expect([0, 1, 2, 3].map(r => next(r, 0))).toEqual([6, 16, 26, 46]);
        expect(next(3, 90)).toBe(100);
    });
    test('Marching adds 10% movement a rank, counted on the total', () => {
        const h = lord({ log: 4, worn: ['striders'], army: [] }); // 1300 + 75 * 7
        expect([0, 1, 2, 3].map(r => C.moveMax({ ...h, skills: r ? { marching: r } : {} }))).toEqual([1825, 2008, 2190, 2373]);
    });
    test('First Aid saves random fallen pieces, the Endless Bandage the best one', () => {
        const saved = (skills, worn, seed) => {
            const G = game({ seed }), h = first(G), m = Object.values(G.objects).find(o => o.type === 'monster');
            h.skills = skills; h.worn = worn; h.army = [{ cid: 'pawn', n: 10 }, { cid: 'queen', n: 1 }, { cid: 'rook', n: 2 }];
            const r = C.finishBattle(G, C.battleContext(G, h, { monster: m }), { winner: 'att', attLost: { pawn: 6, queen: 1, rook: 1 }, defLost: {} });
            const left = C.armyCount(h.army);
            const n = Object.values(r.saved).reduce((a, b) => a + b, 0);
            expect(left).toBe(13 - 8 + n);
            return [r.saved, n];
        };
        const seeds = Array.from({ length: 30 }, (_, i) => i + 1);
        const aid = seeds.map(s => saved({ medic: 1 }, [], s));
        expect(aid.every(a => a[1] === 1)).toBe(true);
        expect(new Set(aid.map(a => Object.keys(a[0])[0])).size).toBeGreaterThan(1);
        for (const s of seeds) {
            expect(saved({}, ['bandage'], s)[0]).toEqual({ queen: 1 });
            const both = saved({ medic: 2 }, ['bandage'], s);
            expect(both[0].queen).toBe(1);
            expect(both[1]).toBe(3);
        }
    });
    test('Tradesman brings resources every day, and heroes add up', () => {
        const G = game(), h = first(G), other = C.heroesOf(G, 1)[0];
        h.skills = {};
        const base = C.income(G, 0), more = () => { const now = C.income(G, 0); return D.RESOURCES.map(r => now[r] - base[r]); };
        const got = [1, 2, 3].map(r => { h.skills = { tradesman: r }; return more(); });
        expect(got).toEqual([[2, 2, 0, 0, 0, 0, 0], [5, 5, 0, 0, 0, 0, 0], [5, 5, 1, 1, 1, 1, 0]]);
        G.players[0].heroes.push(other.id); other.owner = 0; other.name = 'Ruy'; other.skills = { tradesman: 1 }; other.worn = [];
        expect(more()).toEqual([7, 7, 1, 1, 1, 1, 0]);
    });
    test('Diplomacy wins over neutral creatures, but never Bugs', () => {
        const G = game({ hero: 'Aldous' }), h = first(G), m = Object.values(G.objects).find(o => o.type === 'monster');
        const mood = (rank, army) => { h.skills = rank ? { diplomacy: rank } : {}; m.army = army; m.temper = 0.6; return C.neutralMood(G, C.battleContext(G, h, { monster: m })); };
        h.army = [{ cid: 'queen', n: 1 }, { cid: 'rook', n: 1 }];
        const pawns = [{ cid: 'pawn', n: 5 }];
        expect([0, 1, 2, 3].map(r => mood(r, pawns))).toEqual(['fight', 'fight', 'fight', 'join']);
        expect(mood(3, [{ cid: 'ant', n: 7 }])).toBe('fight');
        expect(mood(3, [{ cid: 'pawn', n: 4 }, { cid: 'queenbug', n: 1 }])).toBe('fight');
    });
    test('Magic Resistance makes enemy spells dearer in battle, on top of Wisdom', () => {
        const foe = rank => lord({ skills: rank ? { resistance: rank } : {} });
        const cost = (wisdom, id) => [0, 1, 2, 3].map(r => C.spellCost(lord({ skills: { wisdom } }), id, foe(r)));
        expect(cost(2, 'bolt')).toEqual([10, 12, 15, 20]);
        expect(cost(3, 'bolt')).toEqual([8, 10, 12, 16]);
        expect(cost(3, 'blink')).toEqual([4, 5, 6, 8]);
        const army = [{ cid: 'pawn', n: 6 }];
        const start = mana => R.start(R.create({ name: 'A', hero: lord({ mana }), led: true, human: true, army }, { name: 'D', hero: foe(3), led: true, army }));
        const poor = start(19);
        expect(R.canCast(poor, poor.attColor, 'bolt')).toBe('Not enough mana');
        const B = start(25), me = B.attColor, pawn = R.targets(B, me, 'bolt')[0];
        expect(R.canCast(B, me, 'bolt')).toBeFalsy();
        R.cast(B, me, 'bolt', pawn);
        expect(B.sides[me].hero.mana).toBe(5);
    });
    test('every race has six heroes, with an army of their own they can lead', () => {
        for (const f of Object.keys(D.FACTIONS)) {
            expect(D.FACTIONS[f].heroes.length).toBe(6);
            for (const q of D.FACTIONS[f].heroes) {
                const army = Object.entries(q.army).map(([cid, n]) => ({ cid, n })), hero = { ...D.LEADERS[q.leader].props, leader: q.leader, skills: {}, worn: [], army };
                expect(C.leadRoom(hero)).toBeGreaterThan(0);
                for (const a of army) { expect(D.FACTIONS[f].tiers).toContain(a.cid); expect(C.canUse(a.cid, q.leader)).toBeTruthy(); }
                expect(Math.abs(C.armyPoints(army, q) - ({ Corvin: 13.2, Caissa: 14.25, Gideon: 14.5, Maud: 14.4, Bram: 8.1, Isolde: 8.7, Ferrow: 8.6, Zzik: 8.1, 'Tamsin Threelegs': 8.1, 'Dr. Vesper': 9, Eirik: 9, 'Yrsa and Dr. Crake': 9.75, Vex: 9 }[q.name] || 10.8))).toBeLessThan(1); // some are stronger on purpose, or lead their creatures for less
            }
        }
        // the first hero gets two more of the third creature on top
        for (let seed = 1; seed <= 12; seed++) {
            const h = first(game({ faction: 'bugs', seed })), has = {};
            for (const a of C.stacks(h.army)) { expect(has[a.cid]).toBeUndefined(); has[a.cid] = a.n; }
            const own = D.FACTIONS.bugs.heroes.find(q => q.name === h.name).army;
            expect(has).toEqual({ ...own, spider: (own.spider || 0) + 2 });
            expect(C.leadRoom(h)).toBeGreaterThan(0);
        }
    });
    test('a saved game with a removed hero goes on, and does not offer that hero again', () => {
        const G = game(), h = first(G);
        h.name = 'Capablanco';
        G.pool = [{ name: 'Capablanco', faction: 'classic' }, { name: 'Morel', faction: 'bugs' }];
        C.renewSpells(G);
        for (let i = 0; i < 40; i++) C.endTurn(G);
        const names = [...Object.values(G.heroes_off)].map(q => q.name);
        expect(names).not.toContain('Capablanco');
        expect(names).not.toContain('Morel');
    });
    test('creatures only join for their price in gold, and only as many as fit', () => {
        const G = game(), h = first(G), m = Object.values(G.objects).find(o => o.type === 'monster'), ctx = C.battleContext(G, h, { monster: m });
        const price = D.CREATURES.knight.cost.gold;
        h.name = 'Nobody'; h.skills = { diplomacy: 3 }; h.worn = []; h.lead = 20; h.army = [{ cid: 'rook', n: 3 }]; // room for 5 points
        m.army = [{ cid: 'knight', n: 3 }]; m.temper = 0;
        expect(C.joinOffer(G, ctx)).toEqual({ army: [{ cid: 'knight', n: 2 }], gold: 2 * price, all: false });
        const p = G.players[0], rare = p.res.crystal;
        p.res.gold = 2 * price - 1;
        expect(C.joinArmy(G, ctx)).toBe(false);
        expect([p.res.gold, h.army.length, !!G.objects[m.id]]).toEqual([2 * price - 1, 1, true]);
        p.res.gold = 2 * price;
        expect(C.joinArmy(G, ctx)).toBe(true);
        expect([p.res.gold, p.res.crystal]).toEqual([0, rare]);
        expect(h.army).toEqual([{ cid: 'rook', n: 3 }, { cid: 'knight', n: 2 }]);
        expect(G.objects[m.id]).toBeUndefined();
    });
    test('the starting hero can be picked, and starts with what the menu shows', () => {
        for (const faction of Object.keys(D.FACTIONS)) for (const { name } of D.FACTIONS[faction].heroes) {
            const G = C.newGame({ seed: 4, faction, hero: name, opponents: 3 }), h = first(G), shown = C.startingHero(faction, name);
            expect(h.name).toBe(name);
            for (const k of [...Object.keys(D.STAT_NAMES), 'leader', 'skills', 'army', 'mana']) expect([name, k, h[k]]).toEqual([name, k, shown[k]]);
            expect(h.spells.some(s => s !== C.abilityOf(h).spell)).toBe(shown.spell);
            const names = [...Object.values(G.heroes), ...Object.values(G.heroes_off), ...G.pool].map(q => q.name);
            expect(new Set(names).size).toBe(names.length); // nobody exists twice
        }
        // random, or a name of another race, gives any hero of the race
        const seen = new Set();
        for (let seed = 1; seed <= 40; seed++) seen.add(first(C.newGame({ seed, faction: 'bugs', hero: seed % 2 ? 'random' : 'Aldous' })).name);
        expect([...seen].sort()).toEqual(D.FACTIONS.bugs.heroes.map(q => q.name).sort());
    });
    test('Very hard is Hard, but the player starts with nothing', () => {
        const at = difficulty => C.newGame({ seed: 3, faction: 'classic', opponents: 2, difficulty });
        const hard = at('hard'), very = at('veryhard');
        expect(Object.values(very.players[0].res)).toEqual([0, 0, 0, 0, 0, 0, 0]);
        expect(very.players.slice(1).map(p => p.res)).toEqual(hard.players.slice(1).map(p => p.res));
        expect(very.objects).toEqual(hard.objects); // the same map and guards
        const { human, name, ...rest } = D.DIFFICULTY.veryhard, { human: h2, name: n2, ...rest2 } = D.DIFFICULTY.hard;
        expect(rest).toEqual(rest2);
        expect(C.income(very, 1)).toEqual(C.income(hard, 1));
        // every table that goes by difficulty knows it
        for (const file of ['core.js', 'battleUi.js']) {
            const src = require('fs').readFileSync(require('path').join(__dirname, '../src/heroes', file), 'utf8');
            for (const table of src.match(/\{ easy: .*\}/g)) expect(table).toContain('veryhard:');
        }
    });
    test.each([
        ['medieval', 'Bram', { pow: 0, know: 1, lead: 36, log: 0, init: 0 }],
        ['medieval', 'Ferrow', { pow: 0, know: 1, lead: 20, log: 4, init: 0 }],
        ['medieval', 'Nettle', { pow: 2, know: 3, lead: 20, log: 0, init: 0 }],
        ['classic', 'Gideon', { pow: 1, know: 1, lead: 28, log: 3, init: 3 }],
        ['bugs', 'Humm', { pow: 2, know: 2, lead: 48, log: 2, init: 2 }],
        ['bugs', 'Pip', { pow: 1, know: 1, lead: 32, log: 9, init: 1 }],
        ['promoters', 'Eirik', { pow: 1, know: 1, lead: 40, log: 2, init: 1 }],
        ['cyborgs', 'Dr. Ohm', { pow: 4, know: 3, lead: 24, log: 1, init: 1 }],
        ['bugs', 'Kessith', { pow: 5, know: 5, lead: 32, log: 1, init: 1 }],
        ['classic', 'Ruy', { pow: 1, know: 1, lead: 24, log: 6, init: 1 }],
        ['classic', 'Petra', { pow: 5, know: 3, lead: 20, log: 1, init: 1 }],
    ])('%s: %s has its own starting properties', (faction, hero, props) => {
        const G = C.newGame({ seed: 3, faction, opponents: 1, hero });
        expect(C.heroesOf(G, 0)[0]).toMatchObject({ name: hero, ...props });
        expect(C.startingHero(faction, hero)).toMatchObject(props);
    });
    test('the starting points of a hero depend only on the hero piece, and lead the starting army', () => {
        const totals = { shrooms: 20, king: 15, northking: 15, doctor: 15, twokings: 10, crystal: 15, empowered: 12, hats: 10, twocrystals: 9 };
        for (const f of Object.keys(D.FACTIONS)) for (const q of D.FACTIONS[f].heroes) {
            const h = C.startingHero(f, q.name);
            expect([q.name, Object.keys(D.STAT_STEP).reduce((n, k) => n + h[k] / D.STAT_STEP[k], 0)]).toEqual([q.name, totals[q.leader]]);
            expect(C.leadRoom(h)).toBeGreaterThanOrEqual(0);
        }
    });
    describe('special abilities', () => {
        const start = (hero, o) => { const G = C.newGame({ seed: 3, faction: 'classic', opponents: 1, hero, ...o }); return [G, C.heroesOf(G, 0)[0]]; };
        test('every hero has one', () => {
            for (const q of Object.values(D.FACTIONS).flatMap(f => f.heroes)) expect(C.abilityOf(q).text).toBeTruthy();
            expect(C.abilityOf(null)).toEqual({});
        });
        test.each([['Aldous', 'classic'], ['Humm', 'bugs'], ['Sigrid and Dr. Pall', 'promoters'], ['Rivet', 'cyborgs']])('%s earns 750 gold a day', (hero, faction) => {
            const [G, h] = start(hero, { faction }), now = C.income(G, 0).gold;
            h.name = 'Nobody';
            expect(now - C.income(G, 0).gold).toBe(750);
        });
        test('Brunt and Bolt bring 2 mercury a day', () => {
            const [G, h] = start('Brunt and Bolt', { faction: 'cyborgs' }), now = C.income(G, 0);
            h.name = 'Nobody';
            expect(now).toEqual({ ...C.income(G, 0), mercury: C.income(G, 0).mercury + 2 });
        });
        test.each([['Ada Coil', { clairvoyance: 10, astrology: 15 }], ['Dr. Ohm', { fireball: 10 }]])('%s knows spells for half the mana and needs no Wisdom', (hero, costs) => {
            const [G, h] = start(hero, { faction: 'cyborgs' });
            h.skills = {};
            for (const id of Object.keys(D.SPELLS)) expect(C.spellCost(h, id)).toBe(costs[id] || D.SPELLS[id].mana);
            for (const id of Object.keys(costs)) { expect(h.spells).toContain(id); expect(C.wisdomFor(h, id)).toBe(''); }
            expect(C.spellCost(h, 'fireball', lord({ skills: { resistance: 2 } }))).toBe(hero === 'Dr. Ohm' ? 15 : 30);
            expect(new Set(h.spells).size).toBe(Object.keys(costs).length + 1); // and a random one
            h.spells = [];
            C.renewSpells(G);
            expect(h.spells).toEqual(Object.keys(costs));
        });
        test('Ruy is 15% faster, on top of Marching', () => {
            const [, h] = start('Ruy');
            expect(C.moveMax(h)).toBe(Math.round(1750 * 1.25));
        });
        test('Petra knows Magic Sword, casts it without Wisdom and kills 1 point more', () => {
            const [G, h] = start('Petra');
            expect(h.spells).toContain('sword');
            h.skills = {};
            expect(C.wisdomFor(h, 'sword')).toBe('');
            expect(C.wisdomFor(h, 'fireball')).toBe('Needs Basic Wisdom');
            const army = [{ cid: 'pawn', n: 4 }, { cid: 'knight', n: 1 }, { cid: 'rook', n: 1 }];
            const hits = name => {
                const B = R.start(R.create({ name: 'A', hero: { ...h, name }, led: true, human: true, army }, { name: 'D', hero: lord(), led: true, army }));
                return R.targets(B, B.attColor, 'sword').map(t => B.state.pieces.find(p => p.x === t.x && p.y === t.y).cid).sort();
            };
            expect(hits('Petra')).toEqual(['knight', 'pawn', 'pawn', 'pawn', 'pawn']); // up to 3
            expect(hits('Nobody')).toEqual(['pawn', 'pawn', 'pawn', 'pawn']); // up to 2
            expect(C.spellText(h, 'sword')).toContain('up to 3.');
            // a game saved before she had it
            h.spells = [];
            C.renewSpells(G);
            expect(h.spells).toEqual(['sword']);
        });
        const fight = (hero, army) => R.start(R.create({ name: 'A', hero, led: true, human: true, army }, { name: 'D', hero: lord(), led: true, army }));
        test('Nettle knows Polymorph, and it lasts a turn longer', () => {
            for (let seed = 1; seed <= 8; seed++) {
                const [, h] = start('Nettle', { faction: 'medieval', seed });
                expect(h.spells.length).toBe(2);
                expect(new Set(h.spells).size).toBe(2);
                expect(h.spells).toContain('polymorph');
            }
            const until = (name, pow) => {
                const B = fight(lord({ name, pow }), [{ cid: 'rook', n: 2 }, { cid: 'pawn', n: 4 }]), me = B.attColor;
                const t = R.targets(B, me, 'polymorph')[0], ply = B.ply;
                R.cast(B, me, 'polymorph', t);
                return Object.values(B.morphs)[0].until - ply;
            };
            for (const pow of [2, 5]) expect(until('Nettle', pow) - until('Nobody', pow)).toBe(2); // plies
            expect(C.spellText(lord({ name: 'Nettle', pow: 2 }), 'polymorph')).toContain('2 enemy turns');
        });
        test('Oswin knows Magic Storm, needs no Wisdom for it, and Power counts double', () => {
            const [, h] = start('Oswin', { faction: 'medieval' });
            expect(h.spells).toEqual(['storm']);
            expect(C.wisdomFor(h, 'storm')).toBe('');
            const worth = (name, pow) => {
                const B = fight(lord({ name, pow }), [{ cid: 'pawn', n: 4 }, { cid: 'clown', n: 4 }]), all = R.targets(B, B.attColor, 'storm');
                return B.state.pieces.some(p => p.color !== B.attColor && p.cid === 'clown' && all.some(t => t.x === p.x && t.y === p.y) && (() => {
                    const n = B.sides[p.color].fallen.length; R.cast(B, B.attColor, 'storm', { x: p.x, y: p.y });
                    return B.sides[p.color].fallen.slice(n).includes('clown');
                })());
            };
            expect([worth('Oswin', 4), worth('Oswin', 5), worth('Nobody', 5)]).toEqual([false, true, false]); // Jokers are worth 2
            expect(C.spellText(lord({ name: 'Oswin', pow: 3 }), 'storm')).toContain('1.6');
        });
        test('Corvin pays 3 mana less, after every other change, but at least 1', () => {
            const cost = (id, o, foe) => C.spellCost(lord({ name: 'Corvin', skills: {}, ...o }), id, foe);
            expect(['bolt', 'blink', 'sight', 'fireball'].map(id => cost(id))).toEqual([7, 2, 1, 17]);
            expect(cost('sight', { skills: { wisdom: 3 } })).toBe(1);
            expect(cost('bolt', {}, lord({ skills: { resistance: 3 } }))).toBe(17);
        });
        test('Orb keeps the enemy hero from casting level 1 spells, but not the other way round', () => {
            const army = [{ cid: 'pawn', n: 6 }];
            const duel = (a, d) => R.start(R.create({ name: 'A', hero: lord({ name: a }), led: true, human: true, army }, { name: 'D', hero: lord({ name: d }), led: true, army }));
            const B = duel('Nobody', 'Orb'), free = duel('Orb', 'Nobody');
            for (const id of ['bolt', 'blink', 'stone']) {
                expect(R.canCast(B, B.attColor, id)).toBe('Orb blocks level 1 spells');
                expect(R.canCast(free, free.attColor, id)).toBe(null);
            }
            expect(R.canCast(B, B.attColor, 'fireball')).toBe(null);
        });
        test('Kessith knows Myrmecology, and Power counts 25% more for it', () => {
            for (let seed = 1; seed <= 8; seed++) {
                const [, h] = start('Kessith', { faction: 'bugs', seed });
                expect(h.spells).toContain('ants');
                expect(new Set(h.spells).size).toBe(2);
            }
            const ants = (name, pow, id) => {
                const B = fight(lord({ name, pow, mana: 99, skills: { wisdom: 2 } }), [{ cid: 'pawn', n: 4 }]), before = B.state.pieces.length;
                R.cast(B, B.attColor, id);
                return B.state.pieces.length - before;
            };
            const powers = [0, 2, 3, 5, 6, 8, 9, 12];
            expect(powers.map(p => ants('Nobody', p, 'ants'))).toEqual([1, 1, 2, 2, 3, 3, 4, 5]);
            expect(powers.map(p => ants('Kessith', p, 'ants'))).toEqual([1, 1, 2, 3, 3, 4, 4, 6]);
            expect(ants('Kessith', 8, 'swarm')).toBe(3); // only the level 1 spell
            expect(C.spellText(lord({ name: 'Kessith', pow: 8 }), 'ants')).toContain('4 Ants');
        });
        test('Pip knows Myrmecology 2 and needs no Wisdom for it', () => {
            const [, h] = start('Pip', { faction: 'bugs' });
            expect(h.spells).toEqual(['brood']);
            expect(C.wisdomFor(h, 'brood')).toBe('');
            const B = fight({ ...h, mana: 15 }, [{ cid: 'pawn', n: 4 }]), before = B.state.pieces.length;
            expect(R.canCast(B, B.attColor, 'brood')).toBe(null);
            R.cast(B, B.attColor, 'brood', R.targets(B, B.attColor, 'brood')[0]);
            expect(B.state.pieces.length).toBe(before + 1);
        });
        test('Myrmecology 2 brings 1 more Queen Bug per 4 Power, or per 3 for Pip', () => {
            const queens = (name, pow) => {
                const B = fight(lord({ name, pow, mana: 99 }), [{ cid: 'pawn', n: 4 }]), t = R.targets(B, B.attColor, 'brood')[20];
                const { hits } = R.cast(B, B.attColor, 'brood', t), all = B.state.pieces.filter(p => /QueenBug/.test(p.icon) && p.color === B.attColor);
                expect(all.some(p => p.x === t.x && p.y === t.y)).toBe(true);
                expect(new Set(all.map(p => p.x + ',' + p.y)).size).toBe(all.length);
                expect(hits.length).toBe(all.length);
                expect(C.spellText(lord({ name, pow }), 'brood')).toContain(all.length === 1 ? 'a Queen Bug' : `${all.length} Queen Bugs`);
                return all.length;
            };
            const powers = [1, 3, 4, 6, 8, 12];
            expect(powers.map(p => queens('Nobody', p))).toEqual([1, 1, 2, 2, 3, 4]);
            expect(powers.map(p => queens('Pip', p))).toEqual([1, 2, 2, 3, 3, 5]);
        });
        test('some heroes lead one creature for less, and nobody else does', () => {
            for (const [name, cid, pts, n] of [['Caissa', 'bishop', 2.25, 5], ['Gideon', 'rook', 3.75, 2], ['Maud', 'knight', 1.875, 5], ['Bram', 'ghost', 0.45, 18], ['Isolde', 'horse', 4.5, 1], ['Ferrow', 'ricar', 1.875, 3], ['Zzik', 'ant', 0.45, 18], ['Tamsin Threelegs', 'spider', 3.75, 2],
                ['Dr. Vesper', 'gargoyle', 3, 2], ['Eirik', 'fencer', 3, 2], ['Yrsa and Dr. Crake', 'shield', 1.875, 2], ['Vex', 'executor', 1.875, 3]]) {
                const { army: own, leader } = Object.values(D.FACTIONS).flatMap(f => f.heroes).find(q => q.name === name);
                expect(own[cid]).toBe(n);
                expect(C.ptsFor(cid, { name })).toBe(pts);
                expect(C.abilityOf({ name }).text).toContain(`25% less Leadership, ${pts} instead of ${D.CREATURES[cid].pts}`);
                const h = lord({ name, leader, lead: 20, army: [] });
                expect(C.roomFor(h, cid)).toBe(Math.floor(20 / pts));
                h.army = [{ cid, n: 4 }];
                expect(C.leadRoom(h)).toBeCloseTo(20 - 4 * pts);
                h.name = 'Nobody';
                expect(C.leadRoom(h)).toBeCloseTo(20 - 4 * D.CREATURES[cid].pts);
                // the computer fills an army by the same rule
                const g = lord({ name, leader, lead: 20, army: [] });
                C.fillArmy(g, [{ cid, n: 60 }]);
                expect(C.armyCount(g.army)).toBe(Math.floor(20 / pts));
            }
        });
    });
    test('Hakon gains 1 Knowledge at every level, and Flux and Gauss 1 Initiative, on top of the usual step', () => {
        const gain = name => {
            const G = game(), h = first(G), sum = () => Object.keys(D.STAT_STEP).reduce((n, k) => n + h[k] / D.STAT_STEP[k], 0);
            h.name = name; h.skills = {};
            const before = sum(), know = h.know, init = h.init, ups = C.gainXp(G, h, C.xpForLevel(4) - h.xp);
            expect(h.level).toBe(4);
            return { steps: sum() - before, know: h.know - know, init: h.init - init, also: ups.map(u => u.also) };
        };
        const hakon = gain('Hakon');
        expect(hakon).toMatchObject({ steps: 6, also: ['know', 'know', 'know'] });
        expect(hakon.know).toBeGreaterThanOrEqual(3);
        const flux = gain('Flux and Gauss');
        expect(flux).toMatchObject({ steps: 6, also: ['init', 'init', 'init'] });
        expect(flux.init).toBeGreaterThanOrEqual(3);
        expect(gain('Nobody')).toMatchObject({ steps: 3, also: [undefined, undefined, undefined] });
    });
    test('Dr. Marrow pays 5 mana less for level 2 spells only', () => {
        for (const [id, s] of Object.entries(D.SPELLS)) expect(C.spellCost({ name: 'Dr. Marrow', skills: {} }, id)).toBe(Math.max(1, s.mana - (s.level === 2 ? 5 : 0)));
    });
    test('Learning adds 20% experience a rank', () => {
        const got = [0, 1, 2, 3].map(r => { const G = game(), h = first(G); h.xp = 0; h.skills = r ? { learning: r } : {}; C.gainXp(G, h, 100); return h.xp; });
        expect(got).toEqual([100, 120, 140, 160]);
    });
    test('Expert Learning teaches every level 1 spell, in saved games too', () => {
        const G = game(), h = first(G), all = Object.keys(D.SPELLS).filter(s => D.SPELLS[s].level === 1).sort();
        const ones = () => h.spells.filter(s => D.SPELLS[s].level === 1).sort();
        h.name = 'Nobody'; h.skills = {}; h.spells = ['bolt', 'fireball'];
        C.learnSkill(h, 'learning'); C.learnSkill(h, 'learning');
        expect(h.spells).toEqual(['bolt', 'fireball']);
        C.learnSkill(h, 'learning');
        expect(ones()).toEqual(all);
        expect(all).toContain('sight');
        expect(h.spells).toContain('fireball');
        expect(new Set(h.spells).size).toBe(h.spells.length);
        h.spells = [];
        C.renewSpells(G);
        expect(ones()).toEqual(all);
    });
    test('the Sorceress Book opens every spell while worn, but not without Wisdom', () => {
        const G = game(), h = first(G);
        h.name = 'Nobody'; h.spells = ['bolt']; h.skills = { wisdom: 1 }; h.worn = []; h.mana = 99;
        expect(C.knownSpells(h)).toEqual(['bolt']);
        expect(C.castMapSpell(G, h, 'sight').ok).toBe(false);
        h.worn = ['sorcery'];
        expect(C.knownSpells(h).sort()).toEqual(Object.keys(D.SPELLS).sort());
        expect(h.spells).toEqual(['bolt']);
        expect(C.castMapSpell(G, h, 'sight').ok).toBe(true);
        expect(C.castMapSpell(G, h, 'fleet').ok).toBe(true);
        expect(C.castMapSpell(G, h, 'portal').text).toBe('Needs Advanced Wisdom.');
        h.worn = [];
        expect(C.knownSpells(h)).toEqual(['bolt']);
    });
    test('the Mage Orb gives 9 Power and 9 Knowledge', () => {
        const h = first(game()), was = [C.stat(h, 'pow'), C.stat(h, 'know')];
        h.worn = ['mageorb'];
        expect([C.stat(h, 'pow'), C.stat(h, 'know')]).toEqual(was.map(n => n + 9));
        expect(D.ARTIFACTS.mageorb.tier).toBe(5);
    });
    test('the Magic Crown brings a Queen to every battle, anywhere on the board, and she never joins the army', () => {
        const seen = new Set();
        for (let i = 0; i < 40; i++) {
            const h = lord({ worn: ['magiccrown'] }), foe = lord({ worn: i % 2 ? ['magiccrown'] : [] });
            const B = R.create({ name: 'A', hero: h, led: true, human: true, army: [{ cid: 'pawn', n: 6 }] }, { name: 'D', hero: foe, led: true, army: [{ cid: 'pawn', n: 6 }] });
            const count = () => B.state.pieces.length, before = count();
            R.start(B, () => i / 40);
            const queens = B.state.pieces.filter(p => /Queen\.png/.test(p.icon));
            expect(count()).toBe(before + 1 + i % 2);
            expect(queens[0]).toMatchObject({ color: B.attColor, cid: null });
            expect(new Set(B.state.pieces.map(p => p.x + ',' + p.y)).size).toBe(count());
            expect(R.boardValue(B, B.attColor)).toBe(6);
            if (B.state.turn === B.attColor && !B.quiet) expect(R.isResting(B, queens[0])).toBe(false);
            seen.add(queens[0].y > 3);
        }
        expect(seen.size).toBe(2);
        const h = first(game()), power = C.heroPower(h);
        h.worn = ['magiccrown'];
        expect(C.heroPower(h)).toBeGreaterThan(power);
    });
    test.each([['Haunted Amulet', 'haunted', 1, 'Ghost'], ['Amulet of the Arachnid', 'arachnid', 4, 'Spider']])('the %s (%s, tier %i) brings a %s to every battle, on its own side of the board, and it never joins the army', (name, id, tier, piece) => {
        expect(D.ARTIFACTS[id]).toMatchObject({ name, tier });
        const seen = { white: new Set(), black: new Set() };
        for (const human of ['att', 'def']) for (let i = 0; i < 40; i++) {
            const side = (name, role) => ({ name, hero: lord({ worn: [id] }), led: true, human: human === role, army: [{ cid: 'pawn', n: 24 }] });
            const B = R.create(side('A', 'att'), side('D', 'def'), { walls: i % 4 });
            const before = B.state.pieces.length;
            R.start(B, () => i / 40);
            const guests = B.state.pieces.filter(p => p.icon === p.color + piece + '.png');
            expect(guests.map(p => p.color).sort()).toEqual(['black', 'white']);
            expect(B.state.pieces.length).toBe(before + 2);
            expect(new Set(B.state.pieces.map(p => p.x + ',' + p.y)).size).toBe(before + 2);
            for (const p of guests) {
                expect(p.y > 3).toBe(p.color === 'white');
                expect(p.cid).toBe(null);
                expect(B.walls.some(w => w.x === p.x && w.y === p.y)).toBe(false);
                expect(R.isResting(B, p)).toBe(false);
                seen[p.color].add(p.x + ',' + p.y);
            }
        }
        expect(Math.min(seen.white.size, seen.black.size)).toBeGreaterThan(3);
        const h = first(game());
        h.worn = [];
        const power = C.heroPower(h);
        h.worn = [id];
        expect(C.heroPower(h)).toBeGreaterThan(power);
    });
    test('gold artifacts pay every day, and the Chess Clock gives one opening move only', () => {
        const G = game(), h = first(G);
        h.worn = [];
        const base = C.income(G, 0).gold;
        for (const [id, gold] of [['pouch', 200], ['purse', 600], ['goldboard', 1400]]) { h.worn = [id]; expect(C.income(G, 0).gold).toBe(base + gold); }
        expect(D.artifactText('hourglass')).toBe('+1 opening move');
    });
    test('Logistics moves a hero further, and too large an army slows one down', () => {
        const G = game(), h = first(G), move = C.moveMax(h);
        h.log++;
        expect(C.moveMax(h)).toBeGreaterThan(move);
        h.army = [{ cid: 'queen', n: 20 }];
        expect(C.moveMax(h)).toBeLessThan(move);
    });
    test('a piece takes as much Leadership as its value in the normal game', () => {
        const factories = Object.assign({}, ...['classic', 'medieval', 'bugs', 'animals', 'machines', 'cats', 'misc', 'rpg'].map(f => require('../pieces/' + f)));
        // these three cost more than they start at, for what they become during a battle
        const own = { fencer: 4, gargoyle: 4, sleeper: 5 };
        for (const [cid, c] of Object.entries(D.CREATURES)) expect([c.name, c.pts]).toEqual([c.name, own[cid] || factories[c.factory]('white', 4, 6).value]);
        // fractions add up: ten Ghosts are exactly 6 points
        const h = { army: [{ cid: 'ghost', n: 7 }], lead: 6, worn: [] };
        expect(C.armyPoints(h.army)).toBe(4.2);
        expect(C.roomFor(h, 'ghost')).toBe(3);
        h.army[0].n = 10;
        expect(C.leadRoom(h)).toBe(0);
    });
    test('Leadership limits the army: a Queen takes 9 points and a Pawn 1', () => {
        const G = game(), h = first(G), t = C.townsOf(G, 0)[0], p = G.players[0];
        p.res.gold = 1e6; p.res.gems = 100;
        h.name = 'Nobody'; h.army = []; h.worn = []; h.lead = 20; t.stock = [50, 0, 0, 0, 5];
        expect(C.recruit(G, t, 4, 5, h)).toBe(2);
        expect(C.armyPoints(h.army)).toBe(18);
        expect(C.recruit(G, t, 0, 50, h)).toBe(2);
        expect(C.recruit(G, t, 0, 50, h)).toBe(0);
        expect(C.recruit(G, t, 0, 50)).toBe(48); // the garrison takes the rest
        h.army = [{ cid: 'pawn', n: 20 }]; t.garrison = [{ cid: 'rook', n: 3 }];
        C.bestArmy(h, t.garrison);
        expect(C.armyPoints(h.army)).toBe(20);
        expect(h.army.find(a => a.cid === 'rook').n).toBe(3);
        expect(t.garrison.filter(Boolean)).toEqual([{ cid: 'pawn', n: 15 }]);
    });
    test('five races, each building only its own creatures', () => {
        expect(Object.values(D.FACTIONS).map(f => f.name)).toEqual(['Classic', 'Medieval', 'Bugs', 'Promoters', 'Cyborgs']);
        const all = Object.values(D.FACTIONS).flatMap(f => f.tiers);
        expect(new Set(all).size).toBe(all.length);
        for (const faction of Object.keys(D.FACTIONS)) {
            const G = game({ faction }), t = C.townsOf(G, 0)[0], p = G.players[0];
            for (const k in p.res) p.res[k] = 1e6;
            for (let round = 0; round < 3; round++) for (const id of ['fort', 'mage1', ...C.homes(t), 'special']) { t.builtToday = false; C.build(G, t, id); }
            expect(C.homes(t).every(id => C.hasBuilding(t, id))).toBe(true);
            expect(t.stock.every(n => n > 0)).toBe(true);
            expect(D.LEADERS[first(G).leader].icons.length).toBeGreaterThan(0);
        }
    });
    test('Classic builds its homes along two paths', () => {
        const G = game({ faction: 'classic' }), t = C.townsOf(G, 0)[0];
        const req = Object.fromEntries(['dwell1', 'dwell2', 'dwell3', 'dwell4', 'dwell5', 'special'].map(id => [C.buildingInfo(t, id).name, C.buildingInfo(t, id).req.map(r => C.buildingInfo(t, r).name)]));
        expect(req).toEqual({
            'Pawn Cottages': [], Chapel: ['Pawn Cottages'], 'Throne Hall': ['Chapel', 'Palisade', 'Spell Tower 1'],
            'Riding School': [], 'Rook Tower': ['Riding School'], 'Royal Stables': ['Riding School'],
        });
        // the other races still build theirs one after the other
        for (const faction of ['cyborgs']) {
            const ids = C.homes({ faction });
            ids.forEach((id, i) => expect(C.buildingInfo({ faction }, id).req).toEqual(i === 0 ? [] : i === ids.length - 1 ? [ids[i - 1], 'fort', 'mage1'] : [ids[i - 1]]));
        }
    });
    test('Medieval builds its homes along two paths from the Haunted Well', () => {
        const t = { faction: 'medieval', built: [] };
        const req = Object.fromEntries(['dwell1', 'dwell2', 'dwell3', 'dwell4', 'dwell5', 'special'].map(id => [C.buildingInfo(t, id).name, C.buildingInfo(t, id).req.map(r => C.buildingInfo(t, r).name)]));
        expect(req).toEqual({
            'Haunted Well': [], 'Pig Sty': ['Haunted Well'], 'Unicorn Glade': ['Pig Sty', 'Spell Tower 1'],
            'Circus Tent': ['Haunted Well'], 'Crusader Tomb': ['Circus Tent'], 'Moon Pool': ['Spell Tower 1'],
        });
    });
    test('Cyborgs: the Juggernaut Line and the Assembly Line run on gems', () => {
        const t = { faction: 'cyborgs', built: ['dwell4'] };
        const info = id => { const b = C.buildingInfo(t, id); return [b.name, b.cost, b.req.map(r => C.buildingInfo(t, r).name)]; };
        expect(info('dwell4')).toEqual(['Juggernaut Line', { gold: 7000, wood: 10, ore: 10, gems: 8 }, ['Executor Dock', 'Palisade', 'Spell Tower 1']]);
        expect(info('special')).toEqual(['Assembly Line', { gold: 10000, gems: 5 }, ['Juggernaut Line']]);
        expect(D.CREATURES.juggernaut.cost).toEqual({ gold: 2000, gems: 2 });
        expect(C.weeklyGrowth(t, 3)).toBe(1);
        t.built.push('special');
        expect(C.weeklyGrowth(t, 3)).toBe(2);
        expect(C.weeklyGrowth(t, 2)).toBe(D.CREATURES.executor.grow);
    });
    test('Promoters: what their homes need and cost', () => {
        const t = { faction: 'promoters', built: [] };
        const info = id => { const b = C.buildingInfo(t, id); return [b.name, b.cost, b.req.map(r => C.buildingInfo(t, r).name)]; };
        expect([...C.homes(t), 'special'].map(info)).toEqual([
            ['Drill Yard', { gold: 1000, ore: 5 }, []],
            ['Pike Yard', { gold: 1000, wood: 5 }, []],
            ['Shield Hall', { gold: 1500, wood: 5, ore: 5 }, ['Drill Yard', 'Pike Yard']],
            ['Fencing School', { gold: 3000, crystal: 5 }, ['Drill Yard', 'Palisade']],
            ['Gargoyle Perch', { gold: 3000, mercury: 5 }, ['Pike Yard', 'Spell Tower 1']],
            ['Dragon Cave', { gold: 7000, wood: 10, ore: 10 }, ['Gargoyle Perch', 'Palisade', 'Spell Tower 1']],
            ['Relic Shop', { gold: 5000, wood: 2, ore: 2, mercury: 2, sulfur: 2, crystal: 2, gems: 2 }, []],
        ]);
        expect(['swordsman', 'pikeman', 'sleeper'].map(c => D.CREATURES[c].cost)).toEqual([{ gold: 80 }, { gold: 80 }, { gold: 1500 }]);
    });
    test('the Relic Shop sells three different artifacts to a visiting hero and restocks every week', () => {
        const G = game({ faction: 'promoters' }), t = C.townsOf(G, 0)[0], h = first(G), p = G.players[0];
        for (const k in p.res) p.res[k] = 100;
        p.res.gold = 5000 + 2500;
        expect(C.build(G, t, 'special')).toBe(true);
        expect(p.res).toMatchObject({ gold: 2500, wood: 98, gems: 98 });
        const tiers = t.shop.map(a => D.ARTIFACTS[a].tier);
        expect(tiers.slice(0, 2)).toEqual([1, 2]);
        expect(tiers[2]).toBeGreaterThanOrEqual(3);
        const [a] = t.shop;
        h.worn = []; h.pack = []; h.x = t.x; h.y = t.y + 1;
        expect(C.buyArtifact(G, t, h, 0)).toBe(null); // not in town
        h.y = t.y;
        expect(C.buyArtifact(G, t, h, 1)).toBe(null); // too expensive
        expect(C.buyArtifact(G, t, h, 0)).toBe(a);
        expect([h.worn, p.res.gold, t.shop[0]]).toEqual([[a], 0, null]);
        expect(C.buyArtifact(G, t, h, 0)).toBe(null); // sold out
        const day = G.day;
        while (C.dayOfWeek(G) !== 1 || G.day === day) C.endTurn(G);
        expect(t.shop.every(x => D.ARTIFACTS[x])).toBe(true);
    });
    test('Bugs: Goliath Burrow and Spotted Nest both follow Web Hollow, at their own prices', () => {
        const G = game({ faction: 'bugs' }), t = C.townsOf(G, 0)[0];
        const info = id => { const b = C.buildingInfo(t, id); return [b.name, b.cost, b.req.map(r => C.buildingInfo(t, r).name)]; };
        expect(['dwell3', 'dwell4', 'dwell5', 'special'].map(info)).toEqual([
            ['Web Hollow', { gold: 3000, wood: 5, ore: 5 }, ['Egg Chamber']],
            ['Goliath Burrow', { gold: 6000, mercury: 10 }, ['Web Hollow']],
            ['Spotted Nest', { gold: 6000, crystal: 10 }, ['Web Hollow']],
            ['Brood Pit', { gold: 1500, wood: 5, ore: 5 }, ['Egg Chamber']],
        ]);
        expect(C.weeklyGrowth(t, 0)).toBe(12);
        t.built.push('special');
        expect(C.weeklyGrowth(t, 0)).toBe(18);
    });
    test('only a hero with Shrooms can lead Spiders, Goliath Bugs and Ladybugs', () => {
        const G = game({ faction: 'bugs' }), t = C.townsOf(G, 0)[0], h = first(G);
        for (const k in G.players[0].res) G.players[0].res[k] = 1e6;
        t.built.push('dwell2', 'dwell3', 'dwell4', 'dwell5'); t.stock = [2, 2, 2, 2, 2];
        h.army = [{ cid: 'ant', n: 1 }]; h.lead = 100;
        const king = { leader: 'king', lead: 100, worn: [], army: [] };
        for (const cid of ['spider', 'goliath', 'ladybug']) { expect(C.roomFor(king, cid)).toBe(0); expect(C.roomFor(h, cid)).toBeGreaterThan(0); }
        for (const cid of ['ant', 'queenbug']) expect(C.roomFor(king, cid)).toBeGreaterThan(0);
        expect(C.recruit(G, t, 2, 1, h)).toBe(1);
        h.leader = 'king'; h.army = [{ cid: 'ant', n: 1 }];
        expect(C.recruit(G, t, 2, 1, h)).toBe(0);
        // into the garrison they may go, but the hero cannot pick them up there
        expect(C.recruit(G, t, 2, 1)).toBe(1);
        expect(C.recruit(G, t, 0, 1)).toBe(1);
        C.fillArmy(h, t.garrison);
        expect(C.stacks(h.army)).toEqual([{ cid: 'ant', n: 2 }]);
        expect(C.stacks(t.garrison)).toEqual([{ cid: 'spider', n: 1 }]);
        // nor do they fight under that hero when the town is attacked
        expect(C.defenderArmy(G, { town: t.id, def: h.id }).map(a => a.cid)).toEqual(['ant']);
        expect(C.defenderArmy(G, { town: t.id }).map(a => a.cid)).toEqual(['spider']);
    });
    test('the tavern offers one hero of your race and one of an enemy race, renewed every week', () => {
        const G = game({ opponents: 2, allAi: true }), p = G.players[0], race = i => G.heroes_off[p.tavern[i]].faction;
        const check = () => { expect(race(0)).toBe('classic'); expect([G.players[1].faction, G.players[2].faction]).toContain(race(1)); };
        check();
        const t = C.townsOf(G, 0)[0], h = first(G);
        h.y++; p.res.gold = 9999;
        expect(C.hireHero(G, 0, 0, t)).toBeTruthy();
        expect(p.tavern[0]).toBeNull();
        for (let i = 0; i < 7 * G.players.length; i++) C.endTurn(G);
        check();
    });
    test('a week brings new creatures', () => {
        const G = game({ allAi: true }), t = C.townsOf(G, 0)[0], before = t.stock[0];
        for (let i = 0; i < 7 * G.players.length; i++) C.endTurn(G);
        expect(C.week(G)).toBe(2);
        expect(t.stock[0]).toBeGreaterThanOrEqual(before + 6);
    });
    test('guards on the map stop multiplying before nobody can beat them', () => {
        const G = game({ allAi: true }), start = {};
        for (const o of Object.values(G.objects)) if (o.type === 'monster') start[o.id] = C.armyValue(o.army);
        for (let i = 0; i < 7 * 30 * G.players.length; i++) C.endTurn(G);
        // only the guards of the best artifacts begin above that, and those never grow
        for (const o of Object.values(G.objects)) if (o.type === 'monster') expect(C.armyValue(o.army)).toBeLessThan(Math.max(50, start[o.id] + 0.01));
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
        // now and then two computer players end in a stalemate behind their walls, so not every game finishes (about 1 in 20 does not)
        let finished = 0;
        for (let seed = 1; seed <= 10; seed++) {
            let G = game({ seed, opponents: 2, allAi: true });
            for (let i = 0; i < 500 && !G.over; i++) { await C.aiTurn(G, G.turn); C.endTurn(G); if (i === 40) G = JSON.parse(JSON.stringify(G)); }
            if (G.over === 'done') finished++;
        }
        expect(finished).toBeGreaterThanOrEqual(8);
    }, 30000);
});

describe('battle board', () => {
    test('the whole army starts on the board, on two rows or three', () => {
        const rows = (army, o) => {
            const B = R.create(side(army, { human: true, ...o }), side([{ cid: 'ant', n: 4 }]));
            const spots = B.state.pieces.map(p => p.x + ',' + p.y);
            expect(new Set(spots).size).toBe(spots.length);
            return [[7, 6, 5, 4].map(y => R.mine(B, 'white').filter(p => p.y === y).length), B.sides.white.waiting.length];
        };
        expect(rows([{ cid: 'pawn', n: 14 }, { cid: 'queen', n: 1 }])).toEqual([[8, 8, 0, 0], 0]);
        expect(rows([{ cid: 'pawn', n: 20 }, { cid: 'queen', n: 1 }])).toEqual([[8, 8, 6, 0], 0]);
        expect(rows([{ cid: 'knight', n: 12 }], { led: false })).toEqual([[8, 4, 0, 0], 0]);
        expect(rows([{ cid: 'knight', n: 12 }, { cid: 'pawn', n: 6 }])).toEqual([[8, 5, 6, 0], 0]);
        // only more than three rows leave anybody out, the weakest first
        expect(rows([{ cid: 'pawn', n: 30 }, { cid: 'queen', n: 1 }])).toEqual([[8, 8, 8, 0], 8]);
    });
    describe('only frontline pieces start in front of the others', () => {
        const front = p => p.cid !== 'hero' && !!D.CREATURES[p.cid].front;
        test('in every automatic setup, with a hero or without', () => {
            expect(Object.keys(D.CREATURES).filter(c => D.CREATURES[c].front).sort()).toEqual(['ant', 'cyborg', 'ghost', 'pawn', 'pikeman', 'queenbug', 'swordsman']);
            for (const f of Object.values(D.FACTIONS)) for (const n of [1, 3, 9]) {
                const army = f.tiers.map(cid => ({ cid, n }));
                const B = R.create(side(army, { human: true, leader: f.captain }), side(army, { led: false }));
                for (const p of B.state.pieces) {
                    if (!front(p)) expect(R.homeRows(B, p.color, p.cid === 'hero' ? 1 : B.sides[p.color].backRows)).toContain(p.y);
                }
                for (const c of ['white', 'black']) expect(R.mine(B, c).filter(p => p.cid !== 'hero').length + B.sides[c].waiting.length).toBe(n * f.tiers.length);
            }
        });
        test('Ants stand in front of the Shrooms whenever there are any', () => {
            const before = (army, color) => {
                const B = R.create(side(army, { human: color === 'white', leader: 'shrooms' }), side([{ cid: 'pawn', n: 3 }], { human: color !== 'white' }));
                const total = army.reduce((n, a) => n + a.n, 0);
                expect(R.mine(B, color).length - 2 + B.sides[color].waiting.length).toBe(total);
                expect(new Set(B.state.pieces.map(p => p.x + ',' + p.y)).size).toBe(B.state.pieces.length);
                return R.heroPieces(B, color).map(k => (R.at(B, k.x, color === 'white' ? 6 : 1) || {}).cid);
            };
            for (const color of ['white', 'black']) {
                expect(before([{ cid: 'ant', n: 2 }, { cid: 'spider', n: 3 }], color)).toEqual(['ant', 'ant']);
                expect(before([{ cid: 'queenbug', n: 20 }, { cid: 'ant', n: 2 }], color)).toEqual(['ant', 'ant']);
                expect(before([{ cid: 'ant', n: 20 }], color)).toEqual(['ant', 'ant']);
                expect(before([{ cid: 'ant', n: 1 }], color)).toEqual(['ant', undefined]);
                expect(before([{ cid: 'spider', n: 3 }], color)).toEqual([undefined, undefined]);
            }
        });
        test('when the player arranges or swaps pieces', () => {
            const B = R.create(side([{ cid: 'pawn', n: 2 }, { cid: 'rook', n: 5 }], { human: true }), side([{ cid: 'pawn', n: 3 }]));
            const rook = R.mine(B, 'white').find(p => p.cid === 'rook'), pawn = R.mine(B, 'white').find(p => p.cid === 'pawn'), king = R.heroPieces(B, 'white')[0];
            for (const p of [rook, king]) for (const y of [5, 6]) expect(R.deployMove(B, 'white', p, { x: 0, y })).toBe(false);
            expect(R.deployMove(B, 'white', pawn, { x: rook.x, y: rook.y })).toBe(false); // would push the rook forward
            expect(R.deployMove(B, 'white', pawn, { x: 0, y: 6 })).toBe(true);
            expect(R.deployMove(B, 'white', pawn, { x: 0, y: 5 })).toBe(false);
            R.start(B);
        });
        test('pieces that need a second row may stand there, but the hero stays behind them', () => {
            const B = R.create(side([{ cid: 'pawn', n: 4 }, { cid: 'rook', n: 9 }], { human: true, leader: 'king' }), side([{ cid: 'pawn', n: 3 }]));
            const rook = R.mine(B, 'white').find(p => p.cid === 'rook' && p.y === 7), king = R.heroPieces(B, 'white')[0];
            expect(R.deployMove(B, 'white', rook, { x: 0, y: 5 })).toBe(false);
            expect(R.deployMove(B, 'white', rook, { x: 0, y: 6 })).toBe(true);
            expect(R.deployMove(B, 'white', king, { x: 0, y: 6 })).toBe(false);
        });
        test('a piece without room on the board can only swap places while arranging', () => {
            const B = R.create(side([{ cid: 'pawn', n: 24 }, { cid: 'ghost', n: 1 }], { human: true }), side([{ cid: 'pawn', n: 3 }]));
            expect([...B.sides.white.waiting].sort()).toEqual(['ghost', 'pawn']);
            expect(R.deployWaiting(B, 'white', 'ghost', { x: 0, y: 4 })).toBe(false);
            expect(R.deployWaiting(B, 'white', 'ghost', { x: 0, y: 5 })).toBe(true);
            expect(B.sides.white.waiting).toEqual(['pawn', 'pawn']);
            R.start(B);
            expect(R.deployWaiting(B, 'white', 'pawn', { x: 0, y: 5 })).toBe(false);
        });
    });
    test('the Checkmaker adds 28 Leadership, and such an army still sets up on three rows', () => {
        const h = { leader: 'king', lead: 44, worn: ['checkmaker'], pack: [], army: [] };
        expect([C.leadMax(h), D.artifactText('checkmaker')]).toEqual([72, '+28 Leadership']);
        C.fillArmy(h, [{ cid: 'queen', n: 3 }, { cid: 'knight', n: 12 }, { cid: 'pawn', n: 40 }]);
        const B = R.create(side(h.army, { human: true }), side(h.army));
        for (const c of ['white', 'black']) {
            expect(R.mine(B, c)).toHaveLength(Math.min(24, C.armyCount(h.army) + 1));
            expect(R.mine(B, c).every(p => R.homeRows(B, c, 3).includes(p.y))).toBe(true);
            expect(R.heroInDanger(B, c)).toBe(false);
        }
    });
    test('no army starts with a hero in the line of fire, however full the rows are', () => {
        for (const x of Object.values(D.FACTIONS)) for (const y of Object.values(D.FACTIONS)) for (const n of [2, 4, 6]) {
            const army = f => f.tiers.map(cid => ({ cid, n }));
            const B = R.create(side(army(x), { human: true, leader: x.captain }), side(army(y), { leader: y.captain }));
            const spots = B.state.pieces.map(p => p.x + ',' + p.y);
            expect(new Set(spots).size).toBe(spots.length);
            expect([x.name, y.name, n, R.heroInDanger(B, 'white'), R.heroInDanger(B, 'black')]).toEqual([x.name, y.name, n, false, false]);
        }
    });
    test('the human is always White, also as the defender', () => {
        const B = R.start(R.create(side([{ cid: 'pawn', n: 3 }]), side([{ cid: 'ant', n: 4 }], { human: true })));
        expect(B.sides.white.role).toBe('def');
        expect(B.state.turn).toBe('black');
    });
    test('heroes are safe in the first two rounds only, and capturing one wins', () => {
        const B = R.create(side([{ cid: 'queen', n: 1 }, { cid: 'pawn', n: 1 }], { human: true }), side([{ cid: 'pawn', n: 2 }]));
        clearBoard(B);
        put(B, 'white', 'queen', 4, 4); put(B, 'white', 'pawn', 0, 6); put(B, 'black', 'pawn', 0, 1);
        R.start(B);
        for (const round of [0, 1]) {
            expect(R.move(B, { x: 4, y: 4 }, { x: 4, y: 0 })).toBeNull();
            expect(R.move(B, { x: 0, y: 6 - round }, { x: 0, y: 5 - round })).toBeTruthy();
            expect(R.heroInDanger(B, 'black')).toBe(round === 1); // warned while there is still time to react
            expect(R.move(B, { x: 0, y: 1 + round }, { x: 0, y: 2 + round })).toBeTruthy();
        }
        expect(R.heroInDanger(B, 'black')).toBe(true);
        expect(R.move(B, { x: 4, y: 4 }, { x: 4, y: 0 }).over).toBe(true);
        expect(B.result).toMatchObject({ winner: 'att', attLost: {}, defLost: { pawn: 2 } });
    });
    describe('hero pieces', () => {
        // White has this hero and a few other pieces. `take` lets a black queen capture hero piece i.
        const board = (leader, extra) => {
            const B = R.create(side([{ cid: 'pawn', n: 1 }], { human: true, hero: lord({ leader }) }), side([{ cid: 'queen', n: 1 }]));
            clearBoard(B);
            put(B, 'white', 'pawn', 7, 6); put(B, 'black', 'pawn', 0, 1);
            const own = (extra || []).map(([cid, x, y]) => put(B, 'white', cid, x, y));
            R.start(B); B.ply = 3;
            const m = R.move(B, { x: 7, y: 6 }, { x: 7, y: 5 }); // the first two rounds are over, wards are gone
            expect(m).toBeTruthy();
            const take = i => { const k = R.heroPieces(B, 'white')[i]; const q = put(B, 'black', 'queen', k.x, k.y - 1); B.state.turn = 'black'; return R.move(B, { x: q.x, y: q.y }, { x: k.x, y: k.y }); };
            return { B, own, take };
        };
        test('every hero of a race comes with its own pieces', () => {
            for (const id of Object.keys(D.LEADERS)) {
                const { B } = board(id);
                expect(R.heroPieces(B, 'white').map(p => p.icon)).toEqual(D.LEADERS[id].icons.map(i => 'white' + i + '.png'));
            }
        });
        test('losing one of the two Hats loses the battle', () => {
            const { B, take } = board('hats');
            take(1);
            expect(B.result.color).toBe('black');
        });
        test('losing a Shroom weakens the big bugs, losing both loses the battle', () => {
            const { B, own, take } = board('shrooms', [['spider', 3, 5]]);
            const strong = own[0].moves.length;
            take(0);
            expect(B.result).toBeNull();
            expect(own[0].moves).toBe(own[0].weakMoves);
            expect(own[0].moves.length).toBeLessThan(strong);
            take(0);
            expect(B.result.color).toBe('black');
        });
        test('after a Shroom fell haste stays on a weaker bug', () => {
            const { B, own, take } = board('shrooms', [['spider', 3, 5]]);
            B.sides.white.hero = lord({ leader: 'shrooms', pow: 7 }); B.state.turn = 'white';
            expect(R.cast(B, 'white', 'haste', { x: 3, y: 5 })).toBeTruthy();
            B.state.turn = 'black';
            take(0);
            expect(own[0].moves).toHaveLength(own[0].weakMoves.length + 8);
            B.state.turn = 'white';
            for (let i = 0; i < 6; i++) R.pass(B);
            expect(own[0].moves).toEqual(own[0].weakMoves);
        });
        test('pairs of the Promoters and Cyborgs both have to fall', () => {
            for (const id of ['twokings', 'twocrystals']) {
                const { B, take } = board(id);
                take(0);
                expect(B.result).toBeNull();
                take(0);
                expect(B.result.color).toBe('black');
            }
        });
        test('a lost Crystal passes its nature on to the other one', () => {
            const { B, take } = board('twocrystals');
            take(0);
            expect(R.heroPieces(B, 'white')[0].icon).toBe('whiteCrystal.png');
        });
        test('each promoter wakes its own half, and Dragons wake for the kings who are there', () => {
            for (const [id, awake, asleep] of [['doctor', 0, 1], ['northking', 1, 0]]) {
                const { B, own } = board(id, [['gargoyle', 0, 7], ['fencer', 1, 7], ['sleeper', 2, 7]]);
                for (let y = 7; y > 4; y--) { B.state.turn = 'white'; expect(R.move(B, { x: 4, y }, { x: 4, y: y - 1 })).toBeTruthy(); }
                expect(own[awake].moves.length).toBeGreaterThan(0);
                expect(own[asleep].moves).toHaveLength(0);
                expect(own[2].icon).toBe('whiteDragon.png');
                expect(C.canUse(own[asleep].cid, id)).toBe(false);
            }
        });
        test('a promoter on the last row wins', () => {
            const { B } = board('doctor');
            const k = R.heroPieces(B, 'white')[0];
            B.state.pieces = B.state.pieces.filter(p => p.color === 'white' || p.cid !== 'hero');
            put(B, 'black', 'queen', 0, 3); k.x = 6; k.y = 1; B.state.turn = 'white';
            R.move(B, { x: 6, y: 1 }, { x: 6, y: 0 });
            expect(B.result).toMatchObject({ color: 'white' });
            expect(B.result.text).toMatch(/last row/);
        });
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
    test('castle walls stand on the fifth rank of the defender, whoever is the human', () => {
        const rows = (att, def) => [1, 2, 3].map(walls => [...new Set(R.create(side([{ cid: 'pawn', n: 3 }], att), side([{ cid: 'pawn', n: 3 }], def), { walls }).walls.map(w => w.y))]);
        expect(rows({ human: true }, {})).toEqual([[4], [4], [4]]); // Black defends, from the top
        expect(rows({}, { human: true })).toEqual([[3], [3], [3]]); // White defends, from the bottom
    });
    test('Quick finish counts the walls for the defender, whoever is the human', () => {
        const winner = (att, def, walls) => {
            const B = R.start(R.create(side([{ cid: 'rook', n: 5 }], att), side([{ cid: 'rook', n: 4 }], def), { walls }));
            R.quickFinish(B, () => 0.5);
            return B.result.winner;
        };
        for (const [att, def] of [[{ human: true }, {}], [{}, { human: true }]]) {
            expect(winner(att, def, 0)).toBe('att');
            expect(winner(att, def, 3)).toBe('def');
        }
    });
    test('castle walls block slides until the catapult opens them', () => {
        const B = R.start(R.create(side([{ cid: 'rook', n: 2 }], { human: true }), side([{ cid: 'pawn', n: 3 }]), { walls: 1 }));
        expect(B.walls).toHaveLength(4);
        clearBoard(B);
        const rook = put(B, 'white', 'rook', 1, 5);
        put(B, 'black', 'pawn', 7, 1);
        expect(R.movesOf(B, rook).some(m => m.x === 1 && m.y < 5)).toBe(false);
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
    describe('level 1 spells', () => {
        const duel = (hero, foe) => { const B = R.start(R.create(side([{ cid: 'rook', n: 1 }], { human: true, hero: lord(hero) }), side([{ cid: 'pawn', n: 1 }], { hero: lord(foe) }))); clearBoard(B); return B; };
        const step = B => { const m = R.allMoves(B, B.state.turn).filter(q => !R.at(B, q.to.x, q.to.y)).pop(); R.move(B, m.from, m.to); };
        const has = (list, x, y) => list.some(t => t.x === x && t.y === y);

        test('are the nine of the design, with their mana', () => {
            const one = Object.values(D.SPELLS).filter(q => q.level === 1 && q.where === 'battle').map(q => [q.name, q.mana]);
            expect(one).toEqual([['Magic Bolt', 10], ['Haste', 10], ['Myrmecology', 10], ['Blink', 5], ['Stone Wall', 5], ['Clairvoyance', 20], ['Polymorph', 10], ['Swap', 10], ['Silence', 10]]);
        });
        test('Magic Bolt destroys a piece worth up to 1 plus a tenth of Power, once per turn', () => {
            const B = duel({ pow: 9 });
            put(B, 'white', 'rook', 7, 7);
            put(B, 'black', 'pawn', 1, 1); put(B, 'black', 'clown', 3, 1); put(B, 'black', 'rook', 0, 0);
            expect(R.targets(B, 'white', 'bolt')).toEqual([{ x: 1, y: 1 }]);
            B.sides.white.hero.pow = 10;
            expect(R.targets(B, 'white', 'bolt')).toHaveLength(2);
            expect(R.cast(B, 'white', 'bolt', { x: 3, y: 1 })).toBeTruthy();
            expect(B.sides.black.fallen).toEqual(['clown']);
            expect(B.sides.white.hero.mana).toBe(40);
            expect(R.cast(B, 'white', 'bolt', { x: 1, y: 1 })).toBeNull();
        });
        test('a promoted piece is worth what it has become', () => {
            const B = duel({ pow: 2 });
            put(B, 'white', 'rook', 7, 7);
            const c = put(B, 'black', 'cyborg', 1, 1);
            expect(R.targets(B, 'white', 'bolt')).toHaveLength(1);
            c.icon = 'blackJuggernaut.png'; c.value = 10;
            expect(R.targets(B, 'white', 'bolt')).toHaveLength(0);
        });
        test('Haste adds queen moves without captures for 2 turns, plus 1 for every 5 Power', () => {
            for (const [pow, turns] of [[4, 2], [5, 3], [10, 4]]) {
                const B = duel({ pow });
                const n = put(B, 'white', 'horse', 0, 4), other = put(B, 'white', 'rook', 7, 7);
                put(B, 'black', 'pawn', 0, 1); put(B, 'black', 'rook', 7, 0);
                const own = n.moves;
                expect(R.targets(B, 'white', 'haste').some(t => R.at(B, t.x, t.y).cid === 'hero')).toBe(false);
                expect(R.cast(B, 'white', 'haste', { x: 0, y: 4 })).toBeTruthy();
                expect(has(R.movesOf(B, n), 4, 4)).toBe(true);
                expect(own.some(m => m.haste)).toBe(false);
                let mine = 0;
                for (let i = 0; i < 2 * turns + 2 && !B.result; i++) {
                    if (B.state.turn === 'white') { if (R.hasteLeft(B, n)) mine++; const y = other.y === 7 ? 6 : 7; expect(R.move(B, { x: 7, y: other.y }, { x: 7, y })).toBeTruthy(); } else R.pass(B);
                }
                expect(mine).toBe(turns);
                expect(n.moves).toEqual(own);
            }
        });
        test('only a piece worth 3 points or more can be hasted, and it cannot capture with those moves', () => {
            const B = duel({ pow: 4 });
            put(B, 'white', 'pawn', 0, 6); put(B, 'white', 'knight', 1, 7); put(B, 'black', 'pawn', 5, 1);
            const b = put(B, 'white', 'bishop', 5, 6);
            expect(R.targets(B, 'white', 'haste')).toEqual([{ x: 5, y: 6 }]);
            expect(R.cast(B, 'white', 'haste', { x: 0, y: 6 })).toBeNull();
            expect(R.cast(B, 'white', 'haste', { x: 5, y: 6 })).toBeTruthy();
            expect(has(R.movesOf(B, b), 5, 2)).toBe(true);
            expect(has(R.movesOf(B, b), 5, 1)).toBe(false);
        });
        test('Myrmecology summons 1 Ant plus 1 for every 3 Power, which wait a turn and never land on their last row', () => {
            for (const [pow, ants] of [[2, 1], [3, 2], [9, 4]]) for (let i = 0; i < 20; i++) {
                const B = duel({ pow });
                put(B, 'white', 'rook', 7, 7); put(B, 'black', 'rook', 0, 0);
                expect(R.cast(B, 'white', 'ants').hits).toHaveLength(ants);
                const got = R.mine(B, 'white').filter(p => p.icon === 'whiteAnt.png');
                expect(got).toHaveLength(ants);
                for (const a of got) { expect(a.y).toBeGreaterThan(0); expect(R.movesOf(B, a)).toEqual([]); }
                expect(R.boardValue(B, 'white')).toBe(5);
            }
        });
        test('Blink jumps along a queen\'s lines onto empty squares, 1 plus a tenth of Power far, and ends that piece\'s turn', () => {
            expect([0, 9, 10, 19, 20].map(D.blinkRange)).toEqual([1, 1, 2, 2, 3]);
            const B = duel({ pow: 10 });
            const r = put(B, 'white', 'rook', 3, 6); put(B, 'white', 'pawn', 3, 5); put(B, 'black', 'pawn', 1, 4);
            const to = R.targets(B, 'white', 'blink', { x: 3, y: 6 });
            expect(has(to, 3, 4)).toBe(true);
            expect(has(to, 3, 5) || has(to, 1, 4) || has(to, 3, 3) || has(to, 4, 4)).toBe(false);
            expect(R.cast(B, 'white', 'blink', { x: 3, y: 6 }, { x: 3, y: 3 })).toBeNull();
            expect(R.cast(B, 'white', 'blink', { x: 3, y: 6 }, { x: 3, y: 4 })).toBeTruthy();
            expect([r.x, r.y]).toEqual([3, 4]);
            expect(R.movesOf(B, r)).toEqual([]);
            expect(JSONfn.parse(R.aiRequest(B, 'white', 0)).state.pieces.find(p => p.uid === r.uid).moves).toEqual([]);
            step(B); step(B);
            expect(R.movesOf(B, r).length).toBeGreaterThan(0);
        });
        test('Blink neither promotes a Pawn nor carries a Plague Doctor into the enemy half', () => {
            const B = R.start(R.create(side([{ cid: 'pawn', n: 1 }], { human: true, hero: lord({ leader: 'doctor', pow: 70 }) }), side([{ cid: 'pawn', n: 1 }])));
            clearBoard(B);
            put(B, 'white', 'pawn', 0, 6); put(B, 'black', 'pawn', 7, 1);
            const rows = p => R.targets(B, 'white', 'blink', p).map(t => t.y);
            expect(Math.min(...rows({ x: 0, y: 6 }))).toBe(1);
            const k = R.heroPieces(B, 'white')[0];
            expect(Math.min(...rows({ x: k.x, y: k.y }))).toBe(4);
        });
        test('Stone Wall blocks a square for 1 turn plus 1 for every 4 Power, and jumpers pass over it', () => {
            for (const [pow, turns] of [[3, 1], [4, 2], [8, 3]]) {
                const B = duel({ pow });
                const r = put(B, 'black', 'rook', 0, 1), n = put(B, 'black', 'knight', 1, 3); put(B, 'white', 'rook', 7, 6);
                expect(R.targets(B, 'white', 'stone').some(t => R.at(B, t.x, t.y))).toBe(false);
                expect(R.cast(B, 'white', 'stone', { x: 0, y: 3 })).toBeTruthy();
                step(B);
                expect(has(R.movesOf(B, r), 0, 2)).toBe(true);
                expect(has(R.movesOf(B, r), 0, 3) || has(R.movesOf(B, r), 0, 4)).toBe(false);
                expect(has(R.movesOf(B, n), 0, 5)).toBe(true);
                let blocked = 0;
                while (R.stoneAt(B, 0, 3)) { if (B.state.turn === 'black') blocked++; R.pass(B); }
                expect(blocked).toBe(turns);
                expect(B.state.turn).toBe('white');
                expect(B.state.board).toHaveLength(64);
            }
        });
        test('a wall on the last row does not make a black Pawn promote early', () => {
            const B = duel({ pow: 3 });
            put(B, 'black', 'pawn', 0, 5); put(B, 'white', 'rook', 7, 6);
            expect(R.cast(B, 'white', 'stone', { x: 0, y: 7 })).toBeTruthy();
            step(B);
            expect(R.move(B, { x: 0, y: 5 }, { x: 0, y: 6 })).toBeTruthy();
            expect(R.at(B, 0, 6).icon).toBe('blackPawn.png');
            expect(B.state.board).toHaveLength(64);
        });
        test('Polymorph makes an enemy a Knight for 1 turn plus 1 for every 5 Power, then it turns back', () => {
            for (const [pow, turns] of [[4, 1], [5, 2], [10, 3]]) {
                const B = duel({ pow });
                const q = put(B, 'black', 'queen', 0, 1); put(B, 'white', 'rook', 7, 6);
                expect(R.targets(B, 'white', 'polymorph')).toEqual([{ x: 0, y: 1 }]);
                expect(R.cast(B, 'white', 'polymorph', { x: 0, y: 1 })).toBeTruthy();
                const k = R.at(B, 0, 1);
                expect(k).toMatchObject({ icon: 'blackKnight.png', uid: q.uid, cid: 'queen' });
                expect(R.targets(B, 'white', 'polymorph')).toEqual([]);
                expect(R.pieceValue(k)).toBe(9);
                step(B);
                expect(R.movesOf(B, k)).toHaveLength(3);
                let n = 0;
                while (R.at(B, 0, 1) === k) { if (B.state.turn === 'black') n++; R.pass(B); }
                expect(n).toBe(turns);
                expect(B.state.turn).toBe('white');
                expect(R.at(B, 0, 1)).toBe(q);
            }
        });
        test('a piece captured as a Knight is lost as what it was, and a Pawn on its last row promotes when it turns back', () => {
            const B = duel({ pow: 0 });
            put(B, 'black', 'queen', 0, 1); put(B, 'black', 'rook', 7, 0); put(B, 'white', 'rook', 0, 6);
            R.cast(B, 'white', 'polymorph', { x: 0, y: 1 });
            R.move(B, { x: 0, y: 6 }, { x: 0, y: 1 });
            expect(B.sides.black.fallen).toEqual(['queen']);
            const A = duel({ pow: 0 });
            const p = put(A, 'black', 'pawn', 2, 5); put(A, 'black', 'rook', 7, 0); put(A, 'white', 'rook', 7, 6);
            R.cast(A, 'white', 'polymorph', { x: 2, y: 5 });
            R.pass(A);
            expect(R.move(A, { x: 2, y: 5 }, { x: 1, y: 7 })).toBeTruthy();
            expect(R.at(A, 1, 7)).toMatchObject({ icon: 'blackQueen.png', uid: p.uid, cid: 'pawn' });
        });
        test('Polymorph ends Haste, and a bug weakened meanwhile comes back weak', () => {
            const B = R.start(R.create(side([{ cid: 'rook', n: 1 }], { human: true, hero: lord({ pow: 0 }) }), side([{ cid: 'pawn', n: 1 }], { hero: lord({ leader: 'shrooms' }) })));
            clearBoard(B);
            const s = put(B, 'black', 'spider', 3, 3); put(B, 'white', 'rook', 7, 6);
            R.pass(B); R.cast(B, 'black', 'haste', { x: 3, y: 3 }); R.pass(B);
            R.cast(B, 'white', 'polymorph', { x: 3, y: 3 });
            B.state.pieces.splice(B.state.pieces.indexOf(R.heroPieces(B, 'black')[0]), 1);
            R.pass(B); R.pass(B);
            expect(R.at(B, 3, 3)).toBe(s);
            expect(s.moves).toBe(s.weakMoves);
        });
        test('Clairvoyance takes back the last round, fallen pieces and enemy spells included, but not the mana', () => {
            const B = duel({ pow: 3 });
            put(B, 'white', 'rook', 0, 6); put(B, 'white', 'bishop', 5, 5); put(B, 'black', 'rook', 0, 1); put(B, 'black', 'pawn', 6, 1);
            R.pass(B); R.pass(B);
            const look = () => B.state.pieces.map(p => [p.uid, p.icon, p.x, p.y]).sort((a, b) => a[0] - b[0]);
            const before = look(), ply = B.ply;
            expect(R.cast(B, 'white', 'stone', { x: 3, y: 3 })).toBeTruthy();
            R.move(B, { x: 5, y: 5 }, { x: 6, y: 4 });
            expect(R.cast(B, 'black', 'ants', undefined, undefined, () => 0.99)).toBeTruthy(); // not in the rook's way
            expect(R.move(B, { x: 0, y: 1 }, { x: 0, y: 6 })).toBeTruthy();
            expect(B.sides.white.fallen).toEqual(['rook']);
            expect(R.cast(B, 'white', 'clairvoyance')).toBeTruthy();
            expect(look()).toEqual(before);
            expect([B.ply, B.state.turn, B.stones.length, B.state.board.length]).toEqual([ply, 'white', 0, 64]);
            expect(B.sides.white.fallen).toEqual([]);
            expect(B.sides.white.hero.mana).toBe(25);
            expect(B.sides.black.hero.mana).toBe(50);
            expect(R.canCast(B, 'white', 'bolt')).toBe('One spell per turn');
            expect(R.move(B, { x: 0, y: 6 }, { x: 0, y: 1 })).toBeTruthy();
            expect(B.sides.black.fallen).toEqual(['rook']);
        });
        test('Clairvoyance needs an earlier turn, and brings back a fallen Shroom', () => {
            const B = R.start(R.create(side([{ cid: 'rook', n: 1 }], { human: true, hero: lord({ leader: 'shrooms' }) }), side([{ cid: 'pawn', n: 1 }])));
            clearBoard(B);
            put(B, 'white', 'rook', 4, 6); put(B, 'black', 'queen', 0, 2);
            expect(R.canCast(B, 'white', 'clairvoyance')).toBeTruthy();
            for (let i = 0; i < 4; i++) R.pass(B);
            R.pass(B);
            expect(R.move(B, { x: 0, y: 2 }, { x: 0, y: 7 })).toBeTruthy();
            expect(R.heroPieces(B, 'white')).toHaveLength(1);
            expect(R.cast(B, 'white', 'clairvoyance')).toBeTruthy();
            expect(R.heroPieces(B, 'white')).toHaveLength(2);
        });
        test('the level 2 spells are the nine of the design', () => {
            expect(Object.values(D.SPELLS).filter(q => q.level === 2 && q.where === 'battle').map(q => [q.name, q.mana])).toEqual([['Fireball', 20], ['Magic Sword', 10], ['Magic Storm', 20], ['Freeze', 10], ['Flash', 10], ['Myrmecology 2', 15], ['Astrology', 30], ['Martyr', 15], ['Mana Leak', 10]]);
        });
        test('Fireball, Magic Sword and Freeze reach as far as their formulas say', () => {
            for (const [id, pow, below, above] of [['fireball', 19, 'bishop', 'rook'], ['fireball', 20, 'rook', 'horse'], ['sword', 19, 'fencer', 'rook'], ['sword', 20, 'rook', 'horse'], ['freeze', 14, 'fencer', 'rook'], ['freeze', 15, 'rook', 'horse']]) {
                const B = duel({ pow });
                put(B, 'white', 'rook', 7, 7); put(B, 'black', below, 1, 1); put(B, 'black', above, 3, 1);
                expect(R.targets(B, 'white', id)).toEqual([{ x: 1, y: 1 }]);
                expect(R.cast(B, 'white', id, { x: 3, y: 1 })).toBeNull();
                expect(R.cast(B, 'white', id, { x: 1, y: 1 })).toBeTruthy();
                expect(B.sides.black.fallen).toEqual(id === 'freeze' ? [] : [below]);
            }
        });
        test('Magic Storm strikes a 2 by 2 area that always fits on the board, and only enemies', () => {
            const B = duel({ pow: 0 });
            put(B, 'black', 'pawn', 1, 1); put(B, 'black', 'ant', 2, 2); put(B, 'black', 'clown', 1, 2); put(B, 'white', 'pawn', 2, 1);
            put(B, 'black', 'pawn', 3, 1); put(B, 'white', 'rook', 7, 7);
            expect(R.areaOf('storm', 1, 1)).toEqual([{ x: 1, y: 1 }, { x: 2, y: 1 }, { x: 1, y: 2 }, { x: 2, y: 2 }]);
            expect(R.areaOf('storm', 7, 7).every(s => s.x >= 6 && s.y >= 6)).toBe(true);
            expect(has(R.targets(B, 'white', 'storm'), 7, 7)).toBe(false);
            expect(R.cast(B, 'white', 'storm', { x: 1, y: 1 })).toBeTruthy();
            expect(B.sides.black.fallen.slice().sort()).toEqual(['ant', 'pawn']);
            expect(R.at(B, 1, 2).cid).toBe('clown');
            expect(R.at(B, 2, 1).cid).toBe('pawn');
            expect(R.at(B, 3, 1).cid).toBe('pawn');
        });
        test('spells say up to what worth they work on a creature, and stick to it', () => {
            const say = (o, ...ids) => ids.map(id => R.worthText(lord(o), id));
            expect(say({ pow: 2 }, 'bolt', 'fireball', 'sword', 'incinerate', 'death')).toEqual(['Up to 1.2 points', 'Up to 3.2 points', 'Up to 1.4 points', 'Up to 4.7 points', 'Up to 2 points']);
            expect(say({ pow: 0 }, 'bolt', 'storm', 'swords', 'apocalypse', 'freeze', 'winter')).toEqual(['Up to 1 point', 'Up to 1 point', 'Up to 1 point', 'Up to 1 point', 'Up to 2 points', 'Up to 2 points']);
            expect(say({ name: 'Oswin', pow: 3 }, 'storm', 'bolt')).toEqual(['Up to 1.6 points', 'Up to 1.3 points']);
            expect(say({}, 'haste', 'polymorph', 'blink', 'flash', 'swap', 'martyr')).toEqual(['3+ points', 'Any points', 'Any points', 'Any points', 'Any points', 'Any points']);
            expect(say({}, 'ants', 'stone', 'revive', 'clairvoyance')).toEqual(['', '', '', '']);
            for (const pow of [0, 3, 8]) for (const id of ['bolt', 'fireball', 'sword', 'incinerate', 'death', 'freeze', 'storm', 'swords', 'apocalypse', 'winter']) {
                for (const cid of ['ant', 'pawn', 'clown', 'rook', 'queen']) {
                    const B = duel({ pow }), p = put(B, 'black', cid, 3, 3);
                    expect(has(R.targets(B, 'white', id), 3, 3)).toBe(R.pieceValue(p) <= R.worthLimit(B.sides.white.hero, id));
                }
            }
        });
        test('Freeze holds a piece for 3 of its turns, for the computer too', () => {
            const B = duel({ pow: 15 });
            const q = put(B, 'black', 'rook', 0, 1); put(B, 'white', 'rook', 7, 6);
            R.cast(B, 'white', 'freeze', { x: 0, y: 1 });
            R.pass(B);
            expect(JSONfn.parse(R.aiRequest(B, 'black', 0)).state.pieces.find(p => p.uid === q.uid).moves).toEqual([]);
            let held = 0;
            while (R.frozenLeft(B, q)) { if (B.state.turn === 'black') { held++; expect(R.movesOf(B, q)).toEqual([]); } R.pass(B); }
            expect(held).toBe(3);
            expect(R.reach(B, q).length).toBeGreaterThan(0);
        });
        test('Flash also moves enemies, but not their hero, and nobody can capture them that turn', () => {
            const B = duel({ pow: 10 });
            const q = put(B, 'black', 'queen', 2, 2), r = put(B, 'white', 'rook', 4, 6); put(B, 'black', 'pawn', 6, 5);
            const duelAt = pow => { const b = duel({ pow }); put(b, 'black', 'queen', 2, 2); return b; };
            const from = R.targets(B, 'white', 'flash'), k = R.heroPieces(B, 'black')[0];
            expect(has(from, 2, 2) && has(from, 4, 6)).toBe(true);
            expect(has(from, k.x, k.y)).toBe(false);
            expect(R.targets(B, 'white', 'flash', { x: 6, y: 5 }).some(t => t.y === 7)).toBe(false);
            expect(R.targets(duelAt(1), 'white', 'flash', { x: 2, y: 2 })).toHaveLength(8); // one square around her
            expect(R.cast(B, 'white', 'flash', { x: 2, y: 2 }, { x: 4, y: 4 })).toBeTruthy();
            expect([q.x, q.y]).toEqual([4, 4]);
            expect(has(R.movesOf(B, r), 4, 4)).toBe(false);
            expect(has(R.movesOf(B, r), 4, 5)).toBe(true);
            R.pass(B);
            expect(R.movesOf(B, q).length).toBeGreaterThan(0);
            R.pass(B);
            expect(has(R.movesOf(B, r), 4, 4)).toBe(true);
        });
        test('Myrmecology 2 puts a Queen Bug on any empty square, who waits a turn and never joins the army', () => {
            const B = duel({ pow: 1 }), k = R.heroPieces(B, 'black')[0];
            put(B, 'white', 'rook', 7, 7); put(B, 'black', 'rook', 0, 0);
            expect(R.targets(B, 'white', 'brood')).toHaveLength(60);
            expect(R.cast(B, 'white', 'brood', { x: k.x, y: k.y })).toBeNull();
            expect(R.cast(B, 'white', 'brood', { x: 4, y: 5 })).toBeTruthy();
            const q = R.at(B, 4, 5);
            expect(q).toMatchObject({ icon: 'whiteQueenBug.png', cid: null });
            expect(R.movesOf(B, q)).toEqual([]);
            expect(R.boardValue(B, 'white')).toBe(5);
            R.pass(B); R.pass(B);
            expect(R.move(B, { x: 4, y: 5 }, { x: 4, y: 4 })).toBeTruthy();
            expect(has(R.reach(B, R.at(B, 4, 4)), 4, 2)).toBe(true);
        });
        test('a Queen Bug right next to the enemy hero cannot threaten him, as her Ants march away', () => {
            const k0 = R.heroPieces(duel({}), 'black')[0];
            for (const [dx, dy] of [[-1, 0], [1, 0], [0, 1], [-1, 1], [1, 1], [0, 2]]) for (const [ax, ay] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
                const B = duel({});
                put(B, 'white', 'rook', 0, 7); put(B, 'black', 'pawn', 0, 1);
                const x = k0.x + dx, y = k0.y + dy;
                R.cast(B, 'white', 'brood', { x, y });
                for (let i = 0; i < 4; i++) R.pass(B);
                if (!R.move(B, { x, y }, { x: x + ax, y: y + ay })) continue;
                expect(R.heroInDanger(B, 'black')).toBe(false);
            }
        });
        test('Astrology goes two of your turns back, and needs both', () => {
            const B = duel({ pow: 1 });
            const r = put(B, 'white', 'rook', 0, 6); put(B, 'black', 'rook', 7, 1);
            R.pass(B); R.pass(B);
            expect(R.canCast(B, 'white', 'clairvoyance')).toBeNull();
            expect(R.canCast(B, 'white', 'astrology')).toBe('You need two earlier turns');
            const ply = B.ply;
            R.move(B, { x: 0, y: 6 }, { x: 0, y: 5 });
            R.cast(B, 'black', 'stone', { x: 3, y: 3 }); R.pass(B);
            R.move(B, { x: 0, y: 5 }, { x: 0, y: 4 }); R.pass(B);
            expect(R.cast(B, 'white', 'astrology')).toBeTruthy();
            expect([B.ply, B.state.turn, B.stones.length]).toEqual([ply, 'white', 0]);
            expect(R.at(B, 0, 6)).toMatchObject({ uid: r.uid });
            expect([B.sides.white.hero.mana, B.sides.black.hero.mana]).toEqual([20, 50]);
        });
        test('the level 3 spells are the nine of the design', () => {
            expect(Object.values(D.SPELLS).filter(q => q.level === 3 && q.where === 'battle').map(q => [q.name, q.mana])).toEqual([['Magicopalypse', 30], ['Death', 50], ['Myrmecology 3', 30], ['Winter in a Bottle', 30], ['Incinerate', 30], ['Revive', 40], ['Storm of Swords', 15], ['Mass Haste', 30], ['Mind Control', 50]]);
        });
        test('Incinerate reaches 4.5 plus a tenth of Power, on one piece', () => {
            for (const [pow, n] of [[4, 1], [5, 2]]) {
                const B = duel({ pow });
                put(B, 'white', 'rook', 7, 7); put(B, 'black', 'fencer', 1, 1); put(B, 'black', 'rook', 2, 1); put(B, 'black', 'horse', 6, 1);
                expect(R.targets(B, 'white', 'incinerate')).toHaveLength(n);
                expect(R.cast(B, 'white', 'incinerate', { x: 1, y: 1 })).toBeTruthy();
                expect(B.sides.black.fallen).toEqual(['fencer']);
            }
        });
        test('Death reaches 1 plus half of Power, and never a hero', () => {
            const B = duel({ pow: 16 }), k = R.heroPieces(B, 'black')[0];
            put(B, 'white', 'rook', 7, 7); put(B, 'black', 'queen', 1, 1); put(B, 'black', 'juggernaut', 6, 1);
            expect(R.targets(B, 'white', 'death')).toEqual([{ x: 1, y: 1 }]);
            expect(R.cast(B, 'white', 'death', { x: k.x, y: k.y })).toBeNull();
            expect(R.cast(B, 'white', 'death', { x: 1, y: 1 })).toBeTruthy();
            expect(B.sides.black.fallen).toEqual(['queen']);
        });
        test('the area spells have their sizes and limits, and only hurt enemies', () => {
            const sizes = { storm: 2, swords: 2, winter: 3, apocalypse: 4 };
            for (const id in sizes) for (const [x, y] of [[0, 0], [3, 4], [7, 7]]) {
                const a = R.areaOf(id, x, y);
                expect(a).toHaveLength(sizes[id] ** 2);
                expect(a.every(s => s.x >= 0 && s.y >= 0 && s.x < 8 && s.y < 8)).toBe(true);
                expect(has(a, x, y)).toBe(true);
            }
            for (const [id, pow, dies, stays] of [['swords', 5, 'clown', 'bishop'], ['apocalypse', 10, 'clown', 'knight']]) {
                const B = duel({ pow });
                put(B, 'white', 'rook', 7, 7); put(B, 'black', dies, 2, 3); put(B, 'black', stays, 3, 3); put(B, 'white', 'pawn', 3, 4); put(B, 'black', 'rook', 0, 0);
                expect(R.cast(B, 'white', id, { x: 2, y: 3 })).toBeTruthy();
                expect(B.sides.black.fallen).toEqual([dies]);
                expect(B.sides.white.fallen).toEqual([]);
            }
        });
        test('Winter in a Bottle freezes every enemy it can in 3 by 3 squares', () => {
            const B = duel({ pow: 5 });
            const a = put(B, 'black', 'bishop', 1, 3), c = put(B, 'black', 'pawn', 3, 5), r = put(B, 'black', 'rook', 2, 4), far = put(B, 'black', 'pawn', 4, 5), own = put(B, 'white', 'pawn', 2, 5);
            expect(R.cast(B, 'white', 'winter', { x: 2, y: 4 })).toBeTruthy();
            expect([a, c, r, far, own].map(p => R.frozenLeft(B, p))).toEqual([3, 3, 0, 0, 0]);
        });
        test('Myrmecology 3 summons Queen Bugs, never more than there is room for', () => {
            for (const [pow, n] of [[2, 1], [3, 2], [9, 4], [300, 54]]) {
                const B = duel({ pow });
                put(B, 'white', 'rook', 7, 7); put(B, 'black', 'rook', 0, 0);
                expect(R.cast(B, 'white', 'swarm').hits).toHaveLength(n);
                const got = R.mine(B, 'white').filter(p => p.icon === 'whiteQueenBug.png');
                expect(got).toHaveLength(n);
                expect(got.every(p => p.cid === null && !R.movesOf(B, p).length)).toBe(true);
                expect(new Set(B.state.pieces.map(p => p.x + ',' + p.y)).size).toBe(B.state.pieces.length);
            }
        });
        test('Revive returns the strongest fallen piece, who waits a turn, and a weakened bug stays weak', () => {
            const B = duel({ pow: 0, leader: 'shrooms' });
            put(B, 'white', 'rook', 7, 6); put(B, 'black', 'rook', 0, 0);
            expect(R.canCast(B, 'white', 'revive')).toBe('Nobody to bring back');
            B.sides.white.fallen.push('pawn', 'goliath', 'spider');
            B.state.pieces.splice(B.state.pieces.indexOf(R.heroPieces(B, 'white')[0]), 1);
            const [spot] = R.cast(B, 'white', 'revive').hits, g = R.at(B, spot.x, spot.y);
            expect(g).toMatchObject({ cid: 'goliath', color: 'white' });
            expect(g.moves).toBe(g.weakMoves);
            expect(R.movesOf(B, g)).toEqual([]);
            expect(B.sides.white.fallen).toEqual(['pawn', 'spider']);
            expect(B.sides.white.hero.mana).toBe(10);
        });
        test('the map spells: Eagle Sight reveals 12 tiles, Fleet Road gives 500 movement once a day', () => {
            expect(Object.values(D.SPELLS).filter(q => q.where === 'map').map(q => [q.name, q.level, q.mana])).toEqual([['Eagle Sight', 1, 4], ['Prospect', 1, 6], ['Conscription', 2, 12], ['Fleet Road', 2, 8], ['Town Portal', 3, 20], ['Homeward Gate', 3, 14]]);
            const G = game(), h = first(G), open = () => G.players[h.owner].fog.filter(Boolean).length;
            h.spells = ['sight', 'fleet']; h.mana = 30; h.skills = { wisdom: 1 };
            const seen = open(), move = h.move;
            expect(C.castMapSpell(G, h, 'sight').ok).toBe(true);
            expect(open()).toBeGreaterThan(seen);
            expect(C.castMapSpell(G, h, 'fleet').ok).toBe(true);
            expect([h.move, h.mana]).toEqual([move + 500, 18]);
            expect(C.castMapSpell(G, h, 'fleet').ok).toBe(false);
            expect([h.move, h.mana]).toEqual([move + 500, 18]);
            G.day++;
            expect(C.castMapSpell(G, h, 'fleet').ok).toBe(true);
        });
        test('Prospect finds 1 of a random rare resource, plus 1 for every 5 Power, once a day', () => {
            const found = new Set();
            for (const [pow, n] of [[0, 1], [4, 1], [5, 2], [14, 3]]) for (let i = 0; i < 12; i++) {
                const G = game({ seed: 100 + i }), h = first(G), p = G.players[h.owner];
                Object.assign(h, { name: 'Nobody', spells: ['prospect'], mana: 20, skills: {}, worn: [], pow });
                const was = { ...p.res }, r = C.castMapSpell(G, h, 'prospect');
                const got = D.RESOURCES.filter(k => p.res[k] !== was[k]);
                expect(r.ok).toBe(true);
                expect(got).toHaveLength(1);
                expect(D.RARE).toContain(got[0]);
                expect(p.res[got[0]] - was[got[0]]).toBe(n);
                expect(r.text).toBe(`Nobody casts Prospect and finds ${n} ${got[0] === 'gems' && n === 1 ? 'gem' : got[0]}.`);
                found.add(got[0]);
                const after = { ...p.res };
                expect(C.castMapSpell(G, h, 'prospect')).toEqual({ ok: false, text: 'Only once a day.' });
                expect([h.mana, p.res]).toEqual([14, after]);
                G.day++;
                expect(C.castMapSpell(G, h, 'prospect').ok).toBe(true);
            }
            expect(found.size).toBeGreaterThan(1);
        });
        test('Swap trades two of your pieces, never heroes, and neither moves again that turn', () => {
            const B = duel();
            const r = put(B, 'white', 'rook', 0, 6), c = put(B, 'white', 'clown', 5, 3), q = put(B, 'black', 'queen', 2, 1);
            const k = R.heroPieces(B, 'white')[0], from = R.targets(B, 'white', 'swap');
            expect(from).toHaveLength(2);
            expect(has(from, k.x, k.y) || has(from, q.x, q.y)).toBe(false);
            expect(R.targets(B, 'white', 'swap', { x: 0, y: 6 })).toEqual([{ x: 5, y: 3 }]);
            expect(R.cast(B, 'white', 'swap', { x: 0, y: 6 }, { x: 0, y: 6 })).toBeNull();
            expect(R.cast(B, 'white', 'swap', { x: 0, y: 6 }, { x: 2, y: 1 })).toBeNull();
            expect(B.sides.white.hero.mana).toBe(50);
            expect(R.cast(B, 'white', 'swap', { x: 0, y: 6 }, { x: 5, y: 3 })).toBeTruthy();
            expect([r.x, r.y, c.x, c.y, B.sides.white.hero.mana]).toEqual([5, 3, 0, 6, 40]);
            expect([R.movesOf(B, r), R.movesOf(B, c)]).toEqual([[], []]);
            R.pass(B); R.pass(B);
            expect(R.movesOf(B, r).length).toBeGreaterThan(0);
        });
        test('Swap needs two pieces, and leaves no Pawn stuck on the last row', () => {
            const B = duel();
            put(B, 'white', 'rook', 3, 0); put(B, 'black', 'rook', 7, 1);
            expect(R.canCast(B, 'white', 'swap')).toBe('No two pieces to swap');
            put(B, 'white', 'pawn', 1, 5);
            expect(R.canCast(B, 'white', 'swap')).toBe('No two pieces to swap');
            put(B, 'white', 'clown', 6, 5);
            expect(has(R.targets(B, 'white', 'swap', { x: 3, y: 0 }), 1, 5)).toBe(false);
            expect(has(R.targets(B, 'white', 'swap', { x: 3, y: 0 }), 6, 5)).toBe(true);
        });
        test('Silence stops the enemy hero from casting for one turn', () => {
            const B = duel();
            put(B, 'white', 'rook', 7, 6); put(B, 'black', 'rook', 0, 1); put(B, 'white', 'pawn', 4, 4); put(B, 'black', 'pawn', 5, 2);
            expect(R.cast(B, 'white', 'silence').hits).toHaveLength(R.heroPieces(B, 'black').length);
            R.pass(B);
            expect(R.canCast(B, 'black', 'bolt')).toBe('Silenced this turn');
            expect(R.aiCast(B, 'black')).toBeNull();
            R.pass(B);
            expect(R.canCast(B, 'white', 'bolt')).toBeNull();
            R.pass(B);
            expect(R.canCast(B, 'black', 'bolt')).toBeNull();
        });
        test('Silence undone by Clairvoyance never happened, and needs an enemy hero', () => {
            const B = duel();
            put(B, 'white', 'rook', 7, 6); put(B, 'black', 'rook', 0, 1);
            step(B); step(B);
            R.cast(B, 'white', 'silence');
            step(B); step(B);
            expect(R.cast(B, 'white', 'clairvoyance')).toBeTruthy();
            step(B);
            expect(R.canCast(B, 'black', 'bolt')).toBeNull();
            const W = R.start(R.create(side([{ cid: 'pawn', n: 4 }], { human: true, hero: lord() }), { name: 'Guards', army: [{ cid: 'pawn', n: 4 }] }));
            expect(R.canCast(W, W.attColor, 'silence')).toBe('No enemy hero to silence');
        });
        test('computer heroes swap a strong piece out of danger and silence now and then', () => {
            const B = duel({ spells: ['swap'] });
            const q = put(B, 'white', 'queen', 0, 3); put(B, 'white', 'pawn', 6, 5); put(B, 'black', 'rook', 0, 1);
            expect(R.aiCast(B, 'white')).toBeTruthy();
            expect([q.x, q.y]).toEqual([6, 5]);
            const S = duel({ spells: ['silence'] });
            put(S, 'white', 'rook', 7, 6); put(S, 'black', 'rook', 0, 1);
            const said = [];
            for (let i = 0; i < 4; i++) { said.push(!!R.aiCast(S, 'white')); R.pass(S); R.pass(S); }
            expect(said).toEqual([true, false, false, true]);
            S.sides.black.hero.mana = 0;
            expect(R.aiCast(S, 'white')).toBeNull();
        });
        test('Conscription adds 1 of the cheapest creature, plus 1 for every 5 Power, within Leadership, once a day', () => {
            const cast = o => { const G = game(), h = first(G); Object.assign(h, { name: 'Nobody', spells: ['conscription'], mana: 30, skills: { wisdom: 1 }, worn: [], army: [{ cid: 'rook', n: 1 }], lead: 60, pow: 0, ...o }); return { G, h, r: C.castMapSpell(G, h, 'conscription') }; };
            const cheap = f => { const gold = c => D.CREATURES[c].cost.gold; return f.tiers.every(c => gold(c) >= gold(f.tiers[0])); };
            for (const f of Object.values(D.FACTIONS)) expect([f.name, cheap(f)]).toEqual([f.name, true]);
            for (const [pow, n] of [[4, 1], [5, 2], [10, 3]]) {
                const { G, h, r } = cast({ pow });
                expect(r).toEqual({ ok: true, text: `Nobody casts Conscription and ${n} ${n === 1 ? 'Pawn joins' : 'Pawns join'} the army.` });
                expect(h.army).toEqual([{ cid: 'rook', n: 1 }, { cid: 'pawn', n }]);
                expect(h.mana).toBe(18);
                expect(C.castMapSpell(G, h, 'conscription')).toEqual({ ok: false, text: 'Only once a day.' });
                G.day++;
                expect(C.castMapSpell(G, h, 'conscription').ok).toBe(true);
            }
            expect(cast({ pow: 10, lead: 7 }).h.army[1]).toEqual({ cid: 'pawn', n: 2 });
            const full = cast({ lead: 5 });
            expect(full.r).toEqual({ ok: false, text: 'Not enough Leadership for Pawns.' });
            expect(full.h.mana).toBe(30);
            const seven = cast({ lead: 900, army: ['rook', 'queen', 'knight', 'bishop', 'pig', 'clown', 'ant'].map(cid => ({ cid, n: 1 })) });
            expect(seven.r.ok).toBe(false);
            expect(seven.h.mana).toBe(30);
        });
        test('Town Portal takes a hero to the free town they pick', () => {
            const G = game(), h = first(G), towns = Object.values(G.towns);
            for (const t of towns) t.owner = h.owner;
            Object.assign(h, { spells: ['townportal'], mana: 60, skills: { wisdom: 2 } });
            const free = C.portalTowns(G, h), far = free[free.length - 1];
            expect(free.length).toBeGreaterThan(1);
            expect(C.castMapSpell(G, h, 'townportal').ok).toBe(false);
            const taken = towns.find(t => !free.includes(t));
            if (taken) expect(C.castMapSpell(G, h, 'townportal', taken.id).ok).toBe(false);
            expect(h.mana).toBe(60);
            expect(C.castMapSpell(G, h, 'townportal', far.id).ok).toBe(true);
            expect([h.x, h.y, h.mana]).toEqual([far.x, far.y, 40]);
        });
        test('Martyr takes whoever captures it along, for one enemy turn and never a hero', () => {
            const set = () => { const B = duel(); const r = put(B, 'white', 'rook', 0, 5), q = put(B, 'black', 'queen', 0, 1); put(B, 'black', 'pawn', 6, 1); put(B, 'white', 'clown', 7, 6); return { B, r, q }; };
            const a = set();
            expect(R.cast(a.B, 'white', 'martyr', { x: 0, y: 5 })).toBeTruthy();
            expect(has(R.targets(a.B, 'white', 'martyr'), 0, 5)).toBe(false);
            R.pass(a.B);
            // the computer knows
            const seen = JSONfn.parse(R.aiRequest(a.B, 'black', 0)).state.pieces.find(p => p.uid === a.r.uid);
            expect(typeof seen.afterThisPieceTaken).toBe('function');
            const got = R.move(a.B, { x: 0, y: 1 }, { x: 0, y: 5 });
            expect(got.martyr).toContain('Queen');
            expect(R.at(a.B, 0, 5)).toBeUndefined();
            expect([a.B.sides.white.fallen, a.B.sides.black.fallen]).toEqual([['rook'], ['queen']]);
            // too late
            const b = set();
            R.cast(b.B, 'white', 'martyr', { x: 0, y: 5 });
            R.pass(b.B); R.pass(b.B); R.pass(b.B);
            R.move(b.B, { x: 0, y: 1 }, { x: 0, y: 5 });
            expect(b.B.sides.black.fallen).toEqual([]);
            // heroes are immune
            const c = set(), k = R.heroPieces(c.B, 'black')[0];
            const next = [[-1, 0], [1, 0], [0, 1]].map(([x, y]) => [k.x + x, k.y + y]).find(([x, y]) => R.square(c.B, x, y) && !R.at(c.B, x, y));
            const m = put(c.B, 'white', 'clown', next[0], next[1]);
            R.cast(c.B, 'white', 'martyr', { x: m.x, y: m.y });
            R.pass(c.B);
            expect(R.move(c.B, { x: k.x, y: k.y }, { x: next[0], y: next[1] })).toBeTruthy();
            expect(R.at(c.B, next[0], next[1])).toBe(k);
            expect(c.B.sides.white.fallen).toEqual(['clown']);
        });
        test('Mana Leak drains 5 plus Power, never below nothing', () => {
            const B = duel({ pow: 4 }, { mana: 12 });
            put(B, 'white', 'rook', 7, 6); put(B, 'black', 'rook', 0, 1);
            for (const left of [3, 0]) {
                expect(R.cast(B, 'white', 'leak')).toBeTruthy();
                expect(B.sides.black.hero.mana).toBe(left);
                R.pass(B); R.pass(B);
            }
            expect(R.canCast(B, 'white', 'leak')).toBe('The enemy hero has no mana');
            expect(B.sides.white.hero.mana).toBe(30);
        });
        test('Mind Control turns a piece until the battle ends, and its owner loses it only if it falls', () => {
            const set = o => { const B = duel({ pow: 15, skills: { wisdom: 3 }, mana: 99, ...o }); put(B, 'white', 'rook', 7, 6); put(B, 'black', 'rook', 2, 2); put(B, 'black', 'pawn', 5, 2); put(B, 'black', 'pawn', 6, 7); return B; };
            const B = set(), was = R.boardValue(B, 'white'), foe = R.boardValue(B, 'black');
            expect(has(R.targets(set({ pow: 14 }), 'white', 'control'), 2, 2)).toBe(false);
            const k = R.heroPieces(B, 'black')[0];
            expect(has(R.targets(B, 'white', 'control'), k.x, k.y)).toBe(false);
            expect(R.cast(B, 'white', 'control', { x: 2, y: 2 })).toBeTruthy();
            const p = R.at(B, 2, 2);
            expect(p).toMatchObject({ color: 'white', icon: 'whiteRook.png', cid: null, stolen: 'rook' });
            expect([R.pieceValue(p), R.movesOf(B, p)]).toEqual([5, []]);
            expect([R.boardValue(B, 'white'), R.boardValue(B, 'black')]).toEqual([was, foe - 5]);
            R.pass(B);
            expect(R.move(B, { x: 5, y: 2 }, { x: 5, y: 3 })).toBeTruthy();
            expect(has(R.movesOf(B, p), 2, 3)).toBe(true);
            expect(B.sides.black.fallen).toEqual([]);
            // a Pawn marches the other way from then on, and falls for its owner
            const P = set();
            R.cast(P, 'white', 'control', { x: 5, y: 2 });
            const q = R.at(P, 5, 2);
            R.pass(P);
            put(P, 'black', 'queen', 5, 0);
            R.pass(P);
            expect(R.movesOf(P, q)).toEqual([{ x: 5, y: 1 }]);
            R.pass(P);
            expect(R.move(P, { x: 5, y: 0 }, { x: 5, y: 2 })).toBeTruthy();
            expect([P.sides.white.fallen, P.sides.black.fallen]).toEqual([[], ['pawn']]);
            // taken back by its owner
            const T = set();
            T.sides.black.hero.pow = 15; T.sides.black.hero.skills = { wisdom: 3 };
            R.cast(T, 'white', 'control', { x: 2, y: 2 });
            R.pass(T);
            expect(R.cast(T, 'black', 'control', { x: 2, y: 2 })).toBeTruthy();
            expect(R.at(T, 2, 2)).toMatchObject({ color: 'black', cid: 'rook' });
            expect(R.at(T, 2, 2).stolen).toBeUndefined();
        });
        test('Mass Haste hurries every piece worth 3 points or more but no hero, for 1 turn plus 1 for every 10 Power', () => {
            for (const [pow, turns] of [[9, 1], [10, 2], [20, 3]]) {
                const B = duel({ pow }), r = put(B, 'white', 'rook', 0, 5), h = put(B, 'white', 'horse', 6, 5), c = put(B, 'white', 'clown', 3, 5);
                put(B, 'black', 'rook', 2, 3); put(B, 'black', 'pawn', 7, 1);
                expect(R.cast(B, 'white', 'masshaste').hits).toHaveLength(2);
                expect([r, h, c, ...R.heroPieces(B, 'white')].map(p => R.hasteLeft(B, p))).toEqual([turns, turns, 0, 0]);
                expect(has(R.movesOf(B, r), 1, 4)).toBe(true);
                expect(has(R.movesOf(B, r), 2, 3)).toBe(false); // no captures
                for (let i = 1; i < turns; i++) { R.pass(B); R.pass(B); expect(has(R.movesOf(B, r), 1, 4)).toBe(true); }
                R.pass(B); R.pass(B);
                expect(has(R.movesOf(B, r), 1, 4)).toBe(false);
            }
            const B = duel();
            put(B, 'white', 'clown', 3, 5); put(B, 'black', 'pawn', 7, 1);
            expect(R.canCast(B, 'white', 'masshaste')).toBe('No piece worth 3 points');
        });
        test('a Polymorphed or promoted piece under Mind Control is what it really is', () => {
            const B = duel({ pow: 60, skills: { wisdom: 3 }, mana: 200 });
            put(B, 'white', 'rook', 7, 6); put(B, 'black', 'rook', 2, 2); put(B, 'black', 'pawn', 5, 3);
            const c = put(B, 'black', 'cyborg', 1, 5);
            R.cast(B, 'white', 'polymorph', { x: 2, y: 2 }); R.pass(B); R.pass(B);
            R.cast(B, 'white', 'control', { x: 2, y: 2 });
            expect(R.at(B, 2, 2)).toMatchObject({ icon: 'whiteRook.png', stolen: 'rook' });
            R.pass(B);
            R.move(B, { x: 1, y: 5 }, { x: 1, y: 7 });
            expect(R.at(B, 1, 7).uid).toBe(c.uid);
            R.cast(B, 'white', 'control', { x: 1, y: 7 });
            expect(R.at(B, 1, 7)).toMatchObject({ icon: 'whiteJuggernaut.png', stolen: 'cyborg' });
        });
        test('games saved with the old spells get the new ones', () => {
            const G = game({ hero: 'Aldous' }), h = first(G), t = Object.values(G.towns)[0];
            h.spells = ['bolt', 'ward', 'sight', 'blink', 'meteor'];
            t.spells = [['frost', 'sight', 'ward'], ['blink', 'march'], ['portal', 'rally']];
            C.renewSpells(G);
            expect(h.spells).toEqual(['bolt', 'haste', 'sight', 'blink', 'apocalypse']);
            expect(t.spells).toEqual([['ants', 'sight', 'haste'], ['freeze', 'fireball'], ['portal', 'revive']]);
            t.spells[2] = ['meteor', 'rally'];
            C.renewSpells(G);
            expect(t.spells[2]).toEqual(['apocalypse', 'revive']);
            t.spells[2] = ['portal'];
            C.renewSpells(G);
            expect(t.spells[2]).toEqual(['portal', 'revive']);
            const once = JSON.stringify(G);
            expect(JSON.stringify(C.renewSpells(G))).toBe(once);
            for (const o of Object.values(G.objects)) if (o.type === 'shrine') expect(D.SPELLS[o.spell]).toBeTruthy();
        });
    });
    test('opening moves cannot capture and do not pass the turn', () => {
        const B = R.start(R.create(side([{ cid: 'knight', n: 2 }], { human: true, hero: lord({ worn: ['hourglass'] }) }), side([{ cid: 'pawn', n: 5 }])));
        expect(B.quiet).toBe(1);
        for (let i = 0; i < 1; i++) { const m = R.allMoves(B, 'white')[0]; R.move(B, m.from, m.to); expect(B.state.turn).toBe('white'); }
        const m = R.allMoves(B, 'white')[0]; R.move(B, m.from, m.to);
        expect(B.state.turn).toBe('black');
    });
    test('the game AI plays both sides to the end, and its moves are legal here', async () => {
        const ai = createContext({ seed: 5 });
        const f = Object.values(D.FACTIONS);
        for (let g = 0; g < 5; g++) {
            const army = t => t.tiers.map((cid, i) => ({ cid, n: [4, 2, 2, 1, 1, 1][i] }));
            const B = R.start(R.create(side(army(f[g]), { human: true, hero: lord({ leader: f[g].captain }) }), g % 2 ? side([{ cid: 'spider', n: 4 }], { led: false }) : side(army(f[(g + 1) % 5]), { hero: lord({ leader: f[(g + 1) % 5].captain }) }), { walls: g % 4 }));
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
