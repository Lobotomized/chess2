// Chess Lords: all the static content (creatures, towns, heroes, skills,
// spells, artifacts). Plain data only; the rules that use it live in core.js
// and battle.js.
(function (root) {
    'use strict';

    const RESOURCES = ['wood', 'ore', 'mercury', 'sulfur', 'crystal', 'gems', 'gold'];
    const RARE = ['mercury', 'sulfur', 'crystal', 'gems'];

    // One creature = one chess piece on the battle board. `factory` is the
    // piece factory in /pieces, `icon` the picture in /static/lg.
    const CREATURES = {
        pawn: { name: 'Pawn', plural: 'Pawns', factory: 'rpgPawnFactory', icon: 'Pawn', value: 1, cost: { gold: 60 }, text: 'Steps forward, two squares on its first move, and captures diagonally. Becomes a Queen for the rest of the battle on the last row.' },
        pikeman: { name: 'Pikeman', plural: 'Pikemen', factory: 'pikeman', icon: 'Pikeman', value: 1, cost: { gold: 80 }, text: 'Walks forward or sideways without capturing. Strikes the three squares two rows ahead.' },
        knight: { name: 'Knight', plural: 'Knights', factory: 'knightFactory', icon: 'Knight', value: 2.5, cost: { gold: 250 }, text: 'Moves in an L and jumps over anything, walls included.' },
        bishop: { name: 'Bishop', plural: 'Bishops', factory: 'bishopFactory', icon: 'Bishop', value: 3, cost: { gold: 320 }, text: 'Slides any distance diagonally.' },
        rook: { name: 'Rook', plural: 'Rooks', factory: 'rookFactory', icon: 'Rook', value: 5, cost: { gold: 600 }, text: 'Slides any distance in straight lines.' },
        queen: { name: 'Queen', plural: 'Queens', factory: 'queenFactory', icon: 'Queen', value: 9, cost: { gold: 1500, gems: 1 }, text: 'Slides any distance in every direction.' },

        ant: { name: 'Ant', plural: 'Ants', factory: 'rpgAntFactory', icon: 'Ant', value: 0.6, cost: { gold: 40 }, text: 'Marches and captures up to two squares straight ahead. Becomes a Queen Bug on the last row.' },
        queenbug: { name: 'Queen Bug', plural: 'Queen Bugs', factory: 'rpgQueenbugFactory', icon: 'QueenBug', value: 2.5, cost: { gold: 230 }, text: 'Never moves. Instead she lays an Ant on a free square next to her. Those Ants last until the battle ends.' },
        brainbug: { name: 'Brain Bug', plural: 'Brain Bugs', factory: 'brainbugFactory', icon: 'BrainBug', value: 4, cost: { gold: 430 }, text: 'Steps like a king. When it captures, it leaves a Queen Bug on the square it came from.' },
        spider: { name: 'Spider', plural: 'Spiders', factory: 'spiderFactory', icon: 'Spider', value: 5, cost: { gold: 580 }, text: 'Moves like a king and a knight together.' },
        goliath: { name: 'Goliath Bug', plural: 'Goliath Bugs', factory: 'goliathbugFactory', icon: 'GoliathBug', value: 7.5, cost: { gold: 950 }, text: 'Moves like a rook and a king together.' },
        ladybug: { name: 'Ladybug', plural: 'Ladybugs', factory: 'strongladybugFactory', icon: 'LadyBug', value: 7.5, cost: { gold: 1250, crystal: 1 }, text: 'Crawls one straight step, then fans out diagonally from there if the way is clear.' },

        ghost: { name: 'Ghost', plural: 'Ghosts', factory: 'ghostFactory', icon: 'Ghost', value: 0.6, cost: { gold: 45 }, text: 'Floats and captures one or two squares ahead, straight through anything in the way.' },
        pig: { name: 'Pig', plural: 'Pigs', factory: 'pigFactory', icon: 'Pig', value: 1.7, cost: { gold: 140 }, text: 'Charges straight ahead as far as it likes. It cannot turn around.' },
        clown: { name: 'Joker', plural: 'Jokers', factory: 'clownRpgFactory', icon: 'Clown', value: 2, cost: { gold: 200 }, text: 'Moves like a queen but cannot capture. It can swap places with any friendly piece except the hero.' },
        ricar: { name: 'Crusader', plural: 'Crusaders', factory: 'ricarFactory', icon: 'Ricar', value: 3, cost: { gold: 330 }, text: 'Leaps exactly two squares in any direction. When it falls, a Ghost rises behind it.' },
        horse: { name: 'Unicorn', plural: 'Unicorns', factory: 'horseFactory', icon: 'Horse', value: 6, cost: { gold: 720 }, text: 'Moves like a queen, up to three squares.' },
        dragon: { name: 'Dragon', plural: 'Dragons', factory: 'dragonFactory', icon: 'Dragon', value: 8, cost: { gold: 1350, sulfur: 1 }, text: 'Moves like a rook and a knight together.' },

        swordsman: { name: 'Swordsman', plural: 'Swordsmen', factory: 'swordsMen', icon: 'Swordsmen', value: 1, cost: { gold: 70 }, text: 'Steps and captures on the three squares in front of it.' },
        cyborg: { name: 'Cyborg', plural: 'Cyborgs', factory: 'cyborgFactory', icon: 'Cyborg', value: 1.2, cost: { gold: 100 }, text: 'Jumps two squares ahead and can swap with a friendly neighbour. Becomes a Juggernaut on the last row.' },
        bootvessel: { name: 'Bootvessel', plural: 'Bootvessels', factory: 'bootvesselFactory', icon: 'Bootvessel', value: 2, cost: { gold: 200 }, text: 'Slides diagonally but lands only on every second square. Can swap with a friendly neighbour.' },
        shield: { name: 'Shieldmaiden', plural: 'Shieldmaidens', factory: 'shield', icon: 'Shield', value: 2.5, cost: { gold: 260 }, text: 'Slides sideways any distance and steps one square forward or back.' },
        executor: { name: 'Executor', plural: 'Executors', factory: 'executorFactory', icon: 'Executor', value: 3, cost: { gold: 340 }, text: 'Slides in straight lines but lands only on every second square. Can swap with a friendly neighbour.' },
        juggernaut: { name: 'Juggernaut', plural: 'Juggernauts', factory: 'juggernautFactory', icon: 'Juggernaut', value: 9, cost: { gold: 1500, mercury: 1 }, text: 'Rolls up to three single steps in one move, turning as it goes.' },

        scarycat: { name: 'Scary Cat', plural: 'Scary Cats', factory: 'scarycatFactory', icon: 'ScaryCat', value: 5, cost: { gold: 600 }, text: 'A stray that moves like a queen, up to two squares. No town breeds them.' },
    };

    // terrain ids: 0 grass, 1 mire, 2 snow, 3 ash, 4 sand
    const TERRAINS = [
        { id: 'grass', name: 'Grass', cost: 100 },
        { id: 'mire', name: 'Mire', cost: 150 },
        { id: 'snow', name: 'Snow', cost: 150 },
        { id: 'ash', name: 'Ash', cost: 125 },
        { id: 'sand', name: 'Sand', cost: 130 },
    ];

    const FACTIONS = {
        crown: {
            name: 'The Crown', townKind: 'Castle', terrain: 0, rare: 'gems',
            tiers: ['pawn', 'pikeman', 'knight', 'bishop', 'rook', 'queen'],
            dwellings: ['Pawn Cottages', 'Pike Yard', 'Riding School', 'Chapel', 'Rook Tower', 'Throne Hall'],
            special: { name: 'Royal Stables', text: 'Heroes who visit gain 400 movement until the end of the week.', effect: 'stables' },
            towns: ['Ivory Gate', 'Castling Hill', 'Eight Ranks', 'Fianchetto'],
            classes: { might: 'Marshal', magic: 'Chaplain' },
            heroes: ['Aldous', 'Petra', 'Ruy', 'Caissa', 'Gideon', 'Maud'],
        },
        hive: {
            name: 'The Hive', townKind: 'Mound', terrain: 1, rare: 'crystal',
            tiers: ['ant', 'queenbug', 'brainbug', 'spider', 'goliath', 'ladybug'],
            dwellings: ['Ant Tunnels', 'Egg Chamber', 'Thinking Pit', 'Web Hollow', 'Goliath Burrow', 'Spotted Nest'],
            special: { name: 'Brood Pit', text: 'Adds 4 Ants to the weekly growth.', effect: 'brood' },
            towns: ['Skitterdeep', 'Molt', 'Chitin Hollow', 'Underleaf'],
            classes: { might: 'Broodguard', magic: 'Sporeseer' },
            heroes: ['Zzik', 'Tamsin Threelegs', 'Orb', 'Kessith', 'Humm', 'Old Mandible'],
        },
        wilds: {
            name: 'The Wilds', townKind: 'Grove', terrain: 2, rare: 'sulfur',
            tiers: ['ghost', 'pig', 'clown', 'ricar', 'horse', 'dragon'],
            dwellings: ['Haunted Well', 'Pig Sty', 'Circus Tent', 'Crusader Tomb', 'Unicorn Glade', 'Dragon Roost'],
            special: { name: 'Moon Pool', text: 'Heroes who start the day here have their mana filled to double the maximum.', effect: 'moonpool' },
            towns: ['Frosthollow', 'Lantern Wood', 'Pale Antler', 'Winterden'],
            classes: { might: 'Beastcaller', magic: 'Hedge Witch' },
            heroes: ['Bram', 'Isolde', 'Ferrow', 'Nettle', 'Oswin', 'Little Mab'],
        },
        foundry: {
            name: 'The Foundry', townKind: 'Works', terrain: 3, rare: 'mercury',
            tiers: ['swordsman', 'cyborg', 'bootvessel', 'shield', 'executor', 'juggernaut'],
            dwellings: ['Drill Yard', 'Brain Vats', 'Boot Works', 'Shield Hall', 'Executor Dock', 'Juggernaut Line'],
            special: { name: 'Assembly Line', text: 'Adds 1 Executor to the weekly growth.', effect: 'assembly' },
            towns: ['Cogsworth', 'Slagheap', 'Boilerton', 'Ninth Furnace'],
            classes: { might: 'Foreman', magic: 'Voltaist' },
            heroes: ['Rivet', 'Ada Coil', 'Brunt', 'Sprocket', 'Vex', 'Dr. Ohm'],
        },
    };
    const GROWTH = [6, 4, 3, 2, 2, 1];

    // Buildings shared by every town. dwell1..dwell6 and special are named by faction.
    const BUILDINGS = {
        hall1: { name: 'Village Hall', text: 'Earns 500 gold a day.', cost: {}, req: [] },
        hall2: { name: 'Town Hall', text: 'Earns 1000 gold a day.', cost: { gold: 2500 }, req: ['hall1', 'tavern'], replaces: 'hall1' },
        hall3: { name: 'City Hall', text: 'Earns 2000 gold a day.', cost: { gold: 5000 }, req: ['hall2', 'market', 'mage1'], replaces: 'hall2' },
        hall4: { name: 'Capitol', text: 'Earns 4000 gold a day. You can only have one.', cost: { gold: 10000 }, req: ['hall3', 'castle'], replaces: 'hall3' },
        tavern: { name: 'Tavern', text: 'Hire new heroes here.', cost: { gold: 500, wood: 5 }, req: [] },
        market: { name: 'Marketplace', text: 'Trade one resource for another. More markets give better rates.', cost: { gold: 500, wood: 5 }, req: [] },
        silo: { name: 'Resource Silo', text: 'Produces 1 wood, 1 ore and 1 of the town\'s rare resource each day.', cost: { gold: 4000, ore: 5 }, req: ['market'] },
        fort: { name: 'Fort', text: 'Walls on the board when the town is attacked. Needed for the best dwellings.', cost: { gold: 3000, wood: 10, ore: 10 }, req: [] },
        citadel: { name: 'Citadel', text: 'Longer walls and 50% more creature growth.', cost: { gold: 2500, ore: 5 }, req: ['fort'], replaces: 'fort' },
        castle: { name: 'Castle', text: 'Full walls and double creature growth.', cost: { gold: 5000, wood: 10, ore: 10 }, req: ['citadel'], replaces: 'citadel' },
        mage1: { name: 'Mage Guild 1', text: 'Visiting heroes learn level 1 spells and rest to refill mana.', cost: { gold: 2000, wood: 5, ore: 5 }, req: [] },
        mage2: { name: 'Mage Guild 2', text: 'Adds level 2 spells.', cost: { gold: 1000, wood: 5, ore: 5, mercury: 3, sulfur: 3, crystal: 3, gems: 3 }, req: ['mage1'], replaces: 'mage1' },
        mage3: { name: 'Mage Guild 3', text: 'Adds level 3 spells.', cost: { gold: 1000, wood: 5, ore: 5, mercury: 5, sulfur: 5, crystal: 5, gems: 5 }, req: ['mage2'], replaces: 'mage2' },
        special: { cost: { gold: 1500, wood: 5 }, req: ['dwell2'] },
        dwell1: { cost: { gold: 300 }, req: [] },
        dwell2: { cost: { gold: 1000, wood: 5 }, req: ['dwell1'] },
        dwell3: { cost: { gold: 1500, ore: 5 }, req: ['dwell1'] },
        dwell4: { cost: { gold: 2000, wood: 5, ore: 5 }, req: ['dwell2'] },
        dwell5: { cost: { gold: 3000, wood: 5, ore: 10, rare: 3 }, req: ['dwell3', 'fort'] },
        dwell6: { cost: { gold: 7000, wood: 10, ore: 10, rare: 8 }, req: ['dwell4', 'dwell5', 'mage1'] },
    };

    const SKILLS = {
        logistics: { name: 'Logistics', text: ['+10% movement', '+20% movement', '+30% movement'] },
        pathfinding: { name: 'Pathfinding', text: ['Rough ground costs a little less', 'Rough ground costs much less', 'Rough ground costs nothing extra'] },
        scouting: { name: 'Scouting', text: ['+1 sight', '+2 sight', '+4 sight'] },
        estates: { name: 'Estates', text: ['+125 gold a day', '+250 gold a day', '+500 gold a day'] },
        learning: { name: 'Learning', text: ['+10% experience', '+20% experience', '+30% experience'] },
        wisdom: { name: 'Wisdom', text: ['Can learn level 3 spells', 'Level 3 spells, all spells cost 1 less mana', 'Level 3 spells, all spells cost 2 less mana'] },
        intelligence: { name: 'Intelligence', text: ['+25% mana', '+50% mana', '+100% mana'] },
        medic: { name: 'First Aid', text: ['Save 1 more fallen piece after a battle', 'Save 2 more fallen pieces', 'Save 3 more fallen pieces'] },
        tactics: { name: 'Tactics', text: ['Deploy on three rows', 'Three rows and 1 opening move', 'Three rows and 2 opening moves'] },
        diplomacy: { name: 'Diplomacy', text: ['Some neutral creatures join you', 'More neutral creatures join you', 'Many neutral creatures join you'] },
    };
    const SKILL_RANKS = ['Basic', 'Advanced', 'Expert'];

    const SPELLS = {
        bolt: { name: 'Force Bolt', level: 1, mana: 7, where: 'battle', target: 'enemy', text: p => `Destroys one enemy piece worth up to ${fmt(boltLimit(p))}. Heroes are immune.` },
        ward: { name: 'Stone Ward', level: 1, mana: 5, where: 'battle', target: 'ally', text: p => `One of your pieces, even your hero, cannot be captured for ${turns(wardTurns(p))}.` },
        frost: { name: 'Frostbind', level: 1, mana: 6, where: 'battle', target: 'enemy', text: p => `One enemy piece cannot move for ${turns(frostTurns(p))}. Heroes are immune.` },
        sight: { name: 'Eagle Sight', level: 1, mana: 4, where: 'map', text: () => 'Reveals the land around your hero, 12 tiles out.' },
        blink: { name: 'Blink', level: 2, mana: 8, where: 'battle', target: 'ally-then-empty', text: () => 'Moves one of your pieces, but not your hero, to any empty square on your half of the board.' },
        march: { name: 'Double March', level: 2, mana: 12, where: 'battle', target: 'none', text: () => 'After your next move you move once more. The extra move cannot capture.' },
        fleet: { name: 'Fleet Road', level: 2, mana: 8, where: 'map', text: () => 'Gives your hero 500 movement. Once a day.' },
        rally: { name: 'Second Wind', level: 3, mana: 14, where: 'battle', target: 'none', text: p => `Your best fallen piece worth up to ${fmt(1 + p)} returns to an empty square on your home rows.` },
        meteor: { name: 'Meteor', level: 3, mana: 16, where: 'battle', target: 'square', text: p => `Destroys every piece worth up to ${fmt(meteorLimit(p))} in a 3 by 3 area, yours included. Heroes are immune.` },
        portal: { name: 'Town Portal', level: 3, mana: 14, where: 'map', text: () => 'Takes your hero to your nearest free town.' },
    };
    function boltLimit(p) { return 1 + 0.5 * p; }
    function meteorLimit(p) { return 1 + 0.4 * p; }
    function wardTurns(p) { return 1 + Math.floor(p / 4); }
    function frostTurns(p) { return 1 + Math.floor(p / 3); }
    function fmt(n) { return String(Math.round(n * 10) / 10); }
    function turns(n) { return n === 1 ? '1 enemy turn' : `${n} turns`; }

    // slot: weapon, shield, helm, armor, boots, neck, ring, misc
    const ARTIFACTS = {
        splinter: { name: 'Splinter Sword', slot: 'weapon', tier: 1, att: 2 },
        gambit: { name: 'Gambit Blade', slot: 'weapon', tier: 2, att: 4 },
        checkmaker: { name: 'The Checkmaker', slot: 'weapon', tier: 3, att: 6, def: 1 },
        potlid: { name: 'Pot Lid', slot: 'shield', tier: 1, def: 2 },
        bulwark: { name: 'Rook Bulwark', slot: 'shield', tier: 2, def: 4 },
        jester: { name: 'Jester\'s Cap', slot: 'helm', tier: 1, know: 1, pow: 1 },
        mitre: { name: 'Crooked Mitre', slot: 'helm', tier: 2, know: 3 },
        crown8: { name: 'Crown of the Eighth Rank', slot: 'helm', tier: 3, att: 2, def: 2, pow: 2, know: 2 },
        quilt: { name: 'Quilted Vest', slot: 'armor', tier: 1, def: 1, att: 1 },
        ivory: { name: 'Ivory Plate', slot: 'armor', tier: 2, def: 3, att: 1 },
        ebony: { name: 'Ebony Plate', slot: 'armor', tier: 3, def: 5, pow: 1 },
        slippers: { name: 'Quick Slippers', slot: 'boots', tier: 1, move: 200 },
        striders: { name: 'L-shaped Boots', slot: 'boots', tier: 2, move: 400 },
        spyglass: { name: 'Bent Spyglass', slot: 'misc', tier: 1, sight: 2 },
        purse: { name: 'Bottomless Purse', slot: 'misc', tier: 2, gold: 500 },
        hourglass: { name: 'Chess Clock', slot: 'misc', tier: 3, opening: 1, move: 200 },
        bandage: { name: 'Endless Bandage', slot: 'misc', tier: 2, saved: 1 },
        beads: { name: 'Mana Beads', slot: 'neck', tier: 1, know: 2 },
        pendant: { name: 'Diagonal Pendant', slot: 'neck', tier: 2, pow: 3 },
        ringp: { name: 'Ring of Sparks', slot: 'ring', tier: 1, pow: 1 },
        ringk: { name: 'Ring of Notes', slot: 'ring', tier: 1, know: 1 },
        ringa: { name: 'Ring of the Open File', slot: 'ring', tier: 2, att: 2, def: 2 },
    };
    const SLOTS = { helm: 1, neck: 1, weapon: 1, shield: 1, armor: 1, ring: 2, boots: 1, misc: 3 };
    const STAT_NAMES = { att: 'Attack', def: 'Defense', pow: 'Power', know: 'Knowledge' };

    function artifactText(id) {
        const a = ARTIFACTS[id];
        const out = [];
        for (const k of ['att', 'def', 'pow', 'know']) if (a[k]) out.push(`+${a[k]} ${STAT_NAMES[k]}`);
        if (a.move) out.push(`+${a.move} movement`);
        if (a.sight) out.push(`+${a.sight} sight`);
        if (a.gold) out.push(`+${a.gold} gold a day`);
        if (a.opening) out.push(`+${a.opening} opening move`);
        if (a.saved) out.push(`saves ${a.saved} more fallen piece`);
        return out.join(', ');
    }

    const PLAYER_COLORS = [
        { id: 'red', name: 'Red', hex: '#e23b4e' },
        { id: 'blue', name: 'Blue', hex: '#3f7fe0' },
        { id: 'green', name: 'Green', hex: '#3fae58' },
        { id: 'orange', name: 'Orange', hex: '#ee8f2d' },
    ];

    const DIFFICULTY = {
        easy: { name: 'Easy', human: { gold: 15000, wood: 20, ore: 20, rare: 8 }, ai: { gold: 7500, wood: 10, ore: 10, rare: 3 }, aiIncome: 0.8, guards: 0.8, chess: 202 },
        normal: { name: 'Normal', human: { gold: 10000, wood: 15, ore: 15, rare: 5 }, ai: { gold: 10000, wood: 15, ore: 15, rare: 5 }, aiIncome: 1, guards: 1, chess: 203 },
        hard: { name: 'Hard', human: { gold: 7500, wood: 10, ore: 10, rare: 3 }, ai: { gold: 12500, wood: 20, ore: 20, rare: 8 }, aiIncome: 1.3, guards: 1.2, chess: 201 },
    };

    const api = {
        RESOURCES, RARE, CREATURES, TERRAINS, FACTIONS, GROWTH, BUILDINGS, SKILLS, SKILL_RANKS, SPELLS,
        ARTIFACTS, SLOTS, STAT_NAMES, PLAYER_COLORS, DIFFICULTY, artifactText,
        boltLimit, meteorLimit, wardTurns, frostTurns,
    };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.HeroesData = api;
})(typeof self !== 'undefined' ? self : this);
