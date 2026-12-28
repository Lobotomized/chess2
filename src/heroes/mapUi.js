// Chess Lords: the map editor. Paint the land, put towns, heroes, creatures and
// treasure on it, set what they are like, then save and play that very map.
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
    const get = id => mine()[id] || null;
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
        const mark = (o, s) => { g.fillStyle = '#000'; g.fillRect(o.x * q - s, o.y * q - s, q + 2 * s, q + 2 * s); g.fillStyle = flagOf(o.owner); g.fillRect(o.x * q - s + 1, o.y * q - s + 1, q + 2 * s - 2, q + 2 * s - 2); };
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
                else { g.globalAlpha *= .55; A.drawPiece(g, D.CREATURES.pawn.icon, 'black', cx, by - t * .05, t * .95, t * 1.02); g.globalAlpha /= .55; chance(cx, by - t * .2, .8); }
                break;
            case 'mine': at(A.mine(o.res), .05, .98); flag(cx + t * .5, by - t * .05, t, flagOf(o.owner)); break;
            case 'dwelling': at(A.site({ ...o, big: D.CREATURES[o.cid].value >= 4 }), .05); A.drawPiece(g, D.CREATURES[o.cid].icon, 'white', cx + t * .42, by, t * .46, t * .5); break;
            case 'resource': if (o.res === 'any') { at(A.resource('wood'), 0, 1.1); chance(cx, by - t * .15, .7); } else at(A.resource(o.res), 0, 1.1); break;
            case 'chest': at(A.chest()); break;
            case 'campfire': at(A.campfire(), 0, .95); break;
            case 'artifact':
                g.fillStyle = 'rgba(255,244,190,.55)'; g.beginPath(); g.arc(cx, by - t * .42, t * .42, 0, 7); g.fill();
                if (o.art === 'any') chance(cx, by - t * .15, .85); else at(A.artifact(o.art));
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
    const PLACES = { stone: 'Standing Stone', windmill: 'Windmill', waterwheel: 'Water Wheel', well: 'Old Well', stables: 'Stables', tower: 'Lookout Tower', shrine: 'Shrine', hut: 'Hermit\'s Hut', vault: 'Vault', sign: 'Sign' };
    function nameOf(o) {
        switch (o.type) {
            case 'town': return o.name || (o.race === 'any' ? 'Town' : `${D.FACTIONS[o.race].name} town`);
            case 'hero': return o.name || 'Hero';
            case 'monster': return o.army ? o.army.map(a => `${a.n} ${a.n > 1 ? D.CREATURES[a.cid].plural : D.CREATURES[a.cid].name}`).join(', ') : `${cap(o.strength)} creatures`;
            case 'mine': return C.MINES[o.res].name;
            case 'dwelling': return `${D.CREATURES[o.cid].name} dwelling`;
            case 'resource': return o.res === 'any' ? 'Any resource' : cap(o.res);
            case 'chest': return 'Treasure chest';
            case 'campfire': return 'Campfire';
            case 'artifact': return o.art !== 'any' ? D.ARTIFACTS[o.art].name : o.tier ? `Any tier ${o.tier} artifact` : 'Any artifact';
            case 'stat': return C.STAT_SITES[o.stat];
            default: return PLACES[o.type];
        }
    }
    // What can be placed, by group
    const OWNED = ['town', 'hero', 'mine', 'dwelling'];
    const GROUPS = {
        Towns: [{ type: 'town', race: 'any' }, ...Object.keys(D.FACTIONS).map(race => ({ type: 'town', race }))],
        Heroes: [{ type: 'hero' }, ...Object.keys(M.HEROES).map(name => ({ type: 'hero', name }))],
        Creatures: [...Object.keys(M.STRENGTH).map(strength => ({ type: 'monster', strength })), ...Object.keys(D.CREATURES).map(cid => ({ type: 'monster', army: [{ cid, n: Math.max(1, Math.round(14 / D.CREATURES[cid].value)) }] }))],
        Mines: D.RESOURCES.map(res => ({ type: 'mine', res })),
        Treasure: [{ type: 'resource', res: 'any' }, ...D.RESOURCES.map(res => ({ type: 'resource', res })), { type: 'chest' }, { type: 'campfire' }, { type: 'vault' }],
        Artifacts: [{ type: 'artifact' }, ...M.TIERS.map(tier => ({ type: 'artifact', tier })), ...Object.keys(D.ARTIFACTS).sort((a, b) => D.ARTIFACTS[a].tier - D.ARTIFACTS[b].tier).map(art => ({ type: 'artifact', art }))],
        Places: [...Object.keys(C.STAT_SITES).map(stat => ({ type: 'stat', stat })), ...['stone', 'shrine', 'hut', 'well', 'stables', 'tower', 'windmill', 'waterwheel', 'sign'].map(type => ({ type }))],
        Dwellings: Object.keys(D.CREATURES).map(cid => ({ type: 'dwelling', cid })),
    };
    for (const k in GROUPS) GROUPS[k] = GROUPS[k].map(o => M.makeObject({ x: 0, y: 0, owner: null, ...o }));
    const TOOLS = { select: 'Select', land: 'Land', water: 'Water', wild: 'Obstacles', road: 'Road', things: 'Objects', erase: 'Erase' };
    const WILD = { 1: 'Trees', 2: 'Mountains', 4: 'Rocks' };

    // ==== A new map ====
    // Resolves with a map, or null.
    function create() {
        const pick = { size: 48, from: 'empty', land: 0 };
        const d = dialog('', {});
        const seg = (k, list) => `<div class="seg">${list.map(([v, l]) => `<button data-${k}="${v}" class="${String(pick[k]) === String(v) ? 'on' : ''}" aria-pressed="${String(pick[k]) === String(v)}">${l}</button>`).join('')}</div>`;
        const draw = () => {
            d.el.innerHTML = `<h2>New map</h2><div>Size${seg('size', Object.entries(M.SIZES).map(([v, l]) => [v, `${l}, ${v}×${v}`]))}</div>
                <div>Begin with${seg('from', [['empty', 'Empty land'], ['random', 'A random map']])}</div>
                ${pick.from === 'empty' ? `<div>Land<div class="swatches">${swatches(pick.land)}</div></div>` : '<p class="dim">A finished map with four towns that you can change as you like.</p>'}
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
        let tool = 'select', brush = 2, land = 0, wild = 1, thick = false, wipe = 'all', group = 'Towns', owner = 0, item = null, again = false;
        let sel = null, grid = false, blocked = false;
        let ground = A.ground(map), occ = M.occupancy(map);
        const cam = { x: 0, y: 0, t: 40 };
        let over = null;          // the tile under the mouse
        let moving = null;        // { o, x, y, dx, dy, on } while an object is dragged
        const undo = [], redo = [];
        const stop = new AbortController();
        let finish, alive = true, dirty = true;
        const done = new Promise(r => { finish = r; });
        const now = () => JSON.stringify(M.pack(map));
        const unsaved = () => now() !== clean;

        box.innerHTML = `<header class="tbar"><b class="mname"></b><span class="row">
                <button class="btn small alt" data-k="file">File</button><button class="btn small alt" data-k="settings">Map settings</button><button class="btn small alt" data-k="check">Check map</button>
                <button class="btn small alt" data-k="undo">Undo</button><button class="btn small alt" data-k="redo">Redo</button><button class="btn small" data-k="save">Save</button><button class="btn small" data-k="play">Play</button><button class="btn small alt" data-k="close">Close</button></span></header>
            <div class="mstage"><canvas class="mview" tabindex="0" aria-label="The map. Arrow keys move the view."></canvas><div class="mwhere" role="status"></div>
                <div class="mzoom"><button class="btn small alt" data-k="grid" aria-pressed="false">Grid</button><button class="btn small alt" data-k="blocked" aria-pressed="false">Blocked tiles</button><button class="btn small alt" data-k="out" aria-label="Zoom out">−</button><button class="btn small alt" data-k="in" aria-label="Zoom in">+</button></div></div>
            <aside class="mside"><canvas class="mmini" aria-label="Map overview"></canvas><div class="mtools" role="group" aria-label="Tools"></div><div class="mpanel"></div></aside>`;
        box.hidden = false;
        const view = $('.mview', box), g = view.getContext('2d'), mini = $('.mmini', box), panel = $('.mpanel', box);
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
            dpr = Math.min(2, root.devicePixelRatio || 1); VW = r.clientWidth; VH = r.clientHeight;
            view.width = VW * dpr; view.height = VH * dpr;
            clamp();
        }
        function clamp() {
            const full = map.size * cam.t, lim = (v, w) => (full + 60 < w ? (full - w) / 2 : Math.max(-60, Math.min(full - w + 60, v)));
            cam.x = lim(cam.x, VW); cam.y = lim(cam.y, VH); dirty = true;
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
            g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = '#0d0808'; g.fillRect(0, 0, VW, VH);
            g.translate(-Math.round(cam.x), -Math.round(cam.y));
            g.drawImage(ground, 0, 0, N * t, N * t);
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
            const ghost = moving && moving.on ? { o: moving.o, x: moving.x, y: moving.y } : tool === 'things' && item && over ? { o: item, x: over.x, y: over.y } : null;
            if (ghost) {
                const ok = M.fits(map, ghost.o.type, ghost.x, ghost.y, ghost.o, occ);
                for (const [i, j] of [[0, 0], ...M.solid(ghost.o.type)]) tint(ghost.x + i, ghost.y + j, ok ? 'rgba(123,224,74,.45)' : 'rgba(226,40,40,.55)');
                g.globalAlpha = .75; drawThing(g, ghost.o, ghost.x, ghost.y, t); g.globalAlpha = 1;
            } else if (over && !['select', 'things'].includes(tool)) {
                const a = brushTiles(over);
                if (a.length) { const xs = a.map(q => q[0]), ys = a.map(q => q[1]), l = Math.min(...xs), u = Math.min(...ys); g.strokeStyle = '#fff'; g.lineWidth = 2; g.strokeRect(l * t, u * t, (Math.max(...xs) - l + 1) * t, (Math.max(...ys) - u + 1) * t); }
            }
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
                ${armyFields(o, 'Garrison', o.owner === null ? 'A few creatures' : 'Nobody')}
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
        const artField = o => `<label>Artifact${select('art', [['any', 'Any'], ...M.TIERS.map(t => ['t' + t, `Any of tier ${t}`]), ...artList], o.art === 'any' ? (o.tier ? 't' + o.tier : 'any') : o.art)}</label>`;
        const FIELDS = {
            town: townFields, hero: heroFields,
            monster: o => `<div>Creatures${seg('army', [['usual', 'By chance'], ['own', 'Choose']], o.army ? 'own' : 'usual')}</div>${o.army ? armyFields(o, '') : `<div>Strength${seg('strength', Object.keys(M.STRENGTH).map(s => [s, cap(s)]), o.strength)}</div>`}
                <div>Mood${seg('mood', Object.entries(M.MOODS), o.mood)}</div><div>Every week${seg('still', [['no', 'They multiply'], ['yes', 'They stay as many']], o.still ? 'yes' : 'no')}</div>`,
            mine: o => `<div>Belongs to${colors('owner', o.owner, true)}</div><label>Kind${select('res', D.RESOURCES.map(r => [r, C.MINES[r].name]), o.res)}</label>`,
            dwelling: o => `<div>Belongs to${colors('owner', o.owner, true)}</div><label>Creature${select('cid', creatures, o.cid)}</label>`,
            resource: o => `<label>Kind${select('res', [['any', 'Any'], ...D.RESOURCES.map(r => [r, cap(r)])], o.res)}</label><label>How many${number('n', o.n, 50000, 'By chance')}</label>`,
            chest: o => `<label>Gold${number('gold', o.gold, 20000, '1000 to 2000')}</label><p class="dim">The hero may take experience instead, 500 less than the gold.</p>`,
            artifact: artField,
            vault: o => `${armyFields(o, 'Guards', 'By chance')}<label>Gold${number('gold', o.gold, 50000, '0')}</label>${artField(o)}`,
            stat: o => `<label>Kind${select('stat', Object.entries(C.STAT_SITES).map(([k, n]) => [k, `${n}, +${D.STAT_STEP[k]} ${D.STAT_NAMES[k]}`]), o.stat)}</label>`,
            shrine: o => `<label>Spell${select('spell', [['any', 'Any'], ...Object.keys(D.SPELLS).map(s => [s, `${D.SPELLS[s].name} (level ${D.SPELLS[s].level})`])], o.spell)}</label>`,
            hut: o => `<label>Skill${select('skill', [['any', 'Any'], ...Object.keys(D.SKILLS).map(s => [s, D.SKILLS[s].name])], o.skill)}</label>`,
            sign: o => `<label>What it says<textarea data-p="text" rows="4" maxlength="300">${esc(o.text)}</textarea></label>`,
        };
        const pics = new Map();
        const pic = o => { const key = JSON.stringify(o); if (!pics.has(key)) pics.set(key, picOf(o)); return pics.get(key); };
        function panelHtml() {
            if (tool === 'land') return `<div class="swatches">${swatches(land)}</div>${brushes()}<button class="btn small alt" data-k="fill">Cover the whole map</button><p class="dim">Paint over water to dry it up. Every race walks faster on its own land.</p>`;
            if (tool === 'water') return `${brushes()}<p class="dim">Nobody can cross water.</p>`;
            if (tool === 'wild') return `${seg('wild', Object.entries(WILD), wild)}${brushes()}<div>How many${seg('thick', [['no', 'Scattered'], ['yes', 'Solid wall']], thick ? 'yes' : 'no')}</div>`;
            if (tool === 'road') return '<p>Draw a road. Heroes move faster on it.</p>';
            if (tool === 'erase') return `<div>Erase${seg('wipe', [['all', 'All'], ['wild', 'Obstacles'], ['road', 'Roads'], ['things', 'Objects']], wipe)}</div>${brushes()}`;
            if (tool === 'things') {
                const list = GROUPS[group], owned = OWNED.includes(list[0].type), who = list[0].type === 'hero' && owner === null ? 0 : owner;
                return `<label>Group<select data-p="group">${opts(Object.keys(GROUPS).map(k => [k, k]), group)}</select></label>
                    ${owned ? `<div>For${colors('for', who, list[0].type !== 'hero')}</div>` : ''}
                    <label class="mkeep"><input type="checkbox" data-p="again" ${again ? 'checked' : ''}> Keep placing the same one</label>
                    <div class="mitems">${list.map((o, i) => `<button class="${item && item.from === o ? 'on' : ''}" data-k="item" data-v="${i}" aria-pressed="${!!item && item.from === o}"><img src="${pic(o)}" alt=""><span>${esc(nameOf(o))}</span></button>`).join('')}</div>`;
            }
            if (!sel) return '<p>Click something on the map to change it, or drag it to another place.</p><p class="dim">Drag the land to look around. The mouse wheel zooms, and the right button always drags the view.</p>';
            return `<h2>${esc(nameOf(sel))}</h2>${(FIELDS[sel.type] || (() => '<p class="dim">There is nothing to set here.</p>'))(sel)}<div class="row"><button class="btn small alt" data-k="copy">Make a copy</button><button class="btn small alt" data-k="delete">Delete</button></div>`;
        }
        function render() {
            occ = M.occupancy(map); dirty = true;
            const a = document.activeElement, was = a && panel.contains(a) ? a.dataset : null, top = panel.scrollTop;
            const key = was && (was.k ? `[data-k="${was.k}"][data-v="${was.v}"]` : was.p ? `[data-p="${was.p}"]${was.i ? `[data-i="${was.i}"]` : ''}` : null);
            $('.mname', box).textContent = map.name;
            $('.mtools', box).innerHTML = Object.entries(TOOLS).map(([k, l]) => `<button data-k="tool" data-v="${k}" class="${tool === k ? 'on' : ''}" aria-pressed="${tool === k}">${l}</button>`).join('');
            panel.innerHTML = panelHtml(); panel.scrollTop = top;
            const back = key && $(key, panel);
            if (back) back.focus({ preventScroll: true });
            $('[data-k=undo]', box).disabled = !undo.length; $('[data-k=redo]', box).disabled = !redo.length;
            for (const [k, v] of [['grid', grid], ['blocked', blocked]]) { const b = $(`[data-k=${k}]`, box); b.setAttribute('aria-pressed', v); b.classList.toggle('alt', !v); }
            view.style.cursor = tool === 'select' ? 'default' : 'crosshair';
            overview();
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
        function place(p) {
            if (!item) { toast('Pick something from the list first.'); return; }
            if (!M.fits(map, item.type, p.x, p.y, null, occ)) { toast('There is no room for it here.'); return; }
            if (map.objects.length >= M.MAX_OBJECTS) { toast('The map is full.'); return; }
            if (item.type === 'hero' && item.name && map.objects.some(o => o.name === item.name && o.type === 'hero')) { toast(`${esc(item.name)} is on the map already.`); return; }
            change(() => {
                const o = M.makeObject({ ...item, x: p.x, y: p.y });
                M.clearFor(map, o); map.objects.push(o);
                if (!again) { sel = o; tool = 'select'; item = null; }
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
        function setItem(i) { const o = GROUPS[group][i]; item = { ...JSON.parse(JSON.stringify(o)), from: o }; if (OWNED.includes(o.type)) item.owner = o.type === 'hero' && owner === null ? 0 : owner; }

        // ---- Mouse and touch ----
        const tileAt = e => { const r = view.getBoundingClientRect(); return { x: Math.floor((e.clientX - r.left + cam.x) / cam.t), y: Math.floor((e.clientY - r.top + cam.y) / cam.t) }; };
        const inside = p => p.x >= 0 && p.y >= 0 && p.x < map.size && p.y < map.size;
        const at = p => { const k = p.y * map.size + p.x, q = occ.at.get(k); return occ.heroes.get(k) || (q && q.o) || null; };
        const fingers = new Map();
        let pan = null, space = false;
        const on = (el, type, f, o) => el.addEventListener(type, f, { signal: stop.signal, ...o });
        on(view, 'contextmenu', e => e.preventDefault());
        on(view, 'pointerdown', e => {
            view.focus({ preventScroll: true });
            fingers.set(e.pointerId, e); view.setPointerCapture(e.pointerId);
            if (fingers.size > 1) { // the second finger turns a stroke into a look around
                if (stroke) { const old = undo.pop(), r = boxOf(old, map); map = old; sel = null; if (r) A.ground(map, ground, r); stroke = null; render(); }
                moving = null; pan = null; return;
            }
            const p = tileAt(e), start = { x: e.clientX, y: e.clientY, cx: cam.x, cy: cam.y, p, tap: false };
            over = p;
            if (e.button === 1 || e.button === 2 || space) { pan = start; e.preventDefault(); return; }
            if (e.button) return;
            if (tool === 'things') { pan = { ...start, tap: true }; return; }
            if (tool === 'select') {
                const o = inside(p) && at(p);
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
                zoom(b / Math.max(1, a), (e.clientX + o.clientX) / 2 - r.left, (e.clientY + o.clientY) / 2 - r.top);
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
            if (e.type === 'pointerup' && q && q.tap && !q.on && inside(q.p)) place(q.p);
            if (e.pointerType === 'touch') over = null;
            overview();
        };
        on(view, 'pointerup', lift); on(view, 'pointercancel', lift);
        on(view, 'pointerleave', () => { if (!fingers.size) { over = null; dirty = true; where(); } });
        on(view, 'wheel', e => { e.preventDefault(); const r = view.getBoundingClientRect(); zoom(Math.exp(-e.deltaY * .0012), e.clientX - r.left, e.clientY - r.top); overview(); }, { passive: false });
        const miniGo = e => { const r = mini.getBoundingClientRect(); center({ x: (e.clientX - r.left) / r.width * map.size - .5, y: (e.clientY - r.top) / r.height * map.size - .5 }); overview(); };
        on(mini, 'pointerdown', e => { mini.setPointerCapture(e.pointerId); miniGo(e); });
        on(mini, 'pointermove', e => { if (e.buttons) miniGo(e); });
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
            const d = dialog(`<h2>Map settings</h2>
                <label>Name<input data-f="name" maxlength="40" value="${esc(map.name)}"></label>
                <label>Description<textarea data-f="about" rows="3" maxlength="600">${esc(map.about)}</textarea></label>
                <div>Players<div class="mseats">${D.PLAYER_COLORS.map((c, i) => `<label><span><i style="background:${c.hex}"></i>${c.name}</span>${seats.includes(i) ? `<select data-f="seat${i}">${opts(Object.entries(M.SEATS), map.seats[i])}</select>` : '<span class="dim">Has no town or hero on the map</span>'}</label>`).join('')}</div></div>
                <label>How you win<select data-f="goal">${opts([['all', 'Defeat everyone'], ['town', 'Capture a town, or defeat everyone', !towns.length], ['art', 'Find an artifact, or defeat everyone']], goal)}</select></label>
                <label data-for="town">Town<select data-f="gtown">${opts(towns.map(t => [`${t.x},${t.y}`, `${nameOf(t)} at ${t.x}, ${t.y}`]), map.goal && map.goal.type === 'town' ? `${map.goal.x},${map.goal.y}` : '')}</select></label>
                <label data-for="art">Artifact<select data-f="gart">${opts(artList, map.goal && map.goal.art)}</select></label>
                <label>Days you have to win<input type="number" min="0" max="999" data-f="days" value="${map.days || ''}" placeholder="No limit"></label>
                <div class="row end"><button class="btn alt" data-close="">Cancel</button><button class="btn" data-ok>Done</button></div>`, { cls: 'mform' });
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
                <div class="row end"><button class="btn" data-close="ok">Close</button></div>`);
            d.el.addEventListener('click', e => { const b = e.target.closest('[data-show]'); if (!b) return; sel = all[+b.dataset.show].o; tool = 'select'; center(sel); render(); d.close('ok'); });
            return d.done;
        }
        async function another() { return !unsaved() || await ask('Leave this map?', '<p>It has changes that are not saved.</p>', [['no', 'Keep editing', 'alt'], ['yes', 'Leave it']]) === 'yes'; }
        function load(m, key) { map = M.normalize(M.pack(m)); saved = key; clean = null; undo.length = redo.length = 0; sel = null; item = null; tool = 'select'; ground = A.ground(map); fitView(); render(); }
        async function file() {
            const v = await ask('File', '<p class="dim">Saving keeps the map in this browser. Download it to keep it elsewhere or to give it to a friend.</p>', [['new', 'New map', 'alt'], ['open', 'Open a file', 'alt'], ['copy', 'Save as a copy', 'alt'], ['down', 'Download']]);
            if (v === 'down') download(map);
            if (v === 'copy') { change(() => { map.name = `${map.name} copy`.slice(0, 40); }); saved = null; save(); }
            if (v === 'new' && await another()) { const m = await create(); if (m) load(m, null); }
            if (v === 'open' && await another()) { const m = await openFile(); if (m) load(m, null); }
        }
        function save() {
            const key = put(saved, map);
            if (!key) { toast('There is no room left in this browser. Download the map instead, under File.', 5000); return false; }
            saved = result = key; clean = now();
            toast('Saved.');
            return true;
        }
        function leave(play) {
            alive = false; stop.abort(); watch.disconnect();
            box.hidden = true; box.textContent = '';
            finish({ id: result, play });
        }
        async function close() {
            if (unsaved() && (undo.length || !saved)) {
                const v = await ask('Save this map?', '<p>It has changes that are not saved.</p>', [['stay', 'Keep editing', 'alt'], ['no', 'Do not save', 'alt'], ['yes', 'Save']]);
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
            tool: v => { tool = v; if (v !== 'select') sel = null; }, brush: v => { brush = +v; }, land: v => { land = +v; }, wild: v => { wild = +v; }, thick: v => { thick = v === 'yes'; }, wipe: v => { wipe = v; },
            for: v => { owner = v === 'none' ? null : +v; if (item) item.owner = owner; }, item: v => setItem(+v), grid: () => { grid = !grid; }, blocked: () => { blocked = !blocked; },
        };
        const EDIT = {
            owner: v => { sel.owner = v === 'none' ? null : +v; }, strength: v => { sel.strength = v; }, mood: v => { sel.mood = v; }, still: v => { sel.still = v === 'yes'; },
            army: v => { sel.army = v === 'usual' ? null : sel.army || ARMY(sel); }, armyless: v => { sel.army.splice(+v, 1); if (!sel.army.length && ['monster', 'vault'].includes(sel.type)) sel.army = null; },
            armymore: () => { const c = Object.keys(D.CREATURES).find(k => !sel.army.some(a => a.cid === k)); sel.army.push({ cid: c, n: 5 }); },
            artless: v => { sel.arts.splice(+v, 1); }, built: v => { sel.built = v === 'usual' ? null : M.withNeeds(M.START_TOWN[sel.owner === null ? 'neutral' : 'own'], reqs(sel)); },
            build: v => { const need = reqs(sel), have = M.withNeeds(sel.built, need); sel.built = have.includes(v) ? have.filter(b => !M.withNeeds([b], need).includes(v)) : M.withNeeds([...have, v], need); },
            delete: () => drop(sel), fill: () => { map.terrain.fill(land); },
        };
        const DO = {
            undo: () => swap(undo, redo), redo: () => swap(redo, undo), save, play, close, check, settings, file,
            in: () => { zoom(1.25, VW / 2, VH / 2); overview(); }, out: () => { zoom(.8, VW / 2, VH / 2); overview(); },
            copy: () => { item = JSON.parse(JSON.stringify(sel)); if (item.type === 'hero') item.name = ''; group = Object.keys(GROUPS).find(k => GROUPS[k].some(o => o.type === item.type)); tool = 'things'; sel = null; render(); toast('Click where the copy should go.'); },
        };
        on(box, 'click', e => {
            const b = e.target.closest('button');
            if (!b || !b.dataset.k) return;
            const { k, v } = b.dataset;
            if (SET[k]) { SET[k](v); render(); } else if (EDIT[k]) change(() => EDIT[k](v)); else if (DO[k]) DO[k]();
        });
        on(box, 'change', e => {
            const { p, i } = e.target.dataset, v = e.target.value;
            if (!p) return;
            if (p === 'group') { group = v; item = null; render(); return; }
            if (p === 'again') { again = e.target.checked; return; }
            change(() => {
                if (p === 'acid') sel.army[+i].cid = v; else if (p === 'an') sel.army[+i].n = +v;
                else if (p === 'artmore') { if (v) sel.arts.push(v); }
                else if (p === 'art') { sel.tier = /^t\d$/.test(v) ? +v[1] : 0; sel.art = D.ARTIFACTS[v] ? v : 'any'; }
                else if (['level', 'n', 'gold'].includes(p)) sel[p] = +v || 0;
                else sel[p] = v;
                // the same rules as for an opened file
                const o = M.makeObject(sel);
                for (const q of Object.keys(o)) sel[q] = o[q];
            });
        });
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
            else if (key === 'escape') { item = null; sel = null; tool = 'select'; render(); }
        });
        on(root, 'keyup', e => { if (e.key === ' ') space = false; });
        on(root, 'beforeunload', e => { if (undo.length && unsaved()) e.preventDefault(); });

        function fitView() { cam.t = Math.max(20, Math.min(44, Math.min(VW, VH) / map.size)); center(map.objects.find(o => o.type === 'town' && o.owner !== null) || { x: map.size / 2, y: map.size / 2 }); }
        const watch = new ResizeObserver(() => { resize(); overview(); });
        watch.observe(view.parentElement);
        resize(); fitView(); render(); loop();
        return done;
    }

    root.HeroesMapUi = { mine, get, put, remove, thumb, create, openFile, download, nameOf, edit };
})(self);
