// Chess Lords: maps made by hand in the map editor. Here is what such a map holds,
// what may stand where, and what keeps it from being played; core.js starts games
// on it and mapUi.js is the editor. No DOM in here.
//
// { kind, v, name, about, size, terrain, obst, road, seats, goal, days, objects }
// terrain, obst and road hold one digit for each tile, row by row. An object stands
// on the tile it is entered from; `null`, 'any' and 0 leave something to chance.
(function (root) {
    'use strict';
    const node = typeof module !== 'undefined' && module.exports;
    const D = node ? require('./data.js') : root.HeroesData;

    const KIND = 'chess-lords-map';
    const SIZES = (node ? require('./templates.js') : root.HeroesTemplates).SIZES;
    const MAX_OBJECTS = 6000, STACKS = 7, MAX_LEVEL = 15;
    const WATER = 3, STRUCTURE = 9, SAND = 4; // sand is home to no race
    const SEATS = { both: 'You or the computer', you: 'You only', ai: 'Computer only' };
    const STRENGTH = { weak: 6, normal: 14, strong: 34 };
    const MOODS = { any: 'By chance', friendly: 'Always joins', never: 'Always fights' };
    const TIERS = [1, 2, 3, 4, 5];
    // Random things are decided when a game begins. Their level says among what: 0 is any level.
    // Creatures and their homes go by D.levelOf, artifacts by tier, and these by the lists here.
    const PLACES = {
        1: [{ type: 'well' }, { type: 'stables' }, { type: 'tower' }],
        2: [{ type: 'windmill' }, { type: 'waterwheel' }, { type: 'shrine' }],
        3: [{ type: 'stone' }, { type: 'hut' }, ...['pow', 'know', 'lead', 'log'].map(stat => ({ type: 'stat', stat }))],
    };
    const MINES = { 1: ['wood', 'ore'], 2: D.RARE, 3: ['gold'] };
    // What a random pile or treasure is worth in gold: few gems weigh up many logs.
    const LOOT = { 1: 750, 2: 1500, 3: 2500, 4: 4000, 5: 6000 };
    const lootLevel = worth => TIERS.reduce((a, b) => (Math.abs(LOOT[b] - worth) < Math.abs(LOOT[a] - worth) ? b : a));
    // what a town has when nothing else was chosen
    const START_TOWN = { own: ['hall1', 'tavern', 'dwell1'], neutral: ['hall1', 'tavern', 'dwell1', 'dwell2', 'fort'] };

    const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
    const known = (table, v, usual) => (typeof v === 'string' && has(table, v) ? v : usual);
    const whole = (v, lo, hi, usual) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : usual);
    const text = (v, most) => (typeof v === 'string' ? v.slice(0, most) : '');
    const seatOf = v => (Number.isInteger(v) && v >= 0 && v < 4 ? v : null);
    const HEROES = {}; // name -> race
    for (const f in D.FACTIONS) for (const h of D.FACTIONS[f].heroes) HEROES[h.name] = f;

    // An army somebody chose, or null for the usual one.
    function army(list) {
        if (!Array.isArray(list)) return null;
        const out = [];
        for (const a of list.slice(0, 50)) {
            if (!a || !known(D.CREATURES, a.cid)) continue;
            const old = out.find(q => q.cid === a.cid), n = whole(a.n, 1, 999, 1);
            if (old) old.n = Math.min(999, old.n + n); else if (out.length < STACKS) out.push({ cid: a.cid, n });
        }
        return out;
    }
    // ---- The buildings of a town ----
    const homesOf = race => D.FACTIONS[race].tiers.map((c, i) => 'dwell' + (i + 1));
    // `reqs(id)` lists what a building needs. The result holds every building needed for `list`,
    // and only the last step of each upgrade, as in a town built during a game.
    function withNeeds(list, reqs) {
        const all = new Set(), add = id => { if (all.has(id)) return; all.add(id); for (const r of reqs(id)) add(r); };
        add('hall1'); list.forEach(add);
        return [...all];
    }
    function settle(list, reqs) {
        const all = withNeeds(list, reqs);
        return all.filter(id => !all.some(q => D.BUILDINGS[q] && D.BUILDINGS[q].replaces === id));
    }

    // Everything that can be put on a map, with its properties made valid. `power` is how
    // strong creatures nobody chose are together, 0 for the usual, in the measure of STRENGTH.
    const power = v => whole(v, 0, 500, 0);
    const FIELDS = {
        town: o => ({ owner: seatOf(o.owner), race: known(D.FACTIONS, o.race, 'any'), name: text(o.name, 24), army: army(o.army), built: Array.isArray(o.built) ? [...new Set(o.built.filter(b => has(D.BUILDINGS, b) || /^dwell[1-6]$/.test(b)))] : null, land: !!o.land, power: power(o.power) }),
        hero: o => ({ owner: seatOf(o.owner) || 0, name: known(HEROES, o.name, ''), level: whole(o.level, 1, MAX_LEVEL, 1), army: army(o.army), arts: Array.isArray(o.arts) ? o.arts.filter(a => known(D.ARTIFACTS, a)).slice(0, 12) : [] }),
        monster: o => { const a = army(o.army); return { army: a && a.length ? a : null, strength: known(STRENGTH, o.strength, 'normal'), level: whole(o.level, 0, 5, 0), power: power(o.power), mood: known(MOODS, o.mood, 'any'), still: !!o.still }; },
        mine: o => ({ res: D.RESOURCES.includes(o.res) || o.res === 'any' ? o.res : 'wood', level: whole(o.level, 0, 3, 0), owner: seatOf(o.owner) }),
        dwelling: o => ({ cid: o.cid === 'any' ? 'any' : known(D.CREATURES, o.cid, 'pawn'), level: whole(o.level, 0, 5, 0), owner: seatOf(o.owner) }),
        resource: o => ({ res: D.RESOURCES.includes(o.res) ? o.res : 'any', n: whole(o.n, 0, 50000, 0), level: whole(o.level, 0, 5, 0) }),
        chest: o => ({ gold: whole(o.gold, 0, 20000, 0) }),
        campfire: () => ({}),
        treasure: o => ({ level: whole(o.level, 0, 5, 0) }),
        place: o => ({ level: whole(o.level, 0, 3, 0) }),
        artifact: o => ({ art: known(D.ARTIFACTS, o.art, 'any'), tier: whole(o.tier, 0, 5, 0) }),
        vault: o => { const a = army(o.army); return { army: a && a.length ? a : null, level: whole(o.level, 0, 5, 0), power: power(o.power), gold: whole(o.gold, 0, 50000, 2500), art: known(D.ARTIFACTS, o.art, 'any'), tier: whole(o.tier, 0, 5, 0) }; },
        utopia: o => ({ n: Number.isFinite(o.n) && o.n >= D.UTOPIA.least ? whole(o.n, 0, D.UTOPIA.most, 0) : 0 }), // dragons, 0 for by chance
        stat: o => ({ stat: ['pow', 'know', 'lead', 'log'].includes(o.stat) ? o.stat : 'pow' }),
        shrine: o => ({ spell: known(D.SPELLS, o.spell, 'any') }),
        hut: o => ({ skill: known(D.SKILLS, o.skill, 'any') }),
        sign: o => ({ text: text(o.text, 300) }),
        stone: () => ({}), windmill: () => ({}), waterwheel: () => ({}), well: () => ({}), stables: () => ({}), tower: () => ({}),
    };
    const makeObject = o => ({ type: o.type, x: o.x, y: o.y, ...FIELDS[o.type](o) });

    // ---- What stands where ----
    const LOOSE = ['monster', 'resource', 'chest', 'artifact', 'campfire', 'treasure', 'hero', 'sign'];
    // The tiles behind the entrance that an object fills, as steps from it.
    const solid = type => (type === 'town' ? [[-1, 0], [1, 0], [-1, -1], [0, -1], [1, -1]] : LOOSE.includes(type) ? [] : [[0, -1]]);
    // tile -> { o: the object, door: whether it is entered here }. A hero may stand in the gate of a town.
    function occupancy(map) {
        const N = map.size, at = new Map(), heroes = new Map();
        for (const o of map.objects) {
            if (o.type === 'hero') { heroes.set(o.y * N + o.x, o); continue; }
            at.set(o.y * N + o.x, { o, door: true });
            for (const [i, j] of solid(o.type)) at.set((o.y + j) * N + o.x + i, { o, door: false });
        }
        return { at, heroes };
    }
    // Whether an object of this kind can stand at (x, y). `self` is one that is being moved.
    function fits(map, type, x, y, self, occ) {
        const N = map.size, { at, heroes } = occ || occupancy(map), inside = (a, b) => a >= 0 && b >= 0 && a < N && b < N;
        if (!inside(x, y)) return false;
        for (const [i, j] of [[0, 0], ...solid(type)]) {
            const a = x + i, b = y + j, k = b * N + a;
            if (!inside(a, b)) return false;
            const h = heroes.get(k), q = at.get(k);
            if (h && h !== self && !(type === 'town' && !i && !j)) return false;
            if (q && q.o !== self && !(type === 'hero' && q.door && q.o.type === 'town')) return false;
        }
        return true;
    }
    // Trees, rocks and water give way to an object.
    function clearFor(map, o) { for (const [i, j] of [[0, 0], ...solid(o.type)]) map.obst[(o.y + j) * map.size + o.x + i] = 0; }

    // ---- The map as a whole ----
    // The editor works on arrays, a saved map has strings.
    function blank(size, land) {
        const n = size * size;
        return { kind: KIND, name: 'My map', about: '', size, terrain: new Array(n).fill(land || 0), obst: new Array(n).fill(0), road: new Array(n).fill(0), seats: ['both', 'both', 'both', 'both'], goal: null, days: 0, objects: [] };
    }
    const pack = map => ({ v: 1, ...map, terrain: map.terrain.join(''), obst: map.obst.join(''), road: map.road.join('') });
    // Takes anything, such as an opened file, and gives back a map with only known values
    // in it, or null when it is not a map.
    function normalize(raw) {
        if (!raw || typeof raw !== 'object' || raw.kind !== KIND || !has(SIZES, raw.size) || !Array.isArray(raw.objects)) return null;
        const size = +raw.size, n = size * size;
        const digits = (v, most) => { const s = Array.isArray(v) ? v : typeof v === 'string' ? v.split('') : []; return s.length === n ? s.map(c => (+c >= 0 && +c <= most ? Math.floor(+c) : 0)) : null; };
        const terrain = digits(raw.terrain, D.TERRAINS.length - 1), obst = digits(raw.obst, 4), road = digits(raw.road, 1);
        if (!terrain || !obst || !road) return null;
        const map = {
            kind: KIND, name: text(raw.name, 40).trim() || 'My map', about: text(raw.about, 600), size, terrain, obst, road,
            seats: [0, 1, 2, 3].map(i => known(SEATS, (raw.seats || [])[i], 'both')), goal: null, days: whole(raw.days, 0, 999, 0), objects: [],
        };
        for (const o of raw.objects.slice(0, MAX_OBJECTS)) {
            if (!o || typeof o.type !== 'string' || !has(FIELDS, o.type) || !Number.isInteger(o.x) || !Number.isInteger(o.y) || o.x < 0 || o.y < 0 || o.x >= size || o.y >= size) continue;
            map.objects.push(makeObject(o));
        }
        // two things on one tile: the first one stays
        const N = size, taken = new Set(), gates = new Set(), men = new Set();
        map.objects = map.objects.filter(o => o.type !== 'hero').filter(o => {
            const tiles = [[0, 0], ...solid(o.type)].map(([i, j]) => [o.x + i, o.y + j]);
            if (tiles.some(([x, y]) => x < 0 || y < 0 || x >= N || y >= N || taken.has(y * N + x))) return false;
            tiles.forEach(([x, y]) => taken.add(y * N + x));
            if (o.type === 'town') gates.add(o.y * N + o.x);
            return true;
        }).concat(map.objects.filter(o => {
            const k = o.y * N + o.x;
            if (o.type !== 'hero' || men.has(k) || (taken.has(k) && !gates.has(k))) return false;
            men.add(k);
            return true;
        }));
        map.objects.forEach(o => clearFor(map, o));
        const g = raw.goal;
        if (g && g.type === 'town' && Number.isInteger(g.x) && map.objects.some(o => o.type === 'town' && o.x === g.x && o.y === g.y)) map.goal = { type: 'town', x: g.x, y: g.y };
        if (g && g.type === 'art' && known(D.ARTIFACTS, g.art)) map.goal = { type: 'art', art: g.art };
        return map;
    }
    function fromText(s) { try { return normalize(JSON.parse(s)); } catch (e) { return null; } }

    // ---- Players ----
    // The colors that own a town or a hero take part.
    const active = map => [0, 1, 2, 3].filter(i => map.objects.some(o => (o.type === 'town' || o.type === 'hero') && o.owner === i));
    const open = map => active(map).filter(i => map.seats[i] !== 'ai');
    // What the map fixes for the player of a color: a race, and whether the heroes are on the map already.
    function seatInfo(map, i) {
        const towns = map.objects.filter(o => o.type === 'town' && o.owner === i), heroes = map.objects.filter(o => o.type === 'hero' && o.owner === i);
        const town = towns.find(t => t.race !== 'any'), hero = heroes.find(h => h.name);
        return { race: town ? town.race : hero ? HEROES[hero.name] : null, heroes: heroes.length, towns: towns.length, free: !heroes.length || heroes.some(h => !h.name) };
    }
    // The game needs a tile next to every entrance, and a way from the first player to it.
    function reached(map) {
        const N = map.size, { at } = occupancy(map), hit = new Uint8Array(N * N), todo = [];
        const start = map.objects.find(o => (o.type === 'town' || o.type === 'hero') && o.owner !== null);
        if (start) todo.push(start.y * N + start.x);
        const first = todo[0];
        while (todo.length) {
            const k = todo.pop(), q = at.get(k);
            if (hit[k] || map.obst[k] || (q && !q.door)) continue;
            hit[k] = 1;
            if (q && k !== first && !['monster', 'resource', 'chest', 'campfire', 'treasure', 'artifact'].includes(q.o.type)) continue; // buildings end a walk
            const x = k % N, y = (k / N) | 0;
            for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (x + i >= 0 && y + j >= 0 && x + i < N && y + j < N) todo.push(k + j * N + i);
        }
        return hit;
    }
    // Errors keep a map from being played, warnings do not. `o` is the object it is about.
    function problems(map) {
        const errors = [], warnings = [], seats = active(map), color = i => D.PLAYER_COLORS[i].name, N = map.size;
        if (seats.length < 2) errors.push({ text: 'At least two players need a town or a hero. Place towns and give them to different colors.' });
        if (seats.length && !open(map).length) errors.push({ text: 'You cannot play any of the colors. Open Map settings and let yourself play one.' });
        if (seats.filter(i => map.seats[i] === 'you').length > 1) errors.push({ text: 'Two colors are set to You only, but there is only one of you. Change one in Map settings.' });
        const names = new Set();
        for (const o of map.objects.filter(q => q.type === 'hero')) {
            if (o.name && names.has(o.name)) errors.push({ o, text: `${o.name} is on the map twice.` });
            names.add(o.name);
            const t = map.objects.find(q => q.type === 'town' && q.x === o.x && q.y === o.y);
            if (t && t.owner !== o.owner) errors.push({ o, text: 'A hero stands in a town of somebody else.' });
            if (o.army && !o.army.length) errors.push({ o, text: 'This hero has no creatures. Give them at least one.' });
        }
        for (const i of seats) {
            if (map.objects.filter(o => o.type === 'hero' && o.owner === i).length > 5) errors.push({ text: `${color(i)} has more than 5 heroes.` });
            const s = seatInfo(map, i);
            if (!s.towns) warnings.push({ text: `${color(i)} has no town, and loses after 7 days without one.` });
        }
        const goal = map.goal && map.goal.type === 'art' && !map.objects.some(o => o.art === map.goal.art || (o.arts && o.arts.includes(map.goal.art)));
        if (goal) warnings.push({ text: `${D.ARTIFACTS[map.goal.art].name} wins the map, but it is nowhere on it.` });
        if (seats.length) {
            const hit = reached(map), lost = map.objects.filter(o => !hit[o.y * N + o.x]);
            for (const o of lost.filter(q => (q.type === 'town' || q.type === 'hero') && q.owner !== null)) warnings.push({ o, text: `${color(o.owner)} is cut off from the other players here.` });
            const rest = lost.filter(q => !((q.type === 'town' || q.type === 'hero') && q.owner !== null));
            if (rest.length) warnings.push({ o: rest[0], text: `${rest.length} ${rest.length === 1 ? 'thing' : 'things'} on the map cannot be reached.` });
        }
        return { errors, warnings };
    }

    const strengthOf = list => list.reduce((a, b) => a + b.n * D.CREATURES[b.cid].value, 0);
    // The same map, with everything on it left to chance: each thing becomes a random one of
    // its level. What belongs to a player's start stays, and so does what the map is won by.
    function randomize(map) {
        const main = list => D.levelOf(list.reduce((a, b) => (strengthOf([b]) > strengthOf([a]) ? b : a)).cid);
        const troop = o => (o.army ? { army: null, level: main(o.army), power: Math.max(1, Math.round(strengthOf(o.army))) } : {});
        const wins = art => art !== 'any' && map.goal && map.goal.art === art, art = o => (o.art === 'any' || wins(o.art) ? {} : { art: 'any', tier: D.ARTIFACTS[o.art].tier });
        const levelIn = (table, hit) => +Object.keys(table).find(l => table[l].some(hit));
        const turn = o => {
            switch (o.type) {
                case 'town': return o.owner === null ? { race: 'any', name: '', ...(o.army ? { army: null, power: Math.round(strengthOf(o.army)) } : {}), land: map.terrain[o.y * map.size + o.x] !== SAND } : { land: o.race === 'any' };
                case 'monster': return troop(o);
                case 'vault': return { ...troop(o), ...art(o) };
                case 'utopia': return { n: 0 };
                case 'artifact': return art(o);
                case 'mine': return o.res === 'any' ? {} : { res: 'any', level: levelIn(MINES, r => r === o.res) };
                case 'dwelling': return o.cid === 'any' ? {} : { cid: 'any', level: D.levelOf(o.cid) };
                case 'resource': return o.res === 'any' ? {} : { res: 'any', n: 0, level: lootLevel(o.n ? o.n * D.WORTH[o.res] : o.res === 'gold' ? 750 : 1500) };
                case 'chest': return { type: 'treasure', level: lootLevel(o.gold || 1500) };
                case 'campfire': return { type: 'treasure', level: 2 };
                default: { const level = levelIn(PLACES, p => p.type === o.type); return level ? { type: 'place', level } : {}; }
            }
        };
        return { ...map, objects: map.objects.map(o => makeObject({ ...o, ...turn(o) })) };
    }

    // A map out of a game that has just begun, to go on from a random one.
    function fromGame(G) {
        const map = blank(G.size), seat = p => (p === null || p === undefined ? null : G.players[p].color);
        map.terrain = G.terrain.slice(); map.road = G.road.slice(); map.obst = G.obst.map(o => (o === STRUCTURE ? 0 : o));
        for (const o of Object.values(G.objects)) {
            const t = o.type === 'town' && G.towns[o.town];
            map.objects.push(makeObject(t ? { type: 'town', x: o.x, y: o.y, owner: seat(t.owner), race: t.owner === null ? t.faction : 'any', power: t.owner === null ? Math.round(strengthOf(t.garrison)) : 0 }
                : { ...o, owner: seat(o.owner), ...(o.loot ? { gold: o.loot.gold } : {}), ...(o.type === 'utopia' ? { n: o.army[0].n } : {}) }));
        }
        return map;
    }

    const api = { KIND, SIZES, WATER, SEATS, STRENGTH, MOODS, TIERS, MAX_LEVEL, MAX_OBJECTS, STACKS, HEROES, START_TOWN, homesOf, withNeeds, settle, makeObject, solid, occupancy, fits, clearFor, blank, pack, normalize, fromText, active, open, seatInfo, problems, fromGame, randomize, PLACES, MINES, LOOT, SAND };
    if (node) module.exports = api;
    else root.HeroesMaps = api;
})(typeof self !== 'undefined' ? self : this);
