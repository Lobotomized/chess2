// Chess Lords: all the static content (creatures, towns, heroes, skills,
// spells, artifacts). Plain data only; the rules that use it live in core.js
// and battle.js.
(function (root) {
    'use strict';

    const RESOURCES = ['wood', 'ore', 'mercury', 'sulfur', 'crystal', 'gems', 'gold'];
    const RARE = ['mercury', 'sulfur', 'crystal', 'gems'];
    // Price in gold: how much one unit of a resource is worth on the market.
    const WORTH = { gold: 1, wood: 250, ore: 250, mercury: 500, sulfur: 500, crystal: 500, gems: 500 };

    // One creature = one chess piece on the battle board. `factory` is the
    // piece factory in /pieces, `icon` the picture in /static/lg.
    // `pts` is how much Leadership one of them takes: exactly the `value` its factory
    // gives it in the normal game, except the Fencer, Gargoyle and Sleeping
    // Dragon, which start weak there and grow during the battle. `value` is what the computer and quick battles
    // reckon with, `grow` how many arrive each week. Only pieces marked `front` may start a battle in front of the back row,
    // the same ones the normal game lines up there. `needs` names the hero piece without which it cannot move.
    // `only` names the one kind of hero that can lead it at all.
    const CREATURES = {
        pawn: { name: 'Pawn', plural: 'Pawns', factory: 'rpgPawnFactory', icon: 'Pawn', value: 1, pts: 1, grow: 6, front: true, cost: { gold: 60 }, text: 'Steps forward, two squares on its first move, and captures diagonally. Becomes a Queen for the rest of the battle on the last row.' },
        knight: { name: 'Knight', plural: 'Knights', factory: 'knightFactory', icon: 'Knight', value: 2.5, pts: 2.5, grow: 3, cost: { gold: 250 }, text: 'Moves in an L and jumps over anything, walls included.' },
        bishop: { name: 'Bishop', plural: 'Bishops', factory: 'bishopFactory', icon: 'Bishop', value: 3, pts: 3, grow: 3, cost: { gold: 320 }, text: 'Slides any distance diagonally.' },
        rook: { name: 'Rook', plural: 'Rooks', factory: 'rookFactory', icon: 'Rook', value: 5, pts: 5, grow: 2, cost: { gold: 600 }, text: 'Slides any distance in straight lines.' },
        queen: { name: 'Queen', plural: 'Queens', factory: 'queenFactory', icon: 'Queen', value: 9, pts: 9, grow: 1, cost: { gold: 1500, gems: 1 }, text: 'Slides any distance in every direction.' },

        ghost: { name: 'Ghost', plural: 'Ghosts', factory: 'ghostFactory', icon: 'Ghost', value: 0.6, pts: 0.6, grow: 6, front: true, cost: { gold: 45 }, text: 'Floats and captures one or two squares ahead, straight through anything in the way.' },
        pig: { name: 'Pig', plural: 'Pigs', factory: 'pigFactory', icon: 'Pig', value: 1.7, pts: 1.66, grow: 4, cost: { gold: 140 }, text: 'Charges straight ahead as far as it likes. It cannot turn around.' },
        clown: { name: 'Joker', plural: 'Jokers', factory: 'clownRpgFactory', icon: 'Clown', value: 2, pts: 2, grow: 4, cost: { gold: 200 }, text: 'Moves like a queen but cannot capture. It can swap places with any friendly piece, the Hats included, but not with a king.' },
        ricar: { name: 'Crusader', plural: 'Crusaders', factory: 'ricarFactory', icon: 'Ricar', value: 3, pts: 2.5, grow: 3, cost: { gold: 330 }, text: 'Leaps exactly two squares in any direction. When it falls, a Ghost rises behind it.' },
        horse: { name: 'Unicorn', plural: 'Unicorns', factory: 'horseFactory', icon: 'Horse', value: 6, pts: 6, grow: 2, cost: { gold: 750, sulfur: 1 }, text: 'Moves like a queen, up to three squares.' },

        ant: { name: 'Ant', plural: 'Ants', factory: 'antFactory', icon: 'Ant', value: 0.6, pts: 0.6, grow: 12, front: true, cost: { gold: 40 }, text: 'Marches and captures up to two squares straight ahead. Becomes a Queen Bug on the last row.' },
        queenbug: { name: 'Queen Bug', plural: 'Queen Bugs', factory: 'queenbugFactory', icon: 'QueenBug', value: 2.5, pts: 2.5, grow: 3, front: true, cost: { gold: 250 }, text: 'Never moves. Instead she lays an Ant on a free square next to her. Those Ants last until the battle ends.' },
        spider: { name: 'Spider', plural: 'Spiders', factory: 'spiderFactory', icon: 'Spider', value: 5, pts: 5, grow: 2, only: 'shrooms', cost: { gold: 600 }, text: 'Moves like a king and a knight together. If one of your Shrooms falls it only steps like a king.' },
        goliath: { name: 'Goliath Bug', plural: 'Goliath Bugs', factory: 'goliathbugFactory', icon: 'GoliathBug', value: 7.5, pts: 7.5, grow: 1, only: 'shrooms', cost: { gold: 1100, mercury: 1 }, text: 'Moves like a rook and a king together. If one of your Shrooms falls it only steps like a king.' },
        ladybug: { name: 'Ladybug', plural: 'Ladybugs', factory: 'ladybugFactory', icon: 'LadyBug', value: 7.5, pts: 7.5, grow: 1, only: 'shrooms', cost: { gold: 1100, crystal: 1 }, text: 'Crawls one straight step, then fans out diagonally from there if the way is clear. If one of your Shrooms falls it only steps like a king.' },

        swordsman: { name: 'Swordsman', plural: 'Swordsmen', factory: 'swordsMen', icon: 'Swordsmen', value: 1, pts: 1, grow: 6, front: true, cost: { gold: 80 }, text: 'Steps and captures on the three squares in front of it.' },
        pikeman: { name: 'Pikeman', plural: 'Pikemen', factory: 'pikeman', icon: 'Pikeman', value: 1, pts: 1, grow: 6, front: true, cost: { gold: 80 }, text: 'Walks forward or sideways without capturing. Strikes the three squares two rows ahead.' },
        shield: { name: 'Shieldmaiden', plural: 'Shieldmaidens', factory: 'shield', icon: 'Shield', value: 2.5, pts: 2.5, grow: 3, cost: { gold: 260 }, text: 'Slides sideways any distance and steps one square forward or back.' },
        fencer: { name: 'Fencer', plural: 'Fencers', factory: 'fencer', icon: 'Fencer', value: 2, pts: 4, grow: 3, needs: 'NorthernKing', cost: { gold: 300 }, text: 'Frozen until its Northern King advances. For every row the king has gained, it leaps one square further along the diagonals.' },
        gargoyle: { name: 'Gargoyle', plural: 'Gargoyles', factory: 'gargoyleFactory', icon: 'Gargoyle', value: 3, pts: 4, grow: 2, needs: 'PlagueDoctor', cost: { gold: 420 }, text: 'Stone until its Plague Doctor advances. For every row the doctor has gained, it leaps one square further in straight lines.' },
        sleeper: { name: 'Sleeping Dragon', plural: 'Sleeping Dragons', factory: 'sleepingDragon', icon: 'SleepingDragon', value: 4.5, pts: 5, grow: 2, needs: 'promoter', cost: { gold: 1500 }, text: 'Asleep until your kings reach the middle of the board, both of them if there are two. Then it moves like a rook and a knight together.' },

        cyborg: { name: 'Cyborg', plural: 'Cyborgs', factory: 'cyborgFactory', icon: 'Cyborg', value: 1.2, pts: 1.2, grow: 6, front: true, cost: { gold: 90 }, text: 'Jumps two squares ahead and can swap with a friendly neighbour. Becomes a Juggernaut on the last row.' },
        bootvessel: { name: 'Bootvessel', plural: 'Bootvessels', factory: 'bootvesselFactory', icon: 'Bootvessel', value: 2, pts: 2, grow: 4, cost: { gold: 200 }, text: 'Slides diagonally but lands only on every second square. Can swap with a friendly neighbour.' },
        executor: { name: 'Executor', plural: 'Executors', factory: 'executorFactory', icon: 'Executor', value: 3, pts: 2.5, grow: 4, cost: { gold: 340 }, text: 'Slides in straight lines but lands only on every second square. Can swap with a friendly neighbour.' },
        juggernaut: { name: 'Juggernaut', plural: 'Juggernauts', factory: 'juggernautFactory', icon: 'Juggernaut', value: 9, pts: 10, grow: 1, cost: { gold: 2000, gems: 2 }, text: 'Rolls up to three single steps in one move, turning as it goes.' },

        // no town breeds these; they roam the wilderness
        scarycat: { name: 'Scary Cat', plural: 'Scary Cats', factory: 'scarycatFactory', icon: 'ScaryCat', value: 5, pts: 6, grow: 2, cost: { gold: 600 }, text: 'A stray that moves like a queen, up to two squares.' },
        // nor do these, who live only in a Dragon Utopia (`lair`): chance never puts them anywhere else
        dragon: { name: 'Awakened Dragon', plural: 'Awakened Dragons', factory: 'dragonFactory', icon: 'Dragon', value: 8, pts: 8, grow: 1, lair: true, cost: { gold: 2000 }, text: 'Wide awake from the start. Moves like a rook and a knight together.' },
    };
    // The creatures that chance may pick for guards, homes and the week
    const ROAMING = Object.keys(CREATURES).filter(c => !CREATURES[c].lair);

    // How strong a creature is, from 1 to 5, whatever its race calls it.
    const LEVEL_TO = [1.2, 2.5, 3, 6];
    const levelOf = cid => 1 + LEVEL_TO.filter(v => CREATURES[cid].value > v).length;

    // The pieces a hero is on the board. `slots` are the back-row columns they
    // start on, `props` the five properties of a level 1 hero, and `worth` what
    // they add to an army when a battle is settled without a board.
    const LEADERS = {
        king: { name: 'King', factories: ['simpleKingFactory'], icons: ['King'], slots: [4], worth: 1, props: { pow: 2, know: 2, lead: 24, log: 2, init: 2 }, text: 'One King. Capture him and the battle is over.' },
        hats: { name: 'Two Hats', factories: ['hatFactory', 'hatFactory'], icons: ['Hat', 'Hat'], slots: [3, 4], worth: 8, props: { pow: 1, know: 1, lead: 20, log: 1, init: 1 }, text: 'Two Hats that move like rooks and also step diagonally. Losing either one loses the battle.' },
        shrooms: { name: 'Two Shrooms', factories: ['shroomFactory', 'shroomFactory'], icons: ['Shroom', 'Shroom'], slots: [0, 7], worth: 0, props: { pow: 2, know: 2, lead: 36, log: 4, init: 2 }, text: 'Two Shrooms that cannot move. If one falls, your big bugs become weaker. If both fall, the battle is lost.' },
        doctor: { name: 'Plague Doctor', factories: ['plagueDoctor'], icons: ['PlagueDoctor'], slots: [4], worth: 1, props: { pow: 2, know: 2, lead: 28, log: 2, init: 1 }, text: 'Moves like a king and brings Gargoyles to life by advancing. He wins at once if he reaches the last row.' },
        northking: { name: 'Northern King', factories: ['northernKing'], icons: ['NorthernKing'], slots: [4], worth: 1, props: { pow: 2, know: 2, lead: 28, log: 2, init: 1 }, text: 'Moves like a king and brings Fencers to life by advancing. He wins at once if he reaches the last row.' },
        twokings: { name: 'Doctor and King', factories: ['plagueDoctor', 'northernKing'], icons: ['PlagueDoctor', 'NorthernKing'], slots: [3, 4], worth: 3, props: { pow: 1, know: 1, lead: 20, log: 1, init: 1 }, text: 'A Plague Doctor and a Northern King. Both must be captured to beat them, and either one wins at once on the last row.' },
        crystal: { name: 'Crystal', factories: ['crystalFactory'], icons: ['Crystal'], slots: [4], worth: 1, props: { pow: 2, know: 2, lead: 24, log: 2, init: 2 }, text: 'Moves like a king and can swap with a friendly neighbour.' },
        empowered: { name: 'Empowered Crystal', factories: ['empoweredCrystalFactory'], icons: ['CrystalEmpowered'], slots: [4], worth: 3, props: { pow: 2, know: 1, lead: 24, log: 1, init: 1 }, text: 'Slides like a queen but lands only on every second square, and can swap with a friendly neighbour.' },
        twocrystals: { name: 'Two Crystals', factories: ['crystalFactory', 'empoweredCrystalFactory'], icons: ['Crystal', 'CrystalEmpowered'], slots: [1, 6], worth: 5, props: { pow: 1, know: 1, lead: 16, log: 1, init: 1 }, text: 'A Crystal and an Empowered Crystal. Both must be captured to beat them.' },
    };

    // terrain ids: 0 grass, 1 mire, 2 snow, 3 ash, 4 sand, 5 heath
    const TERRAINS = [
        { id: 'grass', name: 'Grass', cost: 100 },
        { id: 'mire', name: 'Mire', cost: 150 },
        { id: 'snow', name: 'Snow', cost: 150 },
        { id: 'ash', name: 'Ash', cost: 125 },
        { id: 'sand', name: 'Sand', cost: 130 },
        { id: 'heath', name: 'Heath', cost: 125 },
    ];

    // The five races of the normal game. `captain` is the hero piece that leads a
    // town's garrison. A hero's `fav` property starts one step higher.
    // Heroes with the same hero piece start with the same number of steps in all, see
    // STAT_STEP: Shrooms 20, King, Northern King, Doctor and Crystal 15, Empowered
    // Crystal 12, Hats and Doctor and King 10, Two Crystals 9. `props` must keep to it.
    const FACTIONS = {
        classic: {
            name: 'Classic', townKind: 'Castle', terrain: 0, rare: 'gems', captain: 'king',
            tiers: ['pawn', 'knight', 'bishop', 'rook', 'queen'],
            // homes are built along these paths, which may branch off one another; without
            // `paths` they are built one after the other, in order of `tiers`
            paths: [['pawn', 'bishop', 'queen'], ['knight', 'rook']],
            dwellings: ['Pawn Cottages', 'Riding School', 'Chapel', 'Rook Tower', 'Throne Hall'],
            special: { name: 'Royal Stables', text: 'Heroes who visit gain 400 movement until the end of the week.', effect: 'stables' },
            towns: ['Ivory Gate', 'Castling Hill', 'Eight Ranks', 'Fianchetto'],
            heroes: [
                { name: 'Aldous', leader: 'king', fav: 'lead', skill: 'diplomacy', army: { pawn: 11 },
                    ability: { gold: 750, text: 'Earns 750 gold a day' } },
                { name: 'Petra', leader: 'king', fav: 'know', props: { pow: 5, lead: 20, log: 1, init: 1 }, skill: 'wisdom', army: { pawn: 5, bishop: 2 },
                    ability: { spell: 'sword', more: () => 1, text: 'Can cast Magic Sword from the start, and it destroys pieces worth 1 point more' } },
                { name: 'Ruy', leader: 'king', fav: 'log', props: { pow: 1, know: 1, log: 6, init: 1 }, skill: 'marching', army: { pawn: 3, knight: 3 },
                    ability: { speed: 15, text: '+15% movement on the map' } },
                { name: 'Caissa', leader: 'king', fav: 'pow', skill: 'intelligence', army: { pawn: 3, bishop: 5 },
                    ability: { cheaper: 'bishop', text: 'Bishops take 25% less Leadership, 2.25 instead of 3' } },
                { name: 'Gideon', leader: 'king', fav: 'lead', props: { pow: 1, know: 1, log: 3, init: 3 }, skill: 'medic', army: { pawn: 7, rook: 2 },
                    ability: { cheaper: 'rook', text: 'Rooks take 25% less Leadership, 3.75 instead of 5' } },
                { name: 'Maud', leader: 'king', fav: 'log', skill: 'scouting', army: { pawn: 5, knight: 5 },
                    ability: { cheaper: 'knight', text: 'Knights take 25% less Leadership, 1.875 instead of 2.5' } },
            ],
        },
        medieval: {
            name: 'Medieval', townKind: 'Grove', terrain: 2, rare: 'sulfur', captain: 'hats',
            tiers: ['ghost', 'pig', 'clown', 'ricar', 'horse'],
            paths: [['ghost', 'pig', 'horse'], ['ghost', 'clown', 'ricar']],
            bestNeeds: ['mage1'],
            dwellings: ['Haunted Well', 'Pig Sty', 'Circus Tent', 'Crusader Tomb', 'Unicorn Glade'],
            special: { name: 'Moon Pool', text: 'Heroes who start the day here have their mana filled to double the maximum.', effect: 'moonpool', req: ['mage1'] },
            towns: ['Frosthollow', 'Lantern Wood', 'Pale Antler', 'Winterden'],
            heroes: [
                { name: 'Bram', leader: 'hats', fav: 'lead', props: { pow: 0, lead: 36, log: 0, init: 0 }, skill: 'estates', army: { ghost: 18 },
                    ability: { cheaper: 'ghost', text: 'Ghosts take 25% less Leadership, 0.45 instead of 0.6' } },
                { name: 'Isolde', leader: 'hats', fav: 'pow', skill: 'mysticism', army: { ghost: 7, horse: 1 },
                    ability: { cheaper: 'horse', text: 'Unicorns take 25% less Leadership, 4.5 instead of 6' } },
                { name: 'Ferrow', leader: 'hats', fav: 'log', props: { pow: 0, log: 4, init: 0 }, skill: 'pathfinding', army: { ghost: 5, ricar: 3 },
                    ability: { cheaper: 'ricar', text: 'Crusaders take 25% less Leadership, 1.875 instead of 2.5' } },
                { name: 'Nettle', leader: 'hats', fav: 'know', props: { pow: 2, know: 3, log: 0, init: 0 }, skill: 'intelligence', army: { ghost: 5, clown: 4 },
                    ability: { spell: 'polymorph', more: () => 1, text: 'Can cast Polymorph from the start, and it lasts 1 turn longer' } },
                { name: 'Oswin', leader: 'hats', fav: 'lead', skill: 'medic', army: { ghost: 10, clown: 2 },
                    ability: { spell: 'storm', more: p => p / 10, text: 'Can cast Magic Storm from the start, and Power strengthens it twice as fast' } },
                { name: 'Corvin', leader: 'hats', fav: 'log', skill: 'tradesman', army: { ghost: 2, horse: 2 },
                    ability: { discount: () => 3, text: 'Every spell costs 3 mana less' } },
            ],
        },
        bugs: {
            name: 'Bugs', townKind: 'Mound', terrain: 1, rare: 'crystal', captain: 'shrooms',
            tiers: ['ant', 'queenbug', 'spider', 'goliath', 'ladybug'],
            dwellings: ['Ant Tunnels', 'Egg Chamber', 'Web Hollow', 'Goliath Burrow', 'Spotted Nest'],
            paths: [['ant', 'queenbug', 'spider', 'goliath'], ['spider', 'ladybug']],
            bestNeeds: [], // the best home needs nothing but the one before it
            // homes that do not follow the usual price list
            costs: { spider: { gold: 3000, wood: 5, ore: 5 }, goliath: { gold: 6000, mercury: 10 }, ladybug: { gold: 6000, crystal: 10 } },
            special: { name: 'Brood Pit', text: 'Adds 6 Ants to the weekly growth.', grow: { ant: 6 }, cost: { gold: 1500, wood: 5, ore: 5 } },
            towns: ['Skitterdeep', 'Molt', 'Chitin Hollow', 'Underleaf'],
            heroes: [
                { name: 'Zzik', leader: 'shrooms', fav: 'lead', skill: 'learning', army: { ant: 18 },
                    ability: { cheaper: 'ant', text: 'Ants take 25% less Leadership, 0.45 instead of 0.6' } },
                { name: 'Tamsin Threelegs', leader: 'shrooms', fav: 'log', skill: 'pathfinding', army: { ant: 1, spider: 2 },
                    ability: { cheaper: 'spider', text: 'Spiders take 25% less Leadership, 3.75 instead of 5' } },
                { name: 'Orb', leader: 'shrooms', fav: 'pow', skill: 'resistance', army: { ant: 10, spider: 1 },
                    ability: { silences: 1, text: 'Enemy heroes cannot cast level 1 spells in battle' } },
                { name: 'Kessith', leader: 'shrooms', fav: 'know', props: { pow: 5, know: 5, lead: 32, log: 1, init: 1 }, skill: 'mysticism', army: { ant: 5, queenbug: 3 },
                    ability: { spell: 'ants', more: p => Math.floor(p * 5 / 12) - Math.floor(p / 3), text: 'Can cast Myrmecology from the start, and Power counts 25% more for it' } },
                { name: 'Humm', leader: 'shrooms', fav: 'lead', props: { lead: 48, log: 2 }, skill: 'tradesman', army: { ant: 10, queenbug: 2 },
                    ability: { gold: 750, text: 'Earns 750 gold a day' } },
                { name: 'Pip', leader: 'shrooms', fav: 'log', props: { pow: 1, know: 1, lead: 32, log: 9, init: 1 }, skill: 'scouting', army: { ant: 5, ladybug: 1 },
                    ability: { spell: 'brood', more: p => Math.floor(p / 3) - Math.floor(p / 4), text: 'Can cast Myrmecology 2 from the start, with 1 more Queen Bug for every 3 Power instead of 4' } },
            ],
        },
        promoters: {
            name: 'Promoters', townKind: 'Keep', terrain: 5, rare: 'sulfur', captain: 'twokings',
            tiers: ['swordsman', 'pikeman', 'shield', 'fencer', 'gargoyle', 'sleeper'],
            dwellings: ['Drill Yard', 'Pike Yard', 'Shield Hall', 'Fencing School', 'Gargoyle Perch', 'Dragon Cave'],
            // what these homes need, creatures standing for their homes
            homeNeeds: { swordsman: [], pikeman: [], shield: ['swordsman', 'pikeman'], fencer: ['swordsman', 'fort'], gargoyle: ['pikeman', 'mage1'] },
            costs: {
                swordsman: { gold: 1000, ore: 5 }, pikeman: { gold: 1000, wood: 5 }, shield: { gold: 1500, wood: 5, ore: 5 },
                fencer: { gold: 3000, crystal: 5 }, gargoyle: { gold: 3000, mercury: 5 },
                sleeper: { gold: 7000, wood: 10, ore: 10 },
            },
            special: {
                name: 'Relic Shop', text: 'Sells artifacts to visiting heroes, 3 different ones each week.', effect: 'shop', req: [],
                cost: { gold: 5000, wood: 2, ore: 2, mercury: 2, sulfur: 2, crystal: 2, gems: 2 },
            },
            towns: ['Northwatch', 'Stormhold', 'Blackvial', 'Sleeping Peak'],
            heroes: [
                { name: 'Hakon', leader: 'northking', fav: 'lead', skill: 'learning', army: { swordsman: 7, fencer: 1 },
                    ability: { grows: 'know', text: '+1 Knowledge at every new level, on top of the usual gain' } },
                { name: 'Dr. Marrow', leader: 'doctor', fav: 'pow', skill: 'wisdom', army: { pikeman: 7, gargoyle: 1 },
                    ability: { discount: level => (level === 2 ? 5 : 0), text: 'Level 2 spells cost 5 mana less' } },
                { name: 'Sigrid and Dr. Pall', leader: 'twokings', fav: 'lead', skill: 'diplomacy', army: { swordsman: 3, fencer: 1, gargoyle: 1 },
                    ability: { gold: 750, text: 'Earns 750 gold a day' } },
                { name: 'Dr. Vesper', leader: 'doctor', fav: 'know', skill: 'resistance', army: { pikeman: 3, gargoyle: 2 },
                    ability: { cheaper: 'gargoyle', text: 'Gargoyles take 25% less Leadership, 3 instead of 4' } },
                { name: 'Eirik', leader: 'northking', fav: 'log', props: { pow: 1, know: 1, lead: 40, log: 2, init: 1 }, skill: 'marching', army: { swordsman: 3, fencer: 2 },
                    ability: { cheaper: 'fencer', text: 'Fencers take 25% less Leadership, 3 instead of 4' } },
                { name: 'Yrsa and Dr. Crake', leader: 'twokings', fav: 'pow', skill: 'mysticism', army: { pikeman: 6, shield: 2 },
                    ability: { cheaper: 'shield', text: 'Shieldmaidens take 25% less Leadership, 1.875 instead of 2.5' } },
            ],
        },
        cyborgs: {
            name: 'Cyborgs', townKind: 'Works', terrain: 3, rare: 'mercury', captain: 'twocrystals',
            tiers: ['cyborg', 'bootvessel', 'executor', 'juggernaut'],
            dwellings: ['Brain Vats', 'Boot Works', 'Executor Dock', 'Juggernaut Line'],
            costs: { juggernaut: { gold: 7000, wood: 10, ore: 10, gems: 8 } },
            special: { name: 'Assembly Line', text: 'Adds 1 Juggernaut to the weekly growth.', grow: { juggernaut: 1 }, cost: { gold: 10000, gems: 5 }, req: ['dwell4'] },
            towns: ['Cogsworth', 'Slagheap', 'Boilerton', 'Ninth Furnace'],
            heroes: [
                { name: 'Rivet', leader: 'crystal', fav: 'lead', skill: 'tradesman', army: { cyborg: 9 },
                    ability: { gold: 750, text: 'Earns 750 gold a day' } },
                { name: 'Ada Coil', leader: 'empowered', fav: 'pow', skill: 'resistance', army: { cyborg: 5, executor: 2 },
                    ability: { spell: ['clairvoyance', 'astrology'], half: 1, text: 'Can cast Clairvoyance and Astrology from the start, for half the mana' } },
                { name: 'Brunt and Bolt', leader: 'twocrystals', fav: 'lead', skill: 'estates', army: { cyborg: 7, executor: 1 },
                    ability: { mercury: 2, text: 'Brings 2 mercury a day' } },
                { name: 'Vex', leader: 'empowered', fav: 'log', skill: 'scouting', army: { cyborg: 3, executor: 3 },
                    ability: { cheaper: 'executor', text: 'Executors take 25% less Leadership, 1.875 instead of 2.5' } },
                { name: 'Dr. Ohm', leader: 'crystal', fav: 'know', props: { pow: 4, log: 1, init: 1 }, skill: 'wisdom', army: { cyborg: 4, bootvessel: 3 },
                    ability: { spell: 'fireball', half: 1, text: 'Can cast Fireball from the start, for half the mana' } },
                { name: 'Flux and Gauss', leader: 'twocrystals', fav: 'pow', props: { lead: 20, init: 0 }, skill: 'learning', army: { cyborg: 6, bootvessel: 2 },
                    ability: { grows: 'init', text: '+1 Initiative at every new level, on top of the usual gain' } },
            ],
        },
    };

    // Buildings shared by every town. special is named by faction; the homes of the
    // creatures (dwell1, dwell2, ...) are worked out in core.js, one per creature.
    const BUILDINGS = {
        hall1: { name: 'Elder House', text: 'Earns 500 gold a day.', cost: {}, req: [] },
        hall2: { name: 'Council House', text: 'Earns 1000 gold a day.', cost: { gold: 2500 }, req: ['hall1', 'tavern'], replaces: 'hall1' },
        hall3: { name: 'Merchant Court', text: 'Earns 2000 gold a day.', cost: { gold: 5000 }, req: ['hall2', 'market', 'mage1'], replaces: 'hall2' },
        hall4: { name: 'High Seat', text: 'Earns 4000 gold a day. You can only have one.', cost: { gold: 10000 }, req: ['hall3', 'castle'], replaces: 'hall3' },
        tavern: { name: 'Tavern', text: 'Hire new heroes here.', cost: { gold: 500, wood: 5 }, req: [] },
        market: { name: 'Marketplace', text: 'Trade one resource for another. More markets give better rates.', cost: { gold: 500, wood: 5 }, req: [] },
        silo: { name: 'Storehouse', text: 'Produces 1 wood, 1 ore and 1 of the town\'s rare resource each day.', cost: { gold: 4000, ore: 5 }, req: ['market'] },
        fort: { name: 'Palisade', text: 'Walls on the board when the town is attacked. Needed for the best dwelling in most towns.', cost: { gold: 3000, wood: 10, ore: 10 }, req: [] },
        citadel: { name: 'Ramparts', text: 'Longer walls and 50% more creature growth.', cost: { gold: 2500, ore: 5 }, req: ['fort'], replaces: 'fort' },
        castle: { name: 'Great Walls', text: 'The full wall and double creature growth.', cost: { gold: 5000, wood: 10, ore: 10 }, req: ['citadel'], replaces: 'citadel' },
        mage1: { name: 'Spell Tower 1', text: 'Visiting heroes learn level 1 spells and rest to refill mana.', cost: { gold: 2000, wood: 5, ore: 5 }, req: [] },
        mage2: { name: 'Spell Tower 2', text: 'Adds level 2 spells.', cost: { gold: 1000, wood: 5, ore: 5, mercury: 3, sulfur: 3, crystal: 3, gems: 3 }, req: ['mage1'], replaces: 'mage1' },
        mage3: { name: 'Spell Tower 3', text: 'Adds level 3 spells.', cost: { gold: 1000, wood: 5, ore: 5, mercury: 5, sulfur: 5, crystal: 5, gems: 5 }, req: ['mage2'], replaces: 'mage2' },
        special: { cost: { gold: 1500, wood: 5 }, req: ['dwell2'] },
    };
    // What a creature home costs, from the first to the best in a town.
    const DWELLINGS = [
        { gold: 300 }, { gold: 1000, wood: 5 }, { gold: 1500, ore: 5 }, { gold: 2000, wood: 5, ore: 5 },
        { gold: 3000, wood: 5, ore: 10, rare: 3 }, { gold: 7000, wood: 10, ore: 10, rare: 8 },
    ];

    const SKILLS = {
        pathfinding: { name: 'Pathfinding', text: ['Rough ground costs a little less', 'Rough ground costs much less', 'Rough ground costs nothing extra'] },
        marching: { name: 'Marching', text: ['+10% movement on the map', '+20% movement on the map', '+30% movement on the map'] },
        scouting: { name: 'Scouting', text: ['+3 sight', '+6 sight', '+9 sight'] },
        estates: { name: 'Estates', text: ['+125 gold a day', '+250 gold a day', '+500 gold a day'] },
        tradesman: { name: 'Tradesman', text: ['+2 wood and +2 ore a day', '+5 wood and +5 ore a day', '+5 wood, +5 ore and +1 of each rare resource a day'] },
        learning: { name: 'Learning', text: ['+20% experience', '+40% experience', '+60% experience, and knows every level 1 spell'] },
        wisdom: { name: 'Wisdom', text: ['Can cast level 2 spells', 'Can cast level 2 and 3 spells', 'Can cast every spell, and all spells cost 20% less mana'] },
        mysticism: { name: 'Mysticism', text: ['+10 mana a day', '+20 mana a day', '+40 mana a day'] },
        resistance: { name: 'Magic Resistance', text: ['Enemy spells cost 20% more mana in battle', 'Enemy spells cost 50% more mana in battle', 'Enemy spells cost 100% more mana in battle'] },
        intelligence: { name: 'Intelligence', text: ['+25% mana', '+50% mana', '+100% mana'] },
        diplomacy: { name: 'Diplomacy', text: ['Some neutral creatures join you, but never Bugs', 'More neutral creatures join you, but never Bugs', 'Many neutral creatures join you, but never Bugs'] },
        medic: { name: 'First Aid', text: ['Save a random fallen piece after a battle', 'Save 2 random fallen pieces', 'Save 3 random fallen pieces'] },
    };
    const SKILL_RANKS = ['Basic', 'Advanced', 'Expert'];

    const SPELLS = {
        bolt: { name: 'Magic Bolt', level: 1, mana: 10, where: 'battle', target: 'enemy', text: p => `Destroys one enemy piece worth up to ${fmt(boltLimit(p))}. Heroes are immune.` },
        haste: { name: 'Haste', level: 1, mana: 10, where: 'battle', target: 'ally', text: p => `For ${hasteTurns(p)} of your turns, this one included, one of your pieces worth ${HASTE_FROM} points or more can also move like a queen, without capturing. Not for heroes.` },
        ants: { name: 'Myrmecology', level: 1, mana: 10, where: 'battle', target: 'none', text: (p, more) => `Summons ${antCount(p) + (more || 0) === 1 ? '1 Ant on a random empty square. It' : `${antCount(p) + (more || 0)} Ants on random empty squares. They`} can move from your next turn on and will fight until the battle ends.` },
        blink: { name: 'Blink', level: 1, mana: 5, where: 'battle', target: 'piece-then-empty', text: p => `Moves one of your pieces, heroes included, up to ${squares(blinkRange(p))} in a straight or diagonal line onto an empty square, jumping over anything. It cannot move again this turn.` },
        stone: { name: 'Stone Wall', level: 1, mana: 5, where: 'battle', target: 'empty', text: p => `Walls off an empty square for ${turns(wallTurns(p))}. Nothing can enter it, but pieces that jump can pass over.` },
        clairvoyance: { name: 'Clairvoyance', level: 1, mana: 20, where: 'battle', target: 'none', text: () => 'Takes the battle back to the start of your previous turn, fallen pieces and spells included. You do not get your mana back, and you cannot cast again this turn.' },
        polymorph: { name: 'Polymorph', level: 1, mana: 10, where: 'battle', target: 'enemy', text: (p, more) => `Turns one enemy piece into a Knight for ${turns(morphTurns(p) + (more || 0))}. Heroes are immune.` },
        swap: { name: 'Swap', level: 1, mana: 10, where: 'battle', target: 'two-allies', text: () => 'Two of your pieces trade places, however far apart they are. Neither can move again this turn. Not for heroes.' },
        silence: { name: 'Silence', level: 1, mana: 10, where: 'battle', target: 'none', text: () => 'The enemy hero cannot cast a spell on their next turn.' },
        sight: { name: 'Eagle Sight', level: 1, mana: 4, where: 'map', text: () => 'Reveals the land around your hero, 12 tiles out.' },
        prospect: { name: 'Prospect', level: 1, mana: 6, where: 'map', text: p => `Finds ${prospectCount(p)} of a random rare resource: mercury, sulfur, crystal or gems. Once a day.` },
        fireball: { name: 'Fireball', level: 2, mana: 20, where: 'battle', target: 'enemy', text: p => `Destroys one enemy piece worth up to ${fmt(fireLimit(p))}. Heroes are immune.` },
        sword: { name: 'Magic Sword', level: 2, mana: 10, where: 'battle', target: 'enemy', text: (p, more) => `Destroys one enemy piece worth up to ${fmt(swordLimit(p) + (more || 0))}. Heroes are immune.` },
        storm: { name: 'Magic Storm', level: 2, mana: 20, where: 'battle', target: 'area', text: (p, more) => `Destroys every enemy piece worth up to ${fmt(boltLimit(p) + (more || 0))} in a 2 by 2 area. Heroes are immune.` },
        freeze: { name: 'Freeze', level: 2, mana: 10, where: 'battle', target: 'enemy', text: p => `One enemy piece worth up to ${fmt(freezeLimit(p))} cannot move for ${turns(FREEZE_TURNS)}. Heroes are immune.` },
        flash: { name: 'Flash', level: 2, mana: 10, where: 'battle', target: 'piece-then-empty', text: p => `Moves any piece on the board but the enemy hero up to ${squares(blinkRange(p))} in a straight or diagonal line onto an empty square, jumping over anything. Your piece cannot move again this turn, and an enemy piece cannot be captured this turn.` },
        brood: { name: 'Myrmecology 2', level: 2, mana: 15, where: 'battle', target: 'empty', text: (p, more) => { const n = broodCount(p) + (more || 0); return `Summons ${n === 1 ? 'a Queen Bug on an empty square of your choice. She can lay Ants from your next turn on and fights' : `${n} Queen Bugs, the first on an empty square of your choice and the rest on random ones. They can lay Ants from your next turn on and fight`} until the battle ends. Ants laid on the enemy half march back toward your side.`; } },
        astrology: { name: 'Astrology', level: 2, mana: 30, where: 'battle', target: 'none', text: () => 'Takes the battle two of your turns back, fallen pieces and spells included. You do not get your mana back, and you cannot cast again this turn.' },
        martyr: { name: 'Martyr', level: 2, mana: 15, where: 'battle', target: 'ally', text: () => 'Choose one of your pieces. If it is captured on the next enemy turn, the piece that captured it is destroyed too. Not for heroes, and enemy heroes are immune.' },
        leak: { name: 'Mana Leak', level: 2, mana: 10, where: 'battle', target: 'none', text: p => `The enemy hero loses ${leakMana(p)} mana.` },
        conscription: { name: 'Conscription', level: 2, mana: 12, where: 'map', text: p => `Adds ${conscripts(p)} of your race's cheapest creature to your army, as far as Leadership allows. Once a day.` },
        fleet: { name: 'Fleet Road', level: 2, mana: 8, where: 'map', text: () => 'Gives your hero 500 movement. Once a day.' },
        apocalypse: { name: 'Magicopalypse', level: 3, mana: 30, where: 'battle', target: 'area', text: p => `Destroys every enemy piece worth up to ${fmt(boltLimit(p))} in a 4 by 4 area. Heroes are immune.` },
        death: { name: 'Death', level: 3, mana: 50, where: 'battle', target: 'enemy', text: p => `Destroys one enemy piece worth up to ${fmt(deathLimit(p))}. Heroes are immune.` },
        swarm: { name: 'Myrmecology 3', level: 3, mana: 30, where: 'battle', target: 'none', text: p => `Summons ${antCount(p) === 1 ? '1 Queen Bug on a random empty square. She' : `${antCount(p)} Queen Bugs on random empty squares. They`} can lay Ants from your next turn on and will fight until the battle ends.` },
        winter: { name: 'Winter in a Bottle', level: 3, mana: 30, where: 'battle', target: 'area', text: p => `Every enemy piece worth up to ${fmt(freezeLimit(p))} in a 3 by 3 area cannot move for ${turns(FREEZE_TURNS)}. Heroes are immune.` },
        incinerate: { name: 'Incinerate', level: 3, mana: 30, where: 'battle', target: 'enemy', text: p => `Destroys one enemy piece worth up to ${fmt(burnLimit(p))}. Heroes are immune.` },
        revive: { name: 'Revive', level: 3, mana: 40, where: 'battle', target: 'none', text: () => 'Your strongest fallen piece returns on a random empty square. It can move from your next turn on.' },
        swords: { name: 'Storm of Swords', level: 3, mana: 15, where: 'battle', target: 'area', text: p => `Destroys every enemy piece worth up to ${fmt(swordLimit(p))} in a 2 by 2 area. Heroes are immune.` },
        masshaste: { name: 'Mass Haste', level: 3, mana: 30, where: 'battle', target: 'none', text: p => `${massHasteTurns(p) === 1 ? 'This turn' : `For ${massHasteTurns(p)} of your turns, this one included`}, all your pieces worth ${HASTE_FROM} points or more can also move like a queen, without capturing. Not for heroes.` },
        control: { name: 'Mind Control', level: 3, mana: 50, where: 'battle', target: 'enemy', text: p => `One enemy piece worth up to ${fmt(controlLimit(p))} fights for you until the battle ends. It can move from your next turn on. Heroes are immune.` },
        townportal: { name: 'Town Portal', level: 3, mana: 20, where: 'map', text: () => 'Takes your hero to any free town of yours. You choose which.' },
        portal: { name: 'Homeward Gate', level: 3, mana: 14, where: 'map', text: () => 'Takes your hero to your nearest free town.' },
    };
    function boltLimit(p) { return (10 + p) / 10; }
    function fireLimit(p) { return (30 + p) / 10; }
    function swordLimit(p) { return (5 + p) / 5; }
    function burnLimit(p) { return (45 + p) / 10; }
    function deathLimit(p) { return (2 + p) / 2; }
    function controlLimit(p) { return (10 + p) / 5; }
    function freezeLimit(p) { return (10 + p) / 5; }
    const FREEZE_TURNS = 3;
    const HASTE_FROM = 3; // points a piece must be worth to be hasted
    function hasteTurns(p) { return 2 + Math.floor(p / 5); }
    function massHasteTurns(p) { return 1 + Math.floor(p / 10); }
    function antCount(p) { return 1 + Math.floor(p / 3); }
    function broodCount(p) { return 1 + Math.floor(p / 4); }
    function wallTurns(p) { return 1 + Math.floor(p / 4); }
    function morphTurns(p) { return 1 + Math.floor(p / 5); }
    function prospectCount(p) { return 1 + Math.floor(p / 5); }
    function leakMana(p) { return 5 + p; }
    function conscripts(p) { return 1 + Math.floor(p / 5); }
    function turns(n) { return n === 1 ? '1 enemy turn' : `${n} enemy turns`; }
    function squares(n) { return n === 1 ? '1 square' : `${n} squares`; }
    function blinkRange(p) { return Math.floor((10 + p) / 10); }
    function fmt(n) { return String(Math.round(n * 10) / 10); }

    // Artifacts that raise properties, sight or income are worth 1, 3, 7, 12 or
    // 18 steps, by tier. Every kind has one in each tier. A step is what STAT_STEP says, 1 sight or 200 gold a day.
    // slot: weapon, shield, helm, armor, boots, neck, ring, misc
    const ARTIFACTS = {
        splinter: { name: 'Splinter Sword', slot: 'weapon', tier: 1, lead: 4 },
        gambit: { name: 'Gambit Blade', slot: 'weapon', tier: 2, lead: 12 },
        checkmaker: { name: 'The Checkmaker', slot: 'weapon', tier: 3, lead: 28 },
        potlid: { name: 'Pot Lid', slot: 'shield', tier: 1, log: 1 },
        bulwark: { name: 'Rook Bulwark', slot: 'shield', tier: 2, log: 2, know: 1 },
        jester: { name: 'Jester\'s Cap', slot: 'helm', tier: 1, pow: 1 },
        mitre: { name: 'Crooked Mitre', slot: 'helm', tier: 2, know: 3 },
        crown8: { name: 'Crown of the Eighth Rank', slot: 'helm', tier: 3, pow: 2, know: 2, lead: 8, log: 1 },
        quilt: { name: 'Quilted Vest', slot: 'armor', tier: 1, lead: 4 },
        ivory: { name: 'Ivory Plate', slot: 'armor', tier: 2, lead: 12 },
        ebony: { name: 'Ebony Plate', slot: 'armor', tier: 3, lead: 24, know: 1 },
        slippers: { name: 'Quick Slippers', slot: 'boots', tier: 1, log: 1 },
        striders: { name: 'L-shaped Boots', slot: 'boots', tier: 2, log: 3 },
        spyglass: { name: 'Bent Spyglass', slot: 'misc', tier: 1, sight: 1 },
        pouch: { name: 'Coin Pouch', slot: 'misc', tier: 1, gold: 200 },
        purse: { name: 'Bottomless Purse', slot: 'misc', tier: 2, gold: 600 },
        goldboard: { name: 'Golden Chessboard', slot: 'misc', tier: 3, gold: 1400 },
        hourglass: { name: 'Chess Clock', slot: 'misc', tier: 5, opening: 1 },
        bandage: { name: 'Endless Bandage', slot: 'misc', tier: 2, saved: 1 },
        beads: { name: 'Mana Beads', slot: 'neck', tier: 1, know: 1 },
        pendant: { name: 'Diagonal Pendant', slot: 'neck', tier: 2, pow: 3 },
        ringp: { name: 'Ring of Sparks', slot: 'ring', tier: 1, pow: 1 },
        ringk: { name: 'Ring of Notes', slot: 'ring', tier: 1, know: 1 },
        ringa: { name: 'Ring of the Open File', slot: 'ring', tier: 2, pow: 1, know: 2 },
        mantle: { name: 'Warlord\'s Mantle', slot: 'armor', tier: 4, lead: 48 },
        grandmaster: { name: 'The Grandmaster', slot: 'weapon', tier: 5, lead: 72 },
        ember: { name: 'Bishop\'s Ember', slot: 'neck', tier: 3, pow: 7 },
        stormhat: { name: 'Hat of a Hundred Storms', slot: 'helm', tier: 4, pow: 12 },
        laststaff: { name: 'Staff of the Last Rank', slot: 'weapon', tier: 5, pow: 18 },
        ringbooks: { name: 'Ring of Open Books', slot: 'ring', tier: 3, know: 7 },
        encyclopedia: { name: 'Book of Every Opening', slot: 'misc', tier: 4, know: 12 },
        endcrown: { name: 'Crown of All Endings', slot: 'helm', tier: 5, know: 18 },
        spurs: { name: 'Knight\'s Spurs', slot: 'boots', tier: 3, log: 7 },
        roadshield: { name: 'Shield of the Long Road', slot: 'shield', tier: 4, log: 12 },
        farboots: { name: 'Boots of the Whole Rank', slot: 'boots', tier: 5, log: 18 },
        lantern: { name: 'Watchman\'s Lantern', slot: 'misc', tier: 2, sight: 3 },
        falconhelm: { name: 'Falcon Helm', slot: 'helm', tier: 3, sight: 7 },
        queeneye: { name: 'The Queen\'s Eye', slot: 'neck', tier: 4, sight: 12 },
        boardring: { name: 'Ring of the Whole Board', slot: 'ring', tier: 5, sight: 18 },
        ransom: { name: 'King\'s Ransom', slot: 'misc', tier: 4, gold: 2400 },
        treasury: { name: 'Endless Treasury', slot: 'misc', tier: 5, gold: 3600 },
        whistle: { name: 'Starting Whistle', slot: 'neck', tier: 1, init: 1 },
        gloves: { name: 'Opening Gloves', slot: 'misc', tier: 2, init: 3 },
        drum: { name: 'Tempo Drum', slot: 'shield', tier: 3, init: 7 },
        firstbanner: { name: 'Banner of the First Move', slot: 'weapon', tier: 4, init: 12 },
        whiterobe: { name: 'White King\'s Robe', slot: 'armor', tier: 5, init: 18 },
        mageorb: { name: 'Mage Orb', slot: 'misc', tier: 5, pow: 9, know: 9 },
        magiccrown: { name: 'Magic Crown', slot: 'helm', tier: 5, queens: 1 },
        sorcery: { name: 'Sorceress Book', slot: 'misc', tier: 4, allSpells: 1 },
        haunted: { name: 'Haunted Amulet', slot: 'neck', tier: 1, ghosts: 1 },
        arachnid: { name: 'Amulet of the Arachnid', slot: 'neck', tier: 4, spiders: 1 },
    };
    // What the Relic Shop asks in gold for an artifact of each tier.
    const ARTIFACT_PRICES = { 1: 2500, 2: 5000, 3: 10000, 4: 25000, 5: 45000 };
    // A Dragon Utopia: how many dragons live there, the gold they sit on, and how many
    // different artifacts of at least `tier` lie in it, which depends on the dragons.
    const UTOPIA = { least: 5, most: 8, gold: 10000, tier: 4, items: dragons => (dragons < 6 ? 1 : dragons < 8 ? 2 : 3) };
    const SLOTS = { helm: 1, neck: 1, weapon: 1, shield: 1, armor: 1, ring: 2, boots: 1, misc: 3 };
    const STAT_NAMES = { pow: 'Power', know: 'Knowledge', lead: 'Leadership', log: 'Logistics', init: 'Initiative' };
    // How much one step of a property is: level-ups, training sites, favourites.
    const STAT_STEP = { pow: 1, know: 1, lead: 4, log: 1, init: 1 };

    function artifactText(id) {
        const a = ARTIFACTS[id];
        const out = [];
        for (const k of Object.keys(STAT_NAMES)) if (a[k]) out.push(`+${a[k]} ${STAT_NAMES[k]}`);
        if (a.sight) out.push(`+${a.sight} sight`);
        if (a.gold) out.push(`+${a.gold} gold a day`);
        if (a.opening) out.push(`+${a.opening} opening move`);
        if (a.saved) out.push(a.saved > 1 ? `saves your ${a.saved} best fallen pieces` : 'saves 1 fallen piece, the best one');
        if (a.queens) out.push(`${a.queens} friendly Queen joins every battle on a random square`);
        for (const [k, piece] of [['ghosts', 'Ghost'], ['spiders', 'Spider']]) if (a[k]) out.push(`${a[k]} friendly ${piece} joins every battle on a random square of your side`);
        if (a.allSpells) out.push(`gives access to all ${Object.keys(SPELLS).length} spells, with enough Wisdom for them`);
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
    // As Hard, but the player starts with nothing.
    DIFFICULTY.veryhard = { ...DIFFICULTY.hard, name: 'Very hard', human: { gold: 0, wood: 0, ore: 0, rare: 0 } };

    const api = {
        RESOURCES, RARE, WORTH, CREATURES, ROAMING, levelOf, LEADERS, TERRAINS, FACTIONS, BUILDINGS, DWELLINGS, SKILLS, SKILL_RANKS, SPELLS,
        ARTIFACTS, ARTIFACT_PRICES, UTOPIA, SLOTS, STAT_NAMES, STAT_STEP, PLAYER_COLORS, DIFFICULTY, artifactText,
        boltLimit, fireLimit, swordLimit, burnLimit, deathLimit, freezeLimit, controlLimit, FREEZE_TURNS, HASTE_FROM, hasteTurns, massHasteTurns, antCount, broodCount, blinkRange, wallTurns, morphTurns, prospectCount, leakMana, conscripts,
    };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.HeroesData = api;
})(typeof self !== 'undefined' ? self : this);
