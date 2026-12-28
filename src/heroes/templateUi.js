// Chess Lords: the map template editor, and where templates are kept.
(function (root) {
    'use strict';
    const D = root.HeroesData, C = root.HeroesCore, M = root.HeroesTemplates, A = root.HeroesArt, U = root.HeroesCommon;
    const { $, esc, ask, dialog, toast } = U;
    const KEY = 'chesslords-templates';

    // ---- Kept in this browser: { id: template } ----
    function mine() {
        const out = {};
        try { for (const [id, t] of Object.entries(JSON.parse(localStorage.getItem(KEY)) || {})) { const n = M.normalize(t); if (n) out[id] = n; } } catch (e) { /* storage blocked or broken */ }
        return out;
    }
    function store(all) { try { localStorage.setItem(KEY, JSON.stringify(all)); return true; } catch (e) { return false; } }
    const isPreset = id => Object.prototype.hasOwnProperty.call(M.PRESETS, id);
    const get = id => (isPreset(id) ? M.PRESETS[id] : mine()[id]) || null;
    function put(id, t) {
        const key = id || 'my' + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36);
        return store({ ...mine(), [key]: t }) ? key : null;
    }
    function remove(id) { const all = mine(); delete all[id]; return store(all); }

    // ---- Pictures ----
    const landOf = z => (z.land === 'sand' ? 4 : D.FACTIONS[z.land] ? D.FACTIONS[z.land].terrain : null);
    // zones whose land is up to chance alternate between two shades of parchment
    const colorOf = (z, i) => { const l = z.who === 'none' ? landOf(z) : null; return l === null ? ['#d9c596', '#cbb482'][i % 2] : A.LAND[l].base; };
    function drawZones(canvas, t, L) {
        const N = t.size, q = 10, g = canvas.getContext('2d');
        canvas.width = canvas.height = N * q;
        for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
            const k = y * N + x;
            g.fillStyle = L.border[k] ? '#6f5a49' : colorOf(t.zones[L.owner[k]], L.owner[k]);
            g.fillRect(x * q, y * q, q, q);
            if (L.border[k] && (x + y) % 2) { g.fillStyle = '#8a7360'; g.beginPath(); g.moveTo(x * q, y * q + q); g.lineTo(x * q + q / 2, y * q + 1); g.lineTo(x * q + q, y * q + q); g.fill(); }
        }
    }
    const LINK_COLORS = { none: '#fff', weak: '#9fce6a', normal: '#f0cd83', strong: '#f4586d' };
    // A small picture of a template for the start menu
    function thumb(t) {
        const c = document.createElement('canvas'), L = M.layout(t);
        drawZones(c, t, L);
        const g = c.getContext('2d'), at = id => L.at[t.zones.findIndex(z => z.id === id)];
        for (const l of t.links) for (const [w, col] of [[15, A.INK], [8, LINK_COLORS[l.guard]]]) {
            const a = at(l.a), b = at(l.b);
            g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(a.x * 10 + 5, a.y * 10 + 5); g.lineTo(b.x * 10 + 5, b.y * 10 + 5); g.stroke();
        }
        t.zones.forEach((z, i) => {
            const r = t.size * .55;
            g.fillStyle = z.who !== 'none' ? '#f4586d' : z.town ? '#f6ead2' : '#8a6630'; g.strokeStyle = A.INK; g.lineWidth = 5;
            g.beginPath(); g.arc(L.at[i].x * 10 + 5, L.at[i].y * 10 + 5, r, 0, 7); g.fill(); g.stroke();
        });
        return c.toDataURL();
    }
    // A whole made map, without fog
    function drawMap(canvas, G) {
        const N = G.size, T = Math.round(1440 / N), k = T / A.T, g = canvas.getContext('2d');
        canvas.width = canvas.height = N * T;
        g.drawImage(A.ground(G), 0, 0, N * T, N * T);
        const at = (s, x, y, sc) => { const q = k * (sc || 1); g.drawImage(s.c, (x + .5) * T - s.w * q / 2, (y + 1) * T - s.h * q, s.w * q, s.h * q); };
        const flags = [];
        for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
            const i = y * N + x, ob = G.obst[i], v = Math.floor(A.hash(x, y, 1) * 6), land = G.terrain[i], o = G.objects[G.grid[i]];
            if (ob === C.OB.TREE) at(A.tree(land, v), x, y); else if (ob === C.OB.MOUNTAIN) at(A.mountain(land, v), x, y, 1.1); else if (ob === C.OB.ROCK) at(A.rock(land, v), x, y);
            if (!o) continue;
            if (o.type === 'town') { const t = G.towns[o.town]; at(A.town(t.faction, 1), x, y, 1.15); if (t.owner !== null) flags.push([x, y, G.players[t.owner]]); }
            else if (o.type === 'mine') at(A.mine(o.res), x, y);
            else if (o.type === 'monster') A.drawPiece(g, D.CREATURES[o.army.find(Boolean).cid].icon, 'black', (x + .5) * T, (y + 1) * T, T * .95, T);
            else if (o.type === 'resource') at(A.resource(o.res), x, y); else if (o.type === 'chest') at(A.chest(), x, y); else if (o.type === 'campfire') at(A.campfire(), x, y);
            else if (o.type === 'artifact') at(A.artifact(o.art), x, y); else at(A.site(o), x, y);
        }
        g.textAlign = 'center'; g.lineJoin = 'round'; g.font = `${Math.round(1440 / 34)}px 'Lilita One', sans-serif`;
        for (const [x, y, p] of flags) { g.lineWidth = 9; g.strokeStyle = A.INK; const w = p.human ? 'You' : p.name, py = (y + 1) * T + 40; g.strokeText(w, (x + .5) * T, py); g.fillStyle = D.PLAYER_COLORS[p.color].hex; g.fillText(w, (x + .5) * T, py); }
    }
    function sample(t) {
        const d = dialog('<h2>A map from this template</h2><p class="dim">Every new game gets a different one.</p><canvas class="tsample" role="img" aria-label="A map made from this template"></canvas><div class="row end"><button class="btn alt" data-more>Another one</button><button class="btn" data-close="ok">Close</button></div>', { cls: 'wide' });
        const draw = () => drawMap($('.tsample', d.el), C.newGame({ template: t, opponents: 3 }));
        d.el.addEventListener('click', e => { if (e.target.closest('[data-more]')) draw(); });
        draw();
        return d.done;
    }

    // ---- Sharing ----
    async function share(t) {
        const d = dialog(`<h2>Share ${esc(t.name)}</h2><p>Send this code to a friend. They pick Paste a code in the start menu.</p><textarea class="tcode" readonly rows="6" aria-label="Template code">${esc(M.toCode(t))}</textarea><div class="row end"><button class="btn alt" data-close="ok">Close</button><button class="btn" data-copy>Copy</button></div>`);
        d.el.addEventListener('click', async e => {
            if (!e.target.closest('[data-copy]')) return;
            const box = $('.tcode', d.el);
            box.select();
            let ok = false;
            try { await navigator.clipboard.writeText(box.value); ok = true; } catch (err) { try { ok = document.execCommand('copy'); } catch (e2) { /* the text stays selected */ } }
            toast(ok ? 'Copied.' : 'Press Ctrl+C to copy the selected code.');
        });
        return d.done;
    }
    // Resolves with the id of the new template, or null.
    function paste() {
        const d = dialog('<h2>Paste a code</h2><p>Paste the code of a template somebody shared with you.</p><textarea class="tcode" rows="6" aria-label="Template code"></textarea><p class="bad" role="alert" hidden></p><div class="row end"><button class="btn alt" data-close="">Go back</button><button class="btn" data-add>Add template</button></div>');
        $('.tcode', d.el).focus();
        d.el.addEventListener('click', e => {
            if (!e.target.closest('[data-add]')) return;
            const t = M.fromCode($('.tcode', d.el).value.trim()), id = t && put(null, t), no = $('.bad', d.el);
            if (id) { d.close(id); return; }
            no.hidden = false; no.textContent = t ? 'This browser does not allow saving.' : 'This is not a template code. Copy the whole code, from the first { to the last }.';
        });
        return d.done;
    }

    // ==== The editor ====
    // Resolves with the id it was saved under, or null.
    function edit(id, from) {
        const own = id && !isPreset(id);
        const t = JSON.parse(JSON.stringify(from));
        if (!own && id) t.name = `My ${t.name}`.slice(0, 40);
        const box = $('#templates');
        let saved = own ? id : null, result = null, clean = JSON.stringify(t);
        let zoneId = null, linkOn = null; // what is selected
        let joining = false;              // the next zone clicked gets connected
        let L = null, faults = [];
        const undo = [];
        let finish;
        const done = new Promise(r => { finish = r; });

        const zoneBy = q => t.zones.find(z => z.id === q);
        const nameOf = z => `${z.who === 'none' ? (z.town ? 'Town' : 'Wild land') : z.who === 'any' ? 'Start' : M.WHO[z.who]} ${z.id}`;
        const dirty = () => JSON.stringify(t) !== clean;
        const remember = () => { const s = JSON.stringify(t); if (undo[undo.length - 1] !== s) undo.push(s); if (undo.length > 100) undo.shift(); };
        function change(f) { remember(); f(); render(); }
        function goBack() {
            let s = undo.pop();
            while (s === JSON.stringify(t)) s = undo.pop(); // nothing had changed yet
            if (!s) { render(); return; }
            for (const k of Object.keys(t)) delete t[k];
            Object.assign(t, JSON.parse(s));
            if (!zoneBy(zoneId)) zoneId = null;
            linkOn = linkOn && M.findLink(t.links, linkOn.a, linkOn.b) || null; joining = false;
            render();
        }

        const seg = (key, list, now, off) => `<div class="seg" role="group">${list.map(([v, l]) => `<button data-k="${key}" data-v="${v}" class="${String(now) === String(v) ? 'on' : ''}" aria-pressed="${String(now) === String(v)}" ${off ? 'disabled' : ''}>${l}</button>`).join('')}</div>`;
        const cap = s => s[0].toUpperCase() + s.slice(1);
        const words = o => (Array.isArray(o) ? o : Object.keys(o)).map(v => [v, cap(v)]);
        const landName = v => (v === 'any' ? 'Up to chance' : v === 'sand' ? 'Sand, town of any race' : `${D.TERRAINS[D.FACTIONS[v].terrain].name}, ${D.FACTIONS[v].name}`);

        function zonePanel(z) {
            const links = t.links.filter(l => l.a === z.id || l.b === z.id);
            return `<h2>${nameOf(z)}</h2>
                <div>Who starts here${seg('who', Object.entries(M.WHO), z.who)}</div>
                ${z.who !== 'none' ? '<p class="dim">The land and town are those of whoever starts here. If nobody does, a neutral town stands here.</p>' : `
                <div>Town${seg('town', [['yes', 'Neutral town'], ['no', 'No town']], z.town ? 'yes' : 'no')}</div>
                <label>Land and race<select data-k="land">${M.lands().map(v => `<option value="${v}" ${z.land === v ? 'selected' : ''}>${landName(v)}</option>`).join('')}</select></label>`}
                <div>Zone size${seg('area', words(M.AREA), z.area)}</div>
                <div>Treasure${seg('treasure', words(M.TREASURE), z.treasure)}</div>
                <div>Guards inside${seg('guards', words(M.GUARDS), z.guards)}</div>
                <div>Mines<div class="tmines">${M.MINE_KINDS.map(k => `<div class="chip">${U.resImg(k === 'rare' ? 'crystal' : k)}<span>${cap(k)}</span><button data-k="less" data-v="${k}" aria-label="One ${k} mine less" ${z.mines[k] ? '' : 'disabled'}>−</button><b class="num">${z.mines[k]}</b><button data-k="more" data-v="${k}" aria-label="One ${k} mine more" ${z.mines[k] < M.MOST_MINES[k] ? '' : 'disabled'}>+</button></div>`).join('')}</div></div>
                <div>Connections<div class="chips">${links.map(l => `<button class="chip" data-k="golink" data-v="${l.a}-${l.b}"><i style="background:${LINK_COLORS[l.guard]}"></i>${nameOf(zoneBy(l.a === z.id ? l.b : l.a))}</button>`).join('') || '<span class="dim">None yet.</span>'}</div></div>
                <div class="row"><button class="btn small" data-k="join" ${t.zones.length > 1 ? '' : 'disabled'}>${joining ? 'Stop connecting' : 'Connect to a zone'}</button><button class="btn small alt" data-k="delzone" ${t.zones.length > 1 ? '' : 'disabled'}>Delete zone</button></div>`;
        }
        function linkPanel(l) {
            return `<h2>${nameOf(zoneBy(l.a))} to ${nameOf(zoneBy(l.b))}</h2>
                <div>Guard on the pass${seg('guard', words(M.LINK_GUARDS), l.guard)}</div>
                <div>Road${seg('road', [['yes', 'Road'], ['no', 'No road']], l.road ? 'yes' : 'no')}</div>
                <p class="dim">Heroes move faster on a road.</p>
                <div class="row"><button class="btn small alt" data-k="dellink">Delete connection</button></div>`;
        }
        const mapPanel = () => `<h2>The whole map</h2>
            <div>Map size${seg('size', Object.entries(M.SIZES), t.size)}</div>
            <p>Drag the zones to where they should lie. Select a zone or the badge on a connection to change it.</p>
            <p class="dim">The brown lines are mountains. Zones that touch can be connected, and the connections are the only ways through.</p>
            <div class="row"><button class="btn small alt" data-k="share">Share as a code</button></div>`;

        function stage() {
            L = M.layout(t); faults = M.problems(t, L);
            drawZones($('.tzones', box), t, L);
            const pos = i => ({ x: (L.at[i].x + .5) / t.size * 100, y: (L.at[i].y + .5) / t.size * 100 });
            const at = q => pos(t.zones.findIndex(z => z.id === q));
            const bad = l => faults.some(f => f.link === l);
            $('.tlines', box).innerHTML = t.links.map(l => { const a = at(l.a), b = at(l.b), xy = `x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"`; return `<line ${xy} stroke="${l === linkOn ? '#fff' : A.INK}" stroke-width="${l === linkOn ? 2.4 : 1.9}"/><line ${xy} stroke="${bad(l) ? '#ff3b2f' : LINK_COLORS[l.guard]}" stroke-width="1.1" ${bad(l) ? 'stroke-dasharray="1.6 1.2"' : l.road ? '' : 'stroke-dasharray="2.6 1"'}/>`; }).join('');
            for (const el of box.querySelectorAll('.tnode')) { const p = at(+el.dataset.v); el.style.left = p.x + '%'; el.style.top = p.y + '%'; el.classList.toggle('bad', faults.some(f => f.zone === +el.dataset.v)); }
            t.links.forEach((l, i) => { const el = box.querySelectorAll('.tbadge')[i], a = at(l.a), b = at(l.b); if (el) { el.style.left = (a.x + b.x) / 2 + '%'; el.style.top = (a.y + b.y) / 2 + '%'; } });
            const n = M.maxOpponents(t);
            $('.tstate', box).innerHTML = joining ? `<p class="ask">Now pick the zone that ${nameOf(zoneBy(zoneId))} connects to.</p>`
                : faults.length ? `<p class="bad"><b>Not playable yet.</b> ${faults[0].zone ? nameOf(zoneBy(faults[0].zone)) + ': ' : faults[0].link ? `${nameOf(zoneBy(faults[0].link.a))} to ${nameOf(zoneBy(faults[0].link.b))}: ` : ''}${faults[0].text}${faults.length > 1 ? ` <span class="dim">And ${faults.length - 1} more.</span>` : ''}</p>`
                    : `<p class="good">Ready to play, with up to ${n} ${n === 1 ? 'opponent' : 'opponents'}.</p>`;
            $('[data-k=sample]', box).disabled = faults.length > 0;
            $('[data-k=undo]', box).disabled = !undo.length;
        }
        function render() {
            const was = document.activeElement && box.contains(document.activeElement) ? document.activeElement.dataset : null;
            const key = was && was.k ? `[data-k="${was.k}"]${was.v !== undefined ? `[data-v="${was.v}"]` : ''}` : null;
            const badge = { none: 'Open', weak: 'Weak', normal: 'Guard', strong: 'Strong' };
            $('.tnodes', box).innerHTML = t.links.map(l => `<button class="tbadge ${l === linkOn ? 'on' : ''}" data-k="link" data-v="${l.a}-${l.b}" style="background:${LINK_COLORS[l.guard]}" aria-label="Connection from ${nameOf(zoneBy(l.a))} to ${nameOf(zoneBy(l.b))}, guard: ${l.guard}">${badge[l.guard]}</button>`).join('')
                + t.zones.map(z => `<button class="tnode ${z.id === zoneId ? 'on' : ''} ${z.who !== 'none' ? 'start' : ''}" data-k="zone" data-v="${z.id}" aria-pressed="${z.id === zoneId}" title="Drag to move, or use the arrow keys">
                    ${z.town ? U.spriteImg('town' + (D.FACTIONS[z.land] && z.who === 'none' ? z.land : 'classic'), A.town(D.FACTIONS[z.land] && z.who === 'none' ? z.land : 'classic', 1), '') : U.spriteImg('chest', A.chest(), '')}
                    <span>${nameOf(z)}</span><em>${cap(z.treasure)}</em></button>`).join('');
            $('.tpanel', box).innerHTML = linkOn ? linkPanel(linkOn) : zoneId !== null ? zonePanel(zoneBy(zoneId)) : mapPanel();
            $('[data-k=add]', box).disabled = t.zones.length >= M.MAX_ZONES;
            const nameBox = $('[data-k=name]', box);
            if (nameBox.value !== t.name && document.activeElement !== nameBox) nameBox.value = t.name;
            stage();
            const again = key && $(key, box);
            if (again && document.activeElement !== again) again.focus({ preventScroll: true });
        }

        function addZone() {
            // where there is most room
            let best = null;
            const all = t.zones.map(z => M.tileOf(t, z));
            for (let y = 10; y <= 90; y += 5) for (let x = 10; x <= 90; x += 5) {
                const p = M.tileOf(t, { x, y }), d = Math.min(...all.map(q => Math.hypot(p.x - q.x, p.y - q.y)));
                if (!best || d > best.d) best = { x, y, d };
            }
            const id = Math.max(...t.zones.map(z => z.id)) + 1;
            change(() => { t.zones.push(M.makeZone({ id, x: best.x, y: best.y })); zoneId = id; linkOn = null; joining = false; });
        }
        function pickZone(q) {
            if (joining && q !== zoneId) {
                const old = M.findLink(t.links, zoneId, q);
                joining = false;
                if (old) { linkOn = old; zoneId = null; render(); return; }
                change(() => { linkOn = { a: zoneId, b: q, guard: 'normal', road: true }; t.links.push(linkOn); zoneId = null; });
                return;
            }
            joining = false; linkOn = null; zoneId = q; render();
        }
        function delZone() { change(() => { t.zones = t.zones.filter(z => z.id !== zoneId); t.links = t.links.filter(l => l.a !== zoneId && l.b !== zoneId); zoneId = null; joining = false; }); }
        function delLink() { change(() => { t.links = t.links.filter(l => l !== linkOn); linkOn = null; }); }
        function save() {
            t.name = t.name.trim() || 'My template';
            const key = put(saved, M.normalize(t));
            if (!key) { toast('This browser does not allow saving.'); return false; }
            saved = result = key; clean = JSON.stringify(t);
            toast(faults.length ? 'Saved. It cannot be played until the problem is fixed.' : 'Saved.');
            return true;
        }
        async function leave() {
            if (dirty()) {
                const v = await ask('Save your changes?', '<p>This template has changes that are not saved.</p>', [['stay', 'Keep editing', 'alt'], ['no', 'Do not save', 'alt'], ['yes', 'Save']]);
                if (v !== 'no' && v !== 'yes') return;
                if (v === 'yes' && !save()) return;
            }
            box.hidden = true; box.textContent = '';
            removeEventListener('keydown', keys);
            stop.abort();
            finish(result);
        }

        const SET = {
            size: v => { t.size = +v; }, who: v => { const z = zoneBy(zoneId); z.who = v; if (v !== 'none') z.town = true; }, town: v => { zoneBy(zoneId).town = v === 'yes'; },
            area: v => { zoneBy(zoneId).area = v; }, guards: v => { zoneBy(zoneId).guards = v; }, land: v => { zoneBy(zoneId).land = v; },
            // the usual mines follow the treasure, unless they were changed by hand
            treasure: v => { const z = zoneBy(zoneId), same = M.MINE_KINDS.every(k => z.mines[k] === M.USUAL_MINES[z.treasure][k]); z.treasure = v; if (same) z.mines = { ...M.USUAL_MINES[v] }; },
            less: v => { zoneBy(zoneId).mines[v]--; }, more: v => { zoneBy(zoneId).mines[v]++; },
            guard: v => { linkOn.guard = v; }, road: v => { linkOn.road = v === 'yes'; },
        };
        const DO = {
            add: addZone, undo: goBack, save, close: leave, sample: () => sample(M.normalize(t)), share: () => share(t), delzone: delZone, dellink: delLink,
            join: () => { joining = !joining; render(); if (joining) $('.tstage', box).scrollIntoView({ block: 'nearest' }); },
        };

        box.innerHTML = `<header class="tbar"><label>Name<input data-k="name" maxlength="40" value="${esc(t.name)}"></label>
                <span class="row"><button class="btn small alt" data-k="add">Add zone</button><button class="btn small alt" data-k="undo">Undo</button><button class="btn small alt" data-k="sample">Try a map</button><button class="btn small" data-k="save">Save</button><button class="btn small alt" data-k="close">Close</button></span></header>
            <div class="tstage"><div class="tmap"><canvas class="tzones"></canvas><svg class="tlines" viewBox="0 0 100 100" aria-hidden="true"></svg><div class="tnodes"></div></div><div class="tstate" role="status"></div></div>
            <aside class="tpanel"></aside>`;
        box.hidden = false;
        const stop = new AbortController(), on = (type, f) => box.addEventListener(type, f, { signal: stop.signal });

        let drag = null, dragged = false;
        on('pointerdown', e => {
            const el = e.target.closest('.tnode');
            dragged = false;
            if (!el || e.button) return;
            drag = { el, id: +el.dataset.v, x: e.clientX, y: e.clientY, on: false };
            el.setPointerCapture(e.pointerId);
        });
        on('pointermove', e => {
            if (!drag || (!drag.on && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6)) return;
            if (!drag.on) { drag.on = true; remember(); drag.el.classList.add('moving'); }
            const r = $('.tmap', box).getBoundingClientRect(), z = zoneBy(drag.id), in01 = v => Math.round(Math.min(100, Math.max(0, v * 100)));
            z.x = in01((e.clientX - r.left) / r.width); z.y = in01((e.clientY - r.top) / r.height);
            stage();
        });
        const drop = () => { if (!drag) return; dragged = drag.on; const q = drag.id; drag = null; if (dragged) { zoneId = q; linkOn = null; joining = false; render(); } };
        on('pointerup', drop); on('pointercancel', drop);
        on('click', e => {
            if (dragged) { dragged = false; return; } // the click that ends a drag
            const b = e.target.closest('button');
            if (!b) { if (e.target.closest('.tmap')) { zoneId = linkOn = null; joining = false; render(); } return; }
            const { k, v } = b.dataset;
            if (k === 'zone') pickZone(+v);
            else if (k === 'link' || k === 'golink') { const [a, c] = v.split('-').map(Number); linkOn = M.findLink(t.links, a, c); zoneId = null; joining = false; render(); }
            else if (SET[k]) change(() => SET[k](v));
            else if (DO[k]) DO[k]();
        });
        on('change', e => { if (e.target.dataset.k === 'land') change(() => SET.land(e.target.value)); });
        on('focusin', e => { if (e.target.dataset.k === 'name') remember(); });
        on('input', e => { if (e.target.dataset.k === 'name') { t.name = e.target.value; stage(); } });
        function keys(e) {
            if (U.dialogOpen() || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
            const move = { ArrowLeft: [-2, 0], ArrowRight: [2, 0], ArrowUp: [0, -2], ArrowDown: [0, 2] }[e.key];
            if (move && e.target.classList.contains('tnode')) { e.preventDefault(); zoneId = +e.target.dataset.v; linkOn = null; change(() => { const z = zoneBy(zoneId); z.x = Math.min(100, Math.max(0, z.x + move[0])); z.y = Math.min(100, Math.max(0, z.y + move[1])); }); }
            else if (e.key.toLowerCase() === 'z' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); goBack(); }
            else if (e.key === 'Delete' && linkOn) delLink();
            else if (e.key === 'Delete' && zoneId !== null && t.zones.length > 1) delZone();
            else if (e.key === 'Escape') { if (joining) { joining = false; render(); } else leave(); }
        }
        addEventListener('keydown', keys);
        render();
        return done;
    }

    root.HeroesTemplateUi = { mine, get, isPreset, remove, thumb, edit, share, paste };
})(self);
