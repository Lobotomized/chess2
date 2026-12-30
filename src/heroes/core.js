// Chess Lords: the rules of the adventure game (map, heroes, towns, economy,
// computer players). No DOM in here, and the whole game state is one plain
// JSON object `G`, so it can be saved, loaded and tested in Node.
(function (root) {
    'use strict';
    const D = (typeof module !== 'undefined' && module.exports) ? require('./data.js') : root.HeroesData;
    const M = (typeof module !== 'undefined' && module.exports) ? require('./templates.js') : root.HeroesTemplates;
    const MAPS = (typeof module !== 'undefined' && module.exports) ? require('./maps.js') : root.HeroesMaps;

    const SAVE_VERSION = 2; // games from before the five races cannot be opened
    const MAX_STACKS = 7;
    const MAX_HEROES = 5;
    const HIRE_COST = 2500;
    const XP_PER_VALUE = 50;
    // Computer players leave everybody's towns and heroes alone until this day.
    const TRUCE = { easy: 29, normal: 22, hard: 15, veryhard: 15 };
    const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0], [1, -1], [1, 1], [-1, 1], [-1, -1]];

    // obstacle ids
    const OB = { NONE: 0, TREE: 1, MOUNTAIN: 2, WATER: 3, ROCK: 4, STRUCTURE: 9 };

    // ---- Random numbers (seeded, state kept in G so saves replay the same) ----
    function rnd(G) {
        G.rng = (G.rng + 0x6D2B79F5) | 0;
        let t = Math.imul(G.rng ^ (G.rng >>> 15), 1 | G.rng);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    const rint = (G, a, b) => a + Math.floor(rnd(G) * (b - a + 1));
    const pick = (G, arr) => arr[Math.floor(rnd(G) * arr.length)];
    function shuffle(G, arr) {
        const a = arr.slice();
        for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd(G) * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
        return a;
    }

    // ---- Small helpers ----
    const idx = (G, x, y) => y * G.size + x;
    const inside = (G, x, y) => x >= 0 && y >= 0 && x < G.size && y < G.size;
    const cheb = (ax, ay, bx, by) => Math.max(Math.abs(ax - bx), Math.abs(ay - by));
    const objAt = (G, x, y) => (inside(G, x, y) ? G.objects[G.grid[idx(G, x, y)]] : undefined);
    const heroAt = (G, x, y) => Object.values(G.heroes).find(h => h.x === x && h.y === y);
    const townOf = (G, id) => G.towns[id];
    const heroesOf = (G, pid) => G.players[pid].heroes.map(id => G.heroes[id]).filter(Boolean);
    const townsOf = (G, pid) => Object.values(G.towns).filter(t => t.owner === pid);

    function addObject(G, o) {
        o.id = G.nextId++;
        G.objects[o.id] = o;
        G.grid[idx(G, o.x, o.y)] = o.id;
        return o;
    }
    function removeObject(G, o) {
        G.grid[idx(G, o.x, o.y)] = 0;
        delete G.objects[o.id];
    }

    // ---- Armies: arrays of {cid, n} or null, up to 7 slots ----
    const stacks = army => army.filter(Boolean);
    const armyCount = army => stacks(army).reduce((s, a) => s + a.n, 0);
    // Leadership points: a Pawn takes 1, a Queen 9, a Ghost 0.6. Sums are rounded
    // to hundredths, so that fractions add up exactly.
    const round3 = n => Math.round(n * 1000) / 1000;
    // Some heroes lead certain creatures for less, so pass the hero `h` in charge.
    // A hero whose ability makes a creature cheaper leads it for 25% less.
    const ptsFor = (cid, h) => round3(D.CREATURES[cid].pts * (abilityOf(h).cheaper === cid ? 0.75 : 1));
    const pointsOf = (cid, n, h) => round3(n * ptsFor(cid, h));
    const howMany = (cid, points, h) => Math.floor(round3(points) / ptsFor(cid, h) + 1e-9);
    const armyPoints = (army, h) => round3(stacks(army).reduce((s, a) => s + pointsOf(a.cid, a.n, h), 0));
    // Promoters' pieces that need a certain king are dead weight without it.
    function canUse(cid, leader) {
        const need = D.CREATURES[cid].needs;
        if (!need || !leader) return true;
        const icons = D.LEADERS[leader].icons;
        return need === 'promoter' ? icons.includes('PlagueDoctor') || icons.includes('NorthernKing') : icons.includes(need);
    }
    // Some creatures only follow one kind of hero and never join another's army.
    const mayLead = (cid, leader) => !D.CREATURES[cid].only || D.CREATURES[cid].only === leader;
    function armyValue(army) { return stacks(army).reduce((s, a) => s + a.n * D.CREATURES[a.cid].value, 0); }
    // How many pieces besides the hero's own fit on the board: three rows of eight.
    const boardRoom = leader => 24 - (leader ? D.LEADERS[leader].slots.length : 0);
    // Strength counts the pieces that fit on the board, those behind the frontline
    // first, as in battle. `leader` is the kind of hero piece in charge.
    function armyPower(army, leader) {
        const worth = a => D.CREATURES[a.cid].value * (canUse(a.cid, leader) ? 1 : 0.1);
        const order = stacks(army).sort((a, b) => !!D.CREATURES[a.cid].front - !!D.CREATURES[b.cid].front || D.CREATURES[b.cid].value - D.CREATURES[a.cid].value);
        let room = boardRoom(leader), power = 0;
        for (const a of order) { const n = Math.min(a.n, room); room -= n; power += n * worth(a); }
        return order.length ? power + (leader ? D.LEADERS[leader].worth : 0) : 0;
    }
    function canAdd(army, cid) { return army.some(a => a && a.cid === cid) || army.length < MAX_STACKS || army.some(a => !a); }
    function addToArmy(army, cid, n) {
        if (n <= 0) return true;
        const same = army.find(a => a && a.cid === cid);
        if (same) { same.n += n; return true; }
        const free = army.findIndex(a => !a);
        if (free >= 0) { army[free] = { cid, n }; return true; }
        if (army.length < MAX_STACKS) { army.push({ cid, n }); return true; }
        return false;
    }
    // Moves whatever hero `h` can still lead out of `from`, the best first.
    function fillArmy(h, from) {
        const order = stacks(from).sort((a, b) => canUse(b.cid, h.leader) - canUse(a.cid, h.leader) || D.CREATURES[b.cid].value - D.CREATURES[a.cid].value);
        const isFront = cid => !!D.CREATURES[cid].front;
        const count = front => stacks(h.army).reduce((s, a) => s + (isFront(a.cid) === front ? a.n : 0), 0);
        // `limit` pieces of one sort, using at most `points` Leadership
        const take = (front, limit, points) => {
            for (const a of order) {
                if (isFront(a.cid) !== front) continue;
                const n = Math.min(a.n, roomFor(h, a.cid), limit, howMany(a.cid, points, h));
                if (n < 1 || !addToArmy(h.army, a.cid, n)) continue;
                removeFromArmy(from, a.cid, n); // empties `a` as well
                limit -= n; points -= pointsOf(a.cid, n, h);
            }
        };
        // some frontline first, then the strongest, and what fits on the board before spare pieces
        const room = () => boardRoom(h.leader) - armyCount(h.army);
        take(true, 8 - count(true), leadMax(h) / 4);
        take(false, room(), Infinity);
        take(true, room(), Infinity);
        take(false, Infinity, Infinity);
        take(true, Infinity, Infinity);
    }
    // Like fillArmy, but may also leave weaker creatures behind. Nothing changes
    // when the ones left behind would not find a slot.
    function bestArmy(h, from) {
        const own = JSON.stringify(h.army), pool = JSON.stringify(from);
        mergeArmies(from, h.army);
        const stuck = stacks(h.army).length > 0;
        if (!stuck) { h.army = []; fillArmy(h, from); }
        if (stuck || !armyCount(h.army)) {
            h.army = JSON.parse(own); from.splice(0, from.length, ...JSON.parse(pool));
            fillArmy(h, from);
        }
    }
    function removeFromArmy(army, cid, n) {
        for (let i = 0; i < army.length && n > 0; i++) {
            const a = army[i];
            if (!a || a.cid !== cid) continue;
            const k = Math.min(a.n, n);
            a.n -= k; n -= k;
            if (a.n === 0) army[i] = null;
        }
        return n;
    }
    function mergeArmies(into, from) {
        for (let i = 0; i < from.length; i++) {
            if (from[i] && addToArmy(into, from[i].cid, from[i].n)) from[i] = null;
        }
    }

    // ---- Heroes ----
    const xpForLevel = l => Math.round(1000 * (Math.pow(1.35, l - 1) - 1) / 0.35 / 50) * 50;
    const skillRank = (h, id) => h.skills[id] || 0;
    // The special ability of a named hero, from data.js. Empty for heroes without one, captains and nobody.
    const ABILITIES = Object.assign({}, ...Object.values(D.FACTIONS).map(f => Object.fromEntries(f.heroes.filter(q => q.ability).map(q => [q.name, q.ability]))));
    const abilityOf = h => (h && ABILITIES[h.name]) || {};
    const ownSpells = h => [].concat(abilityOf(h).spell || []);
    function sumArt(h, key) {
        let s = 0;
        for (const id of h.worn) s += D.ARTIFACTS[id][key] || 0;
        return s;
    }
    function stat(h, key) { return (h[key] || 0) + sumArt(h, key); }
    function manaMax(h) { return Math.floor(stat(h, 'know') * 10 * [1, 1.25, 1.5, 2][skillRank(h, 'intelligence')]); }
    function moveMax(h) {
        const full = Math.round((1300 + 75 * stat(h, 'log') + (h.stables ? 400 : 0)) * (100 + 10 * skillRank(h, 'marching') + (abilityOf(h).speed || 0)) / 100);
        return leadRoom(h) < 0 ? Math.round(full / 2) : full; // an army nobody can lead drags its feet
    }
    const leadMax = h => stat(h, 'lead');
    const leadRoom = h => round3(leadMax(h) - armyPoints(h.army, h));
    // How many more of a creature the hero can lead.
    const roomFor = (h, cid) => (mayLead(cid, h.leader) ? Math.max(0, howMany(cid, leadRoom(h), h)) : 0);
    function sightOf(h) { return 5 + [0, 3, 6, 9][skillRank(h, 'scouting')] + sumArt(h, 'sight'); }
    // What a hero can cast from: the spells they learned, or all while an artifact opens them.
    const knownSpells = h => (sumArt(h, 'allSpells') ? Object.keys(D.SPELLS) : h.spells);
    function savedPieces(h) { return skillRank(h, 'medic') + sumArt(h, 'saved'); }
    // Opening moves: free quiet moves before the battle starts.
    function openingMoves(h) {
        return h ? sumArt(h, 'opening') : 0;
    }
    const resistOf = foe => (foe ? [0, 20, 50, 100][skillRank(foe, 'resistance')] : 0); // in percent
    // `foe` is the enemy hero in a battle, whose Magic Resistance raises the cost.
    function spellCost(h, id, foe) { return Math.max(1, Math.round(D.SPELLS[id].mana * (skillRank(h, 'wisdom') >= 3 ? 80 : 100) * (100 + resistOf(foe)) * (abilityOf(h).half && ownSpells(h).includes(id) ? 0.5 : 1) / 10000) - (abilityOf(h).discount ? abilityOf(h).discount(D.SPELLS[id].level) : 0)); }
    // Any hero can learn any spell, but level 2 and 3 can only be cast with enough
    // Wisdom. Returns what is missing, or an empty string.
    function wisdomFor(h, id) {
        const need = ownSpells(h).includes(id) ? 0 : D.SPELLS[id].level - 1;
        return skillRank(h, 'wisdom') >= need ? '' : `Needs ${D.SKILL_RANKS[need - 1]} Wisdom`;
    }
    // What a hero's own spell gets on top: worth a piece may have, or turns. And what a spell does for them.
    const spellBonus = (h, id) => (ownSpells(h).includes(id) && abilityOf(h).more ? abilityOf(h).more(stat(h, 'pow')) : 0);
    const spellText = (h, id) => D.SPELLS[id].text(h ? stat(h, 'pow') : 1, spellBonus(h, id));
    // What a hero adds to an army when a battle is resolved without a board.
    function heroFactor(h) {
        if (!h) return 1;
        return h.mana >= 5 && knownSpells(h).some(s => !wisdomFor(h, s)) ? 1 + stat(h, 'pow') * 0.02 : 1;
    }
    // The pieces that artifacts bring to every battle, for the estimates.
    const guests = h => (h ? [['queen', 'queens'], ['ghost', 'ghosts'], ['spider', 'spiders']].map(([cid, key]) => ({ cid, n: sumArt(h, key) })).filter(a => a.n) : []);
    function heroPower(h) { return armyPower([...h.army, ...guests(h)], h.leader) * heroFactor(h); }

    // `c` is a hero of the pool: {name, faction}. The rest is in data.js.
    function makeHero(G, c) {
        const f = D.FACTIONS[c.faction], born = bornAs(c);
        const h = {
            id: 'h' + G.nextId++, name: c.name, faction: c.faction, leader: born.leader, owner: null, x: -1, y: -1,
            level: 1, xp: 0, ...bornProps(born),
            skills: { [born.skill]: 1 }, spells: [], worn: [], pack: [], army: [], move: 0, mana: 0, visited: [], stables: false,
        };
        if (born.fav === 'pow' || born.fav === 'know') h.spells.push(pick(G, Object.keys(D.SPELLS).filter(s => D.SPELLS[s].level === 1 && D.SPELLS[s].where === 'battle' && !ownSpells(h).includes(s))));
        learnGivenSpells(h);
        h.army = bornArmy(born);
        h.mana = manaMax(h);
        return h;
    }
    // The spells of the hero's own ability, and every level 1 spell for Expert Learning.
    function learnGivenSpells(h) {
        const all = skillRank(h, 'learning') >= 3 ? Object.keys(D.SPELLS).filter(s => D.SPELLS[s].level === 1) : [];
        for (const id of [...ownSpells(h), ...all]) if (!h.spells.includes(id)) h.spells.push(id);
    }
    // Every named hero exists once: hired, waiting in a tavern, or in the pool.
    // Saved games can still hold heroes who were since removed: they play on, but are not offered again.
    const bornAs = c => D.FACTIONS[c.faction].heroes.find(q => q.name === c.name);
    // the leader's properties and a step of the favorite one, unless the hero has its own numbers
    const bornProps = born => { const p = { ...D.LEADERS[born.leader].props }; p[born.fav] += D.STAT_STEP[born.fav]; return { ...p, ...born.props }; };
    const bornArmy = born => Object.entries(born.army).map(([cid, n]) => ({ cid, n }));
    // A gift for the first hero of a player only.
    const firstGift = (army, faction) => { addToArmy(army, D.FACTIONS[faction].tiers[2], 2); return army; };
    // What a hero has on day 1 as the starting hero, for the new game screen.
    function startingHero(faction, name) {
        const born = bornAs({ faction, name });
        const h = { name, leader: born.leader, ...bornProps(born), skills: { [born.skill]: 1 }, worn: [], army: firstGift(bornArmy(born), faction), spell: born.fav === 'pow' || born.fav === 'know' };
        h.mana = manaMax(h);
        return h;
    }
    function drawHero(G, factions) {
        const i = pick(G, G.pool.map((c, k) => k).filter(k => factions.includes(G.pool[k].faction) && bornAs(G.pool[k])));
        return i === undefined ? null : makeHero(G, G.pool.splice(i, 1)[0]);
    }
    // The first seat is for a hero of the player's own race, the second for one
    // of an enemy's race.
    function newTavernHero(G, pid, slot) {
        const p = G.players[pid], others = Object.keys(D.FACTIONS).filter(f => f !== p.faction);
        const enemies = shuffle(G, G.players.filter(q => q !== p && q.alive).map(q => q.faction)).slice(0, 1);
        const h = slot === 0 ? drawHero(G, [p.faction]) : drawHero(G, enemies) || drawHero(G, others);
        if (!h) return null;
        G.heroes_off[h.id] = h;
        return h.id;
    }
    function fillTavern(G, pid) {
        const p = G.players[pid];
        for (let i = 0; i < 2; i++) if (!p.tavern[i]) p.tavern[i] = newTavernHero(G, pid, i);
    }
    function refreshTavern(G, pid) {
        const p = G.players[pid];
        p.tavern.forEach(id => {
            const h = id && G.heroes_off[id];
            if (!h) return;
            // heroes with experience stay on offer for one more week
            if (h.level > 1 && !h.lingered) { h.lingered = true; return; }
            delete G.heroes_off[id];
            G.pool.push({ name: h.name, faction: h.faction });
            p.tavern[p.tavern.indexOf(id)] = null;
        });
        fillTavern(G, pid);
    }
    function hireHero(G, pid, slot, town) {
        const p = G.players[pid];
        const id = p.tavern[slot];
        if (!id || p.heroes.length >= MAX_HEROES || heroAt(G, town.x, town.y) || !town.built.includes('tavern')) return null;
        if (!pay(p, { gold: HIRE_COST })) return null;
        const h = G.heroes_off[id];
        delete G.heroes_off[id];
        placeHero(G, h, pid, town.x, town.y);
        p.tavern[slot] = null; // the seat stays empty until next week
        visitTown(G, h, town);
        return h;
    }
    function placeHero(G, h, pid, x, y) {
        h.owner = pid; h.x = x; h.y = y; h.lingered = false;
        G.heroes[h.id] = h;
        if (!G.players[pid].heroes.includes(h.id)) G.players[pid].heroes.push(h.id);
        h.move = moveMax(h);
        reveal(G, pid, x, y, sightOf(h));
    }

    // Returns the list of level-ups that still need a skill choice.
    function gainXp(G, h, amount) {
        h.xp += Math.round(amount * (1 + 0.2 * skillRank(h, 'learning')));
        const ups = [];
        while (h.xp >= xpForLevel(h.level + 1)) {
            h.level++;
            const gained = pick(G, Object.keys(D.STAT_STEP)); // one step of one property
            const also = abilityOf(h).grows;
            h[gained] += D.STAT_STEP[gained];
            if (also) h[also] += D.STAT_STEP[also];
            ups.push({ hero: h.id, level: h.level, stat: gained, also, choices: skillChoices(G, h) });
            if (G.players[h.owner] && !G.players[h.owner].human) {
                const c = ups.pop().choices;
                if (c.length) learnSkill(h, c.includes('wisdom') ? 'wisdom' : c[0]);
            }
        }
        return ups;
    }
    function skillChoices(G, h) {
        const known = Object.keys(h.skills);
        const up = shuffle(G, known.filter(s => h.skills[s] < 3));
        const fresh = known.length < 6 ? shuffle(G, Object.keys(D.SKILLS).filter(s => !h.skills[s])) : [];
        const out = [];
        if (up.length) out.push(up.shift());
        if (fresh.length) out.push(fresh.shift());
        while (out.length < 2 && (up.length || fresh.length)) out.push(up.shift() || fresh.shift());
        return out;
    }
    function learnSkill(h, id) { h.skills[id] = Math.min(3, (h.skills[id] || 0) + 1); learnGivenSpells(h); }

    function wornCount(h, slot) { return h.worn.filter(a => D.ARTIFACTS[a].slot === slot).length; }
    function giveArtifact(h, id) {
        const slot = D.ARTIFACTS[id].slot;
        if (wornCount(h, slot) < D.SLOTS[slot]) { h.worn.push(id); return; }
        const worse = h.worn.find(a => D.ARTIFACTS[a].slot === slot && D.ARTIFACTS[a].tier < D.ARTIFACTS[id].tier);
        if (worse) { h.worn[h.worn.indexOf(worse)] = id; h.pack.push(worse); }
        else h.pack.push(id);
    }
    function toggleArtifact(h, id, worn) {
        if (worn) { h.worn.splice(h.worn.indexOf(id), 1); h.pack.push(id); return; }
        const slot = D.ARTIFACTS[id].slot;
        h.pack.splice(h.pack.indexOf(id), 1);
        if (wornCount(h, slot) >= D.SLOTS[slot]) {
            const old = h.worn.find(a => D.ARTIFACTS[a].slot === slot);
            h.worn.splice(h.worn.indexOf(old), 1);
            h.pack.push(old);
        }
        h.worn.push(id);
    }

    // ---- Resources ----
    function canPay(p, cost) { return Object.keys(cost).every(k => (p.res[k] || 0) >= cost[k]); }
    function pay(p, cost) {
        if (!canPay(p, cost)) return false;
        for (const k in cost) p.res[k] -= cost[k];
        return true;
    }
    function gain(p, res) { for (const k in res) p.res[k] += res[k]; }
    // Units of `from` you must hand over for one unit of `to`.
    function tradeRate(G, pid, from, to) {
        const m = townsOf(G, pid).filter(t => t.built.includes('market')).length;
        const eff = Math.min(0.6, 0.15 + 0.1 * m);
        const r = D.WORTH[to] / D.WORTH[from] / eff;
        return r >= 1 ? { give: Math.ceil(r), get: 1 } : { give: 1, get: Math.floor(1 / r) };
    }
    function trade(G, pid, from, to, times) {
        const r = tradeRate(G, pid, from, to), p = G.players[pid];
        if (p.res[from] < r.give * times || times < 1) return false;
        p.res[from] -= r.give * times; p.res[to] += r.get * times;
        return true;
    }

    // ---- Towns ----
    // Every creature of a race has a home, called dwell1, dwell2 and so on.
    const homeTier = id => (id.startsWith('dwell') ? +id.slice(5) - 1 : -1);
    const homes = town => D.FACTIONS[town.faction].tiers.map((c, i) => 'dwell' + (i + 1));
    // The same homes, in the order of the paths they are built along.
    const homePaths = town => [...new Set(pathsOf(D.FACTIONS[town.faction]).flat())].map(c => 'dwell' + (D.FACTIONS[town.faction].tiers.indexOf(c) + 1));
    const pathsOf = f => f.paths || [f.tiers];
    function homeInfo(f, i) {
        const last = f.tiers.length - 1, c = D.CREATURES[f.tiers[i]];
        const path = pathsOf(f).find(p => p.indexOf(f.tiers[i]) > 0), before = path && path[path.indexOf(f.tiers[i]) - 1];
        // races with fewer creatures skip steps on the price list, but the best home always costs the most
        const price = (f.costs && f.costs[f.tiers[i]]) || D.DWELLINGS[i === 0 ? 0 : Math.round(1 + (i - 1) * (D.DWELLINGS.length - 2) / (last - 1))];
        return {
            name: f.dwellings[i], text: `Home of the ${c.name}. ${c.grow} can be recruited each week.`, cost: price,
            req: f.homeNeeds && f.homeNeeds[f.tiers[i]] ? f.homeNeeds[f.tiers[i]].map(r => (f.tiers.includes(r) ? 'dwell' + (f.tiers.indexOf(r) + 1) : r))
                : before ? ['dwell' + (f.tiers.indexOf(before) + 1), ...(i === last ? f.bestNeeds || ['fort', 'mage1'] : [])] : [],
        };
    }
    function buildingInfo(town, id) {
        const f = D.FACTIONS[town.faction], home = homeTier(id);
        const b = home < 0 ? D.BUILDINGS[id] : homeInfo(f, home);
        const cost = {}, list = (id === 'special' && f.special.cost) || b.cost;
        for (const k in list) cost[k === 'rare' ? f.rare : k] = (cost[k === 'rare' ? f.rare : k] || 0) + list[k];
        let name = b.name, text = b.text;
        if (id === 'special') { name = f.special.name; text = f.special.text; }
        return { id, name, text, cost, req: (id === 'special' && f.special.req) || b.req, replaces: b.replaces };
    }
    // A building counts as present when any later upgrade of it is built.
    function hasBuilding(town, id) {
        if (town.built.includes(id)) return true;
        return Object.keys(D.BUILDINGS).some(k => D.BUILDINGS[k].replaces === id && hasBuilding(town, k));
    }
    function buildStatus(G, town, id) {
        if (hasBuilding(town, id)) return 'built';
        if (homeTier(id) >= D.FACTIONS[town.faction].tiers.length) return 'locked';
        const info = buildingInfo(town, id);
        if (info.req.some(r => !hasBuilding(town, r))) return 'locked';
        if (id === 'hall4' && townsOf(G, town.owner).some(t => hasBuilding(t, 'hall4'))) return 'locked';
        if (town.builtToday) return 'tomorrow';
        return canPay(G.players[town.owner], info.cost) ? 'ok' : 'poor';
    }
    function build(G, town, id) {
        if (buildStatus(G, town, id) !== 'ok') return false;
        const info = buildingInfo(town, id);
        pay(G.players[town.owner], info.cost);
        if (info.replaces) town.built.splice(town.built.indexOf(info.replaces), 1);
        town.built.push(id);
        town.builtToday = true;
        if (homeTier(id) >= 0) town.stock[homeTier(id)] = weeklyGrowth(town, homeTier(id));
        if (hasSpecial(town, 'shop') && !town.shop) stockShop(G, town);
        if (id.startsWith('mage')) { const h = heroAt(G, town.x, town.y); if (h) visitTown(G, h, town); }
        return true;
    }
    function weeklyGrowth(town, tier) {
        const f = D.FACTIONS[town.faction], cid = f.tiers[tier];
        let g = D.CREATURES[cid].grow;
        if (hasBuilding(town, 'castle')) g *= 2;
        else if (hasBuilding(town, 'citadel')) g = Math.ceil(g * 1.5);
        if (f.special.grow && hasBuilding(town, 'special')) g += f.special.grow[cid] || 0;
        return g;
    }
    function hallIncome(town) {
        return hasBuilding(town, 'hall4') ? 4000 : hasBuilding(town, 'hall3') ? 2000 : hasBuilding(town, 'hall2') ? 1000 : 500;
    }
    function mageLevel(town) { return hasBuilding(town, 'mage3') ? 3 : hasBuilding(town, 'mage2') ? 2 : hasBuilding(town, 'mage1') ? 1 : 0; }
    function wallLevel(town) { return hasBuilding(town, 'castle') ? 3 : hasBuilding(town, 'citadel') ? 2 : hasBuilding(town, 'fort') ? 1 : 0; }
    const hasSpecial = (town, effect) => D.FACTIONS[town.faction].special.effect === effect && hasBuilding(town, 'special');
    // The Relic Shop offers a tier 1, a tier 2 and a better artifact, now and then even
    // tier 4 or 5. A sold one leaves an empty shelf.
    function stockShop(G, town) {
        const r = rnd(G);
        town.shop = [1, 2, r < 0.75 ? 3 : r < 0.95 ? 4 : 5].map(tier => pick(G, Object.keys(D.ARTIFACTS).filter(a => D.ARTIFACTS[a].tier === tier)));
    }
    const artifactPrice = id => D.ARTIFACT_PRICES[D.ARTIFACTS[id].tier];
    function buyArtifact(G, town, h, i) {
        const id = town.shop && town.shop[i];
        if (!id || !hasSpecial(town, 'shop') || h.owner !== town.owner || h.x !== town.x || h.y !== town.y) return null;
        if (!pay(G.players[town.owner], { gold: artifactPrice(id) })) return null;
        town.shop[i] = null;
        giveArtifact(h, id);
        return id;
    }
    // Recruits join hero `h`, as far as their Leadership goes, or the garrison.
    function recruit(G, town, tier, n, h) {
        const army = h ? h.army : town.garrison;
        const cid = D.FACTIONS[town.faction].tiers[tier], c = D.CREATURES[cid], p = G.players[town.owner];
        n = Math.min(n, town.stock[tier] || 0, h ? roomFor(h, cid) : Infinity);
        if (n < 1 || !canAdd(army, cid)) return 0;
        const cost = {};
        for (const k in c.cost) cost[k] = c.cost[k] * n;
        if (!pay(p, cost)) return 0;
        town.stock[tier] -= n;
        addToArmy(army, cid, n);
        return n;
    }
    function affordable(p, cid, n) {
        const c = D.CREATURES[cid].cost;
        for (const k in c) n = Math.min(n, Math.floor((p.res[k] || 0) / c[k]));
        return n;
    }
    // A hero entering a town: spells, stables. Returns the spells learned.
    function visitTown(G, h, town) {
        const learned = [];
        const lvl = mageLevel(town);
        for (let l = 1; l <= lvl; l++) for (const s of town.spells[l - 1]) {
            if (!h.spells.includes(s)) { h.spells.push(s); learned.push(s); }
        }
        if (hasSpecial(town, 'stables') && !h.stables) { h.stables = true; h.move += 400; }
        return learned;
    }
    function captureTown(G, town, pid) {
        const old = town.owner;
        town.owner = pid;
        // the walls and the loot: the capitol falls back to a city hall
        if (town.built.includes('hall4') && townsOf(G, pid).filter(t => t !== town).some(t => t.built.includes('hall4'))) {
            town.built[town.built.indexOf('hall4')] = 'hall3';
        }
        town.builtToday = true;
        reveal(G, pid, town.x, town.y, 7);
        if (old !== null || G.goal) checkEliminated(G);
    }

    // ---- Fog ----
    function reveal(G, pid, x, y, r) {
        const fog = G.players[pid].fog;
        for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
            if (i * i + j * j <= r * r + r * 0.6 && inside(G, x + i, y + j)) fog[idx(G, x + i, y + j)] = 1;
        }
    }
    const seen = (G, pid, x, y) => inside(G, x, y) && G.players[pid].fog[idx(G, x, y)] === 1;

    // ---- Movement ----
    function stepCost(G, h, fx, fy, tx, ty) {
        const i = idx(G, tx, ty);
        let c;
        if (G.road[i]) c = 75;
        else {
            const t = G.terrain[i];
            c = t === D.FACTIONS[h.faction].terrain ? 100 : D.TERRAINS[t].cost;
            c = 100 + (c - 100) * [1, 0.6, 0.3, 0][skillRank(h, 'pathfinding')];
        }
        return Math.round(fx !== tx && fy !== ty ? c * 1.4 : c);
    }
    // Things you pick up or fight from the next tile instead of walking onto.
    const isPickup = o => o && ['resource', 'chest', 'artifact', 'monster', 'campfire'].includes(o.type);
    // Buildings whose guards fight only those who go in, once, for what they keep
    const isHoard = o => !!o && (o.type === 'vault' || o.type === 'utopia');
    function guardNear(G, x, y, except) {
        for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
            const o = objAt(G, x + i, y + j);
            if (o && o.type === 'monster' && o.id !== except) return o;
        }
        return null;
    }

    // Dijkstra from the hero. opts: {fogOf, avoid(monster) -> true to treat as wall}
    function flood(G, h, opts) {
        opts = opts || {};
        const N = G.size, total = N * N;
        const dist = new Float64Array(total).fill(Infinity);
        const prev = new Int32Array(total).fill(-1);
        const heap = [];
        const push = (d, i) => {
            heap.push([d, i]);
            let c = heap.length - 1;
            while (c > 0) { const p = (c - 1) >> 1; if (heap[p][0] <= heap[c][0]) break; [heap[p], heap[c]] = [heap[c], heap[p]]; c = p; }
        };
        const pop = () => {
            const top = heap[0], last = heap.pop();
            if (heap.length) {
                heap[0] = last;
                let p = 0;
                for (;;) {
                    let c = 2 * p + 1;
                    if (c >= heap.length) break;
                    if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++;
                    if (heap[p][0] <= heap[c][0]) break;
                    [heap[p], heap[c]] = [heap[c], heap[p]]; p = c;
                }
            }
            return top;
        };
        const zone = new Map(); // tile -> guard there, visible to this player
        for (const o of Object.values(G.objects)) {
            if (o.type !== 'monster') continue;
            if (opts.fogOf !== undefined && !seen(G, opts.fogOf, o.x, o.y)) continue;
            for (const [dx, dy] of DIRS) if (inside(G, o.x + dx, o.y + dy)) zone.set(idx(G, o.x + dx, o.y + dy), o);
        }
        const blockers = new Set();
        for (const o of Object.values(G.heroes)) if (o !== h && (opts.fogOf === undefined || seen(G, opts.fogOf, o.x, o.y))) blockers.add(idx(G, o.x, o.y));
        const start = idx(G, h.x, h.y);
        dist[start] = 0; push(0, start);
        while (heap.length) {
            const [d, i] = pop();
            if (d > dist[i]) continue;
            const x = i % N, y = (i / N) | 0;
            // end tiles: anything you visit, fight or pick up stops the walk
            if (i !== start && (G.grid[i] || blockers.has(i))) continue;
            const g = i !== start && zone.get(i);
            const penalty = g ? (opts.avoid && opts.avoid(g) ? Infinity : 4000) : 0;
            for (const [dx, dy] of DIRS) {
                const nx = x + dx, ny = y + dy;
                if (!inside(G, nx, ny)) continue;
                const ni = idx(G, nx, ny);
                if (G.obst[ni]) continue;
                if (opts.fogOf !== undefined && !G.players[opts.fogOf].fog[ni]) continue;
                if (g && G.objects[G.grid[ni]] === g) { // attacking the guard itself is not a detour
                    const nd0 = d + stepCost(G, h, x, y, nx, ny);
                    if (nd0 < dist[ni]) { dist[ni] = nd0; prev[ni] = i; push(nd0, ni); }
                    continue;
                }
                const nd = d + stepCost(G, h, x, y, nx, ny) + penalty;
                if (nd < dist[ni]) { dist[ni] = nd; prev[ni] = i; push(nd, ni); }
            }
        }
        return { dist, prev, start };
    }
    function pathFrom(G, fl, tx, ty) {
        let i = idx(G, tx, ty);
        if (!isFinite(fl.dist[i]) || i === fl.start) return null;
        const out = [];
        while (i !== fl.start) { out.push({ x: i % G.size, y: (i / G.size) | 0 }); i = fl.prev[i]; }
        return out.reverse();
    }
    function findPath(G, h, tx, ty) {
        if (!seen(G, h.owner, tx, ty)) return null;
        return pathFrom(G, flood(G, h, { fogOf: h.owner }), tx, ty);
    }
    // Marks which steps can be made today: [{x, y, cost, day}]
    function planPath(G, h, path) {
        let left = h.move, day = 0, x = h.x, y = h.y;
        const full = moveMax(h);
        return path.map((s, k) => {
            const c = stepCost(G, h, x, y, s.x, s.y);
            const last = k === path.length - 1;
            const free = last && (isPickup(objAt(G, s.x, s.y)));
            if (!free && left < c) { day++; left = full; }
            if (!free) left -= c;
            x = s.x; y = s.y;
            return { x: s.x, y: s.y, cost: c, day };
        });
    }

    // One step of a hero. Returns {kind}: 'tired' (no movement left),
    // 'blocked', 'moved' (nothing happened) or an event for the caller:
    //   battle {ctx}, message {title, text, icon}, chest {gold, xp, obj},
    //   town {town}, meet {other}, dwelling {obj}, skill {ups}
    function stepHero(G, h, tx, ty) {
        if (cheb(h.x, h.y, tx, ty) !== 1 || G.obst[idx(G, tx, ty)]) return { kind: 'blocked' };
        const o = objAt(G, tx, ty), other = heroAt(G, tx, ty);
        const cost = stepCost(G, h, h.x, h.y, tx, ty);
        if (other) {
            if (other.owner === h.owner) return { kind: 'meet', other };
            if (h.move < 1) return { kind: 'tired' };
            h.move = Math.max(0, h.move - cost);
            return { kind: 'battle', ctx: battleContext(G, h, { hero: other, town: townAt(G, tx, ty) }) };
        }
        if (isPickup(o)) {
            if (h.move < 1) return { kind: 'tired' };
            h.move = Math.max(0, h.move - cost);
            if (o.type === 'monster') return { kind: 'battle', ctx: battleContext(G, h, { monster: o }) };
            return pickup(G, h, o);
        }
        if (h.move < cost) return { kind: 'tired' };
        if (o && o.type === 'town') {
            const t = G.towns[o.town];
            if (t.owner !== h.owner && armyCount(t.garrison)) {
                h.move -= cost;
                return { kind: 'battle', ctx: battleContext(G, h, { town: t }) };
            }
        }
        if (isHoard(o) && !o.looted) {
            h.move -= cost;
            return { kind: 'vault', obj: o };
        }
        h.move -= cost;
        h.x = tx; h.y = ty;
        reveal(G, h.owner, tx, ty, sightOf(h));
        const guard = guardNear(G, tx, ty);
        if (guard) return { kind: 'battle', ctx: battleContext(G, h, { monster: guard }), zone: true };
        if (o) return visit(G, h, o);
        return { kind: 'moved' };
    }
    function townAt(G, x, y) { const o = objAt(G, x, y); return o && o.type === 'town' ? G.towns[o.town] : null; }

    function pickup(G, h, o) {
        const p = G.players[h.owner];
        removeObject(G, o);
        if (o.type === 'resource') { gain(p, { [o.res]: o.n }); return { kind: 'gain', res: { [o.res]: o.n }, x: o.x, y: o.y }; }
        if (o.type === 'campfire') { const r = { gold: o.gold, [o.res]: o.n }; gain(p, r); return { kind: 'gain', res: r, x: o.x, y: o.y }; }
        if (o.type === 'artifact') {
            giveArtifact(h, o.art);
            if (G.goal) checkEliminated(G);
            const a = D.ARTIFACTS[o.art];
            return { kind: 'message', title: a.name, text: `${h.name} finds a tier ${a.tier} artifact: ${D.artifactText(o.art)}.`, art: o.art };
        }
        return { kind: 'chest', gold: o.gold, xp: o.gold - 500 };
    }
    function openChest(G, h, ev, takeGold) {
        if (takeGold) { gain(G.players[h.owner], { gold: ev.gold }); return []; }
        return gainXp(G, h, ev.xp);
    }

    const MINES = {
        wood: { name: 'Sawmill', n: 2 }, ore: { name: 'Ore Pit', n: 2 }, mercury: { name: 'Mercury Still', n: 1 },
        sulfur: { name: 'Sulfur Vent', n: 1 }, crystal: { name: 'Crystal Cavern', n: 1 }, gems: { name: 'Gem Pond', n: 1 }, gold: { name: 'Gold Mine', n: 1000 },
    };
    const STAT_SITES = { pow: 'Crackling Obelisk', know: 'Chess Library', lead: 'Muster Ground', log: 'Courier Post' };

    // Walking onto a building on the map.
    function visit(G, h, o) {
        const p = G.players[h.owner];
        const msg = (title, text, extra) => Object.assign({ kind: 'message', title, text, obj: o.type }, extra);
        const again = (title, text) => ({ kind: 'note', text: `${title}: ${text}` });
        switch (o.type) {
            case 'town': {
                const t = G.towns[o.town];
                const taken = t.owner !== h.owner;
                if (taken) captureTown(G, t, h.owner);
                return { kind: 'town', town: t, taken, learned: visitTown(G, h, t) };
            }
            case 'mine': {
                if (o.owner === h.owner) return { kind: 'moved' };
                o.owner = h.owner;
                reveal(G, h.owner, o.x, o.y, 3);
                const m = MINES[o.res];
                return msg(m.name, `The ${m.name} is yours. It produces ${m.n} ${o.res} a day.`, { mine: o.res });
            }
            case 'dwelling': {
                o.owner = h.owner;
                return { kind: 'dwelling', obj: o };
            }
            case 'stat': {
                const name = STAT_SITES[o.stat];
                if (h.visited.includes(o.id)) return again(name, `${h.name} has already trained here.`);
                h.visited.push(o.id); h[o.stat] += D.STAT_STEP[o.stat];
                return msg(name, `${h.name} gains +${D.STAT_STEP[o.stat]} ${D.STAT_NAMES[o.stat]}.`, { stat: o.stat });
            }
            case 'stone': {
                if (h.visited.includes(o.id)) return again('Standing Stone', `${h.name} has already learned what it teaches.`);
                h.visited.push(o.id);
                const ups = gainXp(G, h, 1000);
                return msg('Standing Stone', `${h.name} gains 1000 experience.`, { ups });
            }
            case 'windmill': {
                if (o.week === week(G)) return again('Windmill', 'Nothing to collect until next week.');
                o.week = week(G);
                const r = { [pick(G, D.RARE)]: rint(G, 3, 5) };
                gain(p, r);
                return msg('Windmill', 'The miller shares this week\'s earnings.', { res: r });
            }
            case 'waterwheel': {
                if (o.week === week(G)) return again('Water Wheel', 'Nothing to collect until next week.');
                o.week = week(G);
                const r = { gold: week(G) === 1 ? 500 : 1000 };
                gain(p, r);
                return msg('Water Wheel', 'The wheel has been turning up coins.', { res: r });
            }
            case 'well': {
                if (h.wellDay === G.day) return again('Old Well', 'Come back tomorrow.');
                if (h.mana >= manaMax(h)) return again('Old Well', `${h.name}'s mana is already full.`);
                h.wellDay = G.day; h.mana = manaMax(h);
                return msg('Old Well', `${h.name} drinks and recovers all mana.`);
            }
            case 'stables': {
                if (h.stables) return again('Stables', 'The horses are already fresh this week.');
                h.stables = true; h.move += 400;
                return msg('Stables', `${h.name} moves further until the end of the week.`);
            }
            case 'tower': {
                if (h.visited.includes(o.id)) return { kind: 'moved' };
                h.visited.push(o.id);
                reveal(G, h.owner, o.x, o.y, 14);
                return msg('Lookout Tower', 'From the top you can see for miles.');
            }
            case 'shrine': {
                const s = D.SPELLS[o.spell];
                if (h.spells.includes(o.spell)) return again('Shrine', `${h.name} already knows ${s.name}.`);
                h.spells.push(o.spell);
                return msg('Shrine', `${h.name} learns ${s.name}. ${spellText(h, o.spell)}`, { spell: o.spell });
            }
            case 'hut': {
                const s = D.SKILLS[o.skill];
                if (h.visited.includes(o.id)) return again('Hermit\'s Hut', 'The hermit has nothing more to teach.');
                if (h.skills[o.skill] || Object.keys(h.skills).length >= 6) return msg('Hermit\'s Hut', `The hermit teaches ${s.name}, but ${h.name} cannot learn it.`);
                h.visited.push(o.id); h.skills[o.skill] = 1;
                return msg('Hermit\'s Hut', `${h.name} learns Basic ${s.name}: ${s.text[0]}.`);
            }
            case 'sign': return msg('Sign', o.text || 'The writing has faded.');
            case 'vault': return again('Vault', 'It has been cleaned out.');
            case 'utopia': return again('Dragon Utopia', 'The dragons and their treasure are gone.');
        }
        return { kind: 'moved' };
    }

    // ---- Battles: who fights whom, and what happens afterwards ----
    // The defender is a monster group, a hero, a town garrison, or a hero in a
    // town (then both armies fight together, up to what fits on the board).
    function battleContext(G, att, def) {
        const ctx = { att: att.id, kind: def.monster ? 'monster' : def.vault ? 'vault' : def.town ? 'town' : 'hero' };
        if (def.monster) ctx.monster = def.monster.id;
        if (def.vault) ctx.vault = def.vault.id;
        if (def.hero) ctx.def = def.hero.id;
        if (def.town) { ctx.town = def.town.id; ctx.walls = wallLevel(def.town); }
        ctx.terrain = G.terrain[idx(G, att.x, att.y)];
        return ctx;
    }
    // A town's captain has Leadership too, more of it behind better walls. The
    // best creatures of the garrison fight, the rest stay out of it.
    const captainLead = town => 20 + 6 * wallLevel(town);
    function townGuard(town) {
        const captain = { army: [], lead: captainLead(town), worn: [], leader: D.FACTIONS[town.faction].captain };
        fillArmy(captain, JSON.parse(JSON.stringify(town.garrison)));
        return captain.army;
    }
    function defenderArmy(G, ctx) {
        const out = [], town = ctx.town && G.towns[ctx.town];
        const src = ctx.monster ? [G.objects[ctx.monster].army] : ctx.vault ? [G.objects[ctx.vault].army]
            : [ctx.def && G.heroes[ctx.def].army, town && townGuard(town)].filter(Boolean);
        // a hero in the town takes over from its captain, and some of the garrison may not follow
        if (ctx.def && town) src[1] = src[1].filter(a => a && mayLead(a.cid, G.heroes[ctx.def].leader));
        for (const army of src) for (const a of stacks(army)) {
            const same = out.find(s => s.cid === a.cid);
            if (same) same.n += a.n; else out.push({ cid: a.cid, n: a.n });
        }
        return out;
    }
    // Who plays first: the higher Initiative, and the attacker on a tie. Creatures
    // without a hero have 1 for every 10 points of army, a town's captain has
    // what a new hero of that kind starts with.
    const NEUTRAL_INITIATIVE = 10;
    function initiatives(G, ctx) {
        const town = ctx.town && G.towns[ctx.town];
        return {
            att: stat(G.heroes[ctx.att], 'init'),
            def: ctx.def ? stat(G.heroes[ctx.def], 'init')
                : town ? D.LEADERS[D.FACTIONS[town.faction].captain].props.init
                    : armyPoints(defenderArmy(G, ctx)) / NEUTRAL_INITIATIVE,
        };
    }
    function playsFirst(G, ctx) { const i = initiatives(G, ctx); return i.def > i.att ? 'def' : 'att'; }
    function defenderOwner(G, ctx) { return ctx.def ? G.heroes[ctx.def].owner : ctx.town ? G.towns[ctx.town].owner : null; }
    function defenderName(G, ctx) {
        if (ctx.def) return G.heroes[ctx.def].name;
        if (ctx.town) return `The garrison of ${G.towns[ctx.town].name}`;
        const a = defenderArmy(G, ctx);
        return a.length === 1 ? D.CREATURES[a[0].cid].plural : 'A mixed band';
    }
    function defenderPower(G, ctx) {
        const h = ctx.def && G.heroes[ctx.def];
        const leader = h ? h.leader : ctx.town ? D.FACTIONS[G.towns[ctx.town].faction].captain : null;
        return armyPower([...defenderArmy(G, ctx), ...guests(h)], leader) * heroFactor(h) * (1 + 0.12 * (ctx.walls || 0));
    }
    function attackerPower(G, ctx) { return heroPower(G.heroes[ctx.att]); }

    // Battle without a board. Deterministic apart from a small roll.
    function autoResolve(G, ctx, extra) {
        const e = extra || {};
        const a = (e.attPower !== undefined ? e.attPower : attackerPower(G, ctx)) * (0.92 + rnd(G) * 0.16);
        const d = e.defPower !== undefined ? e.defPower : defenderPower(G, ctx);
        const attWins = a >= d;
        const r = attWins ? d / Math.max(a, 0.01) : a / Math.max(d, 0.01);
        const share = 0.7 * Math.pow(r, 1.6);
        const lose = (army, part) => {
            // the cheapest pieces fall first
            const list = [];
            for (const s of stacks(army)) for (let i = 0; i < s.n; i++) list.push(s.cid);
            list.sort((p, q) => D.CREATURES[p].value - D.CREATURES[q].value);
            let budget = part * list.reduce((s, c) => s + D.CREATURES[c].value, 0);
            const out = {};
            for (const c of list) {
                budget -= D.CREATURES[c].value;
                if (budget < 0 && part < 1) break;
                out[c] = (out[c] || 0) + 1;
            }
            return out;
        };
        return {
            winner: attWins ? 'att' : 'def',
            attLost: lose(G.heroes[ctx.att].army, attWins ? share : 1),
            defLost: lose(defenderArmy(G, ctx), attWins ? 1 : share),
        };
    }

    const lostValue = lost => Object.keys(lost).reduce((s, c) => s + lost[c] * D.CREATURES[c].value, 0);

    // Some fallen pieces of the winner come back.
    function applySaves(G, lost, h) {
        const list = [], saved = {};
        for (const c in lost) for (let i = 0; i < lost[c]; i++) list.push(c);
        list.sort((a, b) => D.CREATURES[b].value - D.CREATURES[a].value);
        const best = list.splice(0, sumArt(h, 'saved')); // artifacts save the best, First Aid any
        for (const c of [...best, ...shuffle(G, list).slice(0, skillRank(h, 'medic'))]) {
            saved[c] = (saved[c] || 0) + 1;
            if (--lost[c] === 0) delete lost[c];
        }
        return saved;
    }

    // result: {winner: 'att'|'def'|'draw', attLost, defLost, fled: 'att'|'def', surrendered: 'att'|'def'}
    // Returns a report {winner, xp, ups, saved, arts, text...} for the UI.
    function finishBattle(G, ctx, result) {
        const att = G.heroes[ctx.att], def = ctx.def ? G.heroes[ctx.def] : null;
        const town = ctx.town ? G.towns[ctx.town] : null;
        const group = ctx.monster ? G.objects[ctx.monster] : ctx.vault ? G.objects[ctx.vault] : null;
        const attOwner = att.owner, defOwner = defenderOwner(G, ctx);
        const report = { winner: result.winner, ups: [], xp: 0, attLost: { ...result.attLost }, defLost: { ...result.defLost }, saved: {}, arts: [], attOwner, defOwner };
        const beatenByAtt = lostValue(result.defLost), beatenByDef = lostValue(result.attLost);
        if (result.winner !== 'def') report.saved = applySaves(G, report.attLost, att);
        else if (def) report.saved = applySaves(G, report.defLost, def);

        for (const c in report.attLost) removeFromArmy(att.army, c, report.attLost[c]);
        for (const c in report.defLost) {
            let n = report.defLost[c];
            if (group) removeFromArmy(group.army, c, n);
            else {
                if (town) n = removeFromArmy(town.garrison, c, n);
                if (def && n) removeFromArmy(def.army, c, n);
            }
        }
        const leave = (hero, how, winner) => {
            // artifacts go to the winner unless the hero got away
            if (!how && winner) for (const a of [...hero.worn, ...hero.pack]) { giveArtifact(winner, a); report.arts.push(a); }
            if (!how) { hero.worn = []; hero.pack = []; }
            const keep = how === 'surrendered' ? hero.army : [];
            dismissHero(G, hero, how, keep);
        };
        const beaten = side => (result.fled === side ? 'fled' : result.surrendered === side ? 'surrendered' : null);

        if (result.winner === 'att') {
            report.xp = Math.round((beatenByAtt * XP_PER_VALUE + (def || town ? 250 : 0)) / 10) * 10;
            if (def) leave(def, beaten('def'), att);
            if (group && ctx.monster) removeObject(G, group);
            if (group && ctx.vault) {
                group.looted = true; group.army = [];
                gain(G.players[attOwner], group.loot);
                report.loot = group.loot;
                for (const a of group.arts || [group.art].filter(Boolean)) { giveArtifact(att, a); report.arts.push(a); }
            }
            if (town) {
                town.garrison = [];
                att.move = Math.max(att.move, stepCost(G, att, att.x, att.y, town.x, town.y)); // enough to march in
            }
            report.ups = gainXp(G, att, report.xp);
        } else if (result.winner === 'def') {
            report.xp = Math.round((beatenByDef * XP_PER_VALUE + (def ? 250 : 0)) / 10) * 10;
            leave(att, beaten('att'), def);
            if (def) report.ups = gainXp(G, def, report.xp);
        } else {
            att.move = 0;
        }
        // a win with nobody left standing still needs a legal army
        if (G.heroes[att.id] && !armyCount(att.army)) addToArmy(att.army, D.FACTIONS[att.faction].tiers[0], 1);
        if (def && G.heroes[def.id] && !armyCount(def.army)) addToArmy(def.army, D.FACTIONS[def.faction].tiers[0], 1);
        checkEliminated(G);
        return report;
    }
    // Takes a hero off the map. Heroes who fled or surrendered can be hired again.
    function dismissHero(G, h, how, army) {
        const p = G.players[h.owner];
        p.heroes = p.heroes.filter(id => id !== h.id);
        delete G.heroes[h.id];
        if (how) {
            h.army = army && armyCount(army) ? army : [{ cid: D.FACTIONS[h.faction].tiers[0], n: 3 }];
            h.lingered = false;
            // a seat of their own kind first, then whichever has no veteran in it
            const own = h.faction === p.faction ? 0 : 1, free = i => !p.tavern[i] || G.heroes_off[p.tavern[i]].level === 1;
            const s = free(own) || !free(1 - own) ? own : 1 - own, old = p.tavern[s];
            if (old) { const o = G.heroes_off[old]; delete G.heroes_off[old]; G.pool.push({ name: o.name, faction: o.faction }); }
            G.heroes_off[h.id] = h; p.tavern[s] = h.id;
        } else G.pool.push({ name: h.name, faction: h.faction });
        h.owner = null; h.x = h.y = -1;
    }
    function surrenderCost(G, h) {
        return Math.max(500, Math.round(armyValue(h.army) * 60 * [1, 0.8, 0.6, 0.4][skillRank(h, 'diplomacy')] / 50) * 50);
    }
    // Neutral creatures may flee from or join a much stronger hero.
    function neutralMood(G, ctx) {
        if (!ctx.monster) return 'fight';
        const m = G.objects[ctx.monster];
        if (m.mood === 'never') return 'fight';
        if (m.mood === 'friendly') return joinOffer(G, ctx).army.length ? 'join' : 'fight';
        const ratio = attackerPower(G, ctx) / Math.max(0.5, defenderPower(G, ctx));
        const dip = skillRank(G.heroes[ctx.att], 'diplomacy'), all = stacks(m.army);
        // Bugs cannot be talked to, nor can a group with a Bug in it
        const deaf = all.some(a => D.FACTIONS.bugs.tiers.includes(a.cid));
        if (ratio >= 1.5 && dip && !deaf && m.temper < 0.2 * dip + 0.05 && joinOffer(G, ctx).army.length) return 'join';
        return ratio >= 4 && m.temper < 0.75 ? 'flee' : 'fight';
    }
    // Creatures only join for gold: what hiring them in a town costs, without the
    // rare resources, for those the hero has room for. The others wander off.
    function joinOffer(G, ctx) {
        const h = G.heroes[ctx.att], m = G.objects[ctx.monster];
        const army = h.army.map(a => a && { ...a }), offer = { army: [], gold: 0, all: true };
        for (const s of stacks(m.army)) {
            const n = Math.min(s.n, roomFor({ ...h, army }, s.cid));
            if (n < s.n) offer.all = false;
            if (n < 1) continue;
            if (!addToArmy(army, s.cid, n)) { offer.all = false; continue; }
            offer.army.push({ cid: s.cid, n });
            offer.gold += n * D.CREATURES[s.cid].cost.gold;
        }
        return offer;
    }
    // False if the player cannot pay.
    function joinArmy(G, ctx) {
        const h = G.heroes[ctx.att], offer = joinOffer(G, ctx);
        if (!pay(G.players[h.owner], { gold: offer.gold })) return false;
        for (const s of offer.army) addToArmy(h.army, s.cid, s.n);
        removeObject(G, G.objects[ctx.monster]);
        return true;
    }
    function letFlee(G, ctx) { removeObject(G, G.objects[ctx.monster]); }

    // ---- Days ----
    const week = G => Math.floor((G.day - 1) / 7) + 1;
    const dayOfWeek = G => ((G.day - 1) % 7) + 1;
    const dateText = G => `Month ${Math.floor((G.day - 1) / 28) + 1}, week ${(Math.floor((G.day - 1) / 7) % 4) + 1}, day ${dayOfWeek(G)}`;

    function income(G, pid) {
        const p = G.players[pid], out = { wood: 0, ore: 0, mercury: 0, sulfur: 0, crystal: 0, gems: 0, gold: 0 };
        for (const t of townsOf(G, pid)) {
            out.gold += hallIncome(t);
            if (hasBuilding(t, 'silo')) { out.wood++; out.ore++; out[D.FACTIONS[t.faction].rare]++; }
        }
        for (const o of Object.values(G.objects)) if (o.type === 'mine' && o.owner === pid) out[o.res] += MINES[o.res].n;
        for (const h of heroesOf(G, pid)) {
            out.gold += [0, 125, 250, 500][skillRank(h, 'estates')] + sumArt(h, 'gold') + (abilityOf(h).gold || 0);
            out.mercury += abilityOf(h).mercury || 0;
            const trade = skillRank(h, 'tradesman');
            for (const r of ['wood', 'ore']) out[r] += [0, 2, 5, 5][trade];
            if (trade >= 3) for (const r of D.RARE) out[r]++;
        }
        if (!p.human) out.gold = Math.round(out.gold * D.DIFFICULTY[G.difficulty].aiIncome);
        return out;
    }

    // Moves on to the next player; a new day starts after the last one.
    // Returns {newDay, newWeek, news}
    function endTurn(G) {
        const res = { newDay: false, newWeek: false };
        do {
            G.turn++;
            if (G.turn >= G.players.length) { G.turn = 0; startDay(G, res); }
        } while (!G.players[G.turn].alive && !G.over);
        return res;
    }
    function startDay(G, res) {
        G.day++;
        res.newDay = true;
        if (dayOfWeek(G) === 1) { res.newWeek = true; startWeek(G); }
        for (const p of G.players) {
            if (!p.alive) continue;
            gain(p, income(G, p.id));
            for (const t of townsOf(G, p.id)) t.builtToday = false;
            for (const h of heroesOf(G, p.id)) {
                h.move = moveMax(h);
                const max = manaMax(h), t = townAt(G, h.x, h.y);
                if (t && t.owner === p.id && hasSpecial(t, 'moonpool')) h.mana = Math.max(h.mana, max * 2);
                else if (t && t.owner === p.id && mageLevel(t)) h.mana = Math.max(h.mana, max);
                else if (h.mana < max) h.mana = Math.min(max, h.mana + 1 + Math.floor(max / 20) + [0, 10, 20, 40][skillRank(h, 'mysticism')]);
                if (t && t.owner === p.id) visitTown(G, h, t);
            }
            p.townless = townsOf(G, p.id).length ? 0 : p.townless + 1;
        }
        checkEliminated(G);
    }
    function startWeek(G) {
        const cid = pick(G, D.ROAMING);
        G.weekOf = cid;
        for (const t of Object.values(G.towns)) {
            for (let i = 0; i < homes(t).length; i++) {
                if (!hasBuilding(t, 'dwell' + (i + 1))) continue;
                t.stock[i] += weeklyGrowth(t, i) + (D.FACTIONS[t.faction].tiers[i] === cid ? Math.max(1, Math.round(5 / D.CREATURES[cid].value)) : 0);
            }
            if (hasSpecial(t, 'shop')) stockShop(G, t);
            if (t.owner === null) addToArmy(t.garrison, D.FACTIONS[t.faction].tiers[rint(G, 0, 2)], 2);
        }
        for (const o of Object.values(G.objects)) {
            if (o.type === 'dwelling') o.stock += D.CREATURES[o.cid].grow;
            // wandering creatures multiply, but never beyond what a good hero can lead an army against
            if (o.type === 'monster' && !o.still && armyValue(o.army) < 36) { const s = stacks(o.army)[0]; s.n = Math.min(24, s.n + Math.max(rnd(G) < 0.5 ? 1 : 0, Math.floor(s.n * 0.12))); }
        }
        for (const p of G.players) {
            for (const h of heroesOf(G, p.id)) h.stables = false;
            if (p.alive) refreshTavern(G, p.id);
        }
    }

    function checkEliminated(G) {
        for (const p of G.players) {
            if (!p.alive) continue;
            const towns = townsOf(G, p.id).length;
            if ((!towns && !p.heroes.length) || (!towns && p.townless >= 7)) {
                p.alive = false;
                for (const h of heroesOf(G, p.id)) dismissHero(G, h, null);
                for (const o of Object.values(G.objects)) if (o.owner === p.id) o.owner = null;
                G.news.push({ day: G.day, text: `${p.name} has been defeated.`, out: p.id });
            }
        }
        const alive = G.players.filter(p => p.alive);
        const human = G.players.find(p => p.human);
        if (human && !human.alive) G.over = 'lost';
        else if (alive.length <= 1) G.over = human ? 'won' : 'done';
        else if (human && goalReached(G, human)) { G.over = 'won'; G.why = 'goal'; }
        else if (human && G.days && G.day > G.days) { G.over = 'lost'; G.why = 'days'; }
    }
    // Maps made by hand can be won in another way too.
    function goalReached(G, p) {
        const g = G.goal;
        if (!g) return false;
        return g.town ? G.towns[g.town].owner === p.id : heroesOf(G, p.id).some(h => [...h.worn, ...h.pack].includes(g.art));
    }

    // ---- Spells ----
    // Games saved before the spells were redone still hold the old ones.
    // Skills that no longer exist become another one at the same rank, one the hero does not have yet.
    const SKILL_NOW = { tactics: 'learning' };
    function renewSkills(skills) {
        const out = {};
        for (const [s, rank] of Object.entries(skills)) {
            const id = D.SKILLS[s] ? s : [SKILL_NOW[s], ...Object.keys(D.SKILLS)].find(q => D.SKILLS[q] && !skills[q] && !out[q]);
            if (id) out[id] = rank;
        }
        return out;
    }
    function renewSpells(G) {
        const now = { ward: 'haste', frost: 'ants', march: 'freeze', rally: 'revive', meteor: 'apocalypse' };
        const swap = list => [...new Set(list.map(s => now[s] || s).filter(s => D.SPELLS[s]))];
        for (const h of [...Object.values(G.heroes), ...Object.values(G.heroes_off)]) {
            h.spells = swap(h.spells);
            h.skills = renewSkills(h.skills);
            learnGivenSpells(h);
            if (h.init === undefined) h.init = D.LEADERS[h.leader].props.init; // saved before Initiative existed
        }
        for (const t of Object.values(G.towns)) t.spells = [swap(t.spells[0]), [...new Set([...swap(t.spells[1]), 'fireball'])].filter(q => q !== 'blink').slice(0, 2), swap([...t.spells[2], 'revive', 'apocalypse']).slice(0, 2)];
        for (const o of Object.values(G.objects)) {
            if (o.type === 'shrine') o.spell = now[o.spell] || o.spell;
            if (o.type === 'hut') o.skill = SKILL_NOW[o.skill] || o.skill;
        }
        return G;
    }
    // The towns a hero can be taken to, the nearest first
    const portalTowns = (G, h) => townsOf(G, h.owner).filter(q => !heroAt(G, q.x, q.y)).sort((a, b) => cheb(h.x, h.y, a.x, a.y) - cheb(h.x, h.y, b.x, b.y));
    // `to` is the id of the town picked for Town Portal
    function castMapSpell(G, h, id, to) {
        const s = D.SPELLS[id], cost = spellCost(h, id);
        if (wisdomFor(h, id)) return { ok: false, text: `${wisdomFor(h, id)}.` };
        if (s.where !== 'map' || !knownSpells(h).includes(id) || h.mana < cost) return { ok: false, text: 'Not enough mana.' };
        if (id === 'sight') reveal(G, h.owner, h.x, h.y, 12);
        if (id === 'fleet') {
            if (h.fleetDay === G.day) return { ok: false, text: 'Only once a day.' };
            h.fleetDay = G.day; h.move += 500;
        }
        let found = '';
        if (id === 'prospect') {
            if (h.prospectDay === G.day) return { ok: false, text: 'Only once a day.' };
            const res = pick(G, D.RARE), n = D.prospectCount(stat(h, 'pow'));
            h.prospectDay = G.day;
            gain(G.players[h.owner], { [res]: n });
            found = ` and finds ${n} ${res === 'gems' && n === 1 ? 'gem' : res}`;
        }
        if (id === 'conscription') {
            if (h.conscriptDay === G.day) return { ok: false, text: 'Only once a day.' };
            const cid = D.FACTIONS[G.players[h.owner].faction].tiers[0], c = D.CREATURES[cid];
            const n = Math.min(D.conscripts(stat(h, 'pow')), roomFor(h, cid));
            if (n < 1) return { ok: false, text: `Not enough Leadership for ${c.plural}.` };
            if (!addToArmy(h.army, cid, n)) return { ok: false, text: `No free place in the army for ${c.plural}.` };
            h.conscriptDay = G.day;
            found = ` and ${n} ${n === 1 ? `${c.name} joins` : `${c.plural} join`} the army`;
        }
        if (id === 'portal' || id === 'townportal') {
            const free = portalTowns(G, h), t = id === 'portal' ? free[0] : free.find(q => q.id === to);
            if (!t) return { ok: false, text: 'No free town to travel to.' };
            h.x = t.x; h.y = t.y;
            reveal(G, h.owner, h.x, h.y, sightOf(h));
            visitTown(G, h, t);
        }
        h.mana -= cost;
        return { ok: true, text: `${h.name} casts ${s.name}${found}.` };
    }

    // ---- Computer players ----
    // hooks (all optional): fight(ctx) -> Promise<result> for battles against a
    // human, step(hero) after every visible step, busy(player).
    const BUILD_ORDER = ['hall2', 'dwell2', 'dwell3', 'market', 'mage1', 'fort', 'hall3', 'dwell4', 'citadel', 'dwell5', 'special', 'castle', 'hall4', 'dwell6', 'silo', 'tavern', 'mage2', 'mage3', 'dwell1'];

    function aiTown(G, t) {
        const p = G.players[t.owner];
        for (const id of BUILD_ORDER) {
            const s = buildStatus(G, t, id);
            if (s === 'ok') { build(G, t, id); break; }
            if (s === 'poor' && id !== 'silo') {
                // short of one resource: buy it with gold
                const cost = buildingInfo(t, id).cost;
                if (hasBuilding(t, 'market') && p.res.gold > (cost.gold || 0) * 1.5) {
                    for (const k in cost) while (k !== 'gold' && p.res[k] < cost[k] && p.res.gold > (cost.gold || 0) + 3000) if (!trade(G, p.id, 'gold', k, 1)) break;
                    if (buildStatus(G, t, id) === 'ok') { build(G, t, id); break; }
                }
                if (['hall2', 'hall3', 'dwell5', 'dwell6'].includes(id) && G.day % 7 < 5) break; // save up
            }
        }
        const visitor = heroAt(G, t.x, t.y);
        const reserve = dayOfWeek(G) > 5 ? 0 : 1500;
        for (let i = homes(t).length - 1; i >= 0; i--) {
            const cid = D.FACTIONS[t.faction].tiers[i];
            if (!heroesOf(G, p.id).some(h => mayLead(cid, h.leader))) continue; // nobody to lead them
            const purse = { res: { ...p.res, gold: p.res.gold - reserve } };
            const n = affordable(purse, cid, t.stock[i]);
            if (n > 0) recruit(G, t, i, n);
        }
        if (visitor && visitor.owner === p.id) {
            bestArmy(visitor, t.garrison);
            // buys the best artifact it has gold to spare for, if the hero would wear it
            for (let i = 2; t.shop && i >= 0; i--) {
                const id = t.shop[i];
                if (!id || p.res.gold < artifactPrice(id) + 2500) continue;
                const { slot, tier } = D.ARTIFACTS[id];
                if (wornCount(visitor, slot) < D.SLOTS[slot] || visitor.worn.some(a => D.ARTIFACTS[a].slot === slot && D.ARTIFACTS[a].tier < tier)) buyArtifact(G, t, visitor, i);
            }
        }
    }
    function aiHire(G, p) {
        const want = G.day < 3 ? 2 : 3;
        for (const t of townsOf(G, p.id)) {
            if (p.heroes.length >= want || (p.heroes.length && p.res.gold < HIRE_COST + 2000)) return;
            if (!heroAt(G, t.x, t.y)) hireHero(G, p.id, p.tavern[0] ? 0 : 1, t);
        }
    }

    function aiTarget(G, h, isMain) {
        const p = G.players[h.owner];
        const mine = heroPower(h);
        // wants a clear edge at first, and takes more risks the longer the war drags on
        const nerve = Math.max(0.75, 1.3 - 0.01 * Math.max(0, G.day - TRUCE[G.difficulty]));
        const canBeat = m => mine > armyPower(m.army) * (nerve + 0.15);
        const fl = flood(G, h, { avoid: m => !canBeat(m) });
        let best = null;
        const consider = (x, y, value) => {
            const d = fl.dist[idx(G, x, y)];
            if (!isFinite(d) || d === 0 || value <= 0) return;
            const days = d > h.move ? (d - h.move) / 1500 + 1 : d / 3000;
            const score = value / (0.4 + days);
            if (!best || score > best.score) best = { x, y, score };
        };
        for (const o of Object.values(G.objects)) {
            if (heroAt(G, o.x, o.y) && o.type !== 'town') continue;
            switch (o.type) {
                case 'resource': consider(o.x, o.y, o.res === 'gold' ? 6 : 5); break;
                case 'campfire': consider(o.x, o.y, 8); break;
                case 'chest': consider(o.x, o.y, 10); break;
                case 'artifact': consider(o.x, o.y, isMain ? 14 : 6); break;
                case 'mine': if (o.owner !== p.id) consider(o.x, o.y, o.res === 'gold' ? 24 : 'wood ore'.includes(o.res) ? 15 : 12); break;
                case 'monster': if (canBeat(o)) consider(o.x, o.y, isMain ? 5 + armyValue(o.army) * 0.25 : 1); break;
                case 'vault': case 'utopia': if (!o.looted && mine > armyPower(o.army) * 1.5) consider(o.x, o.y, o.type === 'utopia' ? 45 : 18); break;
                case 'stat': case 'stone': case 'hut': case 'tower': case 'shrine':
                    if (!h.visited.includes(o.id) && !(o.type === 'shrine' && h.spells.includes(o.spell))
                        && !(o.type === 'hut' && (h.skills[o.skill] || Object.keys(h.skills).length >= 6))) consider(o.x, o.y, o.type === 'tower' ? 2 : 7);
                    break;
                case 'windmill': case 'waterwheel': if (o.week !== week(G)) consider(o.x, o.y, 6); break;
                case 'dwelling': {
                    const c = D.CREATURES[o.cid];
                    if (o.stock && roomFor(h, o.cid) && canUse(o.cid, h.leader) && p.res.gold > c.cost.gold * o.stock) consider(o.x, o.y, 3 + o.stock * c.value);
                    break;
                }
                case 'town': {
                    const t = G.towns[o.town], sitting = heroAt(G, o.x, o.y);
                    if (t.owner === p.id) {
                        if (isMain && !sitting) {
                            const waiting = Math.min(leadRoom(h), armyPoints(t.garrison, h));
                            if (waiting > 4) consider(o.x, o.y, 4 + 40 * waiting / (armyValue(h.army) + 5));
                        }
                    } else {
                        const def = armyPower(townGuard(t), D.FACTIONS[t.faction].captain) * (1 + 0.12 * wallLevel(t)) + (sitting ? heroPower(sitting) : 0);
                        if (t.owner !== null && G.day < TRUCE[G.difficulty]) break;
                        if (mine > def * nerve) consider(o.x, o.y, t.owner === null ? 45 : 70);
                    }
                    break;
                }
            }
        }
        for (const e of Object.values(G.heroes)) {
            if (e.owner === p.id || townAt(G, e.x, e.y) || G.day < TRUCE[G.difficulty]) continue;
            if (mine > heroPower(e) * nerve) consider(e.x, e.y, 25 + e.level * 2);
        }
        return best && { ...best, path: pathFrom(G, fl, best.x, best.y) };
    }

    async function aiEvent(G, h, ev, hooks) {
        switch (ev.kind) {
            case 'battle': {
                const ctx = ev.ctx;
                const mood = neutralMood(G, ctx);
                // worth it only while enough gold is left to run the towns
                if (mood === 'join' && G.players[h.owner].res.gold >= 1.5 * joinOffer(G, ctx).gold && joinArmy(G, ctx)) return true;
                if (mood === 'flee') { letFlee(G, ctx); return true; }
                await aiFight(G, ctx, hooks);
                return !!G.heroes[h.id];
            }
            case 'vault': {
                if (heroPower(h) < armyPower(ev.obj.army) * 1.4) return false;
                await aiFight(G, battleContext(G, h, { vault: ev.obj }), hooks);
                return !!G.heroes[h.id];
            }
            case 'chest': openChest(G, h, ev, rnd(G) < 0.5); return true;
            case 'dwelling': buyDwelling(G, h, ev.obj, ev.obj.stock); return true;
            case 'town': aiTown(G, ev.town); return true;
            case 'tired': case 'blocked': case 'meet': return false;
        }
        return true;
    }
    async function aiFight(G, ctx, hooks) {
        const owner = defenderOwner(G, ctx);
        if (owner !== null && G.players[owner].human && hooks.fight) { await hooks.fight(ctx); return; }
        finishBattle(G, ctx, autoResolve(G, ctx));
    }
    function buyDwelling(G, h, o, n) {
        const p = G.players[h.owner];
        n = Math.min(affordable(p, o.cid, o.stock), roomFor(h, o.cid), n);
        if (n < 1 || !canAdd(h.army, o.cid)) return 0;
        const cost = {};
        for (const k in D.CREATURES[o.cid].cost) cost[k] = D.CREATURES[o.cid].cost[k] * n;
        pay(p, cost); addToArmy(h.army, o.cid, n); o.stock -= n;
        return n;
    }

    async function aiTurn(G, pid, hooks) {
        hooks = hooks || {};
        const p = G.players[pid];
        for (const t of townsOf(G, pid)) aiTown(G, t);
        aiHire(G, p);
        const order = heroesOf(G, pid).sort((a, b) => heroPower(b) - heroPower(a));
        for (let k = 0; k < order.length; k++) {
            const h = order[k];
            for (let tries = 0; tries < 14 && G.heroes[h.id] && !G.over; tries++) {
                if (h.move < 75) break;
                const target = aiTarget(G, h, k === 0);
                if (!target) break;
                let go = true, moved = false;
                for (const s of target.path) {
                    const ev = stepHero(G, h, s.x, s.y);
                    if (ev.kind !== 'tired' && ev.kind !== 'blocked') moved = true;
                    if (hooks.step) await hooks.step(h);
                    go = await aiEvent(G, h, ev, hooks);
                    if (!go || !G.heroes[h.id] || ev.kind !== 'moved') break;
                }
                if (!go && !moved) break;
            }
        }
        aiHire(G, p); // the gate may be free by now
        for (const t of townsOf(G, pid)) aiTown(G, t);
    }

    // ---- New game and map generation ----
    function emptyGame(opts, N) {
        const seed = (opts.seed !== undefined ? opts.seed : Math.floor(Math.random() * 1e9)) | 0;
        const G = {
            v: SAVE_VERSION, seed, rng: seed, size: N, day: 1, turn: 0, difficulty: opts.difficulty || 'normal', nextId: 1,
            terrain: new Array(N * N).fill(0), obst: new Array(N * N).fill(0), road: new Array(N * N).fill(0), grid: new Array(N * N).fill(0),
            objects: {}, towns: {}, heroes: {}, heroes_off: {}, pool: [], players: [], news: [], weekOf: null, over: null,
        };
        for (let k = 0; k < 8; k++) rnd(G);
        for (const f in D.FACTIONS) D.FACTIONS[f].heroes.forEach(q => G.pool.push({ name: q.name, faction: f }));
        return G;
    }
    function addPlayer(G, diff, human, color, faction) {
        const s = human ? diff.human : diff.ai, N = G.size;
        G.players.push({
            id: G.players.length, name: human ? 'You' : D.PLAYER_COLORS[color].name, color, faction, human, alive: true, townless: 0,
            res: { wood: s.wood, ore: s.ore, mercury: s.rare, sulfur: s.rare, crystal: s.rare, gems: s.rare, gold: s.gold },
            fog: new Array(N * N).fill(human ? 0 : 1), heroes: [], tavern: [null, null],
        });
    }
    // The hero a player begins with. The human may have picked one, everyone else gets any hero of their race.
    function firstHero(G, p, wish) {
        const i = p.human && wish ? G.pool.findIndex(c => c.faction === p.faction && c.name === wish) : -1;
        return i >= 0 ? makeHero(G, G.pool.splice(i, 1)[0]) : drawHero(G, [p.faction]);
    }
    function newGame(opts) {
        if (opts.map) return newMapGame(opts);
        // a map template says how large the map is and how many can play on it
        const plan = opts.template ? M.normalize(opts.template) : M.standard(opts.size);
        if (opts.template && (!plan || M.problems(plan).length)) throw new Error('This map template cannot be played.');
        const diff = D.DIFFICULTY[opts.difficulty || 'normal'];
        const G = emptyGame(opts, plan ? plan.size : opts.size || 36);
        const keys = Object.keys(D.FACTIONS);
        const others = shuffle(G, keys.filter(f => f !== opts.faction));
        const count = Math.min(opts.template ? 1 + M.maxOpponents(plan) : 4, 1 + (opts.opponents || 1));
        for (let i = 0; i < count; i++) addPlayer(G, diff, i === 0 && !opts.allAi, i, i === 0 && opts.faction ? opts.faction : others.pop() || pick(G, keys));
        generateMap(G, diff, plan);
        for (const p of G.players) {
            const t = townsOf(G, p.id)[0];
            const h = firstHero(G, p, opts.hero);
            firstGift(h.army, p.faction);
            placeHero(G, h, p.id, t.x, t.y);
            visitTown(G, h, t);
            reveal(G, p.id, t.x, t.y, 7);
            fillTavern(G, p.id);
        }
        return G;
    }

    // The spells a town could teach
    function townSpells(G) {
        const byLevel = l => shuffle(G, Object.keys(D.SPELLS).filter(s => D.SPELLS[s].level === l));
        return [byLevel(1).slice(0, 3), byLevel(2).slice(0, 2), byLevel(3).slice(0, 2)];
    }
    // The levels a hero already has when the game begins; each brings a skill by chance.
    function raiseTo(G, h, level) {
        while (h.level < level) {
            h.xp = xpForLevel(h.level + 1) - 1;
            const [up] = gainXp(G, h, 1);
            if (up.choices.length) learnSkill(h, up.choices[0]);
        }
        h.mana = manaMax(h);
    }

    // ---- A game on a map made by hand (see maps.js) ----
    // opts.seat is the color you play; every other color on the map belongs to the computer.
    function newMapGame(opts) {
        const map = MAPS.normalize(opts.map);
        if (!map || MAPS.problems(map).errors.length) throw new Error('This map cannot be played.');
        const diff = D.DIFFICULTY[opts.difficulty || 'normal'], G = emptyGame(opts, map.size), keys = Object.keys(D.FACTIONS);
        const seats = MAPS.active(map), open = MAPS.open(map), must = open.find(i => map.seats[i] === 'you');
        const mine = must !== undefined ? must : open.includes(opts.seat) ? opts.seat : open[0];
        const order = [mine, ...seats.filter(i => i !== mine)], race = i => MAPS.seatInfo(map, i).race;
        const fixed = order.map(race), spare = shuffle(G, keys.filter(f => !fixed.includes(f) && f !== opts.faction));
        order.forEach((color, i) => addPlayer(G, diff, i === 0 && !opts.allAi, color, fixed[i] || (i === 0 && opts.faction) || spare.pop() || pick(G, keys)));
        const pidOf = color => (color === null ? null : order.indexOf(color) < 0 ? null : order.indexOf(color));

        G.terrain = map.terrain; G.obst = map.obst; G.road = map.road;
        const band = bandMaker(G, diff);
        const art = o => (o.art !== 'any' ? o.art : pick(G, Object.keys(D.ARTIFACTS).filter(a => D.ARTIFACTS[a].tier === (o.tier || rint(G, 1, 4)))));
        const guards = (o, value) => (o.army ? o.army.map(a => ({ ...a })) : band((o.power || value) * (0.85 + rnd(G) * 0.3), null, o.level));
        const standing = map.objects.filter(o => o.type !== 'hero'), names = new Set(standing.map(o => o.name).filter(Boolean));
        const towns = standing.filter(o => o.type === 'town');
        const fill = o => { for (const [i, j] of MAPS.solid(o.type)) G.obst[idx(G, o.x + i, o.y + j)] = OB.STRUCTURE; };
        for (const o of towns) { fill(o); addMapTown(G, o, pidOf(o.owner), names); }
        settleLand(G, map, towns);
        for (const o of decideThings(G, standing.filter(q => q.type !== 'town'))) {
            fill(o);
            const { x, y, type } = o, put = more => addObject(G, { type, x, y, ...more });
            switch (type) {
                case 'monster': put({ army: guards(o, MAPS.STRENGTH[o.strength]), temper: rnd(G), mood: o.mood, still: o.still }); break;
                case 'mine': put({ res: o.res, owner: pidOf(o.owner) }); break;
                case 'dwelling': put({ cid: o.cid, stock: D.CREATURES[o.cid].grow, owner: pidOf(o.owner), big: D.CREATURES[o.cid].value >= 4 }); break;
                case 'resource': {
                    const res = o.res === 'any' ? pick(G, D.RESOURCES) : o.res;
                    put({ res, n: o.n || (res === 'gold' ? rint(G, 5, 10) * 100 : D.RARE.includes(res) ? rint(G, 2, 4) : rint(G, 4, 8)) });
                    break;
                }
                case 'chest': put({ gold: o.gold || pick(G, [1000, 1500, 1500, 2000]) }); break;
                case 'campfire': put(o.loot || { gold: rint(G, 4, 6) * 100, res: pick(G, D.RARE), n: rint(G, 2, 4) }); break;
                case 'artifact': put({ art: art(o) }); break;
                case 'vault': put({ army: guards(o, 14), loot: { gold: o.gold }, art: art(o) }); break;
                case 'utopia': put(utopia(G, o.n)); break;
                case 'shrine': put({ spell: o.spell !== 'any' ? o.spell : pick(G, Object.keys(D.SPELLS).filter(s => D.SPELLS[s].level < 3)) }); break;
                case 'hut': put({ skill: o.skill !== 'any' ? o.skill : pick(G, Object.keys(D.SKILLS)) }); break;
                case 'stat': put({ stat: o.stat }); break;
                case 'sign': put({ text: o.text }); break;
                default: put(type === 'windmill' || type === 'waterwheel' ? { week: 0 } : {});
            }
        }
        // heroes with a name are taken before anybody draws one
        const placed = map.objects.filter(o => o.type === 'hero').sort((a, b) => !!b.name - !!a.name);
        const born = placed.map(o => {
            const i = o.name ? G.pool.findIndex(c => c.name === o.name) : -1;
            return i >= 0 ? makeHero(G, G.pool.splice(i, 1)[0]) : null;
        });
        for (const p of G.players) {
            let wish = opts.hero;
            const settle = (h, x, y) => {
                placeHero(G, h, p.id, x, y);
                const t = townAt(G, x, y);
                if (t) visitTown(G, h, t);
            };
            placed.forEach((o, i) => {
                if (pidOf(o.owner) !== p.id) return;
                const h = born[i] || firstHero(G, p, wish) || drawHero(G, keys);
                if (!born[i]) wish = null;
                if (o.army) h.army = o.army.map(a => ({ ...a })); else if (!p.heroes.length) firstGift(h.army, h.faction);
                raiseTo(G, h, o.level);
                for (const a of o.arts) giveArtifact(h, a);
                h.mana = manaMax(h);
                settle(h, o.x, o.y);
            });
            for (const t of townsOf(G, p.id)) reveal(G, p.id, t.x, t.y, 7);
            if (!p.heroes.length) { const t = townsOf(G, p.id)[0], h = firstHero(G, p, wish); firstGift(h.army, p.faction); settle(h, t.x, t.y); }
            for (const o of Object.values(G.objects)) if (o.type === 'mine' && o.owner === p.id) reveal(G, p.id, o.x, o.y, 3);
        }
        for (const p of G.players) fillTavern(G, p.id);
        G.map = { name: map.name, about: map.about };
        if (map.days) G.days = map.days;
        if (map.goal && map.goal.type === 'art') G.goal = { art: map.goal.art };
        if (map.goal && map.goal.type === 'town') { const t = townAt(G, map.goal.x, map.goal.y); if (t.owner !== 0) G.goal = { town: t.id }; } // no use when it is yours from the start
        return G;
    }
    // Random things turned into what they are in this game: a thing of their level, and of
    // those the ones seen least so far.
    function decideThings(G, list) {
        const seen = {};
        const least = (key, all) => {
            const n = v => (seen[key] || {})[JSON.stringify(v)] || 0, low = Math.min(...all.map(n)), v = pick(G, all.filter(q => n(q) === low));
            (seen[key] = seen[key] || {})[JSON.stringify(v)] = low + 1;
            return v;
        };
        const about = (worth, step) => Math.max(step, Math.round(worth * (0.85 + rnd(G) * 0.3) / step) * step);
        // Mines: every town gets different ones around it, and the resource its race needs most
        const mineOf = new Map(), towns = Object.values(G.towns), near = o => towns.slice().sort((a, b) => Math.hypot(a.x - o.x, a.y - o.y) - Math.hypot(b.x - o.x, b.y - o.y))[0];
        const mines = list.filter(o => o.type === 'mine'), around = mines.map(o => ({ o, town: near(o), res: o.res }));
        for (const m of shuffle(G, around.filter(q => q.res === 'any'))) {
            const kinds = m.o.level ? MAPS.MINES[m.o.level] : D.RESOURCES, n = r => around.filter(q => q.town === m.town && q.res === r).length;
            const low = Math.min(...kinds.map(n)), open = kinds.filter(r => n(r) === low), own = m.town && D.FACTIONS[m.town.faction].rare;
            m.res = m.o.level === 2 && open.includes(own) ? own : pick(G, open);
        }
        for (const m of around) mineOf.set(m.o, m.res);
        return list.map(o => {
            const at = { x: o.x, y: o.y }, any = table => (o.level ? table[o.level] : [].concat(...Object.values(table)));
            if (o.type === 'mine') return { ...o, res: mineOf.get(o) };
            if (o.type === 'place') return MAPS.makeObject({ ...least('place' + o.level, any(MAPS.PLACES)), ...at });
            // homes of creatures that any hero can lead
            if (o.type === 'dwelling' && o.cid === 'any') return { ...o, cid: least('home' + o.level, D.ROAMING.filter(c => !D.CREATURES[c].needs && !D.CREATURES[c].only && (!o.level || D.levelOf(c) === o.level))) };
            if (o.type === 'resource' && o.res === 'any' && o.level && !o.n) {
                const res = least('pile', D.RESOURCES), worth = MAPS.LOOT[o.level];
                return { ...o, res, n: res === 'gold' ? about(worth, 100) : about(worth / D.WORTH[res], 1) };
            }
            if (o.type === 'treasure') {
                const worth = MAPS.LOOT[o.level || rint(G, 1, 3)];
                if (rnd(G) < 0.65) return { type: 'chest', ...at, gold: Math.max(1000, about(worth, 500)) };
                return { type: 'campfire', ...at, loot: { gold: about(worth / 3, 100), res: pick(G, D.RARE), n: about(worth * 2 / 3 / 500, 1) } };
            }
            return o;
        });
    }
    // Around a town that asks for it, the land becomes that of its race, as far as the same land reaches.
    function settleLand(G, map, towns) {
        const N = map.size, from = map.terrain.slice();
        for (const o of towns.filter(q => q.land)) {
            const s = idx(G, o.x, o.y), old = from[s], land = D.FACTIONS[townAt(G, o.x, o.y).faction].terrain, hit = new Set([s]);
            for (const i of hit) { // grows while it is read
                G.terrain[i] = land;
                const x = i % N, y = (i / N) | 0;
                for (const [a, b] of DIRS) { const k = idx(G, x + a, y + b); if (inside(G, x + a, y + b) && from[k] === old) hit.add(k); }
            }
        }
    }
    function addMapTown(G, o, owner, names) {
        const faction = o.race !== 'any' ? o.race : owner !== null ? G.players[owner].faction : pick(G, Object.keys(D.FACTIONS)), f = D.FACTIONS[faction];
        const name = o.name || shuffle(G, f.towns).find(n => !names.has(n)) || 'New ' + pick(G, f.towns);
        names.add(name);
        const t = { id: 't' + G.nextId++, x: o.x, y: o.y, faction, owner, name, built: [], stock: f.tiers.map(() => 0), garrison: [], builtToday: false, spells: townSpells(G) };
        t.built = o.built ? MAPS.settle(o.built.filter(b => homeTier(b) < f.tiers.length), id => buildingInfo(t, id).req) : MAPS.START_TOWN[owner === null ? 'neutral' : 'own'].slice();
        homes(t).forEach((id, i) => { if (t.built.includes(id)) t.stock[i] = weeklyGrowth(t, i); });
        if (hasSpecial(t, 'shop')) stockShop(G, t);
        if (o.army) t.garrison = o.army.map(a => ({ ...a }));
        else if (owner === null || o.power) { const kinds = o.power > 30 ? f.tiers : f.tiers.slice(0, 3); t.garrison = kinds.map(cid => ({ cid, n: Math.max(1, Math.round((o.power || 16) / kinds.length / D.CREATURES[cid].value)) })); }
        G.towns[t.id] = t;
        addObject(G, { type: 'town', town: t.id, x: o.x, y: o.y });
    }

    const SAND = 4; // terrain of the middle, home to no race
    // Creatures that guard something: `value` says how strong they are together, `level` which
    // ones to choose from, if not any that make a group of a good size.
    function bandMaker(G, diff) {
        const used = {};
        return (value, terrainFaction, level) => {
            value *= diff.guards;
            // a single kind of creature, a group of 3 to 12, or up to 20 for the greatest treasures
            const most = value > 60 ? 20 : 13;
            const all = D.ROAMING.filter(k => { const n = value / D.CREATURES[k].value; return !D.CREATURES[k].needs && (level ? D.levelOf(k) === level : n >= 2.5 && n <= most); });
            const local = all.filter(k => terrainFaction && D.FACTIONS[terrainFaction].tiers.includes(k));
            // the kinds seen least so far come first, so guards stay varied
            const pool = local.length && rnd(G) < 0.5 ? local : all.length ? all : ['queen'];
            const least = Math.min(...pool.map(c => used[c] || 0));
            const cid = pick(G, pool.filter(c => (used[c] || 0) === least));
            used[cid] = (used[cid] || 0) + 1;
            const n = Math.max(1, Math.round(value / D.CREATURES[cid].value));
            const army = [{ cid, n }];
            // slow or harmless pieces bring escorts, so there is always a fight
            if (['queenbug', 'clown', 'ghost', 'ant', 'pig'].includes(cid)) army[0].n = Math.max(2, Math.ceil(n * 0.6)), army.push({ cid: pick(G, ['swordsman', 'knight', 'bishop']), n: Math.max(1, Math.round(value * 0.4 / 2.2)) });
            return army;
        };
    }
    // The zones of a map made without a template: four corners around a rich middle.
    function usualZones(G) {
        const N = G.size;
        const m = Math.round(N * 0.19);
        const corners = shuffle(G, [[m, m], [N - 1 - m, N - 1 - m], [N - 1 - m, m], [m, N - 1 - m]]);
        // opponents of a duel start in opposite corners
        if (G.players.length === 2) {
            const a = corners[0], k = corners.findIndex(c => c[0] !== a[0] && c[1] !== a[1]);
            [corners[1], corners[k]] = [corners[k], corners[1]];
        }
        const spare = shuffle(G, Object.keys(D.FACTIONS).filter(f => !G.players.some(p => p.faction === f)));
        const zones = corners.map(([x, y], i) => ({ x, y, owner: i < G.players.length ? i : null, faction: i < G.players.length ? G.players[i].faction : spare.pop() || pick(G, Object.keys(D.FACTIONS)) }));
        const c = (N - 1) / 2;
        zones.push({ x: Math.round(c), y: Math.round(c), owner: null, center: true, faction: pick(G, Object.keys(D.FACTIONS)) });
        zones.forEach(z => { z.terrain = z.center ? SAND : D.FACTIONS[z.faction].terrain; z.town = true; });
        return zones;
    }
    // The zones a template asks for. Start zones nobody needs are left with a neutral town.
    function plannedZones(G, plan) {
        const starts = who => shuffle(G, plan.zones.filter(z => z.who === who));
        const you = starts('you'), any = starts('any'), rivals = starts('rival');
        const seats = [you.length ? you[0] : any.shift(), ...rivals, ...any];
        if (plan.duel && G.players.length === 2) {
            const k = seats.findIndex(z => z.x !== seats[0].x && z.y !== seats[0].y);
            [seats[1], seats[k]] = [seats[k], seats[1]];
        }
        const spare = shuffle(G, Object.keys(D.FACTIONS).filter(f => !G.players.some(p => p.faction === f)));
        return plan.zones.map(z => {
            const seat = seats.indexOf(z), owner = seat >= 0 && seat < G.players.length ? seat : null;
            const faction = owner !== null ? G.players[owner].faction : D.FACTIONS[z.land] ? z.land : spare.pop() || pick(G, Object.keys(D.FACTIONS));
            return {
                ...M.tileOf(plan, z), owner, faction, plan: z, town: z.town, center: z.treasure === 'rich' && owner === null,
                terrain: owner === null && z.land === 'sand' ? SAND : D.FACTIONS[faction].terrain,
            };
        });
    }

    // A Dragon Utopia with `n` dragons, or by chance
    function utopia(G, n) {
        const U = D.UTOPIA, dragons = n || rint(G, U.least, U.most);
        const best = shuffle(G, Object.keys(D.ARTIFACTS).filter(a => D.ARTIFACTS[a].tier >= U.tier));
        return { type: 'utopia', army: [{ cid: 'dragon', n: dragons }], loot: { gold: U.gold }, arts: best.slice(0, U.items(dragons)) };
    }

    function generateMap(G, diff, plan) {
        const N = G.size;
        const zones = plan ? plannedZones(G, plan) : usualZones(G);
        zones.forEach(z => { z.tiles = []; });

        // wobbly borders between zones
        const phase = [rnd(G) * 9, rnd(G) * 9, rnd(G) * 9];
        const wob = (x, y) => 1.6 * Math.sin(x * 0.55 + phase[0]) + 1.6 * Math.sin(y * 0.6 + phase[1]) + Math.sin((x + y) * 0.35 + phase[2]);
        let zoneOf = new Array(N * N), border = new Array(N * N).fill(false);
        if (plan) {
            // as wobbly as the template allows: every zone keeps its room and its neighbours
            let L;
            for (const k of [0.7, 0.45, 0.2, 0]) { L = M.layout(plan, (x, y) => wob(x, y) * k); if (!M.shapeProblems(plan, L).length) break; }
            zoneOf = L.owner; border = L.border;
        } else for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
            const ds = zones.map((z, i) => [Math.hypot(x - z.x + wob(y, i * 7) * 0.7, y - z.y + wob(x, i * 5) * 0.7) * (z.center ? 1.18 : 1), i]).sort((a, b) => a[0] - b[0]);
            zoneOf[idx(G, x, y)] = ds[0][1];
            border[idx(G, x, y)] = ds[1][0] - ds[0][0] < 1.9;
        }
        for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
            const i = idx(G, x, y), z = zones[zoneOf[i]];
            G.terrain[i] = z.terrain;
            z.tiles.push([x, y]);
            if (border[i]) G.obst[i] = OB.MOUNTAIN;
            else if (x === 0 || y === 0 || x === N - 1 || y === N - 1) G.obst[i] = rnd(G) < 0.8 ? OB.TREE : 0;
        }
        // woods, hills and lakes inside the zones
        const blobs = Math.round(N * N / 42);
        for (let b = 0; b < blobs; b++) {
            const kind = pick(G, [OB.TREE, OB.TREE, OB.TREE, OB.ROCK, OB.MOUNTAIN, OB.WATER]);
            let x = rint(G, 1, N - 2), y = rint(G, 1, N - 2);
            for (let k = rint(G, 2, kind === OB.WATER ? 9 : 6); k > 0; k--) {
                if (inside(G, x, y) && !G.obst[idx(G, x, y)] && !zones.some(z => cheb(x, y, z.x, z.y) < 4)) G.obst[idx(G, x, y)] = kind;
                const d = DIRS[rint(G, 0, 3)];
                x += d[0]; y += d[1];
            }
        }
        const strength = z => (z.plan ? M.GUARDS[z.plan.guards] : 1);
        const isFree = (x, y) => inside(G, x, y) && !G.obst[idx(G, x, y)] && !G.grid[idx(G, x, y)];

        // towns
        const towns = [];
        // with many zones of one race its names run out, and only then does one come back
        const townName = (f, zi) => f.towns.find(n => !towns.some(t => t.name === n)) || `New ${f.towns[zi % f.towns.length]}`;
        zones.forEach((z, zi) => {
            const f = D.FACTIONS[z.faction];
            for (let j = -2; j <= 3; j++) for (let i = -3; i <= 3; i++) if (!plan || !border[idx(G, z.x + i, z.y + j)]) G.obst[idx(G, z.x + i, z.y + j)] = 0;
            if (!z.town) return;
            for (const [i, j] of [[-1, 0], [1, 0], [-1, -1], [0, -1], [1, -1]]) G.obst[idx(G, z.x + i, z.y + j)] = OB.STRUCTURE;
            const id = 't' + G.nextId++;
            const t = {
                id, x: z.x, y: z.y, faction: z.faction, owner: z.owner, name: plan ? townName(f, zi) : f.towns[zi % f.towns.length],
                built: z.owner !== null ? ['hall1', 'tavern', 'dwell1'] : ['hall1', 'tavern', 'dwell1', 'dwell2', 'fort'],
                stock: f.tiers.map(() => 0), garrison: [], builtToday: false, spells: [[], [], []],
            };
            const byLevel = l => shuffle(G, Object.keys(D.SPELLS).filter(s => D.SPELLS[s].level === l));
            t.spells = [byLevel(1).slice(0, 3), byLevel(2).slice(0, 2), byLevel(3).slice(0, 2)];
            t.stock[0] = weeklyGrowth(t, 0);
            if (z.owner === null) {
                t.stock[1] = weeklyGrowth(t, 1);
                // equal shares for each kind, so every race is as hard to take
                const kinds = z.center ? f.tiers : f.tiers.slice(0, 3);
                t.garrison = kinds.map(cid => ({ cid, n: Math.max(1, Math.round((z.center ? 38 : 16) * strength(z) / kinds.length / D.CREATURES[cid].value)) }));
            }
            G.towns[id] = t; towns.push(t);
            addObject(G, { type: 'town', town: id, x: z.x, y: z.y });
        });

        // roads: every corner to the centre and to its neighbours, cut through the borders
        const kept = new Uint8Array(N * N); // ways between zones that nothing may be built on
        const onRoad = (x, y) => G.road[idx(G, x, y)] || kept[idx(G, x, y)];
        const carve = (ax, ay, bx, by, road, extra) => {
            const fake = Dcarve(G, ax, ay, bx, by, border, extra);
            for (const [x, y] of fake) {
                const i = idx(G, x, y);
                if (G.obst[i] !== OB.STRUCTURE) G.obst[i] = 0;
                if (road) G.road[i] = 1;
            }
            return fake;
        };
        const passes = [];
        const link = (a, b, road) => {
            const path = carve(a.x, a.y + 1, b.x, b.y + 1, road);
            const cut = path.filter(([x, y]) => border[idx(G, x, y)]);
            if (cut.length) passes.push({ at: cut[Math.floor(cut.length / 2)], value: b.center ? 22 : 26 });
        };
        // a connection of a template stays inside its two zones, and clear of any third one
        const plannedLink = l => {
            const [a, b] = [l.a, l.b].map(id => plan.zones.findIndex(z => z.id === id));
            const path = carve(zones[a].x, zones[a].y + 1, zones[b].x, zones[b].y + 1, l.road, i => {
                if (zoneOf[i] !== a && zoneOf[i] !== b) return Infinity;
                for (let q = -1; q <= 1; q++) for (let p = -1; p <= 1; p++) { const o = zoneOf[i + q * N + p]; if (o !== a && o !== b) return 60; }
                return 0;
            });
            for (const [x, y] of path) kept[idx(G, x, y)] = 1;
            const cross = path.findIndex(([x, y]) => zoneOf[idx(G, x, y)] === b);
            if (M.LINK_GUARDS[l.guard]) passes.push({ at: path[cross], value: M.LINK_GUARDS[l.guard] });
        };
        if (plan) plan.links.forEach(plannedLink);
        else {
            for (let i = 0; i < 4; i++) link(zones[i], zones[4], true);
            for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) {
                if (zones[i].x === zones[j].x || zones[i].y === zones[j].y) link(zones[i], zones[j], false);
            }
        }
        for (const t of towns) G.road[idx(G, t.x, t.y)] = 1;

        const bandFor = bandMaker(G, diff);
        const guard = (x, y, value, faction) => {
            G.obst[idx(G, x, y)] = 0;
            return addObject(G, { type: 'monster', x, y, army: bandFor(value * (0.85 + rnd(G) * 0.3), faction), temper: rnd(G) });
        };
        for (const p of passes) if (!G.grid[idx(G, p.at[0], p.at[1])]) guard(p.at[0], p.at[1], p.value, null);

        // everything else goes on free spots, spread over its zone
        const spot = (z, near, far, solid) => {
            for (let relax = 0; relax < 3; relax++) {
                const list = shuffle(G, z.tiles).filter(([x, y]) => {
                    const d = Math.hypot(x - z.x, y - z.y);
                    if (d < near - relax || d > far + relax * 3 || x < 2 || y < 2 || x > N - 3 || y > N - 4) return false;
                    if (border[idx(G, x, y)] || !isFree(x, y) || onRoad(x, y)) return false;
                    if (Math.abs(x - z.x) <= 1 && y < z.y && y >= z.y - 3) return false; // hidden behind the town
                    if (solid && (onRoad(x, y - 1) || G.grid[idx(G, x, y - 1)] || !isFree(x, y + 1) || onRoad(x, y + 1))) return false;
                    const gap = relax === 2 ? 1 : 2;
                    for (let j = -gap; j <= gap; j++) for (let i = -gap; i <= gap; i++) if (inside(G, x + i, y + j) && G.grid[idx(G, x + i, y + j)]) return false;
                    return true;
                });
                if (list.length) return list[0];
            }
            return null;
        };
        const put = (z, near, far, obj, guardValue) => {
            const solid = !isPickup(obj) || guardValue;
            const s = spot(z, near, far, solid);
            if (!s) return null;
            const [x, y] = s;
            if (!isPickup(obj)) G.obst[idx(G, x, y - 1)] = OB.STRUCTURE;
            const o = addObject(G, { ...obj, x, y });
            if (guardValue) {
                for (const i of [-1, 0, 1]) if (isFree(x + i, y - 1) && !onRoad(x + i, y - 1)) G.obst[idx(G, x + i, y - 1)] = pick(G, [OB.TREE, OB.ROCK]);
                if (isFree(x, y + 1)) guard(x, y + 1, guardValue, z.faction);
            }
            return o;
        };
        const art = tier => pick(G, Object.keys(D.ARTIFACTS).filter(a => D.ARTIFACTS[a].tier === tier));
        const home = cid => ({ type: 'dwelling', cid, stock: D.CREATURES[cid].grow, owner: null });
        for (const z of zones) {
            const f = D.FACTIONS[z.faction], p = z.plan;
            const rares = shuffle(G, D.RARE.filter(r => r !== f.rare));
            const k = (z.owner === null ? 1.5 : 1) * strength(z); // empty lands are guarded better
            // in a template zones differ in size, and a small one holds less
            const open = z.tiles.filter(([x, y]) => !border[idx(G, x, y)]).length;
            const far = p ? Math.max(6, Math.sqrt(open / Math.PI) * 1.5) : N * 0.34;
            // maps above Large have as much on every bit of land as a Large one
            const S = Math.min(N, 60), share = p ? Math.min(N > S ? 6 : 1.6, Math.max(0.4, open / (S * S * 0.14))) : 1;
            // guards of a template zone, never so few that only a lone Queen fits
            const held = v => Math.min(100, Math.max(4, v));
            if (p) {
                const mine = (n, near, res, value) => { for (let i = 0; i < n; i++) put(z, near, far, { type: 'mine', res: typeof res === 'string' ? res : res[i], owner: null }, held(value * k)); };
                mine(p.mines.wood, 3, 'wood', 4);
                mine(p.mines.ore, 3, 'ore', 4);
                mine(p.mines.rare, 5, [f.rare, ...rares], 10);
                mine(p.mines.gold, 6, 'gold', 20);
            }
            if (p && p.treasure === 'rich') {
                put(z, 4, far, utopia(G)); // first, while there is room
                const s = strength(z);
                put(z, 4, far, { type: 'artifact', art: art(5) }, held(100 * s));
                put(z, 4, far, { type: 'artifact', art: art(4) }, held(75 * s));
                for (let i = 0; i < 3; i++) put(z, 4, far, { type: 'artifact', art: art(3) }, held(32 * s));
                put(z, 4, far, { type: 'vault', army: bandFor(held(30 * s), null), loot: { gold: 6000 }, art: art(3) });
                put(z, 4, far, { ...home('scarycat'), big: true }, held(20 * s));
            } else if (p) {
                put(z, 4, far, { ...home(f.tiers[1]), big: false }, 0);
                put(z, 5, far, { type: 'artifact', art: art(1) }, held(7 * k));
                if (p.treasure === 'normal') {
                    put(z, 6, far, { ...home(f.tiers[f.tiers.length - 2]), big: true }, held(9 * k));
                    put(z, 6, far, { type: 'artifact', art: art(2) }, held(15 * k));
                    put(z, 6, far, { type: 'vault', army: bandFor(held(14 * strength(z)), null), loot: { gold: 2500, [pick(G, D.RARE)]: 4 }, art: art(rnd(G) < 0.6 ? 1 : 2) });
                }
            } else if (!z.center) {
                put(z, 3, 6, { type: 'mine', res: 'wood', owner: null }, 4 * k);
                put(z, 3, 6, { type: 'mine', res: 'ore', owner: null }, 4 * k);
                put(z, 5, far, { type: 'mine', res: f.rare, owner: null }, 9 * k);
                put(z, 6, far, { type: 'mine', res: rares[0], owner: null }, 11 * k);
                put(z, 6, far, { type: 'mine', res: 'gold', owner: null }, 20 * k);
                put(z, 4, far, { ...home(f.tiers[1]), big: false }, 0);
                put(z, 6, far, { ...home(f.tiers[f.tiers.length - 2]), big: true }, 9 * k);
                put(z, 5, far, { type: 'artifact', art: art(1) }, 7 * k);
                put(z, 6, far, { type: 'artifact', art: art(2) }, 15 * k);
                put(z, 6, far, { type: 'vault', army: bandFor(14, null).concat(), loot: { gold: 2500, [pick(G, D.RARE)]: 4 }, art: art(rnd(G) < 0.6 ? 1 : 2) });
            } else {
                put(z, 4, far, utopia(G)); // first, while there is room
                put(z, 4, far, { type: 'mine', res: 'gold', owner: null }, 34);
                put(z, 4, far, { type: 'mine', res: pick(G, D.RARE), owner: null }, 18);
                put(z, 4, far, { type: 'artifact', art: art(5) }, 100);
                put(z, 4, far, { type: 'artifact', art: art(4) }, 75);
                for (let i = 0; i < 3; i++) put(z, 4, far, { type: 'artifact', art: art(3) }, 32);
                put(z, 4, far, { type: 'vault', army: bandFor(30, null), loot: { gold: 6000 }, art: art(3) });
                put(z, 4, far, { ...home('scarycat'), big: true }, 20);
            }
            const kinds = () => shuffle(G, [
                { type: 'stat', stat: 'pow' }, { type: 'stat', stat: 'know' }, { type: 'stat', stat: 'lead' }, { type: 'stat', stat: 'log' },
                { type: 'stone' }, { type: 'windmill', week: 0 }, { type: 'waterwheel', week: 0 }, { type: 'well' }, { type: 'stables' }, { type: 'tower' },
                { type: 'shrine', spell: pick(G, Object.keys(D.SPELLS).filter(s => D.SPELLS[s].level < 3)) },
                { type: 'hut', skill: pick(G, Object.keys(D.SKILLS)) },
            ]);
            const sites = kinds(), wanted = Math.round((5 + S / 12) * share);
            while (N > S && sites.length < wanted) sites.push(...kinds());
            for (const s of sites.slice(0, wanted)) put(z, 3, far + 2, s, 0);
            const loose = Math.round(S / 3.4 * share);
            for (let i = 0; i < loose; i++) {
                const r = rnd(G);
                const res = r < 0.2 ? 'gold' : r < 0.45 ? 'wood' : r < 0.7 ? 'ore' : pick(G, D.RARE);
                put(z, 2, far + 3, { type: 'resource', res, n: res === 'gold' ? rint(G, 5, 10) * 100 : res === 'wood' || res === 'ore' ? rint(G, 4, 8) : rint(G, 2, 4) }, 0);
            }
            for (let i = 0; i < Math.round(S / 9 * share); i++) put(z, 4, far + 3, { type: 'chest', gold: pick(G, [1000, 1500, 1500, 2000]) }, rnd(G) < 0.35 ? (p ? held(6 * k) : 6 * k) : 0);
            for (let i = 0; i < Math.round(S / 18 * share); i++) put(z, 4, far + 3, { type: 'campfire', gold: rint(G, 4, 6) * 100, res: pick(G, D.RARE), n: rint(G, 2, 4) }, 0);
        }

        // nothing may hide behind a tree or a mountain
        for (const o of Object.values(G.objects)) {
            const i = idx(G, o.x, o.y + 1);
            if (o.y + 1 < N && !border[i] && (G.obst[i] === OB.TREE || G.obst[i] === OB.MOUNTAIN)) G.obst[i] = 0;
        }

        // nothing may be cut off, and in a template not even from the rest of its zone:
        // a way around through the mountains would pass by the guards
        if (plan) {
            for (const o of Object.values(G.objects)) {
                const zi = zoneOf[idx(G, o.x, o.y)], z = zones[zi], from = { x: z.x, y: z.y + 1 };
                const home = i => zoneOf[i] === zi && !border[i];
                if (o.type === 'monster' || connected(G, from, o, home)) continue;
                carve(from.x, from.y, o.x, o.y, false, i => (home(i) ? 0 : Infinity));
                if (!connected(G, from, o, home)) removeObject(G, o);
            }
            // a guard shut in with nothing to guard
            for (const o of Object.values(G.objects)) {
                const i = idx(G, o.x, o.y), z = zones[zoneOf[i]];
                if (o.type === 'monster' && !border[i] && !connected(G, { x: z.x, y: z.y + 1 }, o, q => zoneOf[q] === zoneOf[i] && !border[q])) removeObject(G, o);
            }
            return;
        }
        const start = { x: towns[0].x, y: towns[0].y + 1 };
        for (const o of Object.values(G.objects)) {
            const target = o.type === 'monster' ? null : o;
            if (target && !connected(G, start, target)) carve(start.x, start.y, o.x, o.y, false);
        }
    }

    // Cheapest way through the landscape, used to cut roads. `extra` can make tiles
    // dearer, or close them with Infinity.
    function Dcarve(G, ax, ay, bx, by, border, extra) {
        const N = G.size, dist = new Array(N * N).fill(Infinity), prev = new Array(N * N).fill(-1), done = new Array(N * N).fill(false);
        const s = idx(G, ax, ay), e = idx(G, bx, by);
        dist[s] = 0;
        const open = new Set([s]);
        while (open.size) {
            let u = -1;
            for (const i of open) if (u < 0 || dist[i] < dist[u]) u = i;
            open.delete(u); done[u] = true;
            if (u === e) break;
            const x = u % N, y = (u / N) | 0;
            for (let d = 0; d < 4; d++) {
                const nx = x + DIRS[d][0], ny = y + DIRS[d][1];
                if (nx < 1 || ny < 1 || nx > N - 2 || ny > N - 2) continue;
                const v = idx(G, nx, ny);
                if (done[v] || G.obst[v] === OB.STRUCTURE || (G.grid[v] && v !== e)) continue;
                const c = (border[v] ? 9 : G.obst[v] ? 5 : G.road[v] ? 0.7 : 1.4) + ((nx * 7 + ny * 13) % 5) * 0.12 + (extra ? extra(v) : 0);
                if (dist[u] + c < dist[v]) { dist[v] = dist[u] + c; prev[v] = u; open.add(v); }
            }
        }
        const out = [];
        for (let i = e; i >= 0; i = prev[i]) out.push([i % N, (i / N) | 0]);
        return out.reverse();
    }
    function connected(G, a, b, within) {
        const N = G.size, todo = [idx(G, a.x, a.y)], hit = new Uint8Array(N * N), goal = idx(G, b.x, b.y);
        hit[todo[0]] = 1;
        while (todo.length) {
            const i = todo.pop();
            if (i === goal) return true;
            const o = G.objects[G.grid[i]];
            if (o && o.type !== 'monster' && i !== idx(G, a.x, a.y)) continue; // buildings end a walk
            const x = i % N, y = (i / N) | 0;
            for (const [dx, dy] of DIRS) {
                const nx = x + dx, ny = y + dy;
                if (!inside(G, nx, ny)) continue;
                const n = idx(G, nx, ny);
                if (!hit[n] && !G.obst[n] && (!within || within(n))) { hit[n] = 1; todo.push(n); }
            }
        }
        return false;
    }

    const api = {
        MAX_STACKS, MAX_HEROES, HIRE_COST, TRUCE, OB, DIRS, MINES, STAT_SITES,
        rnd, idx, inside, cheb, objAt, heroAt, townAt, townOf, heroesOf, townsOf, seen, reveal, isPickup, guardNear,
        SAVE_VERSION, stacks, armyCount, armyValue, armyPower, armyPoints, ptsFor, pointsOf, howMany, canUse, mayLead, leadMax, leadRoom, roomFor, fillArmy, bestArmy, homes, homePaths, captainLead, townGuard, addToArmy, removeFromArmy, mergeArmies, canAdd,
        xpForLevel, startingHero, renewSpells, skillRank, stat, manaMax, moveMax, sightOf, savedPieces, openingMoves, knownSpells, sumArt, spellCost, resistOf, wisdomFor, abilityOf, spellBonus, spellText, heroPower, heroFactor,
        gainXp, learnSkill, giveArtifact, toggleArtifact, hasSpecial, stockShop, artifactPrice, buyArtifact, hireHero, visitTown,
        canPay, pay, gain, tradeRate, trade, income,
        buildingInfo, hasBuilding, buildStatus, build, weeklyGrowth, hallIncome, mageLevel, wallLevel, recruit, affordable, buyDwelling,
        flood, pathFrom, findPath, planPath, stepCost, stepHero, openChest,
        battleContext, initiatives, playsFirst, defenderArmy, defenderOwner, defenderName, defenderPower, attackerPower, autoResolve, finishBattle, surrenderCost,
        neutralMood, joinOffer, joinArmy, letFlee, dismissHero, castMapSpell, portalTowns,
        week, dayOfWeek, dateText, endTurn, checkEliminated, aiTurn, aiTown, newGame,
    };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.HeroesCore = api;
})(typeof self !== 'undefined' ? self : this);
