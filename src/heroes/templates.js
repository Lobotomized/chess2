// Chess Lords: map templates. A template says which zones a map has, where they
// lie, what is in them and which ones are connected; core.js makes a different
// map from it every time. No DOM in here.
//
// { name, size, zones: [{ id, x, y, who, land, town, area, treasure, guards, mines }],
//   links: [{ a, b, guard, road }] }
// x and y are percent of the map, a and b are zone ids.
(function (root) {
    'use strict';
    const D = (typeof module !== 'undefined' && module.exports) ? require('./data.js') : root.HeroesData;

    const SIZES = { 36: 'Small', 48: 'Medium', 60: 'Large', 72: 'Extra large', 96: 'Huge', 120: 'Giant' };
    const MAX_ZONES = 12, MAX_PLAYERS = 4, MIN_OPEN = 45;
    // every choice an editor can offer, with the value used by the generator
    const WHO = { none: 'Nobody', any: 'Anyone', you: 'You', rival: 'A rival' };
    const AREA = { small: 0.8, normal: 1, large: 1.25 };
    const TREASURE = ['poor', 'normal', 'rich'];
    const GUARDS = { weak: 0.6, normal: 1, strong: 1.6 };
    const LINK_GUARDS = { none: 0, weak: 13, normal: 24, strong: 45 };
    const MINE_KINDS = ['wood', 'ore', 'rare', 'gold'];
    const MOST_MINES = { wood: 3, ore: 3, rare: 4, gold: 3 };
    const USUAL_MINES = { poor: { wood: 1, ore: 1, rare: 0, gold: 0 }, normal: { wood: 1, ore: 1, rare: 2, gold: 1 }, rich: { wood: 0, ore: 0, rare: 1, gold: 1 } };
    const lands = () => ['any', 'sand', ...Object.keys(D.FACTIONS)];

    const oneOf = (v, list, usual) => (list.includes(v) ? v : usual);
    const whole = (v, lo, hi, usual) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : usual);

    function makeZone(z) {
        const treasure = oneOf(z.treasure, TREASURE, 'normal'), who = oneOf(z.who, Object.keys(WHO), 'none');
        const mines = {};
        for (const k of MINE_KINDS) mines[k] = whole((z.mines || {})[k], 0, MOST_MINES[k], USUAL_MINES[treasure][k]);
        return {
            id: z.id, x: whole(z.x, 0, 100, 50), y: whole(z.y, 0, 100, 50), who, land: oneOf(z.land, lands(), 'any'),
            town: who !== 'none' || z.town !== false, area: oneOf(z.area, Object.keys(AREA), 'normal'), treasure,
            guards: oneOf(z.guards, Object.keys(GUARDS), 'normal'), mines,
        };
    }
    // Takes anything, such as a pasted code, and gives back a template with only
    // known values in it, or null when it is not a template at all.
    function normalize(raw) {
        if (!raw || typeof raw !== 'object' || !Array.isArray(raw.zones)) return null;
        const zones = [], links = [], taken = new Set();
        for (const z of raw.zones.slice(0, MAX_ZONES)) {
            if (!z || typeof z !== 'object' || !Number.isInteger(z.id) || taken.has(z.id)) continue;
            taken.add(z.id);
            zones.push(makeZone(z));
        }
        if (!zones.length) return null;
        for (const l of Array.isArray(raw.links) ? raw.links.slice(0, 200) : []) {
            if (!l || l.a === l.b || !taken.has(l.a) || !taken.has(l.b) || findLink(links, l.a, l.b)) continue;
            links.push({ a: l.a, b: l.b, guard: oneOf(l.guard, Object.keys(LINK_GUARDS), 'normal'), road: l.road !== false });
        }
        return {
            name: (typeof raw.name === 'string' && raw.name.trim().slice(0, 40)) || 'My template',
            size: SIZES[raw.size] ? +raw.size : 48, zones, links,
        };
    }
    const findLink = (links, a, b) => links.find(l => (l.a === a && l.b === b) || (l.a === b && l.b === a));
    const toCode = t => JSON.stringify(normalize(t));
    function fromCode(text) { try { return normalize(JSON.parse(text)); } catch (e) { return null; } }

    // Towns need room on every side, so no zone sits right at the edge.
    const tileOf = (t, z) => {
        const at = v => Math.min(t.size - 6, Math.max(5, Math.round(v / 100 * (t.size - 1))));
        return { x: at(z.x), y: at(z.y) };
    };

    // Which tile belongs to which zone. `border` tiles are the mountains between
    // zones: two open tiles of different zones never touch. `wob(x, y)` bends the borders.
    function layout(t, wob) {
        const N = t.size, zones = t.zones, at = zones.map(z => tileOf(t, z));
        const owner = new Array(N * N), border = new Array(N * N).fill(false);
        const bend = wob || (() => 0);
        for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
            let one = Infinity, two = Infinity, who = 0;
            for (let i = 0; i < zones.length; i++) {
                const d = Math.hypot(x - at[i].x + bend(y, i * 7), y - at[i].y + bend(x, i * 5)) / AREA[zones[i].area];
                if (d < one) { two = one; one = d; who = i; } else if (d < two) two = d;
            }
            owner[y * N + x] = who;
            border[y * N + x] = two - one < 1.9;
        }
        const near = (x, y, f) => {
            for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (x + i >= 0 && y + j >= 0 && x + i < N && y + j < N && f((y + j) * N + x + i)) return true;
            return false;
        };
        for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (near(x, y, k => owner[k] !== owner[y * N + x])) border[y * N + x] = true;
        // scraps that the middle of their zone cannot reach become mountains too
        const linked = new Uint8Array(N * N), open = zones.map(() => 0);
        at.forEach((p, i) => {
            const todo = [p.y * N + p.x];
            while (todo.length) {
                const k = todo.pop(), x = k % N, y = (k / N) | 0;
                if (linked[k] || border[k] || owner[k] !== i || x < 1 || y < 1 || x > N - 2 || y > N - 2) continue;
                linked[k] = 1; open[i]++;
                todo.push(k - 1, k + 1, k - N, k + N);
            }
        });
        for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) if (!linked[y * N + x]) border[y * N + x] = true;
        // how many tiles wide the border between two zones is, away from any third zone
        const shared = {};
        for (let y = 2; y < N - 2; y++) for (let x = 2; x < N - 2; x++) for (const [dx, dy] of [[1, 0], [0, 1]]) {
            const a = owner[y * N + x], b = owner[(y + dy) * N + x + dx];
            if (a === b) continue;
            const third = k => owner[k] !== a && owner[k] !== b;
            if (near(x, y, third) || near(x + dx, y + dy, third)) continue;
            const key = Math.min(a, b) + '-' + Math.max(a, b);
            shared[key] = (shared[key] || 0) + 1;
        }
        return { at, owner, border, open, touch: (a, b) => (shared[Math.min(a, b) + '-' + Math.max(a, b)] || 0) >= 3 };
    }

    // What the shape of the map makes impossible, as [{ zone | link, text }].
    function shapeProblems(t, L) {
        const out = [], N = t.size, index = id => t.zones.findIndex(z => z.id === id);
        t.zones.forEach((z, i) => {
            const { x, y } = L.at[i];
            let room = L.open[i] >= MIN_OPEN;
            for (let j = -1; j <= 2; j++) for (let k = -2; k <= 2; k++) if (L.owner[(y + j) * N + x + k] !== i || L.border[(y + j) * N + x + k]) room = false;
            if (!room) out.push({ zone: z.id, text: 'This zone has too little room. Move it away from the others or make it larger.' });
        });
        t.links.forEach(l => {
            if (!L.touch(index(l.a), index(l.b))) out.push({ link: l, text: 'These two zones do not touch, so they cannot be connected. Move them closer or remove the connection.' });
        });
        return out;
    }
    // Everything that keeps a template from being played.
    function problems(t, L) {
        const out = [], n = w => t.zones.filter(z => z.who === w).length;
        if (!n('any') && !n('you')) out.push({ text: 'You need a place to start. Pick a zone and set who starts there to You or Anyone.' });
        else if (maxOpponents(t) < 1) out.push({ text: 'A rival needs a place to start too. Pick another zone and set who starts there.' });
        out.push(...shapeProblems(t, L || layout(t)));
        const seen = new Set(), todo = t.zones.slice(0, 1).map(z => z.id);
        while (todo.length) {
            const id = todo.pop();
            if (seen.has(id)) continue;
            seen.add(id);
            for (const l of t.links) if (l.a === id) todo.push(l.b); else if (l.b === id) todo.push(l.a);
        }
        const start = t.zones.find(z => z.who !== 'none');
        const lost = t.zones.filter(z => (start && !seen.has(start.id) ? seen.has(z.id) : !seen.has(z.id)));
        for (const z of lost) out.push({ zone: z.id, text: 'No connections lead here from the rest of the map. Connect this zone to another.' });
        return out;
    }
    function maxOpponents(t) {
        const n = w => t.zones.filter(z => z.who === w).length;
        return Math.max(0, Math.min(MAX_PLAYERS - 1, n('rival') + n('any') - (n('you') ? 0 : 1)));
    }

    // ---- Templates that come with the game ----
    const zone = (id, x, y, o) => ({ id, x, y, ...o });
    const link = (a, b, guard, road) => ({ a, b, guard, road });
    const PRESETS = {
        crossroads: {
            name: 'Crossroads', size: 36,
            zones: [zone(1, 18, 18, { who: 'any' }), zone(2, 82, 18, { who: 'any' }), zone(3, 82, 82, { who: 'any' }), zone(4, 18, 82, { who: 'any' }), zone(5, 50, 50, { land: 'sand', treasure: 'rich', area: 'small' })],
            links: [link(1, 5, 'normal', true), link(2, 5, 'normal', true), link(3, 5, 'normal', true), link(4, 5, 'normal', true), link(1, 2, 'strong', false), link(2, 3, 'strong', false), link(3, 4, 'strong', false), link(4, 1, 'strong', false)],
        },
        longroad: {
            name: 'Long Road', size: 48,
            zones: [zone(1, 13, 50, { who: 'any' }), zone(2, 50, 14, {}), zone(3, 50, 86, {}), zone(4, 87, 50, { who: 'any' }), zone(5, 50, 50, { land: 'sand', treasure: 'rich', town: false, area: 'small', guards: 'strong' })],
            links: [link(1, 2, 'weak', true), link(1, 3, 'weak', true), link(4, 2, 'weak', true), link(4, 3, 'weak', true), link(2, 5, 'strong', false), link(3, 5, 'strong', false)],
        },
        crownlands: {
            name: 'Crownlands', size: 60,
            zones: [zone(1, 14, 14, { who: 'any' }), zone(2, 86, 14, { who: 'any' }), zone(3, 86, 86, { who: 'any' }), zone(4, 14, 86, { who: 'any' }),
                zone(5, 50, 14, { treasure: 'poor' }), zone(6, 86, 50, { treasure: 'poor' }), zone(7, 50, 86, { treasure: 'poor' }), zone(8, 14, 50, { treasure: 'poor' }), zone(9, 50, 50, { land: 'sand', treasure: 'rich' })],
            links: [link(1, 5, 'weak', true), link(5, 2, 'weak', true), link(2, 6, 'weak', true), link(6, 3, 'weak', true), link(3, 7, 'weak', true), link(7, 4, 'weak', true), link(4, 8, 'weak', true), link(8, 1, 'weak', true),
                link(5, 9, 'strong', true), link(6, 9, 'strong', true), link(7, 9, 'strong', true), link(8, 9, 'strong', true)],
        },
    };
    for (const k in PRESETS) PRESETS[k] = normalize(PRESETS[k]);
    // what the editor starts from
    const blank = () => normalize({
        name: 'My template', size: 36,
        zones: [zone(1, 17, 50, { who: 'you' }), zone(2, 50, 50, { treasure: 'rich' }), zone(3, 83, 50, { who: 'rival' })],
        links: [link(1, 2, 'normal', true), link(2, 3, 'normal', true)],
    });

    // ---- The standard map in the sizes above Large ----
    // Up to Large there are four corners around a rich middle, see core.js. Larger maps
    // keep the corners and the middle and have more lands in between, so that they are
    // as full as the others. `duel` puts two players in opposite corners.
    const GRID = { 72: 3, 96: 4, 120: 5 }; // lands along each side
    function standard(size) {
        const n = GRID[size], mid = (n - 1) / 2, zones = [], links = [];
        if (!n) return null;
        const add = (i, j, o) => zones.push({ i, j, ...makeZone({ id: zones.length + 1, x: (i + 0.5) / n * 100, y: (j + 0.5) / n * 100, ...o }) });
        for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
            if (Math.abs(i - mid) < 1 && Math.abs(j - mid) < 1) continue; // the middle takes four places when there is no single one
            const corner = i % (n - 1) === 0 && j % (n - 1) === 0;
            add(i, j, { who: corner ? 'any' : 'none', town: n < 5 || (i + j) % 2 === 0 });
        }
        add(mid, mid, { land: 'sand', treasure: 'rich' });
        const middle = zones[zones.length - 1];
        zones.forEach((a, p) => zones.slice(p + 1).forEach(b => {
            if (Math.hypot(a.i - b.i, a.j - b.j) < (b === middle && n === 4 ? 1.7 : 1.1)) links.push({ a: a.id, b: b.id, guard: b === middle ? 'strong' : 'normal', road: true });
        }));
        return { name: 'Standard', size, duel: true, zones: zones.map(({ i, j, ...z }) => z), links };
    }

    const api = { standard, SIZES, MAX_ZONES, WHO, AREA, TREASURE, GUARDS, LINK_GUARDS, MINE_KINDS, MOST_MINES, USUAL_MINES, PRESETS, lands, makeZone, normalize, findLink, toCode, fromCode, tileOf, layout, shapeProblems, problems, maxOpponents, blank };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.HeroesTemplates = api;
})(typeof self !== 'undefined' ? self : this);
