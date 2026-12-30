// Chess Lords: the start menu, the adventure map, towns and heroes.
(function (root) {
    'use strict';
    const D = root.HeroesData, C = root.HeroesCore, A = root.HeroesArt, U = root.HeroesCommon, M = root.HeroesTemplates, TU = root.HeroesTemplateUi, MAPS = root.HeroesMaps, MU = root.HeroesMapUi;
    const { $, esc, wait, ask, dialog, toast, sound } = U;
    const SAVE = 'chesslords-save';
    const calm = root.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

    let G = null, me = null;
    let heroId = null;          // selected hero
    let path = null;            // planned path of the selected hero
    let busy = false;           // a hero is walking or a computer player is moving
    let stopWalk = false;
    let ground = null, fogPic = null, dirty = true;
    const cam = { x: 0, y: 0, tile: 56 };
    const slide = new Map();    // hero id -> drawn position while walking
    let mouse = null;
    const hero = () => G && G.heroes[heroId];

    // ---- Saving ----
    function save() { try { localStorage.setItem(SAVE, JSON.stringify(G)); return true; } catch (e) { return false; } }
    function load() { try { const s = JSON.parse(localStorage.getItem(SAVE)); return s && s.v === C.SAVE_VERSION ? C.renewSpells(s) : null; } catch (e) { return null; } }
    // A game from an older release that can no longer be opened
    function outdated() { try { const s = JSON.parse(localStorage.getItem(SAVE)); return !!s && s.v !== C.SAVE_VERSION; } catch (e) { return false; } }
    function forget() { try { localStorage.removeItem(SAVE); } catch (e) { /* storage blocked */ } }

    // ==== Start menu ====
    const setup = { faction: 'classic', hero: 'random', opponents: 1, size: 36, difficulty: 'easy', template: 'none', map: 'none', seat: 0 };
    // The heroes of the chosen race, and what the picked one starts with.
    const abilityChip = h => (C.abilityOf(h).text ? `<p class="ability"><b>Special ability</b> ${esc(C.abilityOf(h).text)}</p>` : '');
    function heroChoice() {
        const map = MU.get(setup.map);
        if (map && !MAPS.seatInfo(map, setup.seat).free) return '<div class="heroabout"><p>The map already has your heroes on it.</p></div>';
        const f = D.FACTIONS[setup.faction], picked = f.heroes.some(h => h.name === setup.hero) ? setup.hero : 'random';
        const tile = (v, face, name) => `<button class="herotile ${picked === v ? 'on' : ''}" data-set="hero" data-v="${esc(v)}" aria-pressed="${picked === v}">${face}<b>${esc(name)}</b></button>`;
        const tiles = tile('random', '<span class="any">?</span>', 'Random') + f.heroes.map(h => tile(h.name, U.leaderImg(h.leader, 'white'), h.name)).join('');
        const leaders = [...new Set(f.heroes.map(h => h.leader))];
        let about;
        if (picked === 'random') about = `<p>Any of these six heroes. The race can be led by:</p><div class="chips">${leaders.map(l => `<div class="chip leader">${U.leaderImg(l, 'white')}<span><b>${D.LEADERS[l].name}</b>${esc(D.LEADERS[l].text)}</span></div>`).join('')}</div>`;
        else {
            const h = C.startingHero(setup.faction, picked), [skill] = Object.keys(h.skills), L = D.LEADERS[h.leader];
            about = `<p><b>${esc(h.name)}, ${L.name}.</b> ${esc(L.text)}</p>
                <div class="stats">${Object.keys(D.STAT_NAMES).map(k => `<div><b class="num">${h[k]}</b>${D.STAT_NAMES[k]}</div>`).join('')}</div>
                <div class="herostart"><div class="chip"><span class="glyph">${A.skillIcon(skill)}</span><span><b>${D.SKILL_RANKS[0]} ${D.SKILLS[skill].name}</b><br><span class="dim">${esc(D.SKILLS[skill].text[0])}</span></span></div>
                <div class="minis">${h.army.map(a => `<span class="mini" title="${a.n} ${a.n > 1 ? D.CREATURES[a.cid].plural : D.CREATURES[a.cid].name}">${U.creatureImg(a.cid)}<em>${a.n}</em></span>`).join('')}</div></div>
                ${abilityChip(h)}<p class="dim">${h.army.map(a => `${a.n} ${a.n > 1 ? D.CREATURES[a.cid].plural : D.CREATURES[a.cid].name}`).join(', ')}. ${h.mana} mana${h.spell ? ' and a random level 1 battle spell' : ''}.</p>`;
        }
        return `<div>Starting hero<div class="herotiles">${tiles}</div></div><div class="heroabout">${about}</div>`;
    }
    // Which map: a new one by chance, or one made by hand in the map editor.
    function mapChoice(map, faults) {
        const tile = (id, face, name) => `<button class="herotile ${setup.map === id ? 'on' : ''}" data-set="map" data-v="${esc(id)}" aria-pressed="${setup.map === id}">${face}<b>${esc(name)}</b></button>`;
        const tiles = tile('none', '<span class="any">?</span>', 'Random map') + Object.entries({ ...MU.PRESETS, ...MU.mine() }).map(([id, m]) => tile(id, `<img src="${MU.thumb(m)}" alt="">`, m.name)).join('');
        const g = map && map.goal, town = g && g.type === 'town' && map.objects.find(o => o.type === 'town' && o.x === g.x && o.y === g.y);
        const goal = !g ? '' : g.type === 'art' ? ` You also win by finding the ${D.ARTIFACTS[g.art].name}.` : ` You also win by capturing ${esc(town.name || `the ${MU.nameOf(town)}`)}.`;
        const about = !map ? '' : `<p><b>${esc(map.name)}.</b> ${MAPS.SIZES[map.size]} map for ${MAPS.active(map).length} players.${goal}${map.days ? ` You have ${map.days} days.` : ''}</p>${map.about ? `<p class="mabout">${esc(map.about)}</p>` : ''}${faults.length ? `<p class="bad">This map cannot be played yet. ${esc(faults[0].text)}</p>` : ''}`;
        return `<div>Map<div class="herotiles tpltiles">${tiles}</div></div>${map ? `<div class="heroabout">${about}<div class="row"><button class="btn small" data-go="medit">${MU.isPreset(setup.map) ? 'Edit a copy' : 'Edit map'}</button><button class="btn small alt" data-go="mdown">Download</button>${MU.isPreset(setup.map) ? '' : '<button class="btn small alt" data-go="mdelete">Delete</button>'}</div></div>` : ''}
`;
    }
    $('#menuBox').addEventListener('toggle', e => { if (e.target.matches('.zones')) zonesOpen = e.target.open; }, true);
    async function mapAction(go) {
        const id = setup.map, map = MU.get(id);
        if (go === 'mdown') { MU.download(map); return; }
        if (go === 'mdelete') {
            if (await ask('Delete this map?', `<p>${esc(map.name)} will be gone for good, unless you downloaded it. Games already started on it go on.</p>`, [['no', 'Go back', 'alt'], ['yes', 'Delete']]) !== 'yes') return;
            MU.remove(id); setup.map = 'none'; showMenu(); return;
        }
        const from = go === 'medit' ? map : await (go === 'mnew' ? MU.create() : MU.openFile());
        if (!from) return;
        const r = await MU.edit(go === 'medit' && !MU.isPreset(id) ? id : null, from);
        if (r.id) setup.map = r.id;
        showMenu();
        if (r.play) startNew();
    }
    let zonesOpen = false;
    // Maps can be made from a template: one of the game's, or the player's own.
    function templateChoice(plan, faults) {
        const own = TU.mine(), tile = (id, face, name) => `<button class="herotile ${setup.template === id ? 'on' : ''}" data-set="template" data-v="${esc(id)}" aria-pressed="${setup.template === id}">${face}<b>${esc(name)}</b></button>`;
        const pic = t => `<img src="${TU.thumb(t)}" alt="">`;
        const tiles = tile('none', '<span class="any">?</span>', 'Standard') + Object.entries({ ...M.PRESETS, ...own }).map(([id, t]) => tile(id, pic(t), t.name)).join('');
        const n = plan && M.maxOpponents(plan);
        const about = !plan ? `<p class="dim">${setup.size > 60 ? 'Four corners and a rich middle, with more lands in between.' : 'Four corners around a rich middle.'} Pick a template for another kind of map, or make your own.</p>`
            : `<p><b>${esc(plan.name)}.</b> ${M.SIZES[plan.size]} map with ${plan.zones.length} zones${faults.length ? '' : `, up to ${n} ${n === 1 ? 'opponent' : 'opponents'}`}.</p>${faults.length ? '<p class="bad">This template cannot be played yet. Edit it to see what is missing.</p>' : ''}`;
        const tools = !plan ? '' : TU.isPreset(setup.template) ? '<button class="btn small alt" data-go="tedit">Edit a copy</button>'
            : '<button class="btn small alt" data-go="tedit">Edit</button><button class="btn small alt" data-go="tshare">Share</button><button class="btn small alt" data-go="tdelete">Delete</button>';
        return `<details class="zones" ${zonesOpen || plan ? 'open' : ''}><summary>Zone templates for random maps</summary><div class="herotiles tpltiles">${tiles}</div><div class="heroabout">${about}<div class="row">${tools}<button class="btn small alt" data-go="tnew">New zone template</button><button class="btn small alt" data-go="tpaste">Paste a code</button></div></div></details>`;
    }
    function showMenu() {
        const map = MU.get(setup.map);
        if (!map) setup.map = 'none';
        const plan = map ? null : TU.get(setup.template), faults = map ? MAPS.problems(map).errors : plan ? M.problems(plan) : [];
        if (!plan && !map) setup.template = 'none';
        const only = map && MAPS.open(map).filter((i, k, all) => map.seats[i] === 'you' || !all.some(q => map.seats[q] === 'you')); // the colors open to the player
        if (map && !only.includes(setup.seat)) setup.seat = only[0] || 0;
        const race = map && MAPS.seatInfo(map, setup.seat).race; // the map may decide it
        if (race && race !== setup.faction) { setup.faction = race; setup.hero = 'random'; }
        const most = plan && !faults.length ? M.maxOpponents(plan) : 3;
        setup.opponents = Math.min(setup.opponents, most);
        $('#menu').hidden = false; $('#game').hidden = true;
        paintMenuArt();
        const s = load();
        const seg = (key, list, now = setup[key], off = () => false) => `<div class="seg">${list.map(([v, l]) => `<button data-set="${key}" data-v="${v}" class="${String(now) === String(v) ? 'on' : ''}" aria-pressed="${String(now) === String(v)}" ${off(v) ? 'disabled' : ''}>${l}</button>`).join('')}</div>`;
        $('#menuBox').innerHTML = `<h1>Chess Lords</h1>
            <p class="lead">Explore the land, claim mines, raise a town and hire an army. When armies meet, you play it out on the chess board.</p>
            ${s ? `<div class="panel"><div class="row apart"><span>Saved game: ${D.FACTIONS[s.players.find(p => p.human).faction].name}, ${C.dateText(s).toLowerCase()}</span><button class="btn big" data-go="continue">Continue</button></div></div>` : outdated() ? '<div class="panel"><p>Your saved game is from before the five races and cannot be opened any more. Starting a new game replaces it.</p></div>' : ''}
            <div class="panel"><div class="row apart"><span><h2>Map editor</h2>Build your own map: paint the land, place towns, heroes, creatures and treasure, then play it.</span><span class="row"><button class="btn alt" data-go="mopen">Open a map file</button><button class="btn big" data-go="mnew">Open map editor</button></span></div></div>
            <div class="panel"><h2>New game</h2>
                <div class="factions">${Object.keys(D.FACTIONS).map(k => `<button class="faction ${setup.faction === k ? 'on' : ''}" data-set="faction" data-v="${k}" aria-pressed="${setup.faction === k}" ${race && race !== k ? 'disabled' : ''}>
                    <span class="art">${U.spriteImg('town' + k, A.town(k, 1), '').replace('<img', '<img style="width:100%"')}</span><b>${D.FACTIONS[k].name}</b>
                    <span class="crew">${D.FACTIONS[k].tiers.map(c => U.creatureImg(c)).join('')}</span></button>`).join('')}</div>
                ${race ? '<p class="dim">The map decides your race.</p>' : ''}${heroChoice()}
                ${mapChoice(map, faults)}
                ${map ? '' : templateChoice(plan, faults)}
                <div class="opts">${map ? `<div>You play${only.length ? seg('seat', only.map(i => [i, D.PLAYER_COLORS[i].name])) : '<p class="dim">Nobody yet</p>'}</div>` : `<div>Opponents${seg('opponents', [[1, '1'], [2, '2'], [3, '3']], setup.opponents, v => v > most)}</div><div>Map${plan ? ' (set by the template)' : ''}${seg('size', Object.entries(M.SIZES), plan ? plan.size : setup.size, () => !!plan)}</div>`}<div>Difficulty${seg('difficulty', [['easy', 'Easy'], ['normal', 'Normal'], ['hard', 'Hard'], ['veryhard', 'Very hard']])}</div></div>
                <div class="row apart"><span class="row"><a class="btn alt" href="/single-player" style="text-decoration:none">Back</a><button class="btn alt" data-go="help">How to play</button></span><button class="btn big" data-go="new" ${faults.length ? 'disabled' : ''}>Start</button></div>
            </div>`;
    }
    $('#menuBox').addEventListener('click', async e => {
        const b = e.target.closest('button');
        if (!b) return;
        if (b.dataset.set) { const v = b.dataset.v; setup[b.dataset.set] = isNaN(v) ? v : +v; if (b.dataset.set === 'faction') setup.hero = 'random'; showMenu(); return; }
        const go = b.dataset.go, tpl = setup.template;
        if (go === 'tnew' || go === 'tedit' || go === 'tpaste') {
            const id = await (go === 'tpaste' ? TU.paste() : go === 'tnew' ? TU.edit(null, M.blank()) : TU.edit(tpl, TU.get(tpl)));
            if (id) setup.template = id;
            showMenu();
        }
        if (go === 'tshare') TU.share(TU.get(tpl));
        if (go === 'tdelete' && await ask('Delete this template?', `<p>${esc(TU.get(tpl).name)} will be gone for good. Games already started on it keep their map.</p>`, [['no', 'Go back', 'alt'], ['yes', 'Delete']]) === 'yes') { TU.remove(tpl); setup.template = 'none'; showMenu(); }
        if (b.dataset.go === 'help') help();
        if (b.dataset.go === 'continue') begin(load());
        if (/^m(new|open|edit|down|delete)$/.test(go)) mapAction(go);
        if (b.dataset.go === 'new') startNew();
    });
    async function startNew() {
        if (load() && await ask('Start over?', '<p>Your saved game will be replaced.</p>', [['no', 'Go back', 'alt'], ['yes', 'Start new game']]) !== 'yes') return;
        const map = MU.get(setup.map);
        begin(C.newGame({ ...setup, map, template: map ? null : TU.get(setup.template), seed: root.HEROES_SEED }));
        if (map && (map.about || G.goal || G.days)) await ask(map.name, `${map.about ? `<p class="mabout">${esc(map.about)}</p>` : ''}<p><b>Goal.</b> ${esc(goalText())}</p>`, [['ok', 'Begin']]);
        newDay({ newDay: true, first: true });
    }
    // How the game is won, for maps made by hand
    function goalText() {
        const g = G.goal, other = !g ? '' : g.town ? `Capture ${G.towns[g.town].name}, or defeat` : `Find the ${D.ARTIFACTS[g.art].name}, or defeat`;
        return `${other || 'Defeat'} every rival.${G.days ? ` You have ${G.days} days.` : ''}`;
    }
    function paintMenuArt() {
        const c = $('#menuArt'), w = c.width = innerWidth, h = c.height = innerHeight, g = c.getContext('2d');
        const t = { faction: setup.faction, built: ['hall4', 'castle', 'mage3', 'tavern', 'market', 'silo', 'special', ...C.homes({ faction: setup.faction })] };
        const k = Math.max(w / 1000, h / 460);
        g.save(); g.translate((w - 1000 * k) / 2, h - 460 * k); A.townView(g, 1000 * k, 460 * k, t, C, { flag: '#e23b4e' }); g.restore();
        g.fillStyle = 'rgba(42,18,20,.35)'; g.fillRect(0, 0, w, h);
    }

    function help() {
        return ask('How to play', `
            <p><b>Goal.</b> Take every enemy town and defeat every enemy hero. A side without a town for 7 days is out.</p>
            <p><b>Map.</b> Click a hero, then a tile, to see the path. Green steps fit in today's movement. Click the same tile again to go. Drag to look around and scroll to zoom. Creatures attack anyone who steps next to them.</p>
            <p><b>Towns.</b> One building per day. Creatures arrive every seventh day. Hire more heroes in the tavern.</p>
            <p><b>Battles.</b> Your hero is the piece, or the two pieces, with a crown. Beat the enemy hero or destroy the whole army to win. There is no check warning rule, only a red square when you are in danger. Neutral creatures have no leader and run when two thirds are lost.</p>
            <p><b>Heroes.</b> ${['king', 'hats', 'shrooms', 'twokings', 'twocrystals'].map(l => `<b>${D.LEADERS[l].name}:</b> ${D.LEADERS[l].text}`).join(' ')} Promoters and Cyborgs can also be led by just one of their two pieces, who then starts with better properties.</p>
            <p><b>Army.</b> Each creature is one piece and takes Leadership points: the same as its value in the normal game, so a Pawn 1, a Queen 9. Hover any creature to see its points. Only frontline pieces start in front: ${Object.values(D.CREATURES).filter(c => c.front).map(c => c.plural).join(', ')}. Everyone else starts behind them, next to the hero. The whole army stands on the board, on up to three rows. Only pieces beyond those three rows sit the battle out. Spiders, Goliath Bugs and Ladybugs only follow a hero with Shrooms. Fallen pieces are gone for good, but the First Aid skill saves your best ones after a battle you survive.</p>
            <p><b>Properties.</b> Leadership is how big an army a hero can lead. Logistics gives 75 movement a day per point. Power makes spells stronger. Knowledge gives 10 mana per point. Every hero can learn every spell, but casting level 2 spells takes Basic Wisdom and level 3 spells Advanced Wisdom. The side with more Initiative plays first in a battle, and the attacker does on a tie. Creatures without a hero have 1 Initiative for every 10 points of army. Each level brings a skill to pick and one of these: 1 Power, 1 Knowledge, 1 Logistics, 1 Initiative or 4 Leadership.</p>
            <p class="dim">Keys: E ends the turn, N picks the next hero, T opens your town, H opens the hero, B opens the spells, arrow keys move the view.</p>`, [['ok', 'Close']], { cls: 'wide' });
    }

    // ==== Starting and the turn loop ====
    function begin(state) {
        G = state; me = G.players.find(p => p.human);
        // for testing in the console
        root.HEROES_G = G;
        root.HEROES_SCREEN = (x, y) => { const r = map.getBoundingClientRect(); return { x: r.left + (x + .5) * cam.tile - cam.x, y: r.top + (y + .5) * cam.tile - cam.y }; };
        $('#menu').hidden = true; $('#game').hidden = false;
        ground = A.ground(G);
        slide.clear(); busy = false;
        heroId = me.heroes[0] || null; path = null;
        resize();
        const h = hero(), t = C.townsOf(G, me.id)[0];
        center(h || t || { x: G.size / 2, y: G.size / 2 });
        update();
    }
    async function newDay(r) {
        if (r.first) { const home = C.townsOf(G, me.id)[0]; toast(`${home ? `${esc(home.name)} looks to you. ` : ''}Click a tile to send ${esc(hero().name)} exploring.`, 5000); save(); return; }
        save();
        sound('day');
        if (r.newWeek) {
            const c = G.weekOf && D.CREATURES[G.weekOf];
            await ask(`Week ${C.week(G)}`, `<div class="armyline">${c ? `<div class="face" style="background:#6d8a4f">${U.creatureImg(G.weekOf)}</div>` : ''}<div><p>New creatures are waiting in your towns.</p>${c ? `<p class="dim">It is the week of the ${c.name}. Towns that breed them get a few more.</p>` : ''}</div></div>`);
        }
        if (me.townless) toast(`You have no town. ${7 - me.townless} days left to take one.`, 5000);
    }
    async function endTurn() {
        if (busy || !G || G.over) return;
        const idle = C.heroesOf(G, me.id).filter(h => h.move > 400);
        if (idle.length && !endTurn.sure) {
            const v = await ask('End the turn?', `<p>${idle.map(h => esc(h.name)).join(' and ')} can still move.</p>`, [['no', 'Go back', 'alt'], ['always', 'Stop asking', 'alt'], ['yes', 'End turn']]);
            if (v === 'always') endTurn.sure = true; else if (v !== 'yes') return;
        }
        busy = true; path = null;
        const news = G.news.length;
        let r = C.endTurn(G);
        update();
        while (!G.over && !G.players[G.turn].human) {
            const p = G.players[G.turn];
            banner(`${p.name} is moving`, D.PLAYER_COLORS[p.color].hex);
            await wait(30);
            await C.aiTurn(G, p.id, {
                fight: async ctx => { await battle(ctx); update(); },
                step: async h => {
                    if (!G.heroes[h.id]) { slide.delete(h.id); return; }
                    if (C.seen(G, me.id, h.x, h.y)) { if (!onScreen(h)) center(h); await glide(h, 90); } else slide.delete(h.id);
                },
            });
            if (G.over) break;
            const q = C.endTurn(G);
            r = { newDay: r.newDay || q.newDay, newWeek: r.newWeek || q.newWeek };
        }
        banner(null);
        busy = false;
        if (!hero()) heroId = me.heroes[0] || null;
        if (hero()) center(hero());
        update();
        for (const n of G.news.slice(news)) if (n.out !== me.id) { sound('win'); toast(esc(n.text), 5000); }
        if (G.over) { gameOver(); return; }
        await newDay(r);
        update();
    }
    async function gameOver() {
        forget(); update();
        const won = G.over === 'won';
        sound(won ? 'win' : 'lose');
        await ask(won ? 'Victory' : 'Defeat', `<p>${won ? `${G.why === 'goal' ? (G.goal.town ? `${esc(G.towns[G.goal.town].name)} is yours, and that wins the map.` : `You hold the ${D.ARTIFACTS[G.goal.art].name}, and that wins the map.`) : 'All your rivals are beaten.'} It took you ${G.day} days.` : G.why === 'days' ? 'Your time has run out.' : `Your last town and hero are gone after ${G.day} days.`}</p>`, [['ok', 'Back to the menu']], { fixed: true });
        G = null; showMenu();
    }
    function banner(text, color) {
        const b = $('#banner');
        b.hidden = !text;
        if (text) b.innerHTML = `<span style="color:${color}">■</span> ${esc(text)}`;
    }

    // ==== Panels ====
    function update() {
        if (!G) return;
        for (const h of C.heroesOf(G, me.id)) C.reveal(G, me.id, h.x, h.y, C.sightOf(h)); // a new artifact or skill shows at once
        dirty = true; fogPic = null;
        const inc = C.income(G, me.id);
        $('#res').innerHTML = D.RESOURCES.map(k => `<span class="res" title="${k}, +${inc[k]} a day">${U.resImg(k)}<span class="num">${me.res[k]}</span></span>`).join('') + `<span id="date">${C.dateText(G)}</span>`;
        const color = D.PLAYER_COLORS[me.color].hex;
        $('#lists').innerHTML = C.heroesOf(G, me.id).map(h => `<button class="lord ${h.id === heroId ? 'on' : ''}" data-hero="${h.id}" title="Click to select, click again to open"><span class="pic">${U.heroImg(h).replace('<img', '<img style="max-width:42px;max-height:42px"')}</span><b>${esc(h.name)}</b>
                <span class="bars"><span class="bar" title="Movement"><i style="width:${Math.min(100, h.move / C.moveMax(h) * 100)}%"></i></span><span class="bar mana" title="Mana"><i style="width:${Math.min(100, h.mana / Math.max(1, C.manaMax(h)) * 100)}%"></i></span></span></button>`).join('') +
            C.townsOf(G, me.id).map(t => `<button class="lord" data-town="${t.id}"><span class="pic">${U.spriteImg('town' + t.faction, A.town(t.faction, 1), '').replace('<img', '<img style="width:42px"')}</span><b>${esc(t.name)}</b><span class="dim">${t.builtToday ? 'Built today' : 'Can build'}</span></button>`).join('');
        for (const b of document.querySelectorAll('#acts .btn')) b.disabled = busy && b.dataset.act !== 'help';
        document.documentElement.style.setProperty('--me', color);
        if (hero() && path && !busy) replan();
        drawMini();
    }
    $('#lists').addEventListener('click', e => {
        const b = e.target.closest('button');
        if (!b || busy) return;
        if (b.dataset.town) townScreen(G.towns[b.dataset.town]);
        else if (b.dataset.hero === heroId) heroScreen(hero()); else { heroId = b.dataset.hero; path = null; center(hero()); update(); }
    });
    const ACTS = {
        end: endTurn, help, book: () => hero() && spellBook(hero()), next: nextHero,
        menu: async () => {
            const v = await ask('Menu', `${G.goal || G.days ? `<p><b>Goal.</b> ${esc(goalText())}</p>` : ''}<p class="dim">The game saves itself at the start of every day.</p>`, [['close', 'Close', 'alt'], ['sound', U.isMuted() ? 'Sound on' : 'Sound off', 'alt'], ['save', 'Save now'], ['quit', 'Save and quit']]);
            if (v === 'sound') { U.toggleMute(); sound('gain'); }
            if (v === 'save') toast(save() ? 'Saved.' : 'This browser does not allow saving.');
            if (v === 'quit') { save(); showMenu(); }
        },
    };
    $('#acts').addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b && !b.disabled) ACTS[b.dataset.act](); });
    function nextHero() {
        const list = C.heroesOf(G, me.id);
        if (!list.length) return;
        const i = list.findIndex(h => h.id === heroId);
        const order = [...list.slice(i + 1), ...list.slice(0, i + 1)];
        const h = order.find(q => q.move > 200) || order[0];
        heroId = h.id; path = null; center(h); update();
    }
    addEventListener('keydown', e => {
        if (!G || U.dialogOpen() || !$('#battle').hidden || !$('#menu').hidden || e.ctrlKey || e.metaKey) return;
        const k = e.key.toLowerCase(), step = 90;
        const pan = { arrowleft: [-step, 0], arrowright: [step, 0], arrowup: [0, -step], arrowdown: [0, step] }[k];
        if (pan) { cam.x += pan[0]; cam.y += pan[1]; clamp(); dirty = true; e.preventDefault(); return; }
        if (busy) return;
        if (k === 'e') endTurn(); else if (k === 'n') nextHero(); else if (k === 'b') ACTS.book(); else if (k === 'h' && hero()) heroScreen(hero());
        else if (k === 't') { const t = C.townsOf(G, me.id)[0]; if (t) townScreen(t); }
    });

    // ==== The map ====
    const map = $('#map'), wrap = $('#mapWrap'), ctx = map.getContext('2d');
    let dpr = 1, VW = 0, VH = 0;
    function resize() {
        if (!G) { if (!$('#menu').hidden) paintMenuArt(); return; }
        dpr = Math.min(2, root.devicePixelRatio || 1);
        VW = wrap.clientWidth; VH = wrap.clientHeight;
        map.width = VW * dpr; map.height = VH * dpr;
        clamp(); dirty = true;
        drawMini();
    }
    addEventListener('resize', resize);
    function clamp() {
        const full = G.size * cam.tile;
        const lim = (v, view) => (full + 80 < view ? (full - view) / 2 : Math.max(-40, Math.min(full - view + 40, v)));
        cam.x = lim(cam.x, VW); cam.y = lim(cam.y, VH);
    }
    function center(o) { cam.x = (o.x + .5) * cam.tile - VW / 2; cam.y = (o.y + .5) * cam.tile - VH / 2; clamp(); dirty = true; }
    function onScreen(o) { const x = o.x * cam.tile - cam.x, y = o.y * cam.tile - cam.y; return x > cam.tile && y > cam.tile && x < VW - 2 * cam.tile && y < VH - 2 * cam.tile; }

    async function glide(h, ms) {
        const from = slide.get(h.id) || { x: h.x, y: h.y }, t0 = performance.now();
        const a = { x: from.x, y: from.y };
        if (Math.max(Math.abs(a.x - h.x), Math.abs(a.y - h.y)) > 1.5 || calm) { slide.set(h.id, { x: h.x, y: h.y }); dirty = true; fogPic = null; await wait(ms); return; }
        for (;;) {
            const k = Math.min(1, (performance.now() - t0) / ms);
            slide.set(h.id, { x: a.x + (h.x - a.x) * k, y: a.y + (h.y - a.y) * k });
            dirty = true;
            if (k >= 1) break;
            await new Promise(r => requestAnimationFrame(r));
        }
        fogPic = null;
    }

    let lastFrame = 0;
    function loop(t) {
        requestAnimationFrame(loop);
        if (!G || $('#game').hidden || !$('#battle').hidden) return;
        // creatures bob gently; the rest of the time nothing is redrawn
        if (!dirty && (calm || t - lastFrame < 66)) return;
        lastFrame = t; dirty = false;
        paint(t);
    }
    requestAnimationFrame(loop);

    function makeFog() {
        const N = G.size, c = document.createElement('canvas');
        c.width = c.height = N + 2;
        const g = c.getContext('2d'), img = g.createImageData(N + 2, N + 2);
        for (let y = -1; y <= N; y++) for (let x = -1; x <= N; x++) {
            const i = ((y + 1) * (N + 2) + x + 1) * 4;
            img.data[i] = 13; img.data[i + 1] = 8; img.data[i + 2] = 8;
            img.data[i + 3] = C.seen(G, me.id, x, y) ? 0 : 255;
        }
        g.putImageData(img, 0, 0);
        return c;
    }
    function paint(t) {
        const T = cam.tile, N = G.size, g = ctx, k = T / A.T;
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        g.fillStyle = '#0d0808'; g.fillRect(0, 0, VW, VH);
        g.translate(-Math.round(cam.x), -Math.round(cam.y));
        ground.draw(g, T, cam.x, cam.y, VW, VH);
        const x0 = Math.max(0, Math.floor(cam.x / T) - 2), x1 = Math.min(N - 1, Math.ceil((cam.x + VW) / T) + 1);
        const y0 = Math.max(0, Math.floor(cam.y / T) - 1), y1 = Math.min(N - 1, Math.ceil((cam.y + VH) / T) + 2);
        const put = (s, x, y, sc) => { const q = k * (sc || 1); g.drawImage(s.c, (x + .5) * T - s.w * q / 2, (y + 1) * T - s.h * q, s.w * q, s.h * q); };
        const heroes = {};
        for (const h of Object.values(G.heroes)) { const p = slide.get(h.id) || h; (heroes[Math.round(p.y)] = heroes[Math.round(p.y)] || []).push([h, p]); }
        if (path) paintPath(g, T);
        for (let y = y0; y <= y1; y++) {
            for (let x = x0; x <= x1; x++) {
                if (!C.seen(G, me.id, x, y) && !C.seen(G, me.id, x, y + 1) && !C.seen(G, me.id, x - 1, y) && !C.seen(G, me.id, x + 1, y) && !C.seen(G, me.id, x, y - 1)) continue;
                const i = y * N + x, ob = G.obst[i], v = Math.floor(A.hash(x, y, 1) * 6), land = G.terrain[i];
                const jx = (A.hash(x, y, 2) - .5) * .28, jy = (A.hash(x, y, 8) - .5) * .16;
                if (ob === C.OB.TREE) put(A.tree(land, v), x + jx, y + jy, .95 + A.hash(x, y, 4) * .25);
                else if (ob === C.OB.MOUNTAIN) put(A.mountain(land, v), x + jx * .5, y + .06, .98 + A.hash(x, y, 4) * .25);
                else if (ob === C.OB.ROCK) put(A.rock(land, v), x, y, .95);
                const o = G.objects[G.grid[i]];
                if (o) paintObject(g, o, T, k, put, t);
            }
            for (const [h, p] of heroes[y] || []) if (h.owner === me.id || C.seen(G, me.id, h.x, h.y)) paintHero(g, h, p, T, t);
        }
        if (!fogPic) fogPic = makeFog();
        g.imageSmoothingEnabled = true;
        g.drawImage(fogPic, -T, -T, (N + 2) * T, (N + 2) * T);
    }
    const flagOf = owner => (owner === null || owner === undefined ? '#cfc4ae' : D.PLAYER_COLORS[G.players[owner].color].hex);
    function pennant(g, x, y, T, color) {
        g.lineJoin = 'round'; g.strokeStyle = A.INK; g.lineWidth = Math.max(1.5, T * .04);
        g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - T * .5); g.stroke();
        g.fillStyle = color; g.beginPath(); g.moveTo(x, y - T * .5); g.lineTo(x + T * .32, y - T * .39); g.lineTo(x, y - T * .27); g.closePath(); g.fill(); g.stroke();
    }
    function paintObject(g, o, T, k, put, t) {
        const cx = (o.x + .5) * T, by = (o.y + 1) * T;
        const lift = calm ? 0 : Math.abs(Math.sin(t / 420 + o.x * 1.7 + o.y)) * T * .05;
        switch (o.type) {
            case 'town': { const tw = G.towns[o.town]; put(A.town(tw.faction, 1), o.x, o.y + .12, .98); pennant(g, cx + T * .95, by - T * .05, T, flagOf(tw.owner)); break; }
            case 'mine': put(A.mine(o.res), o.x, o.y + .05, .98); pennant(g, cx + T * .5, by - T * .05, T, flagOf(o.owner)); break;
            case 'dwelling': put(A.site(o), o.x, o.y + .05); A.drawPiece(g, D.CREATURES[o.cid].icon, 'white', cx + T * .42, by, T * .46, T * .5); break;
            case 'monster': {
                const c = D.CREATURES[o.army.find(Boolean).cid];
                g.fillStyle = 'rgba(20,10,5,.28)'; g.beginPath(); g.ellipse(cx, by - T * .08, T * .34, T * .1, 0, 0, 7); g.fill();
                A.drawPiece(g, c.icon, 'black', cx, by - T * .05 - lift, T * .95, T * 1.02);
                break;
            }
            case 'resource': put(A.resource(o.res), o.x, o.y, 1.1); break;
            case 'chest': put(A.chest(), o.x, o.y, 1); break;
            case 'campfire': put(A.campfire(), o.x, o.y, .95); break;
            case 'artifact':
                g.fillStyle = 'rgba(255,244,190,.55)'; g.beginPath(); g.arc(cx, by - T * .42, T * .42 + lift, 0, 7); g.fill();
                put(A.artifact(o.art), o.x, o.y - lift / T, 1); break;
            default: put(A.site(o), o.x, o.y + .05);
        }
    }
    function paintHero(g, h, p, T, t) {
        const cx = (p.x + .5) * T, by = (p.y + 1) * T, color = flagOf(h.owner);
        const walking = p.x !== h.x || p.y !== h.y, hop = walking && !calm ? Math.abs(Math.sin(t / 60)) * T * .1 : 0;
        if (h.id === heroId) {
            g.strokeStyle = '#fff'; g.lineWidth = T * .07; g.beginPath(); g.ellipse(cx, by - T * .12, T * .5, T * .2, 0, 0, 7); g.stroke();
        }
        g.fillStyle = color; g.strokeStyle = A.INK; g.lineWidth = T * .045;
        g.beginPath(); g.ellipse(cx, by - T * .12, T * .42, T * .16, 0, 0, 7); g.fill(); g.stroke();
        pennant(g, cx + T * .3, by - T * .18 - hop, T * 1.75, color);
        A.drawPieces(g, A.portrait(h), h.owner === me.id ? 'white' : 'black', cx, by - T * .12 - hop, T * .86, T * 1.02);
    }
    function paintPath(g, T) {
        path.forEach((s, i) => {
            const x = (s.x + .5) * T, y = (s.y + .5) * T, col = s.day === 0 ? '#7be04a' : '#ff6d5a', last = i === path.length - 1;
            g.lineJoin = g.lineCap = 'round';
            if (last) { for (const [w, c] of [[T * .2, A.INK], [T * .11, col]]) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); const q = T * .2; g.moveTo(x - q, y - q); g.lineTo(x + q, y + q); g.moveTo(x + q, y - q); g.lineTo(x - q, y + q); g.stroke(); } return; }
            const n = path[i + 1], a = Math.atan2(n.y - s.y, n.x - s.x);
            g.save(); g.translate(x, y); g.rotate(a);
            g.beginPath(); g.moveTo(T * .24, 0); g.lineTo(-T * .1, -T * .17); g.lineTo(-T * .02, 0); g.lineTo(-T * .1, T * .17); g.closePath();
            g.fillStyle = col; g.strokeStyle = A.INK; g.lineWidth = T * .06; g.stroke(); g.fill();
            g.restore();
        });
        const d = path[path.length - 1].day;
        if (d > 0) { const s = path[path.length - 1]; g.font = `${T * .36}px 'Lilita One', sans-serif`; g.textAlign = 'center'; g.lineWidth = T * .1; g.strokeStyle = A.INK; const tx = `${d + 1} days`; g.strokeText(tx, (s.x + .5) * T, s.y * T + T * .02); g.fillStyle = '#fff'; g.fillText(tx, (s.x + .5) * T, s.y * T + T * .02); }
    }

    const mini = $('#mini');
    function drawMini() {
        if (!G) return;
        const N = G.size, q = 4, g = mini.getContext('2d');
        if (mini.width !== N * q) mini.width = mini.height = N * q;
        for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
            const i = y * N + x, L = A.LAND[G.terrain[i]];
            g.fillStyle = !me.fog[i] ? '#0d0808' : G.obst[i] === 3 ? '#4c8fb8' : G.obst[i] && G.obst[i] !== 9 ? L.leaf : G.road[i] ? '#d3b283' : L.base;
            g.fillRect(x * q, y * q, q, q);
        }
        const far = Math.max(1, N / 60); // marks stay as large on a larger map
        const mark = (x, y, c, size) => { const s = Math.round(size * far); g.fillStyle = '#000'; g.fillRect(x * q - s, y * q - s, q + 2 * s, q + 2 * s); g.fillStyle = c; g.fillRect(x * q - s + 1, y * q - s + 1, q + 2 * s - 2, q + 2 * s - 2); };
        for (const o of Object.values(G.objects)) if (C.seen(G, me.id, o.x, o.y)) { if (o.type === 'town') mark(o.x, o.y, flagOf(G.towns[o.town].owner), 4); else if (o.type === 'mine') mark(o.x, o.y, flagOf(o.owner), 1); }
        for (const h of Object.values(G.heroes)) if (C.seen(G, me.id, h.x, h.y)) mark(h.x, h.y, flagOf(h.owner), 2);
    }
    const miniGo = e => { if (!G || busy) return; const r = mini.getBoundingClientRect(); center({ x: (e.clientX - r.left) / r.width * G.size - .5, y: (e.clientY - r.top) / r.height * G.size - .5 }); };
    mini.addEventListener('pointerdown', e => { mini.setPointerCapture(e.pointerId); miniGo(e); });
    mini.addEventListener('pointermove', e => { if (e.buttons) miniGo(e); });

    // ---- What is under the mouse ----
    const kindOf = h => `${D.FACTIONS[h.faction].name} hero (${D.LEADERS[h.leader].name})`;
    const crowd = n => (n < 5 ? 'A few' : n < 10 ? 'Several' : n < 16 ? 'A pack of' : 'Lots of');
    function threat(ratio) { return ratio > 3 ? ['Easy prey', 'good'] : ratio > 1.5 ? ['You are stronger', 'good'] : ratio > .9 ? ['An even fight', ''] : ratio > .6 ? ['They are stronger', 'bad'] : ['Deadly', 'bad']; }
    const hoard = o => `${o.loot.gold} gold and ${o.arts.length} ${o.arts.length > 1 ? 'artifacts' : 'artifact'} of tier ${D.UTOPIA.tier} or higher`;
    function describe(x, y) {
        if (!C.seen(G, me.id, x, y)) return null;
        const h = C.heroAt(G, x, y), o = C.objAt(G, x, y), s = hero();
        const own = id => (id === null || id === undefined ? 'nobody' : id === me.id ? 'you' : G.players[id].name);
        const risk = (kind, def) => { if (!s) return ''; const c = C.battleContext(G, s, { [kind]: def }), [t, cl] = threat(C.attackerPower(G, c) / Math.max(.1, C.defenderPower(G, c))); return ` <span class="${cl}">${t}.</span>`; };
        if (h && h.owner === me.id) return [h.name, `Level ${h.level} ${kindOf(h)}, ${C.armyCount(h.army)} pieces, ${Math.round(h.move)} movement left.`];
        if (h) return [h.name, `Level ${h.level} ${kindOf(h)} serving ${own(h.owner)}. ${crowd(C.armyCount(h.army))} pieces.${risk('hero', h)}`];
        if (!o) return null;
        switch (o.type) {
            case 'town': { const t = G.towns[o.town]; return [t.name, `${D.FACTIONS[t.faction].name}. Held by ${own(t.owner)}.${t.owner !== me.id ? (C.armyCount(t.garrison) ? risk('town', t) : ' No garrison.') : ''}`]; }
            case 'monster': { const a = C.stacks(o.army); return [a.map(q => `${crowd(q.n)} ${D.CREATURES[q.cid].plural}`).join(', '), `They attack anyone who comes close. ${a.map(q => `Each ${D.CREATURES[q.cid].name} is worth ${U.points(D.CREATURES[q.cid].pts)}.`).join(' ')}${risk('monster', o)}`]; }
            case 'mine': return [C.MINES[o.res].name, `${C.MINES[o.res].n} ${o.res} a day. Held by ${own(o.owner)}.`];
            case 'resource': return [o.res[0].toUpperCase() + o.res.slice(1), 'Free for the taking.'];
            case 'campfire': return ['Campfire', 'Someone left gold and supplies behind.'];
            case 'chest': return ['Treasure chest', 'Gold, or experience for your hero.'];
            case 'artifact': return [D.ARTIFACTS[o.art].name, `Tier ${D.ARTIFACTS[o.art].tier}. ${D.artifactText(o.art)}.`];
            case 'dwelling': return [`${D.CREATURES[o.cid].name} dwelling`, `${o.stock} to recruit, ${U.points(D.CREATURES[o.cid].pts)} each. More arrive every week.`];
            case 'stat': return [C.STAT_SITES[o.stat], `+${D.STAT_STEP[o.stat]} ${D.STAT_NAMES[o.stat]}, once for each hero.${s && s.visited.includes(o.id) ? ' Already visited.' : ''}`];
            case 'stone': return ['Standing Stone', `1000 experience, once for each hero.${s && s.visited.includes(o.id) ? ' Already visited.' : ''}`];
            case 'windmill': return ['Windmill', 'A few rare resources every week.' + (o.week === C.week(G) ? ' Already collected.' : '')];
            case 'waterwheel': return ['Water Wheel', 'Gold every week.' + (o.week === C.week(G) ? ' Already collected.' : '')];
            case 'well': return ['Old Well', 'Refills all mana, once a day.'];
            case 'stables': return ['Stables', '+400 movement until the end of the week.'];
            case 'tower': return ['Lookout Tower', 'Reveals the land around it.'];
            case 'shrine': return ['Shrine', `Teaches ${D.SPELLS[o.spell].name}.`];
            case 'hut': return ['Hermit\'s Hut', `Teaches ${D.SKILLS[o.skill].name}.`];
            case 'sign': return ['Sign', esc(o.text)];
            case 'vault': return ['Vault', o.looted ? 'Cleaned out.' : `Guarded by ${C.stacks(o.army).map(q => `${q.n} ${D.CREATURES[q.cid].plural}`).join(', ')}. There is treasure inside.${risk('vault', o)}`];
            case 'utopia': return ['Dragon Utopia', o.looted ? 'The dragons and their treasure are gone.' : `Home of ${C.armyCount(o.army)} Awakened Dragons. They guard ${hoard(o)}.${risk('vault', o)}`];
        }
        return null;
    }
    function tip(x, y) {
        const d = x === null || !G ? null : describe(x, y), el = $('#tip');
        el.hidden = !d;
        if (d) el.innerHTML = `<b>${esc(d[0])}</b><br>${d[1]}`;
    }

    // ---- Mouse and touch ----
    const tileAt = e => { const r = map.getBoundingClientRect(); return { x: Math.floor((e.clientX - r.left + cam.x) / cam.tile), y: Math.floor((e.clientY - r.top + cam.y) / cam.tile) }; };
    let drag = null;
    const fingers = new Map();
    map.addEventListener('pointerdown', e => {
        fingers.set(e.pointerId, e);
        map.setPointerCapture(e.pointerId);
        drag = { x: e.clientX, y: e.clientY, cx: cam.x, cy: cam.y, moved: fingers.size > 1 };
    });
    map.addEventListener('pointermove', e => {
        if (!G) return;
        if (fingers.size === 2 && fingers.has(e.pointerId)) { // pinch to zoom
            const o = [...fingers.values()].find(f => f.pointerId !== e.pointerId), old = fingers.get(e.pointerId);
            const a = Math.hypot(old.clientX - o.clientX, old.clientY - o.clientY), b = Math.hypot(e.clientX - o.clientX, e.clientY - o.clientY);
            fingers.set(e.pointerId, e);
            zoom(b / Math.max(1, a), (e.clientX + o.clientX) / 2, (e.clientY + o.clientY) / 2);
            return;
        }
        if (drag && e.buttons) {
            const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
            if (drag.moved || Math.hypot(dx, dy) > 7) { drag.moved = true; cam.x = drag.cx - dx; cam.y = drag.cy - dy; clamp(); dirty = true; map.style.cursor = 'grabbing'; }
            return;
        }
        const t = tileAt(e);
        if (!mouse || mouse.x !== t.x || mouse.y !== t.y) { mouse = t; tip(t.x, t.y); map.style.cursor = C.seen(G, me.id, t.x, t.y) && (!G.obst[C.idx(G, t.x, t.y)] || C.objAt(G, t.x, t.y)) ? 'pointer' : 'default'; }
    });
    const lift = e => {
        fingers.delete(e.pointerId);
        const d = drag;
        if (!fingers.size) drag = null;
        map.style.cursor = 'pointer';
        if (!d || d.moved || e.type !== 'pointerup' || !G) return;
        const t = tileAt(e);
        tip(t.x, t.y);
        clickTile(t.x, t.y);
    };
    map.addEventListener('pointerup', lift);
    map.addEventListener('pointercancel', lift);
    map.addEventListener('pointerleave', () => { mouse = null; tip(null); });
    function zoom(f, px, py) {
        const r = map.getBoundingClientRect(), x = px - r.left, y = py - r.top;
        const T = Math.max(26, Math.min(84, cam.tile * f)), q = T / cam.tile;
        cam.x = (cam.x + x) * q - x; cam.y = (cam.y + y) * q - y; cam.tile = T;
        clamp(); dirty = true;
    }
    map.addEventListener('wheel', e => { e.preventDefault(); if (G) zoom(Math.exp(-e.deltaY * .0012), e.clientX, e.clientY); }, { passive: false });

    function clickTile(x, y) {
        if (busy) { stopWalk = true; return; }
        if (!C.inside(G, x, y)) return;
        // a click on the picture of a town counts as a click on its gate
        for (const [dx, dy] of [[0, 1], [-1, 0], [1, 0], [-1, 1], [1, 1]]) {
            if (C.objAt(G, x, y)) break;
            if (G.obst[C.idx(G, x, y)] !== C.OB.STRUCTURE) break;
            const o = C.objAt(G, x + dx, y + dy);
            if (o && (o.type === 'town' || (dx === 0 && dy === 1))) { x = o.x; y = o.y; }
        }
        const h = hero(), at = C.heroAt(G, x, y), o = C.objAt(G, x, y);
        if (path && h && path[path.length - 1].x === x && path[path.length - 1].y === y) { walk(); return; }
        if (at && at.owner === me.id && (!h || at === h || !path)) {
            if (at === h) { const t = C.townAt(G, x, y); if (t && t.owner === me.id) townScreen(t); else heroScreen(h); return; }
            if (!h || C.cheb(h.x, h.y, x, y) > 1) { heroId = at.id; path = null; update(); return; }
        }
        if (o && o.type === 'town' && G.towns[o.town].owner === me.id && (!h || C.cheb(h.x, h.y, x, y) > 12)) { townScreen(G.towns[o.town]); return; }
        if (!h) { if (o && o.type === 'town' && G.towns[o.town].owner === me.id) townScreen(G.towns[o.town]); return; }
        const p = C.findPath(G, h, x, y);
        if (!p) { path = null; dirty = true; if (C.seen(G, me.id, x, y) && !G.obst[C.idx(G, x, y)]) toast('There is no way there yet.'); return; }
        path = C.planPath(G, h, p);
        dirty = true;
    }
    function replan() {
        const end = path[path.length - 1], p = C.findPath(G, hero(), end.x, end.y);
        path = p ? C.planPath(G, hero(), p) : null;
    }
    async function walk() {
        const h = hero();
        if (!h || !path || busy) return;
        busy = true; stopWalk = false;
        const steps = path.slice();
        slide.set(h.id, { x: h.x, y: h.y });
        while (steps.length && !stopWalk) {
            const s = steps.shift();
            const ev = C.stepHero(G, h, s.x, s.y);
            if (ev.kind === 'tired') { toast(`${esc(h.name)} is out of movement for today.`); break; }
            if (ev.kind === 'blocked') break;
            if (h.x === s.x && h.y === s.y) { sound('step'); await glide(h, 105); path = steps.length ? path.slice(path.length - steps.length) : null; if (!onScreen(h)) center(h); drawMini(); }
            if (ev.kind !== 'moved') { const go = await handle(h, ev); if (!steps.length) path = null; if (!go || !G) break; if (ev.kind !== 'moved') break; }
        }
        slide.delete(h.id);
        busy = false;
        if (!G) return;
        if (G.over) { gameOver(); return; }
        if (!hero()) { heroId = me.heroes[0] || null; path = null; }
        update();
    }

    // ==== Things that happen on the way ====
    async function handle(h, ev) {
        update();
        switch (ev.kind) {
            case 'gain': sound('gain'); toast(Object.entries(ev.res).map(([k, n]) => `${U.resImg(k)}+${n}`).join(' ')); return true;
            case 'note': toast(esc(ev.text)); return true;
            case 'message': {
                sound(ev.ups && ev.ups.length ? 'level' : 'gain');
                const pic = ev.art ? U.artImg(ev.art) : ev.spell ? U.spellImg(ev.spell) : ev.mine ? U.spriteImg('mine' + ev.mine, A.mine(ev.mine), '') : ev.obj ? U.spriteImg('site' + ev.obj + (ev.stat || ''), A.site({ type: ev.obj, stat: ev.stat, tier: 0 }), '') : '';
                await ask(ev.title, `<div class="armyline"><div class="face">${pic}</div><div><p>${esc(ev.text)}</p>${ev.res ? U.costHtml(ev.res) : ''}</div></div>`);
                await levels(ev.ups);
                return true;
            }
            case 'chest': {
                sound('gain');
                const v = await ask('Treasure chest', `<p>Keep the gold, or share it out so ${esc(h.name)} learns from it?</p>`, [['xp', `${ev.xp} experience`, 'alt'], ['gold', `${ev.gold} gold`]], { fixed: true });
                await levels(C.openChest(G, h, ev, v !== 'xp'));
                return true;
            }
            case 'dwelling': await dwelling(h, ev.obj); return true;
            case 'meet': await meet(h, ev.other); return false;
            case 'town': {
                if (ev.taken) { sound('win'); toast(`${esc(ev.town.name)} is yours.`, 4000); }
                if (ev.learned.length) toast(`${esc(h.name)} learns ${ev.learned.map(s => D.SPELLS[s].name).join(', ')}.`, 4000);
                C.checkEliminated(G);
                if (!G.over) await townScreen(ev.town);
                return true;
            }
            case 'vault': {
                const c = C.battleContext(G, h, { vault: ev.obj });
                const [title, text] = ev.obj.type === 'utopia' ? ['Dragon Utopia', `${C.armyCount(ev.obj.army)} Awakened Dragons live here. They guard ${hoard(ev.obj)}.`]
                    : ['Vault', `Something is living in here: ${C.stacks(ev.obj.army).map(q => `${q.n} ${D.CREATURES[q.cid].plural}`).join(', ')}. The treasure is behind them.`];
                if (await ask(title, `<p>${text}</p>`, [['no', 'Leave', 'alt'], ['yes', 'Go in']]) !== 'yes') return false;
                await battle(c);
                return false;
            }
            case 'battle': {
                const mood = C.neutralMood(G, ev.ctx);
                if (mood === 'join') {
                    const offer = C.joinOffer(G, ev.ctx), rich = me.res.gold >= offer.gold;
                    const text = `<p>These creatures will serve ${esc(h.name)} for ${U.costHtml({ gold: offer.gold }, me.res)}</p>${U.slotsHtml(offer.army, { dark: true })}${offer.all ? '' : `<p class="dim">${esc(h.name)} has no room for the others, who will leave.</p>`}${rich ? '' : '<p class="bad">You do not have enough gold, so they will fight.</p>'}`;
                    if (await ask('They want to join', text, [['no', rich ? 'Fight them' : 'Fight', 'alt'], ...(rich ? [['yes', 'Pay them']] : [])]) === 'yes' && C.joinArmy(G, ev.ctx)) { sound('take'); return true; }
                } else if (mood === 'flee' && await ask('They are running', `<p>${esc(C.defenderName(G, ev.ctx))} see your army and scatter. Let them go?</p>`, [['fight', 'Chase them', 'alt'], ['go', 'Let them go']]) !== 'fight') { C.letFlee(G, ev.ctx); return true; }
                const r = await battle(ev.ctx, !ev.zone);
                if (r && r.winner === 'att' && ev.ctx.town && G.heroes[h.id]) { // the winner marches into the town
                    const t = G.towns[ev.ctx.town], next = C.stepHero(G, h, t.x, t.y);
                    if (next.kind === 'town') { slide.delete(h.id); await handle(h, next); }
                }
                return false;
            }
        }
        return true;
    }

    // One battle that involves the player: the choice, the fight, the report.
    async function battle(c, canCancel) {
        const att = G.heroes[c.att], mine = att.owner === me.id, def = c.def && G.heroes[c.def];
        const power = [C.attackerPower(G, c), C.defenderPower(G, c)];
        const [word, cl] = threat(mine ? power[0] / Math.max(.1, power[1]) : power[1] / Math.max(.1, power[0]));
        const init = C.initiatives(G, c), first = C.playsFirst(G, c), meFirst = (first === 'att') === mine, num = n => +n.toFixed(1);
        const info = (h, name, army, dark) => `<div><h3>${esc(name)}</h3><p class="dim">${h ? `Level ${h.level}. Power ${C.stat(h, 'pow')}, Knowledge ${C.stat(h, 'know')}. ${D.LEADERS[h.leader].name}` : c.town ? `Led by a captain (${D.LEADERS[D.FACTIONS[G.towns[c.town].faction].captain].name})` : 'No leader'}. Initiative ${num(h === att ? init.att : init.def)}</p>${U.slotsHtml(army, { dark })}</div>`;
        sound('take');
        const v = await ask(mine ? 'Battle' : 'You are under attack', `<div class="versus">${info(att, att.name, att.army, !mine)}${info(def, C.defenderName(G, c), C.defenderArmy(G, c), mine)}</div>
            <p class="tagline"><span class="${cl}">${word}.</span>${c.walls ? ' The town walls stand between you.' : ''} ${meFirst ? 'You play first' : 'They play first'}${init.att === init.def ? ', because the attacker does on a tie' : ''}.</p>`,
            [...(canCancel ? [['cancel', 'Back off', 'alt']] : []), ['quick', 'Quick battle', 'alt'], ['board', 'Play on the board']], { cls: 'wide', fixed: true });
        if (v === 'cancel') return null;
        const xpBefore = {}; for (const h of [att, def]) if (h) xpBefore[h.id] = h.level;
        const result = v === 'quick' ? C.autoResolve(G, c) : await root.HeroesBattleUI.fight(G, c);
        const r = C.finishBattle(G, c, result);
        slide.clear();
        const side = mine ? 'att' : 'def', won = r.winner === side, draw = r.winner === 'draw';
        sound(won ? 'win' : 'lose');
        const list = (lost, dark) => (Object.keys(lost).length ? `<div class="minis">${Object.entries(lost).map(([q, n]) => `<span class="mini ${dark ? 'dark' : ''}">${U.creatureImg(q, dark ? 'black' : 'white')}<em>${n}</em></span>`).join('')}</div>` : '<p class="dim">Nobody</p>');
        const mineLost = mine ? r.attLost : r.defLost, foeLost = mine ? r.defLost : r.attLost;
        const my = mine ? att : def;
        await ask(won ? 'Victory' : draw ? 'No winner' : 'Defeat', `${result.text ? `<p>${esc(result.text)}</p>` : ''}
            <div class="versus"><div><h3>You lost</h3>${list(mineLost)}</div><div><h3>They lost</h3>${list(foeLost, true)}</div></div>
            ${Object.keys(r.saved).length && (won || draw) ? `<p>Saved after the battle: ${Object.entries(r.saved).map(([q, n]) => `${n} ${n > 1 ? D.CREATURES[q].plural : D.CREATURES[q].name}`).join(', ')}.</p>` : ''}
            ${won && my ? `<p>${esc(my.name)} gains ${r.xp} experience.</p>` : ''}${won && r.loot ? `<p>Treasure: ${U.costHtml(r.loot)}</p>` : ''}
            ${won && r.arts.length ? `<div class="chips">${r.arts.map(a => `<span class="chip">${U.artImg(a)}${D.ARTIFACTS[a].name}</span>`).join('')}</div>` : ''}
            ${!won && !draw && my && (result.fled || result.surrendered || !(result.text || '').includes(my.name)) ? `<p>${esc(my.name)} ${result.fled || result.surrendered ? 'got away and can be hired again in a tavern.' : 'is lost.'}</p>` : ''}`, [['ok', 'Continue']], { fixed: true });
        await levels(r.ups.filter(u => G.heroes[u.hero] && G.heroes[u.hero].owner === me.id));
        update();
        return r;
    }
    async function levels(ups) {
        for (const u of ups || []) {
            const h = G.heroes[u.hero];
            if (!h) continue;
            sound('level');
            const choices = u.choices.filter(id => C.skillRank(h, id) < 3);
            const v = await dialog(`<h2>${esc(h.name)} reaches level ${u.level}</h2><p>+${D.STAT_STEP[u.stat]} ${D.STAT_NAMES[u.stat]}.${u.also ? ` Special ability: +${D.STAT_STEP[u.also]} ${D.STAT_NAMES[u.also]}.` : ''}${choices.length ? ' Pick a skill:' : ''}</p>${choices.map(id => skillPick(h, id)).join('')}${choices.length ? '' : '<div class="row end"><button class="btn" data-close="">OK</button></div>'}`, { fixed: true }).done;
            if (v) C.learnSkill(h, v);
            update();
        }
    }
    const skillPick = (h, id) => { const n = C.skillRank(h, id); return `<button class="pick" data-close="${id}"><span class="glyph">${A.skillIcon(id)}</span><span><b>${D.SKILL_RANKS[n]} ${D.SKILLS[id].name}</b><span>${D.SKILLS[id].text[n]}</span></span></button>`; };

    const leadText = h => `${h.name} leads ${C.armyPoints(h.army, h)} of ${C.leadMax(h)} Leadership points.${C.leadRoom(h) < 0 ? ' That is too many, so the hero moves at half speed.' : ''}`;
    const useless = cid => D.CREATURES[cid].only ? '<p class="bad">Only a hero with Shrooms can lead them.</p>' : `<p class="bad">Needs ${D.CREATURES[cid].needs === 'PlagueDoctor' ? 'a hero with a Plague Doctor' : D.CREATURES[cid].needs === 'NorthernKing' ? 'a hero with a Northern King' : 'a Promoters hero'} to move.</p>`;
    async function dwelling(h, o) {
        const c = D.CREATURES[o.cid], max = C.affordable(me, o.cid, Math.min(o.stock, C.roomFor(h, o.cid)));
        const n = await dialog(`<h2>${c.name} dwelling</h2><p class="dim">${leadText(h)}</p>${recruitRow(o.cid, o.stock, max, 'x', C.canUse(o.cid, h.leader) && C.mayLead(o.cid, h.leader) ? '' : useless(o.cid), h)}<div class="row end"><button class="btn alt" data-close="0">Leave</button></div>`, {}).done;
        const k = parseInt(n, 10);
        if (k > 0) { if (C.buyDwelling(G, h, o, k)) sound('gain'); else toast('There is no room in the army.'); }
        update();
    }
    function recruitRow(cid, stock, max, key, note, h) {
        const c = D.CREATURES[cid], pts = C.ptsFor(cid, h);
        return `<div class="recruit" data-rec="${key}" data-pts="${pts}"><button class="pic" data-card="${cid}" aria-label="About the ${c.name}">${U.creatureImg(cid)}</button><div data-unit="${cid}"><b>${c.name}</b> <span class="pts num">${U.points(pts)}${pts !== c.pts ? ` for ${esc(h.name)}` : ''}${c.front ? ', frontline' : ''}</span> <span class="dim num">${stock} waiting</span><p>${U.costHtml(c.cost, me.res)}</p>${note}</div>
            <div class="buy"><input type="range" min="0" max="${max}" value="${max}" ${max ? '' : 'disabled'} aria-label="How many" data-cost='${JSON.stringify(c.cost)}'><button class="btn small" ${max ? '' : 'disabled'} data-buy="${key}" ${key === 'x' ? `data-close="${max}"` : ''}>Hire <span class="n num">${max}</span></button></div></div>`;
    }
    document.addEventListener('input', e => {
        const row = e.target.closest && e.target.closest('.recruit');
        if (!row) return;
        const b = $('[data-buy]', row);
        $('.n', b).textContent = e.target.value;
        b.disabled = e.target.value === '0';
        if (b.dataset.close !== undefined) b.dataset.close = e.target.value;
    });
    document.addEventListener('click', e => { const b = e.target.closest('[data-card]'); if (b) U.creatureCard(b.dataset.card, 0, +(b.closest('[data-pts]') || b).dataset.pts || 0); });

    // ---- Moving creatures between two armies. Clicks are handled by `swapper` ----
    // `leads` names the hero in charge of a side, whose Leadership is the limit.
    // `owner` is the hero on a screen where the limit does not matter.
    function swapper(armies, redraw, leads, owner) {
        let from = null, one = false;
        // may `n` of a creature join that side, with `out` leaving in exchange?
        const fits = (side, cid, n, out) => {
            const h = leads(side);
            if (h && !C.mayLead(cid, h.leader)) { toast(`Only a hero with Shrooms can lead ${D.CREATURES[cid].plural}.`); return false; }
            if (!h || C.howMany(cid, C.leadRoom(h) + (out ? C.pointsOf(out.cid, out.n, h) : 0), h) >= n) return true;
            toast(`${esc(h.name)} has ${Math.max(0, C.leadRoom(h))} Leadership points left. ${n > 1 ? 'They need' : 'It needs'} ${C.pointsOf(cid, n, h)}.`);
            return false;
        };
        return {
            split: () => one,
            click(el) {
                if (el.dataset.split !== undefined) { one = !one; redraw(); return true; }
                const s = el.closest('.slot[data-side]');
                if (!s) { return false; }
                const side = s.dataset.side, i = +s.dataset.i, army = armies()[side];
                if (!from) { if (army[i]) { from = { side, i }; redraw(); } return true; }
                const src = armies()[from.side], a = src[from.i], b = army[i];
                if (src === army && from.i === i) { from = null; U.creatureCard(a.cid, a.n, C.ptsFor(a.cid, leads(side) || owner)); redraw(); return true; }
                const total = C.armyCount(src);
                const other = src !== army, last = other && !!leads(from.side);
                if (one || (b && b.cid === a.cid)) {
                    const n = one ? 1 : a.n;
                    if (b && b.cid !== a.cid) toast('That slot is taken.');
                    else if (last && total - n < 1) toast('A hero needs at least one creature.');
                    else if (other && !fits(side, a.cid, n)) { /* told already */ }
                    else { if (b) b.n += n; else army[i] = { cid: a.cid, n }; a.n -= n; if (!a.n) src[from.i] = null; }
                } else if (last && !b && total - a.n < 1) toast('A hero needs at least one creature.');
                else if (other && (!fits(side, a.cid, a.n, b) || (b && !fits(from.side, b.cid, b.n, a)))) { /* told already */ }
                else { army[i] = a; src[from.i] = b || null; }
                if (!one || !src[from.i]) from = null;
                sound('move'); redraw();
                return true;
            },
            mark(el) { if (from) { const s = $(`.slot[data-side="${from.side}"][data-i="${from.i}"]`, el); if (s) s.classList.add('on'); } },
            button: () => `<button class="btn small alt" data-split aria-pressed="${one}">${one ? 'Moving one at a time' : 'Moving whole stacks'}</button>`,
        };
    }
    const armyLine = (army, side, face, hero) => `<div class="armyline">${face}${U.slotsHtml(army, { side, hero })}</div>`;

    function meet(a, b) {
        const d = dialog('', { cls: 'wide' });
        const sw = swapper(() => ({ a: a.army, b: b.army }), draw, s => (s === 'a' ? a : b));
        function draw() {
            const bag = (h, to) => [...h.worn.map(x => [x, 1]), ...h.pack.map(x => [x, 0])].map(([x, w]) => `<button class="chip" data-give="${to}" data-art="${x}" data-worn="${w}" title="Tier ${D.ARTIFACTS[x].tier}: ${D.artifactText(x)}. Click to hand over.">${U.artImg(x)}${D.ARTIFACTS[x].name}</button>`).join('') || '<span class="dim">No artifacts</span>';
            d.el.innerHTML = `<h2>${esc(a.name)} meets ${esc(b.name)}</h2>${armyLine(a.army, 'a', `<div class="face">${U.heroImg(a)}</div>`, a)}<p class="dim">${esc(leadText(a))}</p><div class="chips">${bag(a, 'b')}</div>
                ${armyLine(b.army, 'b', `<div class="face">${U.heroImg(b)}</div>`, b)}<p class="dim">${esc(leadText(b))}</p><div class="chips">${bag(b, 'a')}</div>
                <p class="dim">Click a creature, then a slot, to move it. Click an artifact to hand it over.</p><div class="row apart">${sw.button()}<button class="btn" data-close="ok">Done</button></div>`;
            sw.mark(d.el);
        }
        d.el.addEventListener('click', e => {
            const g = e.target.closest('[data-give]');
            if (g) { const [src, dst] = g.dataset.give === 'b' ? [a, b] : [b, a], bag = g.dataset.worn === '1' ? src.worn : src.pack; bag.splice(bag.indexOf(g.dataset.art), 1); C.giveArtifact(dst, g.dataset.art); sound('move'); draw(); return; }
            const t = e.target.closest('button'); if (t) sw.click(t);
        });
        // heroes teach each other nothing, but both may rest here
        draw();
        return d.done;
    }

    // ==== Hero screen ====
    function heroScreen(h) {
        const d = dialog('', { cls: 'wide', onClose: update });
        const sw = swapper(() => ({ a: h.army }), draw, () => null, h);
        function draw() {
            const next = C.xpForLevel(h.level + 1);
            const art = (id, worn) => `<button class="chip" data-art="${id}" data-worn="${worn ? 1 : 0}" title="Tier ${D.ARTIFACTS[id].tier}. ${worn ? 'Click to take off' : 'Click to put on'}">${U.artImg(id)}<span>${D.ARTIFACTS[id].name}<br><span class="dim">${D.artifactText(id)}</span></span></button>`;
            d.el.innerHTML = `<div class="armyline"><div class="face">${U.heroImg(h)}</div><div><h2>${esc(h.name)}</h2><p class="dim">Level ${h.level} ${kindOf(h)}. ${h.xp} of ${next} experience. ${Math.round(h.move)} of ${C.moveMax(h)} movement. ${h.mana} of ${C.manaMax(h)} mana.</p></div></div>
                <div class="stats">${Object.keys(D.STAT_NAMES).map(k => `<div><b class="num">${C.stat(h, k)}</b>${D.STAT_NAMES[k]}</div>`).join('')}</div>
                <p>${esc(D.LEADERS[h.leader].text)}</p>
                <p class="dim">Fallen pieces saved after a battle: ${C.savedPieces(h)}. Opening moves: ${C.openingMoves(h)}.</p>
                <h3>Army</h3><p class="dim">${esc(leadText(h))}</p>${U.slotsHtml(h.army, { side: 'a', hero: h })}<div class="row">${sw.button()}</div>
                ${abilityChip(h)}<h3>Skills</h3><div class="chips">${Object.keys(h.skills).map(s => `<span class="chip"><span style="font-size:20px;color:var(--gold)">${A.skillIcon(s)}</span><span>${D.SKILL_RANKS[h.skills[s] - 1]} ${D.SKILLS[s].name}<br><span class="dim">${D.SKILLS[s].text[h.skills[s] - 1]}</span></span></span>`).join('')}</div>
                <h3>Artifacts</h3><div class="chips">${h.worn.map(a => art(a, true)).join('') || '<span class="dim">None worn</span>'}</div>
                ${h.pack.length ? `<h3>In the bag</h3><div class="chips">${h.pack.map(a => art(a, false)).join('')}</div>` : ''}
                <div class="row end"><button class="btn alt" data-spells>Spells</button><button class="btn" data-close="ok">Done</button></div>`;
            sw.mark(d.el);
        }
        d.el.addEventListener('click', e => {
            const a = e.target.closest('[data-art]');
            if (a) { C.toggleArtifact(h, a.dataset.art, a.dataset.worn === '1'); h.mana = Math.min(h.mana, Math.max(C.manaMax(h), 0)); sound('move'); draw(); return; }
            if (e.target.closest('[data-spells]')) { d.close(); spellBook(h); return; }
            const t = e.target.closest('button'); if (t) sw.click(t);
        });
        draw();
        return d.done;
    }
    async function spellBook(h) {
        const pow = C.stat(h, 'pow');
        const v = await dialog(`<h2>${esc(h.name)}'s spells</h2><p class="dim">${h.mana} of ${C.manaMax(h)} mana, Power ${pow}. Battle spells are cast from the battle screen.</p>
            ${C.knownSpells(h).slice().sort((a, b) => !!C.wisdomFor(h, a) - !!C.wisdomFor(h, b)).map(id => {
                const map = D.SPELLS[id].where === 'map', lock = C.wisdomFor(h, id), cost = C.spellCost(h, id), poor = map && h.mana < cost;
                const facts = `<i class="num">${cost} mana</i>${lock ? ` <span class="bad">${lock}</span>` : poor ? ' <span class="bad">Not enough mana</span>' : map ? ' <span class="good">Cast now</span>' : ''}`;
                return U.spellCard(id, h, facts, map ? `data-close="${id}" ${lock || poor ? 'disabled' : ''}` : undefined);
            }).join('') || '<p>No spells yet. Spell towers and shrines teach them.</p>'}
            <div class="row end"><button class="btn" data-close="">Close</button></div>`, { cls: 'book' }).done;
        if (!v) return;
        let to;
        if (v === 'townportal') {
            const towns = C.portalTowns(G, h);
            if (!towns.length) { toast('No free town to travel to.'); return; }
            to = await dialog(`<h2>Town Portal</h2><p class="dim">Where should ${esc(h.name)} go? The nearest town comes first.</p>
                ${towns.map(t => `<button class="pick" data-close="${t.id}">${U.spellImg('townportal')}<span><b>${esc(t.name)}</b>${D.FACTIONS[t.faction].name}</span></button>`).join('')}
                <div class="row end"><button class="btn" data-close="">Cancel</button></div>`).done;
            if (!to) return;
        }
        const r = C.castMapSpell(G, h, v, to);
        toast(esc(r.text));
        if (r.ok) { sound('spell'); path = null; slide.delete(h.id); center(h); }
        update();
    }

    // ==== Town screen ====
    function townScreen(t) {
        const d = dialog(`<div class="row apart"><h2>${esc(t.name)}</h2><span class="purse"></span></div><canvas id="townView"></canvas><p class="tagline" id="townTip"></p><div id="townBody"></div>`, { cls: 'town', onClose: update });
        const view = $('#townView', d.el), body = $('#townBody', d.el), tipBox = $('#townTip', d.el);
        const idle = `${D.FACTIONS[t.faction].name}. Click a building to use it.`;
        let spots = [];
        const visitor = () => { const h = C.heroAt(G, t.x, t.y); return h && h.owner === me.id ? h : null; };
        const sw = swapper(() => ({ a: t.garrison, b: visitor() ? visitor().army : [] }), draw, s => (s === 'b' ? visitor() : null));
        function draw() {
            const w = view.clientWidth || 960, h = view.clientHeight || 440, q = Math.min(2, root.devicePixelRatio || 1);
            view.width = w * q; view.height = h * q;
            spots = A.townView(view.getContext('2d'), w * q, h * q, t, C, { flag: flagOf(t.owner) }).map(s => ({ ...s, x: s.x / q, y: s.y / q, w: s.w / q, h: s.h / q }));
            $('.purse', d.el).innerHTML = U.costHtml(me.res);
            const v = visitor();
            tipBox.textContent = idle;
            body.innerHTML = `<div style="display:grid;gap:8px">${armyLine(t.garrison, 'a', `<div class="face" title="Garrison">${U.spriteImg('town' + t.faction, A.town(t.faction, 1), 'Garrison')}</div>`)}
                ${v ? armyLine(v.army, 'b', `<button class="face" data-t="hero" title="${esc(v.name)}">${U.heroImg(v)}</button>`, v) : ''}
                <p class="dim">${v ? esc(leadText(v)) : 'No hero is visiting. New recruits wait in the garrison.'} The garrison's captain can lead ${C.captainLead(t)} points when the town is attacked${C.armyPoints(t.garrison) > C.captainLead(t) ? `. ${C.armyPoints(t.garrison)} are here, so only the best will fight` : ''}. Better walls raise this.</p>
                <div class="row apart"><span class="row">${sw.button()}${v ? '<button class="btn small alt" data-t="all">Fill hero\'s army</button><button class="btn small alt" data-t="best">Give the best army</button>' : ''}</span>
                <span class="row townacts"><button class="btn alt" data-t="build">Build</button><button class="btn alt" data-t="recruit">Recruit</button><button class="btn alt" data-t="tavern" ${C.hasBuilding(t, 'tavern') ? '' : 'disabled'}>Tavern</button><button class="btn alt" data-t="market" ${C.hasBuilding(t, 'market') ? '' : 'disabled'}>Market</button>${D.FACTIONS[t.faction].special.effect === 'shop' ? `<button class="btn alt" data-t="shop" ${C.hasSpecial(t, 'shop') ? '' : 'disabled'}>Relic Shop</button>` : ''}<button class="btn" data-close="ok">Leave</button></span></div></div>`;
            sw.mark(d.el);
        }
        const under = e => { const r = view.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; return spots.slice().reverse().find(s => x >= s.x && x <= s.x + s.w && y >= s.y && y <= s.y + s.h); };
        view.addEventListener('pointermove', e => { const s = under(e); const i = s && C.buildingInfo(t, s.id); tipBox.textContent = i ? `${i.name}. ${i.text}` : idle; view.style.cursor = s ? 'pointer' : 'default'; });
        view.addEventListener('click', e => { const s = under(e); if (s) use(s.id); });
        async function use(id) {
            if (id.startsWith('hall') || id === 'build') await buildScreen(t);
            else if (id.startsWith('dwell') || id === 'recruit') await recruitScreen(t, visitor());
            else if (id === 'tavern') await tavern(t);
            else if (id === 'market') await market();
            else if (id.startsWith('mage')) await guild(t);
            else if (id === 'shop' || (id === 'special' && C.hasSpecial(t, 'shop'))) await relicShop(t, visitor());
            else { const i = C.buildingInfo(t, id); await ask(i.name, `<p>${esc(i.text)}</p>`); }
            draw(); update();
        }
        body.addEventListener('click', e => {
            const b = e.target.closest('button');
            if (!b || b.disabled) return;
            if (b.dataset.t === 'hero') { heroScreen(visitor()).then(draw); return; }
            if (b.dataset.t === 'all') { C.fillArmy(visitor(), t.garrison); sound('move'); draw(); return; }
            if (b.dataset.t === 'best') { C.bestArmy(visitor(), t.garrison); sound('move'); draw(); return; }
            if (b.dataset.t) { use(b.dataset.t); return; }
            sw.click(b);
        });
        draw();
        return d.done;
    }
    function buildScreen(t) {
        const d = dialog('', { cls: 'wide' });
        const groups = [['hall2', 'hall3', 'hall4', 'tavern', 'market', 'silo'], ['fort', 'citadel', 'castle', 'mage1', 'mage2', 'mage3'], [...C.homePaths(t), 'special']];
        function draw() {
            const names = r => r.map(x => C.buildingInfo(t, x).name).join(', ');
            const card = id => {
                const i = C.buildingInfo(t, id), s = C.buildStatus(G, t, id), miss = i.req.filter(r => !C.hasBuilding(t, r));
                const state = { built: '<span class="dim">Built</span>', ok: '<span class="good">Click to build</span>', poor: '<span class="bad">Too expensive right now</span>', tomorrow: '<span class="dim">One building per day</span>', locked: `<span class="dim">${miss.length ? 'Needs ' + esc(names(miss)) : 'You already have one'}</span>` }[s];
                return `<button class="build ${s}" data-build="${id}" ${s === 'ok' ? '' : 'aria-disabled="true"'}><b>${esc(i.name)}</b><span class="dim">${esc(i.text)}</span>${s === 'built' ? '' : U.costHtml(i.cost, me.res)}<span class="state">${state}</span></button>`;
            };
            d.el.innerHTML = `<div class="row apart"><h2>Build in ${esc(t.name)}</h2>${U.costHtml(me.res)}</div>${t.builtToday ? '<p class="tagline">You have already built here today.</p>' : ''}${['Town', 'Walls and magic', 'Creatures'].map((h, k) => `<h3>${h}</h3><div class="builds">${groups[k].map(card).join('')}</div>`).join('')}<div class="row end"><button class="btn" data-close="ok">Back</button></div>`;
        }
        d.el.addEventListener('click', e => { const b = e.target.closest('[data-build]'); if (b && C.build(G, t, b.dataset.build)) { sound('build'); toast(`${esc(C.buildingInfo(t, b.dataset.build).name)} is finished.`); d.close(); } });
        draw();
        return d.done;
    }
    function recruitScreen(t, v) {
        const d = dialog('', { cls: 'wide' });
        const tiers = D.FACTIONS[t.faction].tiers;
        function draw() {
            const rows = tiers.map((cid, i) => (C.hasBuilding(t, 'dwell' + (i + 1)) ? recruitRow(cid, t.stock[i], C.affordable(me, cid, t.stock[i]), i, `<p>+${C.weeklyGrowth(t, i)} every week</p>${v && !(C.canUse(cid, v.leader) && C.mayLead(cid, v.leader)) ? useless(cid) : ''}`, v) : '')).join('');
            d.el.innerHTML = `<div class="row apart"><h2>Recruit</h2>${U.costHtml(me.res)}</div><p class="dim">${v ? `${esc(leadText(v))} Anyone beyond that joins the garrison.` : 'They join the garrison.'} ${7 - C.dayOfWeek(G) + 1} days until new creatures arrive.</p>${rows}<div class="row end"><button class="btn alt" data-max>Hire the best I can afford</button><button class="btn" data-close="ok">Back</button></div>`;
        }
        const hire = (i, n) => { const k = v ? C.recruit(G, t, i, n, v) : 0; return k + (k < n ? C.recruit(G, t, i, n - k) : 0); };
        d.el.addEventListener('click', e => {
            if (e.target.closest('[data-max]')) { let any = 0; for (let i = tiers.length - 1; i >= 0; i--) any += hire(i, C.affordable(me, tiers[i], t.stock[i])); if (any) sound('gain'); draw(); return; }
            const b = e.target.closest('[data-buy]');
            if (!b || b.disabled) return;
            const n = +$('input', b.closest('.recruit')).value;
            if (n && hire(+b.dataset.buy, n)) sound('gain'); else if (n) toast('There is no free slot for them.');
            draw();
        });
        draw();
        return d.done;
    }
    async function tavern(t) {
        const taken = C.heroAt(G, t.x, t.y), full = me.heroes.length >= C.MAX_HEROES, poor = me.res.gold < C.HIRE_COST;
        const why = taken ? 'Move your visiting hero out of town first.' : full ? `You already lead ${C.MAX_HEROES} heroes.` : poor ? 'You cannot afford a hero.' : 'Each week brings one hero of your race and one of an enemy race.';
        const v = await dialog(`<div class="row apart"><h2>Tavern</h2>${U.costHtml({ gold: C.HIRE_COST }, me.res)}</div><p class="dim">${why}</p>${me.tavern.map((id, i) => { const h = id && G.heroes_off[id]; return !h ? `<p class="dim">${i ? 'The seat for a hero of an enemy race' : 'The seat for a hero of your race'} is empty until next week.</p>` : `<button class="pick" data-close="${i}" ${taken || full || poor ? 'disabled' : ''}>${U.heroImg(h)}<span><b>${esc(h.name)}</b><span>${D.FACTIONS[h.faction].name}, level ${h.level}, ${D.LEADERS[h.leader].name}. ${Object.keys(D.STAT_NAMES).map(k => `${D.STAT_NAMES[k]} ${C.stat(h, k)}`).join(', ')}. ${Object.keys(h.skills).map(s => D.SKILLS[s].name).join(', ')}. ${C.abilityOf(h).text ? `Special ability: ${esc(C.abilityOf(h).text)}. ` : ''}Brings ${C.stacks(h.army).map(a => `${a.n} ${a.n > 1 ? D.CREATURES[a.cid].plural : D.CREATURES[a.cid].name}`).join(', ')}.</span></span></button>`; }).join('')}<div class="row end"><button class="btn" data-close="">Back</button></div>`).done;
        if (v === null || v === '') return;
        const h = C.hireHero(G, me.id, +v, t);
        if (h) { heroId = h.id; path = null; sound('win'); toast(`${esc(h.name)} joins you.`); }
    }
    function relicShop(t, v) {
        const d = dialog('', {});
        function draw() {
            const days = 7 - C.dayOfWeek(G) + 1, shelf = (id, i) => {
                if (!id) return '<p class="dim">This shelf is empty until next week.</p>';
                const price = C.artifactPrice(id);
                return `<button class="pick" data-relic="${i}" ${v && me.res.gold >= price ? '' : 'disabled'}>${U.artImg(id)}<span><b>${D.ARTIFACTS[id].name}</b><span>Tier ${D.ARTIFACTS[id].tier}: ${D.artifactText(id)}</span>${U.costHtml({ gold: price }, me.res)}</span></button>`;
            };
            d.el.innerHTML = `<div class="row apart"><h2>Relic Shop</h2>${U.costHtml({ gold: me.res.gold })}</div><p class="dim">${v ? `Click an artifact to buy it for ${esc(v.name)}.` : 'Only a hero visiting the town can buy here.'} New artifacts arrive in ${days} ${days === 1 ? 'day' : 'days'}.</p>${(t.shop || [null, null, null]).map(shelf).join('')}<div class="row end"><button class="btn" data-close="ok">Back</button></div>`;
        }
        d.el.addEventListener('click', e => {
            const b = e.target.closest('[data-relic]'), id = b && !b.disabled && C.buyArtifact(G, t, v, +b.dataset.relic);
            if (id) { sound('gain'); toast(`${esc(v.name)} buys the ${D.ARTIFACTS[id].name}.`); draw(); }
        });
        draw();
        return d.done;
    }
    function market() {
        const d = dialog('', {});
        let from = 'gold', to = 'wood';
        function draw() {
            const r = C.tradeRate(G, me.id, from, to), max = Math.floor(me.res[from] / r.give);
            const row = (key, cur) => `<div class="chips">${D.RESOURCES.map(k => `<button class="chip" data-${key}="${k}" ${cur === k ? 'style="border-color:var(--pink)"' : ''} aria-pressed="${cur === k}">${U.resImg(k)}<span class="num">${me.res[k]}</span></button>`).join('')}</div>`;
            d.el.innerHTML = `<h2>Marketplace</h2><h3>Give</h3>${row('from', from)}<h3>Get</h3>${row('to', to)}
                <p class="tagline">${from === to ? 'Pick two different resources.' : `${r.give} ${from} for ${r.get} ${to}.`}</p>
                <div class="row apart"><span class="row"><button class="btn small" data-n="1" ${from === to || max < 1 ? 'disabled' : ''}>Trade once</button><button class="btn small" data-n="5" ${from === to || max < 5 ? 'disabled' : ''}>5 times</button></span><button class="btn alt" data-close="ok">Back</button></div>`;
        }
        d.el.addEventListener('click', e => { const b = e.target.closest('button'); if (!b || b.disabled) return; if (b.dataset.from) from = b.dataset.from; if (b.dataset.to) to = b.dataset.to; if (b.dataset.n && C.trade(G, me.id, from, to, +b.dataset.n)) sound('gain'); if (b.isConnected && b.dataset.close === undefined) draw(); });
        draw();
        return d.done;
    }
    function guild(t) {
        const lvl = C.mageLevel(t);
        return ask('Spell Tower', `<p class="dim">Visiting heroes learn these spells and start the next day with full mana.</p>${t.spells.slice(0, lvl).map((l, i) => l.map(id => U.spellCard(id, C.heroAt(G, t.x, t.y), `<span>Level ${i + 1}</span><i class="num">${D.SPELLS[id].mana} mana</i>`)).join('')).join('')}`, [['ok', 'Back']], { cls: 'book' });
    }

    // ==== Go ====
    A.setOnLoad(() => { dirty = true; });
    $('#menuBox').innerHTML = '<h1>Chess Lords</h1><p class="lead">Setting up the board…</p>';
    A.preload().then(showMenu);
})(self);
