// Chess Lords: the map editor. Paint the land, put towns, heroes, creatures and
// treasure on it, set what they are like, then save and play that very map.
// The screen follows the map editor of Heroes 3: menus and a toolbar on top, the map
// with rulers and scrollbars, and the overview above palettes of pictures on the right.
(function (root) {
    'use strict';
    const D = root.HeroesData, C = root.HeroesCore, M = root.HeroesMaps, T = root.HeroesTemplates, A = root.HeroesArt, U = root.HeroesCommon;
    const { $, esc, ask, dialog, toast } = U;
    const KEY = 'chesslords-maps';
    const cap = s => s[0].toUpperCase() + s.slice(1);

    // ---- Kept in this browser: { id: map } ----
    let kept = null, keptText = null;
    function mine() {
        let s = null;
        try { s = localStorage.getItem(KEY); } catch (e) { /* storage blocked */ }
        if (s === keptText && kept) return kept;
        kept = {}; keptText = s;
        try { for (const [id, m] of Object.entries(JSON.parse(s) || {})) { const n = M.normalize(m); if (n) kept[id] = n; } } catch (e) { /* broken */ }
        return kept;
    }
    function store(all) { try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(Object.entries(all).map(([k, m]) => [k, M.pack(m)])))); return true; } catch (e) { return false; } }
    // Maps that come with the game. Editing one makes a copy.
    const PRESETS = Object.fromEntries(Object.entries(root.HeroesMapPresets).map(([id, m]) => [id, M.normalize(m)]));
    const isPreset = id => Object.prototype.hasOwnProperty.call(PRESETS, id);
    const get = id => (isPreset(id) ? PRESETS[id] : mine()[id] || null);
    function put(id, map) {
        const key = id || 'map' + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36);
        return store({ ...mine(), [key]: map }) ? key : null;
    }
    function remove(id) { const all = { ...mine() }; delete all[id]; return store(all); }

    // ---- Files ----
    function download(map) {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([JSON.stringify(M.pack(map))], { type: 'application/json' }));
        a.download = (map.name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'map') + '.chesslords.json';
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }
    // Lets the person pick a file. Resolves with the map in it, or null.
    function openFile() {
        return new Promise(done => {
            const f = document.createElement('input');
            f.type = 'file'; f.accept = '.json,application/json';
            f.addEventListener('cancel', () => done(null));
            f.addEventListener('change', async () => {
                const file = f.files[0], map = file && file.size < 4e6 ? M.fromText(await file.text()) : null;
                if (file && !map) toast('This file is not a Chess Lords map.', 4000);
                done(map);
            });
            f.click();
        });
    }

    // ---- Pictures ----
    const flagOf = owner => (owner === null || owner === undefined ? '#cfc4ae' : D.PLAYER_COLORS[owner].hex);
    // The map from far away, one square for each tile
    function drawSmall(canvas, map, q) {
        const N = map.size, g = canvas.getContext('2d');
        if (canvas.width !== N * q) canvas.width = canvas.height = N * q;
        for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
            const i = y * N + x, L = A.LAND[map.terrain[i]];
            g.fillStyle = map.obst[i] === M.WATER ? '#4c8fb8' : map.obst[i] ? L.leaf : map.road[i] ? '#d3b283' : L.base;
            g.fillRect(x * q, y * q, q, q);
        }
        const far = Math.max(1, N / 60); // marks stay as large on a larger map
        const mark = (o, size) => { const s = Math.round(size * far); g.fillStyle = '#000'; g.fillRect(o.x * q - s, o.y * q - s, q + 2 * s, q + 2 * s); g.fillStyle = flagOf(o.owner); g.fillRect(o.x * q - s + 1, o.y * q - s + 1, q + 2 * s - 2, q + 2 * s - 2); };
        for (const o of map.objects) if (o.type === 'mine') mark(o, 1);
        for (const o of map.objects) if (o.type === 'town') mark(o, 4); else if (o.type === 'hero') mark(o, 2);
    }
    function thumb(map) { const c = document.createElement('canvas'); drawSmall(c, map, 4); return c.toDataURL(); }

    const heroIcons = o => D.LEADERS[o.name ? D.FACTIONS[M.HEROES[o.name]].heroes.find(h => h.name === o.name).leader : 'king'].icons;
    // One object with its entrance on tile (x, y); t is the size of a tile
    function drawThing(g, o, x, y, t) {
        const k = t / A.T, cx = (x + .5) * t, by = (y + 1) * t;
        const at = (s, dy, sc) => { const q = k * (sc || 1); g.drawImage(s.c, cx - s.w * q / 2, by + (dy || 0) * t - s.h * q, s.w * q, s.h * q); };
        const flag = (fx, fy, size, color) => {
            g.lineJoin = 'round'; g.strokeStyle = A.INK; g.lineWidth = Math.max(1.2, t * .04);
            g.beginPath(); g.moveTo(fx, fy); g.lineTo(fx, fy - size * .5); g.stroke();
            g.fillStyle = color; g.beginPath(); g.moveTo(fx, fy - size * .5); g.lineTo(fx + size * .32, fy - size * .39); g.lineTo(fx, fy - size * .27); g.closePath(); g.fill(); g.stroke();
        };
        // something that is only decided when the game begins
        const chance = (px, py, size) => { g.font = `${t * size}px 'Lilita One', sans-serif`; g.textAlign = 'center'; g.lineJoin = 'round'; g.lineWidth = t * .1; g.strokeStyle = A.INK; g.strokeText('?', px, py); g.fillStyle = '#f7c948'; g.fillText('?', px, py); };
        const level = (n, px, py) => {
            if (!n) return;
            const r = t * .2;
            g.fillStyle = '#7a1f2b'; g.strokeStyle = '#fff'; g.lineWidth = Math.max(1, t * .035); g.beginPath(); g.arc(px, py, r, 0, 7); g.fill(); g.stroke();
            g.fillStyle = '#fff'; g.font = `${t * .3}px 'Lilita One', sans-serif`; g.textAlign = 'center'; g.fillText(n, px, py + t * .105);
        };
        switch (o.type) {
            case 'town': at(A.town(o.race === 'any' ? 'classic' : o.race, 1), .12, .98); if (o.race === 'any') chance(cx, by - t * .75, .8); flag(cx + t * .95, by - t * .05, t, flagOf(o.owner)); break;
            case 'hero':
                g.fillStyle = flagOf(o.owner); g.strokeStyle = A.INK; g.lineWidth = t * .045; g.beginPath(); g.ellipse(cx, by - t * .12, t * .42, t * .16, 0, 0, 7); g.fill(); g.stroke();
                flag(cx + t * .3, by - t * .18, t * 1.75, flagOf(o.owner));
                A.drawPieces(g, heroIcons(o), 'white', cx, by - t * .12, t * .86, t * 1.02);
                if (!o.name) chance(cx, by - t * .2, .6);
                break;
            case 'monster':
                g.fillStyle = 'rgba(20,10,5,.28)'; g.beginPath(); g.ellipse(cx, by - t * .08, t * .34, t * .1, 0, 0, 7); g.fill();
                if (o.army) A.drawPiece(g, D.CREATURES[o.army[0].cid].icon, 'black', cx, by - t * .05, t * .95, t * 1.02);
                else { g.globalAlpha *= .55; A.drawPiece(g, D.CREATURES.pawn.icon, 'black', cx, by - t * .05, t * .95, t * 1.02); g.globalAlpha /= .55; chance(cx, by - t * .2, .8); level(o.level, cx + t * .3, by - t * .8); }
                break;
            case 'mine': at(A.mine(o.res === 'any' ? M.MINES[o.level || 1][0] : o.res), .05, .98); if (o.res === 'any') { chance(cx, by - t * .35, .85); level(o.level, cx + t * .55, by - t * 1.2); } flag(cx + t * .5, by - t * .05, t, flagOf(o.owner)); break;
            case 'dwelling': if (o.cid === 'any') { at(A.site({ ...o, cid: 'pawn', big: o.level > 3 }), .05); chance(cx, by - t * .35, .85); level(o.level, cx + t * .55, by - t * 1.2); break; } at(A.site({ ...o, big: D.CREATURES[o.cid].value >= 4 }), .05); A.drawPiece(g, D.CREATURES[o.cid].icon, 'white', cx + t * .42, by, t * .46, t * .5); break;
            case 'resource': if (o.res === 'any') { at(A.resource('wood'), 0, 1.1); chance(cx, by - t * .15, .7); level(o.level, cx + t * .32, by - t * .65); } else at(A.resource(o.res), 0, 1.1); break;
            case 'chest': at(A.chest()); break;
            case 'treasure': at(A.chest()); chance(cx, by - t * .15, .7); level(o.level, cx + t * .32, by - t * .75); break;
            case 'place': at(A.site({ type: M.PLACES[o.level || 1][0].type }), .05); chance(cx, by - t * .35, .85); level(o.level, cx + t * .5, by - t * 1.2); break;
            case 'campfire': at(A.campfire(), 0, .95); break;
            case 'artifact':
                g.fillStyle = 'rgba(255,244,190,.55)'; g.beginPath(); g.arc(cx, by - t * .42, t * .42, 0, 7); g.fill();
                if (o.art === 'any') { chance(cx, by - t * .15, .85); level(o.tier, cx + t * .32, by - t * .75); } else at(A.artifact(o.art));
                break;
            default: at(A.site(o), .05);
        }
    }
    function picOf(o) {
        const c = document.createElement('canvas'), wide = o.type === 'town' ? 3 : o.type === 'hero' ? 1.7 : M.solid(o.type).length ? 2 : 1.4;
        c.width = c.height = 120;
        const g = c.getContext('2d'), t = c.width / wide;
        g.translate(0, -t * .15);
        drawThing(g, o, wide / 2 - .5, wide - 1, t);
        return c.toDataURL();
    }

    // ---- What an object is called ----
    const PLACES = { stone: 'Standing Stone', windmill: 'Windmill', waterwheel: 'Water Wheel', well: 'Old Well', stables: 'Stables', tower: 'Lookout Tower', shrine: 'Shrine', hut: 'Hermit\'s Hut', vault: 'Vault', utopia: 'Dragon Utopia', sign: 'Sign' };
    const chanceOf = (what, level) => (level ? `Random ${what}, level ${level}` : `Random ${what}`);
    function nameOf(o) {
        switch (o.type) {
            case 'town': return o.name || (o.race === 'any' ? 'Town' : `${D.FACTIONS[o.race].name} town`);
            case 'hero': return o.name || 'Hero';
            case 'monster': return o.army ? o.army.map(a => `${a.n} ${a.n > 1 ? D.CREATURES[a.cid].plural : D.CREATURES[a.cid].name}`).join(', ') : o.level ? chanceOf('creatures', o.level) : `Random creatures, ${o.power ? `strength ${o.power}` : o.strength}`;
            case 'mine': return o.res === 'any' ? chanceOf('mine', o.level) : C.MINES[o.res].name;
            case 'dwelling': return o.cid === 'any' ? chanceOf('dwelling', o.level) : `${D.CREATURES[o.cid].name} dwelling`;
            case 'resource': return o.res === 'any' ? chanceOf('resource', o.level) : cap(o.res);
            case 'treasure': return chanceOf('treasure', o.level);
            case 'place': return chanceOf('object', o.level);
            case 'chest': return 'Treasure chest';
            case 'campfire': return 'Campfire';
            case 'artifact': return o.art !== 'any' ? D.ARTIFACTS[o.art].name : chanceOf('item', o.tier);
            case 'stat': return C.STAT_SITES[o.stat];
            default: return PLACES[o.type];
        }
    }
    // What can be placed, by group
    const OWNED = ['town', 'hero', 'mine', 'dwelling'];
    const levels = (most, make) => [0, ...M.TIERS].filter(n => n <= most).map(make);
    const CHANCE = {
        creatures: levels(5, level => ({ type: 'monster', level })), items: levels(5, tier => ({ type: 'artifact', tier })), resources: levels(5, level => ({ type: 'resource', res: 'any', level })),
        treasure: levels(5, level => ({ type: 'treasure', level })), objects: levels(3, level => ({ type: 'place', level })), mines: levels(3, level => ({ type: 'mine', res: 'any', level })), dwellings: levels(5, level => ({ type: 'dwelling', cid: 'any', level })),
    };
    const HEADS = { creatures: 'Creatures', items: 'Items', resources: 'Resources', treasure: 'Treasure', objects: 'Objects', mines: 'Mines', dwellings: 'Dwellings' };
    const GROUPS = {
        Random: Object.keys(CHANCE).flatMap(k => CHANCE[k].map(o => ({ ...o, head: HEADS[k] }))),
        Towns: [{ type: 'town', race: 'any' }, ...Object.keys(D.FACTIONS).map(race => ({ type: 'town', race }))],
        Heroes: [{ type: 'hero' }, ...Object.keys(M.HEROES).map(name => ({ type: 'hero', name }))],
        Creatures: [...Object.keys(M.STRENGTH).map(strength => ({ type: 'monster', strength })), ...Object.keys(D.CREATURES).map(cid => ({ type: 'monster', army: [{ cid, n: Math.max(1, Math.round(14 / D.CREATURES[cid].value)) }] }))],
        Mines: D.RESOURCES.map(res => ({ type: 'mine', res })),
        Treasure: [...D.RESOURCES.map(res => ({ type: 'resource', res })), { type: 'chest' }, { type: 'campfire' }, { type: 'vault' }, { type: 'utopia' }],
        Artifacts: [...Object.keys(D.ARTIFACTS).sort((a, b) => D.ARTIFACTS[a].tier - D.ARTIFACTS[b].tier).map(art => ({ type: 'artifact', art }))],
        Places: [...Object.keys(C.STAT_SITES).map(stat => ({ type: 'stat', stat })), ...['stone', 'shrine', 'hut', 'well', 'stables', 'tower', 'windmill', 'waterwheel', 'sign'].map(type => ({ type }))],
        Dwellings: D.ROAMING.map(cid => ({ type: 'dwelling', cid })),
    };
    for (const k in GROUPS) GROUPS[k] = GROUPS[k].map(o => ({ ...M.makeObject({ x: 0, y: 0, owner: null, ...o }), ...(o.head ? { head: o.head } : {}) }));
    const BRUSHES = { land: 'Terrain', water: 'Water', road: 'Roads', wild: 'Obstacles', erase: 'Eraser' };
    // Toolbar pictures, 16 by 16
    const icon = d => `<svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="#111" stroke-width="1.2" stroke-linejoin="round">${d}</svg>`;
    const ICONS = {
        fresh: '<path d="M3 1.5h6.5L13 5v9.5H3z" fill="#fff"/><path d="M9.5 1.5V5H13"/>', open: '<path d="M1.5 13V3.5h4l1.5 2h6V7" fill="#f7d774"/><path d="M1.5 13 4 7h11l-2.5 6z" fill="#ffe79a"/>',
        save: '<path d="M2 2h11l1.5 1.5V14H2z" fill="#3f62c4"/><path d="M4.5 2h6v4h-6zM4 14V9h8v5" fill="#fff"/>', undo: '<path d="M5.5 3 2 6.5 5.5 10M2.5 6.5h7a4 4 0 0 1 0 7H6" stroke="#1d3fa8" stroke-width="1.9"/>',
        redo: '<path d="M10.5 3 14 6.5 10.5 10M13.5 6.5h-7a4 4 0 0 0 0 7H10" stroke="#1d3fa8" stroke-width="1.9"/>', copy: '<path d="M2 2h7v9H2z" fill="#fff"/><path d="M6 5h8v9.5H6z" fill="#fff"/><path d="M8 8h4M8 10.5h4"/>',
        delete: '<path d="m3 3 10 10M13 3 3 13" stroke="#c21f1f" stroke-width="2.6"/>', props: '<path d="M2 2h12v12H2z" fill="#fff"/><path d="M2 2h12v3H2z" fill="#3f62c4"/><path d="M4.500 7.500h7M4.500 10h7"/>',
        arrow: '<path d="m4 1.500 8.500 8.500H8.700l2 4.300-1.900.8-2-4.300L4 13.500z" fill="#fff"/>', grid: '<path d="M2 2h12v12H2zM6 2v12M10 2v12M2 6h12M2 10h12"/>',
        blocked: '<circle cx="8" cy="8" r="6" fill="#fff" stroke="#c21f1f" stroke-width="2"/><path d="m4 4 8 8" stroke="#c21f1f" stroke-width="2"/>', in: '<circle cx="6.500" cy="6.500" r="4.500" fill="#d8f0ff"/><path d="m10 10 4.500 4.500" stroke-width="2.200"/><path d="M4.500 6.500h4M6.500 4.500v4"/>',
        out: '<circle cx="6.500" cy="6.500" r="4.500" fill="#d8f0ff"/><path d="m10 10 4.500 4.500" stroke-width="2.200"/><path d="M4.500 6.500h4"/>', check: '<path d="m2.500 8.500 3.500 4 7.500-9" stroke="#1c8a2c" stroke-width="2.600"/>',
        play: '<path d="M4 2.500 13 8l-9 5.500z" fill="#35b44a"/>', settings: '<path d="M2 3.500 6 2l4 1.500L14 2v10.500L10 14l-4-1.500L2 14z" fill="#cfe3a8"/><path d="M6 2v10.500M10 3.500V14"/>',
    };
    const WILD = { 1: 'Trees', 2: 'Mountains', 4: 'Rocks' };

    // ==== A new map ====
    // Resolves with a map, or null.
    function create() {
        const pick = { size: 48, from: 'empty', land: 0 };
        const d = dialog('', { cls: 'win' });
        const seg = (k, list) => `<div class="seg">${list.map(([v, l]) => `<button data-${k}="${v}" class="${String(pick[k]) === String(v) ? 'on' : ''}" aria-pressed="${String(pick[k]) === String(v)}">${l}</button>`).join('')}</div>`;
        const draw = () => {
            d.el.innerHTML = `<h2>New map</h2><div>Size${seg('size', Object.entries(M.SIZES).map(([v, l]) => [v, `${l}, ${v}×${v}`]))}</div>
                <div>Begin with${seg('from', [['empty', 'Empty land'], ['random', 'A random map']])}</div>
                ${pick.from === 'empty' ? `<div>Land<div class="swatches">${swatches(pick.land)}</div></div>` : '<p class="dim">A finished map for four players that you can change as you like.</p>'}
                <div class="row end"><button class="btn alt" data-close="">Go back</button><button class="btn" data-make>Create map</button></div>`;
        };
        d.el.addEventListener('click', e => {
            const b = e.target.closest('button');
            if (!b) return;
            if (b.dataset.size) pick.size = +b.dataset.size;
            if (b.dataset.from) pick.from = b.dataset.from;
            if (b.dataset.v !== undefined) pick.land = +b.dataset.v;
            if (b.dataset.make !== undefined) { d.close(pick.from === 'empty' ? M.blank(pick.size, pick.land) : { ...M.fromGame(C.newGame({ size: pick.size, opponents: 3 })), name: 'My map' }); return; }
            if (b.dataset.close === undefined) draw();
        });
        draw();
        return d.done.then(v => v || null);
    }
    const swatches = now => D.TERRAINS.map((t, i) => `<button class="swatch ${now === i ? 'on' : ''}" data-k="land" data-v="${i}" aria-pressed="${now === i}"><i style="background:${A.LAND[i].base}"></i>${t.name}</button>`).join('');

    // ==== The editor ====
    // Resolves with { id, play } once it is closed; id is null if nothing was saved.
    function edit(id, from) {
        const box = $('#mapEditor');
        let map = M.normalize(M.pack(from));
        let saved = id, result = null, clean = id ? JSON.stringify(M.pack(map)) : null;
        let tool = 'select', tab = 'land', brush = 2, land = 0, wild = 1, thick = false, wipe = 'all', owner = 0, item = null, again = false;
        let menu = null;          // the open menu: { list, x, y }
        let editing = null;       // the open Properties window: { before, d }
        let sel = null, clip = null, grid = false, blocked = false;
        let ground = A.ground(map), occ = M.occupancy(map);
        const cam = { x: 0, y: 0, t: 40 };
        let over = null;          // the tile under the mouse
        let clipAt = null;        // where a menu was opened, for Paste
        let moving = null;        // { o, x, y, dx, dy, on } while an object is dragged
        const undo = [], redo = [];
        const stop = new AbortController();
        let finish, alive = true, dirty = true;
        const done = new Promise(r => { finish = r; });
        const now = () => JSON.stringify(M.pack(map));
        const unsaved = () => now() !== clean;

        // name -> [label, icon, key]
        const ACTS = {
            fresh: ['New map', 'fresh'], open: ['Open a file', 'open'], save: ['Save', 'save', 'Ctrl+S'], saveAs: ['Save as a copy'], down: ['Download as a file'], play: ['Play this map', 'play'], close: ['Close the editor'],
            undo: ['Undo', 'undo', 'Ctrl+Z'], redo: ['Redo', 'redo', 'Ctrl+Y'], copy: ['Copy', 'copy', 'Ctrl+C'], paste: ['Paste', null, 'Ctrl+V'], delete: ['Delete', 'delete', 'Del'], props: ['Properties', 'props', 'Enter'],
            arrow: ['Select and move', 'arrow', 'Esc'], grid: ['Grid', 'grid', 'G'], blocked: ['Blocked tiles', 'blocked'], in: ['Zoom in', 'in', '+'], out: ['Zoom out', 'out', '−'], whole: ['Whole map'],
            settings: ['Map specifications', 'settings'], chance: ['Make everything random'], check: ['Check map', 'check'], help: ['How it works'],
        };
        const MENUS = {
            File: ['fresh', 'open', '-', 'save', 'saveAs', 'down', '-', 'play', '-', 'close'], Edit: ['undo', 'redo', '-', 'copy', 'paste', 'delete', '-', 'props'],
            View: ['grid', 'blocked', '-', 'in', 'out', 'whole'], Player: ['p0', 'p1', 'p2', 'p3', 'pnone'], Tools: ['arrow', '-', 'settings', 'check', '-', 'chance'], Help: ['help'],
        };
        D.PLAYER_COLORS.forEach((c, i) => { ACTS['p' + i] = [c.name]; }); ACTS.pnone = ['Nobody (neutral)'];
        const BAR = ['fresh', 'open', 'save', '|', 'undo', 'redo', '|', 'copy', 'delete', 'props', '|', 'arrow', 'grid', 'blocked', 'in', 'out', '|', 'settings', 'check', 'play'];
        box.innerHTML = `<div class="wtitle"><span class="mname"></span><button data-k="close" aria-label="Close the editor">×</button></div>
            <nav class="wmenus" aria-label="Menu">${Object.keys(MENUS).map(m => `<button data-k="menu" data-v="${m}" aria-haspopup="true">${m}</button>`).join('')}</nav>
            <div class="wbar" role="toolbar" aria-label="Tools">${BAR.map(b => (b === '|' ? '<i class="wsep"></i>' : `<button data-k="${b}" title="${ACTS[b][0]}${ACTS[b][2] ? ` (${ACTS[b][2]})` : ''}" aria-label="${ACTS[b][0]}">${icon(ICONS[ACTS[b][1]])}</button>`)).join('')}
                <i class="wsep"></i><span class="wowner" role="group" aria-label="New objects belong to">${[0, 1, 2, 3, null].map(i => `<button data-k="p${i === null ? 'none' : i}" title="New objects belong to ${i === null ? 'nobody' : D.PLAYER_COLORS[i].name}" aria-label="New objects belong to ${i === null ? 'nobody' : D.PLAYER_COLORS[i].name}"><i style="background:${flagOf(i)}"></i></button>`).join('')}</span></div>
            <div class="mstage"><canvas class="mview" tabindex="0" aria-label="The map. Arrow keys move the view."></canvas><div class="wscroll v" data-axis="y"><i></i></div><div class="wscroll h" data-axis="x"><i></i></div></div>
            <aside class="mside"><div class="wmini"><canvas class="mmini" aria-label="Map overview"></canvas></div><div class="wtabs" role="group" aria-label="Palettes"></div><div class="mpanel"></div></aside>
            <div class="wstatus" role="status"><span class="whint"></span><span class="mwhere"></span></div><div class="wpop" hidden></div>`;
        box.hidden = false;
        const view = $('.mview', box), g = view.getContext('2d'), mini = $('.mmini', box), panel = $('.mpanel', box), pop = $('.wpop', box);
        const RULE = 18, BAR_W = 16; // the rulers and the scrollbars around the map
        let VW = 0, VH = 0, dpr = 1;

        // ---- Changes, and taking them back ----
        function boxOf(a, b) {
            const N = a.size;
            let r = null;
            for (let i = 0; i < N * N; i++) if (a.terrain[i] !== b.terrain[i] || a.obst[i] !== b.obst[i] || a.road[i] !== b.road[i]) {
                const x = i % N, y = (i / N) | 0;
                r = r ? { x0: Math.min(r.x0, x), y0: Math.min(r.y0, y), x1: Math.max(r.x1, x), y1: Math.max(r.y1, y) } : { x0: x, y0: y, x1: x, y1: y };
            }
            return r;
        }
        const copy = m => ({ ...m, terrain: m.terrain.slice(), obst: m.obst.slice(), road: m.road.slice(), seats: m.seats.slice(), goal: m.goal && { ...m.goal }, objects: JSON.parse(JSON.stringify(m.objects)) });
        function remember() { undo.push(copy(map)); if (undo.length > 80) undo.shift(); redo.length = 0; }
        function swap(a, b) {
            if (!a.length) return;
            b.push(map);
            const old = map, at = sel && { x: sel.x, y: sel.y, type: sel.type };
            map = a.pop();
            sel = at && map.objects.find(o => o.x === at.x && o.y === at.y && o.type === at.type) || null;
            if (old.size !== map.size) ground = A.ground(map); else { const r = boxOf(old, map); if (r) A.ground(map, ground, r); }
            render();
        }
        // `f` changes the map; the land is painted again where it did
        function change(f) {
            if (editing) { f(); render(); return; } // the window makes one step of them all
            const old = copy(map);
            f();
            undo.push(old); if (undo.length > 80) undo.shift(); redo.length = 0;
            const r = boxOf(old, map);
            if (r) A.ground(map, ground, r);
            render();
        }

        // ---- Drawing ----
        function resize() {
            const r = view.parentElement;
            dpr = Math.min(2, root.devicePixelRatio || 1); VW = Math.max(0, r.clientWidth - RULE - BAR_W); VH = Math.max(0, r.clientHeight - RULE - BAR_W);
            view.width = (VW + RULE) * dpr; view.height = (VH + RULE) * dpr;
            view.style.width = VW + RULE + 'px'; view.style.height = VH + RULE + 'px';
            clamp();
        }
        function clamp() {
            const full = map.size * cam.t, lim = (v, w) => (full + 60 < w ? (full - w) / 2 : Math.max(-60, Math.min(full - w + 60, v)));
            cam.x = lim(cam.x, VW); cam.y = lim(cam.y, VH); dirty = true;
            for (const [el, at, w] of [[$('.wscroll.h i', box), cam.x, VW], [$('.wscroll.v i', box), cam.y, VH]]) {
                const from = Math.max(0, at / full), long = Math.min(1 - from, w / full);
                el.style[el.parentElement.classList.contains('h') ? 'left' : 'top'] = from * 100 + '%'; el.style[el.parentElement.classList.contains('h') ? 'width' : 'height'] = Math.max(.06, long) * 100 + '%';
            }
        }
        function center(o) { cam.x = (o.x + .5) * cam.t - VW / 2; cam.y = (o.y + .5) * cam.t - VH / 2; clamp(); }
        function zoom(f, px, py) {
            const t = Math.max(12, Math.min(84, cam.t * f)), q = t / cam.t;
            cam.x = (cam.x + px) * q - px; cam.y = (cam.y + py) * q - py; cam.t = t; clamp();
        }
        const brushTiles = p => {
            const s = tool === 'road' ? 1 : brush, a = [], o = (s - 1) >> 1;
            for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) { const x = p.x - o + i, y = p.y - o + j; if (x >= 0 && y >= 0 && x < map.size && y < map.size) a.push([x, y]); }
            return a;
        };
        function paint() {
            const t = cam.t, N = map.size, k = t / A.T;
            g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = '#000'; g.fillRect(0, 0, VW + RULE, VH + RULE);
            g.save(); g.beginPath(); g.rect(RULE, RULE, VW, VH); g.clip(); g.translate(RULE, RULE);
            g.translate(-Math.round(cam.x), -Math.round(cam.y));
            ground.draw(g, t, cam.x, cam.y, VW, VH);
            const x0 = Math.max(0, Math.floor(cam.x / t) - 2), x1 = Math.min(N - 1, Math.ceil((cam.x + VW) / t) + 1), y0 = Math.max(0, Math.floor(cam.y / t) - 1), y1 = Math.min(N - 1, Math.ceil((cam.y + VH) / t) + 2);
            const at = (s, x, y, sc) => { const q = k * sc; g.drawImage(s.c, (x + .5) * t - s.w * q / 2, (y + 1) * t - s.h * q, s.w * q, s.h * q); };
            for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
                const i = y * N + x, ob = map.obst[i], v = Math.floor(A.hash(x, y, 1) * 6), l = map.terrain[i], jx = (A.hash(x, y, 2) - .5) * .28, jy = (A.hash(x, y, 8) - .5) * .16;
                if (ob === C.OB.TREE) at(A.tree(l, v), x + jx, y + jy, .95 + A.hash(x, y, 4) * .25);
                else if (ob === C.OB.MOUNTAIN) at(A.mountain(l, v), x + jx * .5, y + .06, .98 + A.hash(x, y, 4) * .25);
                else if (ob === C.OB.ROCK) at(A.rock(l, v), x, y, .95);
                const q = occ.at.get(i), h = occ.heroes.get(i);
                for (const o of [q && q.door && q.o, h]) if (o) { if (moving && moving.on && moving.o === o) g.globalAlpha = .35; drawThing(g, o, x, y, t); g.globalAlpha = 1; }
            }
            const tint = (x, y, c) => { g.fillStyle = c; g.fillRect(x * t, y * t, t, t); };
            if (blocked) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const q = occ.at.get(y * N + x); if (map.obst[y * N + x] || (q && !q.door)) tint(x, y, 'rgba(226,40,40,.4)'); else if (q) tint(x, y, 'rgba(247,201,72,.5)'); }
            if (grid) { g.strokeStyle = 'rgba(20,10,5,.35)'; g.lineWidth = 1; g.beginPath(); for (let i = x0; i <= x1 + 1; i++) { g.moveTo(i * t, y0 * t); g.lineTo(i * t, (y1 + 1) * t); } for (let i = y0; i <= y1 + 1; i++) { g.moveTo(x0 * t, i * t); g.lineTo((x1 + 1) * t, i * t); } g.stroke(); }
            if (sel && !(moving && moving.on)) { g.strokeStyle = '#fff'; g.lineWidth = 2.5; g.setLineDash([6, 4]); for (const [i, j] of [[0, 0], ...M.solid(sel.type)]) g.strokeRect((sel.x + i) * t + 1, (sel.y + j) * t + 1, t - 2, t - 2); g.setLineDash([]); }
            const ghost = moving && moving.on ? { o: moving.o, x: moving.x, y: moving.y } : item && over ? { o: item, x: over.x, y: over.y } : null;
            if (ghost) {
                const ok = M.fits(map, ghost.o.type, ghost.x, ghost.y, ghost.o, occ);
                for (const [i, j] of [[0, 0], ...M.solid(ghost.o.type)]) tint(ghost.x + i, ghost.y + j, ok ? 'rgba(123,224,74,.45)' : 'rgba(226,40,40,.55)');
                g.globalAlpha = .75; drawThing(g, ghost.o, ghost.x, ghost.y, t); g.globalAlpha = 1;
            } else if (over && tool !== 'select') {
                const a = brushTiles(over);
                if (a.length) { const xs = a.map(q => q[0]), ys = a.map(q => q[1]), l = Math.min(...xs), u = Math.min(...ys); g.strokeStyle = '#fff'; g.lineWidth = 2; g.strokeRect(l * t, u * t, (Math.max(...xs) - l + 1) * t, (Math.max(...ys) - u + 1) * t); }
            }
            g.restore();
            rulers(x0, y0, x1, y1);
        }
        function rulers(x0, y0, x1, y1) {
            const t = cam.t, step = t < 16 ? 4 : t < 26 ? 2 : 1, half = RULE / 2;
            g.fillStyle = '#d4d0c8'; g.fillRect(0, 0, VW + RULE, RULE); g.fillRect(0, 0, RULE, VH + RULE);
            g.strokeStyle = '#808080'; g.fillStyle = '#111'; g.lineWidth = 1; g.font = '10px Tahoma, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
            const side = (a, b, off, room, flat) => {
                g.save(); g.beginPath(); if (flat) g.rect(RULE, 0, VW, RULE); else g.rect(0, RULE, RULE, VH); g.clip(); g.beginPath();
                for (let i = a; i <= b; i++) {
                    const p = RULE + i * t - off;
                    if (over && (flat ? over.x : over.y) === i) { g.fillStyle = '#fff'; if (flat) g.fillRect(p, 0, t, RULE); else g.fillRect(0, p, RULE, t); g.fillStyle = '#111'; }
                    if (flat) { g.moveTo(p + .5, RULE - 5); g.lineTo(p + .5, RULE); } else { g.moveTo(RULE - 5, p + .5); g.lineTo(RULE, p + .5); }
                    if (i % step === 0) g.fillText(i, flat ? p + t / 2 : half - 1, flat ? half - 1 : p + t / 2);
                }
                g.stroke(); g.restore();
            };
            side(x0, x1, cam.x, VW, true); side(y0, y1, cam.y, VH, false);
            g.textBaseline = 'alphabetic';
        }
        function loop() { if (!alive) return; requestAnimationFrame(loop); if (dirty && VW) { dirty = false; paint(); } }
        function overview() {
            drawSmall(mini, map, 4);
            const m = mini.getContext('2d'), q = 4 / cam.t;
            m.strokeStyle = '#fff'; m.lineWidth = 2; m.strokeRect(cam.x * q, cam.y * q, VW * q, VH * q);
        }

        // ---- The side panel ----
        const seg = (key, list, v) => `<div class="seg" role="group">${list.map(([a, l]) => `<button data-k="${key}" data-v="${a}" class="${String(v) === String(a) ? 'on' : ''}" aria-pressed="${String(v) === String(a)}">${l}</button>`).join('')}</div>`;
        const colors = (key, v, nobody) => `<div class="mcolors" role="group">${D.PLAYER_COLORS.map((c, i) => `<button data-k="${key}" data-v="${i}" class="${v === i ? 'on' : ''}" aria-pressed="${v === i}"><i style="background:${c.hex}"></i>${c.name}</button>`).join('')}${nobody ? `<button data-k="${key}" data-v="none" class="${v === null ? 'on' : ''}" aria-pressed="${v === null}"><i style="background:#cfc4ae"></i>Nobody</button>` : ''}</div>`;
        const opts = (list, v) => list.map(([a, l, off]) => `<option value="${esc(a)}" ${String(a) === String(v) ? 'selected' : ''} ${off ? 'disabled' : ''}>${esc(l)}</option>`).join('');
        const select = (p, list, v) => `<select data-p="${p}">${opts(list, v)}</select>`;
        const number = (p, v, max, hint) => `<input type="number" inputmode="numeric" min="0" max="${max}" data-p="${p}" value="${v || ''}" placeholder="${hint}">`;
        const brushes = () => `<div>Brush${seg('brush', [[1, '1'], [2, '2'], [4, '4'], [8, '8']], brush)}</div>`;
        const creatures = Object.keys(D.CREATURES).map(c => [c, D.CREATURES[c].name]);
        const artList = Object.keys(D.ARTIFACTS).sort((a, b) => D.ARTIFACTS[a].tier - D.ARTIFACTS[b].tier || (D.ARTIFACTS[a].name < D.ARTIFACTS[b].name ? -1 : 1)).map(a => [a, `${D.ARTIFACTS[a].name} (tier ${D.ARTIFACTS[a].tier})`]);

        function armyFields(o, label, usual) {
            return `<div>${label}${usual ? seg('army', [['usual', usual], ['own', 'Choose']], o.army ? 'own' : 'usual') : ''}
                ${o.army ? `<div class="marmy">${o.army.map((a, i) => `<div><span class="mini">${U.creatureImg(a.cid)}</span><select data-p="acid" data-i="${i}" aria-label="Creature">${opts(creatures.map(([c, l]) => [c, l, c !== a.cid && o.army.some(q => q.cid === c)]), a.cid)}</select><input type="number" min="1" max="999" data-p="an" data-i="${i}" value="${a.n}" aria-label="How many"><button class="btn small alt" data-k="armyless" data-v="${i}" aria-label="Remove">×</button></div>`).join('')}
                    ${o.army.length < M.STACKS ? '<button class="btn small alt" data-k="armymore">Add creatures</button>' : ''}</div>` : ''}</div>`;
        }
        const reqs = o => bid => C.buildingInfo({ faction: o.race === 'any' ? 'classic' : o.race, built: [] }, bid).req;
        function townFields(o) {
            const race = o.race === 'any' ? 'classic' : o.race, homes = M.homesOf(race), all = [...Object.keys(D.BUILDINGS), ...homes];
            const label = b => (o.race === 'any' && homes.includes(b) ? `Creature home ${b.slice(5)}` : o.race === 'any' && b === 'special' ? 'Special building' : C.buildingInfo({ faction: race, built: [] }, b).name);
            const have = o.built ? M.withNeeds(o.built.filter(b => all.includes(b)), reqs(o)) : [];
            return `<div>Belongs to${colors('owner', o.owner, true)}</div>
                <label>Race${select('race', [['any', o.owner === null ? 'Any' : 'Picked by the player'], ...Object.keys(D.FACTIONS).map(f => [f, D.FACTIONS[f].name])], o.race)}</label>
                <label>Name<input data-p="name" maxlength="24" value="${esc(o.name)}" placeholder="Any name of the race"></label>
                ${o.race === 'any' ? `<div>Land around it${seg('land', [['no', 'Stays'], ['yes', 'Suits the race']], o.land ? 'yes' : 'no')}</div>` : ''}
                ${armyFields(o, 'Garrison', o.owner === null ? 'By chance' : 'Nobody')}${o.army || o.owner !== null ? '' : powerField(o, '16')}
                <div>Buildings${seg('built', [['usual', 'As usual'], ['own', 'Choose']], o.built ? 'own' : 'usual')}
                ${o.built ? `<div class="chips mbuilt">${all.map(b => `<button class="chip ${have.includes(b) ? 'on' : ''}" data-k="build" data-v="${b}" aria-pressed="${have.includes(b)}" ${b === 'hall1' ? 'disabled' : ''}>${label(b)}</button>`).join('')}</div><p class="dim">What a building needs comes with it.</p>` : ''}</div>`;
        }
        function heroFields(o) {
            const used = map.objects.filter(q => q !== o && q.type === 'hero').map(q => q.name);
            return `<div>Belongs to${colors('owner', o.owner, false)}</div>
                <label>Who${select('name', [['', 'Picked by the player, or any'], ...Object.keys(M.HEROES).map(n => [n, `${n}, ${D.FACTIONS[M.HEROES[n]].name}`, used.includes(n)])], o.name)}</label>
                <label>Level<input type="number" min="1" max="${M.MAX_LEVEL}" data-p="level" value="${o.level}"></label>
                ${armyFields(o, 'Army', 'Their own')}
                <div>Artifacts<div class="chips">${o.arts.map((a, i) => `<button class="chip" data-k="artless" data-v="${i}" title="Remove">${U.artImg(a)}${D.ARTIFACTS[a].name} ×</button>`).join('')}</div>${select('artmore', [['', 'Add an artifact'], ...artList], '')}</div>`;
        }
        const artField = o => `<label>Artifact${select('art', [['any', 'Random'], ...M.TIERS.map(t => ['t' + t, `Random, level ${t}`]), ...artList], o.art === 'any' ? (o.tier ? 't' + o.tier : 'any') : o.art)}</label>`;
        const levelField = (o, most, what) => `<div>Level${seg('level', [[0, 'Any'], ...M.TIERS.filter(n => n <= most).map(n => [n, n])], o.level)}</div>${what ? `<p class="dim">${what}</p>` : ''}`;
        const listed = names => names.join(', ') + '.';
        const kinds = l => listed(D.ROAMING.filter(c => !D.CREATURES[c].needs && D.levelOf(c) === l).map(c => D.CREATURES[c].plural));
        const powerField = (o, hint) => `<label>Exact strength, in points${number('power', o.power, 500, hint)}</label><p class="dim">A Pawn counts 1, a Rook 5 and a Queen 9.</p>`;
        const troopFields = (o, usual) => `${levelField(o, 5, o.level ? kinds(o.level) : 'Any creatures that make a group of a good size.')}${powerField(o, usual)}`;
        const PLACE_NAMES = { 1: 'An Old Well, Stables or a Lookout Tower.', 2: 'A Windmill, a Water Wheel or a Shrine.', 3: 'A Standing Stone, a Hermit\'s Hut or a place that raises a property for good.' };
        const FIELDS = {
            town: townFields, hero: heroFields,
            monster: o => `<div>Creatures${seg('army', [['usual', 'By chance'], ['own', 'Choose']], o.army ? 'own' : 'usual')}</div>${o.army ? armyFields(o, '') : `${o.power ? '' : `<div>Strength${seg('strength', Object.keys(M.STRENGTH).map(s => [s, cap(s)]), o.strength)}</div>`}${troopFields(o, `${M.STRENGTH[o.strength]}, as above`)}`}
                <div>Mood${seg('mood', Object.entries(M.MOODS), o.mood)}</div><div>Every week${seg('still', [['no', 'They multiply'], ['yes', 'They stay as many']], o.still ? 'yes' : 'no')}</div>`,
            mine: o => `<div>Belongs to${colors('owner', o.owner, true)}</div><label>Kind${select('res', [['any', 'Random'], ...D.RESOURCES.map(r => [r, C.MINES[r].name])], o.res)}</label>${o.res === 'any' ? levelField(o, 3, { 0: 'Any mine at all.', 1: 'Wood or ore.', 2: 'Mercury, sulfur, crystal or gems.', 3: 'Gold.' }[o.level] + ' The mines around a town come out different from each other.') : ''}`,
            dwelling: o => `<div>Belongs to${colors('owner', o.owner, true)}</div><label>Creature${select('cid', [['any', 'Random'], ...creatures.filter(([c]) => D.ROAMING.includes(c))], o.cid)}</label>${o.cid === 'any' ? levelField(o, 5, 'Only creatures that every hero can lead.') : ''}`,
            place: o => levelField(o, 3, PLACE_NAMES[o.level] || 'Any object of level 1 to 3.'),
            treasure: o => levelField(o, 5, `A chest or a campfire${o.level ? ` worth about ${M.LOOT[o.level]} gold` : ' of level 1 to 3'}.`),
            resource: o => `<label>Kind${select('res', [['any', 'Random'], ...D.RESOURCES.map(r => [r, cap(r)])], o.res)}</label>${o.res === 'any' && !o.n ? levelField(o, 5, o.level ? `${['wood', 'gems'].map(r => `About ${Math.round(M.LOOT[o.level] / D.WORTH[r])} ${r}`).join(', ').replace(', About', ',')} or ${M.LOOT[o.level]} gold, which are worth the same.` : 'An ordinary pile of any resource.') : `<label>How many${number('n', o.n, 50000, 'By chance')}</label>`}`,
            chest: o => `<label>Gold${number('gold', o.gold, 20000, '1000 to 2000')}</label><p class="dim">The hero may take experience instead, 500 less than the gold.</p>`,
            artifact: artField,
            vault: o => `${armyFields(o, 'Guards', 'By chance')}${o.army ? '' : troopFields(o, '14')}<label>Gold${number('gold', o.gold, 50000, '0')}</label>${artField(o)}`,
            utopia: o => `<div>Awakened Dragons${seg('dragons', [[0, 'By chance'], ...Array.from({ length: D.UTOPIA.most - D.UTOPIA.least + 1 }, (_, i) => [D.UTOPIA.least + i, D.UTOPIA.least + i])], o.n)}</div><p class="dim">They guard ${D.UTOPIA.gold} gold and ${o.n ? D.UTOPIA.items(o.n) : `${D.UTOPIA.items(D.UTOPIA.least)} to ${D.UTOPIA.items(D.UTOPIA.most)}`} random ${o.n && D.UTOPIA.items(o.n) === 1 ? 'artifact' : 'artifacts'} of level ${D.UTOPIA.tier} or higher.${o.n ? '' : ' More dragons guard more artifacts.'}</p>`,
            stat: o => `<label>Kind${select('stat', Object.entries(C.STAT_SITES).map(([k, n]) => [k, `${n}, +${D.STAT_STEP[k]} ${D.STAT_NAMES[k]}`]), o.stat)}</label>`,
            shrine: o => `<label>Spell${select('spell', [['any', 'Any'], ...Object.keys(D.SPELLS).map(s => [s, `${D.SPELLS[s].name} (level ${D.SPELLS[s].level})`])], o.spell)}</label>`,
            hut: o => `<label>Skill${select('skill', [['any', 'Any'], ...Object.keys(D.SKILLS).map(s => [s, D.SKILLS[s].name])], o.skill)}</label>`,
            sign: o => `<label>What it says<textarea data-p="text" rows="4" maxlength="300">${esc(o.text)}</textarea></label>`,
        };
        const pics = new Map();
        const pic = o => { const key = JSON.stringify(o); if (!pics.has(key)) pics.set(key, picOf(o)); return pics.get(key); };
        const isBrush = t => Object.prototype.hasOwnProperty.call(BRUSHES, t);
        // The picture on the button of a palette
        const TAB_PICS = { land: () => `<i style="background:linear-gradient(135deg, ${A.LAND[0].base} 50%, ${A.LAND[2].base} 50%)"></i>`, water: () => '<i style="background:#5fa8c4"></i>', road: () => `<i style="background:linear-gradient(135deg, ${A.LAND[0].base} 33%, #d3b283 33% 67%, ${A.LAND[0].base} 67%)"></i>`,
            wild: () => U.spriteImg('tab-tree', A.tree(0, 1), ''), erase: () => '<i class="rub"></i>' };
        const sample = k => { const o = k === 'Random' ? GROUPS[k][0] : GROUPS[k].find(q => (q.type === 'artifact' ? q.art !== 'any' : q.type === 'monster' ? q.army : q.type === 'town' ? q.race !== 'any' : q.type === 'hero' ? q.name : q.res !== 'any')) || GROUPS[k][0]; return `<img src="${pic(o)}" alt="">`; };
        const swatch = (key, list, v) => `<div class="wpics" role="group">${list.map(([a, l, inner]) => `<button data-k="${key}" data-v="${a}" class="${String(v) === String(a) ? 'on' : ''}" aria-pressed="${String(v) === String(a)}" title="${l}">${inner}<span>${l}</span></button>`).join('')}</div>`;
        function panelHtml() {
            const title = `<h3>${isBrush(tab) ? BRUSHES[tab] : tab}</h3>`;
            if (tab === 'land') return `${title}${brushes()}${swatch('land', D.TERRAINS.map((t, i) => [i, t.name, `<i style="background:${A.LAND[i].base}"></i>`]), land)}<button class="btn small alt" data-k="fill">Cover the whole map</button>`;
            if (tab === 'water') return `${title}${brushes()}<p>Nobody can cross water. Paint terrain over it to dry it up.</p>`;
            if (tab === 'wild') return `${title}${brushes()}${swatch('wild', [[1, 'Trees', U.spriteImg('tab-tree', A.tree(0, 1), '')], [2, 'Mountains', U.spriteImg('tab-hill', A.mountain(0, 1), '')], [4, 'Rocks', U.spriteImg('tab-rock', A.rock(0, 1), '')]], wild)}<div>How many${seg('thick', [['no', 'Scattered'], ['yes', 'Solid']], thick ? 'yes' : 'no')}</div>`;
            if (tab === 'road') return `${title}<p>Drag over the map to draw a road. Heroes move faster on it.</p>`;
            if (tab === 'erase') return `${title}${brushes()}<div>Erase${seg('wipe', [['all', 'All'], ['wild', 'Obstacles'], ['road', 'Roads'], ['things', 'Objects']], wipe)}</div>`;
            const list = GROUPS[tab];
            return `${title}<p class="wpicked">${item ? `<b>${esc(nameOf(item))}</b>: click the map to place it.` : 'Pick one, then click the map.'}</p>
                <div class="wobjects">${list.map((o, i) => `${o.head && (!i || list[i - 1].head !== o.head) ? `<h4>${o.head}</h4>` : ''}<button class="${item && item.from === o ? 'on' : ''}" data-k="item" data-v="${i}" aria-pressed="${!!item && item.from === o}" title="${esc(nameOf(o))}" aria-label="${esc(nameOf(o))}"><img src="${pic(o)}" alt=""></button>`).join('')}</div>
                <label class="mkeep"><input type="checkbox" data-p="again" ${again ? 'checked' : ''}> Place several</label>`;
        }
        const propsHtml = () => `<div class="wtitle"><span>${esc(nameOf(sel))} properties</span></div><div class="wfields">${(FIELDS[sel.type] || (() => '<p>There is nothing to set here.</p>'))(sel)}</div><div class="row end"><button class="btn" data-ok>OK</button><button class="btn" data-close="">Cancel</button></div>`;
        // Puts new content into an element, and the keyboard focus back where it was
        function refill(el, html) {
            const a = document.activeElement, was = a && el.contains(a) ? a.dataset : null, top = el.scrollTop, inner = $('.wobjects, .wfields', el), in2 = inner && inner.scrollTop;
            const key = was && (was.k ? `[data-k="${was.k}"]${was.v !== undefined ? `[data-v="${was.v}"]` : ''}` : was.p ? `[data-p="${was.p}"]${was.i ? `[data-i="${was.i}"]` : ''}` : null);
            el.innerHTML = html; el.scrollTop = top;
            if (in2) { const n = $('.wobjects, .wfields', el); if (n) n.scrollTop = in2; }
            const back = key && $(key, el);
            if (back) back.focus({ preventScroll: true });
        }
        const isOff = a => (a === 'undo' ? !undo.length : a === 'redo' ? !redo.length : a === 'paste' ? !clip : ['copy', 'delete', 'props'].includes(a) ? !sel : false);
        const isOn = a => (a === 'grid' ? grid : a === 'blocked' ? blocked : a === 'arrow' ? tool === 'select' && !item : a === 'pnone' ? owner === null : a === 'p' + owner);
        function render() {
            occ = M.occupancy(map); dirty = true;
            $('.mname', box).textContent = `${map.name} - Chess Lords Map Editor`;
            if (editing) refill(editing.d.el, propsHtml());
            $('.wtabs', box).innerHTML = [...Object.keys(BRUSHES), ...Object.keys(GROUPS)].map(k => `<button data-k="tab" data-v="${k}" class="${tab === k ? 'on' : ''}" aria-pressed="${tab === k}" title="${isBrush(k) ? BRUSHES[k] : k}" aria-label="${isBrush(k) ? BRUSHES[k] : k}">${isBrush(k) ? TAB_PICS[k]() : sample(k)}</button>`).join('');
            refill(panel, panelHtml());
            for (const b of box.querySelectorAll('.wbar button')) { const k = b.dataset.k; b.disabled = isOff(k); b.classList.toggle('on', isOn(k)); if (['grid', 'blocked', 'arrow'].includes(k) || /^p(\d|none)$/.test(k)) b.setAttribute('aria-pressed', isOn(k)); }
            view.style.cursor = tool === 'select' && !item ? 'default' : 'crosshair';
            $('.whint', box).textContent = item ? `Click to place: ${nameOf(item)}. Esc stops.` : tool !== 'select' ? `${BRUSHES[tool]}: drag over the map to paint. The arrow in the toolbar goes back to selecting.` : sel ? `${nameOf(sel)}. Double-click for its properties, drag to move it.` : 'Click an object to select it. Right-click for its menu.';
            overview();
        }

        // ---- Menus ----
        function showMenu(list, x, y, from) {
            menu = { from };
            pop.innerHTML = list.map(a => (a === '-' ? '<hr>' : `<button data-k="${a}" ${isOff(a) ? 'disabled' : ''}><i>${isOn(a) && a !== 'arrow' ? '✓' : ''}</i>${ACTS[a][0]}<em>${ACTS[a][2] || ''}</em></button>`)).join('');
            pop.hidden = false;
            pop.style.left = Math.max(2, Math.min(x, box.clientWidth - pop.offsetWidth - 2)) + 'px'; pop.style.top = Math.max(2, Math.min(y, box.clientHeight - pop.offsetHeight - 2)) + 'px';
            for (const b of box.querySelectorAll('.wmenus button')) b.classList.toggle('on', b.dataset.v === from);
        }
        function hideMenu() { if (!menu) return; menu = null; pop.hidden = true; for (const b of box.querySelectorAll('.wmenus button')) b.classList.remove('on'); }
        function openMenu(b) { const r = b.getBoundingClientRect(); showMenu(MENUS[b.dataset.v], r.left, r.bottom, b.dataset.v); }

        // ---- The Properties window: OK keeps the changes, Cancel takes them all back ----
        function props() {
            if (!sel || editing) return;
            const before = copy(map), at = { x: sel.x, y: sel.y, type: sel.type };
            const d = dialog('', { cls: 'win wprops' });
            editing = { d };
            d.el.addEventListener('click', e => { if (e.target.closest('[data-ok]')) d.close('ok'); else clicked(e); });
            d.el.addEventListener('change', changed);
            d.done.then(v => {
                editing = null;
                if (v !== 'ok') { map = before; sel = map.objects.find(o => o.x === at.x && o.y === at.y && o.type === at.type) || null; }
                else if (JSON.stringify(before) !== JSON.stringify(map)) { undo.push(before); redo.length = 0; }
                render(); view.focus({ preventScroll: true });
            });
            render();
        }

        // ---- Painting ----
        const solidAt = k => occ.at.has(k);
        function paintTile(x, y) {
            const N = map.size, k = y * N + x, free = !solidAt(k) && !occ.heroes.has(k);
            if (tool === 'land') { map.terrain[k] = land; if (map.obst[k] === M.WATER) map.obst[k] = 0; }
            if (tool === 'water' && free) { map.obst[k] = M.WATER; map.road[k] = 0; }
            if (tool === 'wild' && free && (thick || Math.random() < .35)) { map.obst[k] = wild; map.road[k] = 0; }
            if (tool === 'road') { const q = occ.at.get(k); if (!q || q.door) { map.road[k] = 1; map.obst[k] = 0; } }
            if (tool === 'erase') {
                if (wipe === 'all' || wipe === 'wild') map.obst[k] = 0;
                if (wipe === 'all' || wipe === 'road') map.road[k] = 0;
                const hit = [occ.at.get(k) && occ.at.get(k).o, occ.heroes.get(k)].filter(Boolean);
                if ((wipe === 'all' || wipe === 'things') && hit.length) { hit.forEach(drop); occ = M.occupancy(map); }
            }
        }
        let stroke = null; // { last } while painting
        function strokeTo(p) {
            const a = stroke.last || p, tiles = [];
            let { x, y } = a;
            if (!stroke.last) tiles.push([x, y]);
            // roads only join at the sides, so they never step across a corner
            while (x !== p.x || y !== p.y) {
                const dx = Math.sign(p.x - x), dy = Math.sign(p.y - y);
                if (tool !== 'road') { x += dx; y += dy; } else if (Math.abs(p.x - x) >= Math.abs(p.y - y)) x += dx; else y += dy;
                tiles.push([x, y]);
            }
            let r = null;
            const hit = new Set();
            for (const [cx, cy] of tiles) for (const [bx, by] of brushTiles({ x: cx, y: cy })) {
                const k = by * map.size + bx;
                if (hit.has(k)) continue;
                hit.add(k); paintTile(bx, by);
                r = r ? { x0: Math.min(r.x0, bx), y0: Math.min(r.y0, by), x1: Math.max(r.x1, bx), y1: Math.max(r.y1, by) } : { x0: bx, y0: by, x1: bx, y1: by };
            }
            stroke.last = p;
            if (r) A.ground(map, ground, r);
            dirty = true;
        }

        // ---- Objects ----
        function drop(o) {
            map.objects = map.objects.filter(q => q !== o);
            if (o.type === 'town' && map.goal && map.goal.type === 'town' && map.goal.x === o.x && map.goal.y === o.y) map.goal = null;
            if (sel === o) sel = null;
        }
        function place(p, more) {
            if (!M.fits(map, item.type, p.x, p.y, null, occ)) { toast('There is no room for it here.'); return; }
            if (map.objects.length >= M.MAX_OBJECTS) { toast('The map is full.'); return; }
            if (item.type === 'hero' && item.name && map.objects.some(o => o.name === item.name && o.type === 'hero')) { toast(`${esc(item.name)} is on the map already.`); return; }
            change(() => {
                const o = M.makeObject({ ...item, x: p.x, y: p.y });
                M.clearFor(map, o); map.objects.push(o);
                if (!again && !more) { sel = o; item = null; }
            });
        }
        function moveTo(o, x, y) {
            if (o.x === x && o.y === y) return;
            if (!M.fits(map, o.type, x, y, o, occ)) { toast('There is no room for it here.'); return; }
            change(() => {
                if (o.type === 'town') {
                    if (map.goal && map.goal.type === 'town' && map.goal.x === o.x && map.goal.y === o.y) map.goal = { type: 'town', x, y };
                    for (const h of map.objects) if (h.type === 'hero' && h.x === o.x && h.y === o.y) { h.x = x; h.y = y; } // whoever stands in the gate comes along
                }
                o.x = x; o.y = y; M.clearFor(map, o);
            });
        }
        function setItem(i) { const o = GROUPS[tab][i]; item = { ...M.makeObject(JSON.parse(JSON.stringify(o))), from: o }; if (OWNED.includes(o.type)) item.owner = o.type === 'hero' && owner === null ? 0 : owner; }

        // ---- Mouse and touch ----
        const tileAt = e => { const r = view.getBoundingClientRect(); return { x: Math.floor((e.clientX - r.left - RULE + cam.x) / cam.t), y: Math.floor((e.clientY - r.top - RULE + cam.y) / cam.t) }; };
        const inside = p => p.x >= 0 && p.y >= 0 && p.x < map.size && p.y < map.size;
        const at = p => { const k = p.y * map.size + p.x, q = occ.at.get(k); return occ.heroes.get(k) || (q && q.o) || null; };
        const fingers = new Map();
        let pan = null, space = false, last = null;
        const on = (el, type, f, o) => el.addEventListener(type, f, { signal: stop.signal, ...o });
        on(view, 'contextmenu', e => e.preventDefault());
        on(view, 'pointerdown', e => {
            view.focus({ preventScroll: true }); hideMenu();
            fingers.set(e.pointerId, e); view.setPointerCapture(e.pointerId);
            if (fingers.size > 1) { // the second finger turns a stroke into a look around
                if (stroke) { const old = undo.pop(), r = boxOf(old, map); map = old; sel = null; if (r) A.ground(map, ground, r); stroke = null; render(); }
                moving = null; pan = null; return;
            }
            const p = tileAt(e), start = { x: e.clientX, y: e.clientY, cx: cam.x, cy: cam.y, p, tap: false };
            over = p;
            if (e.button === 1 || e.button === 2 || space) { pan = { ...start, right: e.button === 2 }; e.preventDefault(); return; }
            if (e.button) return;
            if (item) { pan = { ...start, tap: true }; return; }
            if (tool === 'select') {
                const o = inside(p) && at(p), t = performance.now();
                if (o && o === sel && last && last.o === o && t - last.t < 450) { last = null; props(); return; }
                last = { o, t };
                if (sel !== (o || null)) { sel = o || null; render(); }
                if (o) moving = { o, x: o.x, y: o.y, dx: o.x - p.x, dy: o.y - p.y, on: false }; else pan = start;
                return;
            }
            remember(); stroke = { last: null };
            strokeTo(p);
        });
        on(view, 'pointermove', e => {
            if (fingers.size === 2 && fingers.has(e.pointerId)) {
                const o = [...fingers.values()].find(f => f.pointerId !== e.pointerId), old = fingers.get(e.pointerId), r = view.getBoundingClientRect();
                const a = Math.hypot(old.clientX - o.clientX, old.clientY - o.clientY), b = Math.hypot(e.clientX - o.clientX, e.clientY - o.clientY);
                cam.x -= (e.clientX - old.clientX) / 2; cam.y -= (e.clientY - old.clientY) / 2;
                fingers.set(e.pointerId, e);
                zoom(b / Math.max(1, a), (e.clientX + o.clientX) / 2 - r.left - RULE, (e.clientY + o.clientY) / 2 - r.top - RULE);
                return;
            }
            const p = tileAt(e);
            if (pan) {
                const dx = e.clientX - pan.x, dy = e.clientY - pan.y;
                if (pan.on || Math.hypot(dx, dy) > 6) { pan.on = true; cam.x = pan.cx - dx; cam.y = pan.cy - dy; clamp(); }
                return;
            }
            if (over && over.x === p.x && over.y === p.y) return;
            over = p; dirty = true;
            if (stroke) strokeTo(p);
            else if (moving) { moving.on = true; moving.x = p.x + moving.dx; moving.y = p.y + moving.dy; }
            where();
        });
        const lift = e => {
            if (!fingers.delete(e.pointerId)) return;
            if (stroke) { stroke = null; const old = undo[undo.length - 1]; if (JSON.stringify(old) === JSON.stringify(map)) undo.pop(); render(); }
            const m = moving, q = pan;
            moving = null; pan = null; dirty = true;
            if (e.type === 'pointerup' && m && m.on) moveTo(m.o, m.x, m.y);
            if (e.type === 'pointerup' && q && q.tap && !q.on && inside(q.p)) place(q.p, e.shiftKey || e.ctrlKey);
            if (e.type === 'pointerup' && q && q.right && !q.on) { // a click with the right button
                if (item) { item = null; render(); return; }
                const o = inside(q.p) && at(q.p), r = box.getBoundingClientRect();
                sel = o || null; tool = 'select'; clipAt = q.p; render();
                showMenu(o ? ['props', '-', 'copy', 'paste', 'delete'] : ['paste', '-', 'settings'], e.clientX - r.left, e.clientY - r.top, null);
            }
            if (e.pointerType === 'touch') over = null;
            overview();
        };
        on(view, 'pointerup', lift); on(view, 'pointercancel', lift);
        on(view, 'pointerleave', () => { if (!fingers.size) { over = null; dirty = true; where(); } });
        on(view, 'wheel', e => { e.preventDefault(); const r = view.getBoundingClientRect(); if (e.ctrlKey || e.metaKey || !e.shiftKey) zoom(Math.exp(-e.deltaY * .0012), e.clientX - r.left - RULE, e.clientY - r.top - RULE); else { cam.x += e.deltaY || e.deltaX; clamp(); } overview(); }, { passive: false });
        const miniGo = e => { const r = mini.getBoundingClientRect(); center({ x: (e.clientX - r.left) / r.width * map.size - .5, y: (e.clientY - r.top) / r.height * map.size - .5 }); overview(); };
        on(mini, 'pointerdown', e => { mini.setPointerCapture(e.pointerId); miniGo(e); });
        on(mini, 'pointermove', e => { if (e.buttons) miniGo(e); });
        for (const bar of box.querySelectorAll('.wscroll')) {
            const x = bar.dataset.axis === 'x';
            let grab = null;
            on(bar, 'pointerdown', e => {
                bar.setPointerCapture(e.pointerId);
                const full = map.size * cam.t, r = bar.getBoundingClientRect(), long = x ? r.width : r.height, p = (x ? e.clientX - r.left : e.clientY - r.top) / long * full;
                if (e.target === bar) { if (x) cam.x = p - VW / 2; else cam.y = p - VH / 2; clamp(); overview(); }
                grab = { p: x ? e.clientX : e.clientY, at: x ? cam.x : cam.y, k: full / long };
            });
            on(bar, 'pointermove', e => { if (!grab || !e.buttons) return; const v = grab.at + ((x ? e.clientX : e.clientY) - grab.p) * grab.k; if (x) cam.x = v; else cam.y = v; clamp(); overview(); });
            on(bar, 'pointerup', () => { grab = null; });
        }
        function where() {
            const el = $('.mwhere', box);
            if (!over || !inside(over)) { el.textContent = ''; return; }
            const k = over.y * map.size + over.x, o = at(over), ob = map.obst[k];
            el.textContent = `${over.x}, ${over.y}: ${o ? `${nameOf(o)}${o.owner !== null && o.owner !== undefined ? ` (${D.PLAYER_COLORS[o.owner].name})` : ''}` : ob === M.WATER ? 'Water' : ob ? WILD[ob] : (map.road[k] ? 'Road, ' : '') + D.TERRAINS[map.terrain[k]].name}`;
        }

        // ---- Dialogs ----
        function settings() {
            const towns = map.objects.filter(o => o.type === 'town'), seats = M.active(map);
            const goal = map.goal ? map.goal.type : 'all';
            const d = dialog(`<h2>Map specifications</h2>
                <label>Name<input data-f="name" maxlength="40" value="${esc(map.name)}"></label>
                <label>Description<textarea data-f="about" rows="3" maxlength="600">${esc(map.about)}</textarea></label>
                <div>Players<div class="mseats">${D.PLAYER_COLORS.map((c, i) => `<label><span><i style="background:${c.hex}"></i>${c.name}</span>${seats.includes(i) ? `<select data-f="seat${i}">${opts(Object.entries(M.SEATS), map.seats[i])}</select>` : '<span class="dim">Has no town or hero on the map</span>'}</label>`).join('')}</div></div>
                <label>How you win<select data-f="goal">${opts([['all', 'Defeat everyone'], ['town', 'Capture a town, or defeat everyone', !towns.length], ['art', 'Find an artifact, or defeat everyone']], goal)}</select></label>
                <label data-for="town">Town<select data-f="gtown">${opts(towns.map(t => [`${t.x},${t.y}`, `${nameOf(t)} at ${t.x}, ${t.y}`]), map.goal && map.goal.type === 'town' ? `${map.goal.x},${map.goal.y}` : '')}</select></label>
                <label data-for="art">Artifact<select data-f="gart">${opts(artList, map.goal && map.goal.art)}</select></label>
                <label>Days you have to win<input type="number" min="0" max="999" data-f="days" value="${map.days || ''}" placeholder="No limit"></label>
                <div class="row end"><button class="btn" data-ok>OK</button><button class="btn alt" data-close="">Cancel</button></div>`, { cls: 'win mform' });
            const f = k => $(`[data-f=${k}]`, d.el), show = () => { for (const el of d.el.querySelectorAll('[data-for]')) el.hidden = el.dataset.for !== f('goal').value; };
            show();
            d.el.addEventListener('change', show);
            d.el.addEventListener('click', e => {
                if (!e.target.closest('[data-ok]')) return;
                change(() => {
                    map.name = f('name').value.trim() || 'My map'; map.about = f('about').value;
                    for (const i of seats) map.seats[i] = f('seat' + i).value;
                    const [x, y] = f('gtown').value.split(',').map(Number), v = f('goal').value;
                    map.goal = v === 'town' ? { type: 'town', x, y } : v === 'art' ? { type: 'art', art: f('gart').value } : null;
                    map.days = Math.max(0, Math.min(999, Math.round(+f('days').value) || 0));
                });
                d.close('ok');
            });
            return d.done;
        }
        async function check() {
            const { errors, warnings } = M.problems(map), all = [...errors.map(p => ({ ...p, bad: true })), ...warnings];
            const d = dialog(`<h2>Check map</h2>${errors.length ? '<p class="bad">The map cannot be played yet.</p>' : `<p class="good">The map can be played by ${M.active(map).length} players.</p>`}
                ${all.map((p, i) => `<div class="tagline row apart"><span class="${p.bad ? 'bad' : ''}">${esc(p.text)}</span>${p.o ? `<button class="btn small alt" data-show="${i}">Show</button>` : ''}</div>`).join('')}
                <div class="row end"><button class="btn" data-close="ok">Close</button></div>`, { cls: 'win' });
            d.el.addEventListener('click', e => { const b = e.target.closest('[data-show]'); if (!b) return; sel = all[+b.dataset.show].o; tool = 'select'; item = null; center(sel); render(); d.close('ok'); });
            return d.done;
        }
        async function another() { return !unsaved() || await ask('Leave this map?', '<p>It has changes that are not saved.</p>', [['yes', 'Leave it'], ['no', 'Keep editing', 'alt']], { cls: 'win' }) === 'yes'; }
        function load(m, key) { map = M.normalize(M.pack(m)); saved = key; clean = null; undo.length = redo.length = 0; sel = null; item = null; tool = 'select'; ground = A.ground(map); fitView(); render(); }
        const FILE = {
            fresh: async () => { if (await another()) { const m = await create(); if (m) load(m, null); } },
            open: async () => { if (await another()) { const m = await openFile(); if (m) load(m, null); } },
            saveAs: () => { change(() => { map.name = `${map.name} copy`.slice(0, 40); }); saved = null; save(); },
            down: () => download(map),
        };
        const help = () => ask('How the map editor works', `<p><b>Palettes.</b> The buttons under the overview open them: terrain, water, roads, obstacles and the eraser first, then everything that can stand on a map.</p>
            <p><b>Placing.</b> Pick a picture and click the map. Hold Shift to place several. New towns, heroes and mines belong to the color chosen in the toolbar.</p>
            <p><b>Changing.</b> Double-click an object, or right-click it, for its properties. Drag it to move it, Delete removes it.</p>
            <p><b>Looking around.</b> Use the scrollbars, the overview, the arrow keys, or drag the empty land. The wheel zooms.</p>
            <p><b>Players.</b> Every color with a town or a hero takes part. Under Tools, Map specifications sets the name, who may play each color and how the map is won.</p>`, [['ok', 'Close']], { cls: 'win' });
        function save() {
            const key = put(saved, map);
            if (!key) { toast('There is no room left in this browser. Download the map instead, under File.', 5000); return false; }
            saved = result = key; clean = now();
            toast('Saved.'); render();
            return true;
        }
        function leave(play) {
            alive = false; stop.abort(); watch.disconnect();
            box.hidden = true; box.textContent = '';
            finish({ id: result, play });
        }
        async function close() {
            if (unsaved() && (undo.length || !saved)) {
                const v = await ask('Save this map?', '<p>It has changes that are not saved.</p>', [['yes', 'Save'], ['no', 'Do not save', 'alt'], ['stay', 'Keep editing', 'alt']], { cls: 'win' });
                if ((v !== 'no' && v !== 'yes') || (v === 'yes' && !save())) return;
            }
            leave(false);
        }
        async function play() {
            if (M.problems(map).errors.length) { check(); return; }
            if (save()) leave(true);
        }

        // ---- Clicks and fields ----
        const ARMY = o => (o.type === 'town' ? [] : [{ cid: 'pawn', n: 5 }]);
        const SET = {
            tab: v => { tab = v; item = null; if (isBrush(v)) { tool = v; sel = null; } else tool = 'select'; }, brush: v => { brush = +v; tool = tab; }, land: v => { land = +v; tool = tab; }, wild: v => { wild = +v; tool = tab; }, thick: v => { thick = v === 'yes'; }, wipe: v => { wipe = v; },
            item: v => { const o = GROUPS[tab][+v]; if (item && item.from === o) item = null; else setItem(+v); tool = 'select'; sel = null; }, arrow: () => { tool = 'select'; item = null; }, grid: () => { grid = !grid; }, blocked: () => { blocked = !blocked; },
        };
        const EDIT = {
            owner: v => { sel.owner = v === 'none' ? null : +v; }, strength: v => { sel.strength = v; }, mood: v => { sel.mood = v; }, still: v => { sel.still = v === 'yes'; }, level: v => { sel.level = +v; }, dragons: v => { sel.n = +v; },
            army: v => { sel.army = v === 'usual' ? null : sel.army || ARMY(sel); }, armyless: v => { sel.army.splice(+v, 1); if (!sel.army.length && ['monster', 'vault'].includes(sel.type)) sel.army = null; },
            armymore: () => { const c = Object.keys(D.CREATURES).find(k => !sel.army.some(a => a.cid === k)); sel.army.push({ cid: c, n: 5 }); },
            artless: v => { sel.arts.splice(+v, 1); }, built: v => { sel.built = v === 'usual' ? null : M.withNeeds(M.START_TOWN[sel.owner === null ? 'neutral' : 'own'], reqs(sel)); },
            build: v => { const need = reqs(sel), have = M.withNeeds(sel.built, need); sel.built = have.includes(v) ? have.filter(b => !M.withNeeds([b], need).includes(v)) : M.withNeeds([...have, v], need); },
            land: v => { sel.land = v === 'yes'; }, delete: () => drop(sel), fill: () => { map.terrain.fill(land); },
        };
        for (const i of [0, 1, 2, 3, null]) SET['p' + (i === null ? 'none' : i)] = () => { owner = i; if (item && OWNED.includes(item.type)) item.owner = item.type === 'hero' && i === null ? 0 : i; };
        const DO = {
            ...FILE, help, props, whole: () => { cam.t = Math.max(3, Math.min(VW, VH) / map.size); center({ x: (map.size - 1) / 2, y: (map.size - 1) / 2 }); overview(); },
            undo: () => swap(undo, redo), redo: () => swap(redo, undo), save, play, close, check, settings,
            in: () => { zoom(1.25, VW / 2, VH / 2); overview(); }, out: () => { zoom(.8, VW / 2, VH / 2); overview(); },
            chance: async () => {
                if (await ask('Make everything random?', '<p>Creatures, items, resources, mines and other objects on this map each become a random one of the same level. Players, land and roads stay. Undo takes it back.</p>', [['yes', 'Make random'], ['no', 'Cancel', 'alt']], { cls: 'win' }) === 'yes') { sel = null; change(() => { map = M.randomize(map); }); }
            },
            copy: () => { clip = JSON.parse(JSON.stringify(sel)); if (clip.type === 'hero') clip.name = ''; toast('Copied.'); },
            paste: () => { item = { ...clip }; tool = 'select'; sel = null; const p = clipAt; clipAt = null; if (p && inside(p) && M.fits(map, item.type, p.x, p.y, null, occ)) place(p); else render(); },
        };
        function clicked(e) {
            const b = e.target.closest('button');
            if (!b || !b.dataset.k) return;
            const { k, v } = b.dataset;
            if (k === 'menu') { if (menu && menu.from === v) hideMenu(); else openMenu(b); return; }
            if (!(k === 'paste' && menu && !menu.from)) clipAt = null;
            hideMenu();
            if (SET[k]) { SET[k](v); render(); } else if (EDIT[k]) { if (k === 'delete' && !sel) return; change(() => EDIT[k](v)); } else if (DO[k]) DO[k]();
        }
        on(box, 'click', clicked);
        on(box, 'pointerdown', e => { if (menu && !e.target.closest('.wpop, .wmenus')) hideMenu(); });
        on(box, 'pointerover', e => { const b = e.target.closest('.wmenus button'); if (b && menu && menu.from && menu.from !== b.dataset.v && e.pointerType === 'mouse') openMenu(b); }); // an open menu follows the mouse
        function changed(e) {
            const { p, i } = e.target.dataset, v = e.target.value;
            if (!p) return;
            if (p === 'again') { again = e.target.checked; return; }
            change(() => {
                if (p === 'acid') sel.army[+i].cid = v; else if (p === 'an') sel.army[+i].n = +v;
                else if (p === 'artmore') { if (v) sel.arts.push(v); }
                else if (p === 'art') { sel.tier = /^t\d$/.test(v) ? +v[1] : 0; sel.art = D.ARTIFACTS[v] ? v : 'any'; }
                else if (['level', 'n', 'gold', 'power'].includes(p)) sel[p] = +v || 0;
                else sel[p] = v;
                if (p === 'res' && v === 'any' && sel.type === 'resource') sel.n = 0;
                // the same rules as for an opened file
                const o = M.makeObject(sel);
                for (const q of Object.keys(o)) sel[q] = o[q];
            });
        }
        on(box, 'change', changed);
        on(root, 'keydown', e => {
            if (U.dialogOpen()) return;
            const typing = /INPUT|SELECT|TEXTAREA/.test(e.target.tagName), key = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey;
            if (ctrl && key === 's') { e.preventDefault(); save(); return; }
            if (typing) return;
            const step = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[key];
            if (ctrl && key === 'z') { e.preventDefault(); DO[e.shiftKey ? 'redo' : 'undo'](); } else if (ctrl && key === 'y') { e.preventDefault(); DO.redo(); }
            else if (step) { e.preventDefault(); if (e.shiftKey && sel) moveTo(sel, sel.x + step[0], sel.y + step[1]); else { cam.x += step[0] * cam.t * 2; cam.y += step[1] * cam.t * 2; clamp(); overview(); } }
            else if (key === ' ' && e.target === view) { e.preventDefault(); space = true; }
            else if ((key === 'delete' || key === 'backspace') && sel) { e.preventDefault(); change(() => drop(sel)); }
            else if (ctrl && key === 'c' && sel) { e.preventDefault(); DO.copy(); } else if (ctrl && key === 'v' && clip) { e.preventDefault(); clipAt = null; DO.paste(); }
            else if (ctrl) return;
            else if (key === 'enter' && sel && e.target === view) { e.preventDefault(); props(); }
            else if (key === 'g') { grid = !grid; render(); } else if (key === '+' || key === '=') DO.in(); else if (key === '-') DO.out();
            else if (key === 'escape') { if (menu) hideMenu(); else { item = null; sel = null; tool = 'select'; render(); } }
        });
        on(root, 'keyup', e => { if (e.key === ' ') space = false; });
        on(root, 'beforeunload', e => { if (undo.length && unsaved()) e.preventDefault(); });

        function fitView() { cam.t = Math.max(20, Math.min(44, Math.min(VW, VH) / map.size)); center(map.objects.find(o => o.type === 'town' && o.owner !== null) || { x: map.size / 2, y: map.size / 2 }); }
        const watch = new ResizeObserver(() => { resize(); overview(); });
        watch.observe(view.parentElement);
        resize(); fitView(); render(); loop();
        return done;
    }

    root.HeroesMapUi = { PRESETS, isPreset, mine, get, put, remove, thumb, create, openFile, download, nameOf, edit };
})(self);
