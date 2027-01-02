// Everything the easy editor knows about pieces: how moves are painted, how
// moves and special powers read in plain words, and the format they are saved in.
// The saved format is the same one the original editor uses.
(function () {
    // Image key, image file, name shown to players, function that creates the piece
    const PIECES = [
        ['kingImage', 'King.png', 'King', 'kingFactory'],
        ['queenImage', 'Queen.png', 'Queen', 'queenFactory'],
        ['rookImage', 'Rook.png', 'Rook', 'rookFactory'],
        ['bishopImage', 'Bishop.png', 'Bishop', 'bishopFactory'],
        ['knightImage', 'Knight.png', 'Knight', 'knightFactory'],
        ['pawnImage', 'Pawn.png', 'Pawn', 'pawnFactory'],
        ['shroomImage', 'Shroom.png', 'Shroom', 'shroomFactory'],
        ['queenBugImage', 'QueenBug.png', 'Queen Bug', 'queenbugFactory'],
        ['brainBugImage', 'BrainBug.png', 'Brain Bug', 'brainbugFactory'],
        ['goliathBugImage', 'GoliathBug.png', 'Goliath Bug', 'goliathbugFactory'],
        ['ladyBugImage', 'LadyBug.png', 'Lady Bug', 'ladybugFactory'],
        ['spiderImage', 'Spider.png', 'Spider', 'spiderFactory'],
        ['antImage', 'Ant.png', 'Ant', 'antFactory'],
        ['hatImage', 'Hat.png', 'Hat', 'hatFactory'],
        ['clownImage', 'Clown.png', 'Clown', 'clownFactory'],
        ['dragonImage', 'Dragon.png', 'Dragon', 'dragonFactory'],
        ['sleepingDragonImage', 'SleepingDragon.png', 'Sleeping Dragon', 'sleepingDragon'],
        ['ricarImage', 'Ricar.png', 'Ricar', 'ricarFactory'],
        ['horseImage', 'Horse.png', 'Horse', 'horseFactory'],
        ['ghostImage', 'Ghost.png', 'Ghost', 'ghostFactory'],
        ['pigImage', 'Pig.png', 'Pig', 'pigFactory'],
        ['northernKingImage', 'NorthernKing.png', 'Northern King', 'northernKing'],
        ['plagueDoctorImage', 'PlagueDoctor.png', 'Plague Doctor', 'plagueDoctor'],
        ['generalImage', 'General.png', 'General', 'general'],
        ['fencerImage', 'Fencer.png', 'Fencer', 'fencer'],
        ['swordsMenImage', 'Swordsmen.png', 'Swordsmen', 'swordsMen'],
        ['pikemanImage', 'Pikeman.png', 'Pikeman', 'pikeman'],
        ['shieldImage', 'Shield.png', 'Shield', 'shield'],
        ['gargoyleImage', 'Gargoyle.png', 'Gargoyle', 'gargoyleFactory'],
        ['starManImage', 'StarMan.png', 'Star Man', 'starManMidFactory'],
        ['cyborgImage', 'Cyborg.png', 'Cyborg', 'cyborgFactory'],
        ['crystalImage', 'Crystal.png', 'Crystal', 'crystalFactory'],
        ['empoweredCrystalImage', 'CrystalEmpowered.png', 'Empowered Crystal', 'empoweredCrystalFactory'],
        ['executorImage', 'Executor.png', 'Executor', 'executorFactory'],
        ['juggernautImage', 'Juggernaut.png', 'Juggernaut', 'juggernautFactory'],
        ['bootVesselImage', 'Bootvessel.png', 'Boot Vessel', 'bootvesselFactory'],
        ['electricCatImage', 'ElectricCat.png', 'Electric Cat', 'electriccatFactory'],
        ['longCatImage', 'LongCat.png', 'Long Cat', 'longcatFactory'],
        ['scaryCatImage', 'ScaryCat.png', 'Scary Cat', 'scarycatFactory'],
        ['blindCatImage', 'BlindCat.png', 'Blind Cat', 'blindcatFactory'],
        ['fatCatImage', 'FatCat.png', 'Fat Cat', 'fatcatFactory'],
        ['cuteCatImage', 'CuteCat.png', 'Cute Cat', 'cutecatFactory']
    ].map(([key, file, name, factory]) => ({ key, file, name, factory }));

    const byKey = key => PIECES.find(p => p.key === key);
    // The original editor saves names such as "ladyBugFactory", which differ in case
    // (or lack a function altogether), so match loosely
    const byFactory = factory => {
        const plain = String(factory).toLowerCase().replace(/factory$/, '');
        return PIECES.find(p => p.factory === factory) ||
            PIECES.find(p => p.file.toLowerCase() === plain + '.png' || p.factory.toLowerCase().replace(/factory$/, '') === plain);
    };

    const HOOKS = [
        ['afterPieceMove', 'this piece moves'],
        ['afterEnemyPieceTaken', 'this piece captures something'],
        ['afterThisPieceTaken', 'this piece is captured'],
        ['afterEnemyPlayerMove', 'the opponent finishes a move'],
        ['afterPlayerMove', 'anyone makes a move']
    ];
    // Only these hooks know which square the piece came from
    const MOVER_HOOKS = ['afterPieceMove', 'afterEnemyPieceTaken'];

    const clone = value => JSON.parse(JSON.stringify(value));

    function blankPiece() {
        return {
            name: '', imageName: null, imageUrl: null, blackImageUrl: null,
            value: 3, posValue: 2, flipForBlack: true, moves: [], specialMoves: []
        };
    }

    // ---- Moves ----
    // x grows to the right and y grows downwards, so y -1 is one square forward for White

    const STRAIGHT = [[0, -1], [0, 1], [-1, 0], [1, 0]];
    const DIAGONAL = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
    const KNIGHT = [[1, 2], [-1, 2], [1, -2], [-1, -2], [2, 1], [-2, 1], [2, -1], [-2, -1]];
    const jump = ([x, y]) => ({ type: 'absolute', x, y });
    const slide = ([x, y]) => ({ type: 'blockable', repeat: true, x, y });

    const PRESETS = [
        { name: 'Rook', key: 'rookImage', moves: STRAIGHT.map(slide) },
        { name: 'Bishop', key: 'bishopImage', moves: DIAGONAL.map(slide) },
        { name: 'Queen', key: 'queenImage', moves: [...STRAIGHT, ...DIAGONAL].map(slide) },
        { name: 'Knight', key: 'knightImage', moves: KNIGHT.map(jump) },
        { name: 'King', key: 'kingImage', moves: [...STRAIGHT, ...DIAGONAL].map(jump) },
        {
            name: 'Pawn', key: 'pawnImage', moves: [
                { type: 'absolute', x: 0, y: -1, impotent: true },
                { type: 'takeMove', x: -1, y: -1 },
                { type: 'takeMove', x: 1, y: -1 }
            ]
        }
    ];

    const signature = m => [m.type, m.x, m.y, !!m.impotent, m.type === 'blockable' ? (m.limit || 0) : 0,
        !!m.repeat, m.offsetX || 0, m.offsetY || 0, m.missedSquareX || 0, m.missedSquareY || 0, !!m.friendlyPieces, !!m.takeOnly].join();
    const hasMove = (moves, move) => moves.some(m => signature(m) === signature(move));
    // Moves copied from built-in pieces can use rules that the painting board has no tool for
    const isUnusual = m => !['absolute', 'takeMove', 'blockable'].includes(m.type) || !!(m.offsetX || m.offsetY ||
        m.missedSquareX || m.missedSquareY || m.friendlyPieces) ||
        (m.type === 'blockable' && (!m.repeat || Math.abs(m.x) > 1 || Math.abs(m.y) > 1));
    const kindOf = m => m.type === 'takeMove' || m.takeOnly ? 'take' : m.impotent ? 'move' : 'both';

    const hasPreset = (moves, preset) => preset.moves.every(m => hasMove(moves, m));
    function togglePreset(moves, preset) {
        if (hasPreset(moves, preset)) return moves.filter(m => !hasMove(preset.moves, m));
        return [...moves, ...clone(preset.moves.filter(m => !hasMove(moves, m)))];
    }

    // The squares a move reaches on an empty board, worked out the way the game does it
    function squaresOf(move, range) {
        if (move.type === 'absolute' || move.type === 'takeMove') return [{ x: move.x, y: move.y }];
        if (move.type !== 'blockable' || !move.repeat) return [];
        const squares = [];
        const stepX = Math.sign(move.x) + (move.missedSquareX || 0);
        const stepY = Math.sign(move.y) + (move.missedSquareY || 0);
        let x = move.x, y = move.y;
        for (let i = 0; i < (move.limit || 100); i++) {
            const at = { x: x + (move.offsetX || 0), y: y + (move.offsetY || 0) };
            if (Math.abs(at.x) > range || Math.abs(at.y) > range) break;
            squares.push(at);
            if (!stepX && !stepY) break;
            x += stepX;
            y += stepY;
        }
        return squares;
    }

    const covers = (move, x, y, range) => squaresOf(move, range).some(s => s.x === x && s.y === y);

    function mirrored(x, y, mirror) {
        let all = [[x, y]];
        if (mirror === 'sides') all = [[x, y], [-x, y]];
        if (mirror === 'all') all = [[x, y], [-x, y], [x, -y], [-x, -y], [y, x], [-y, x], [y, -x], [-y, -x]];
        return all.filter((a, i) => all.findIndex(b => b[0] === a[0] && b[1] === a[1]) === i);
    }

    // brush: { tool: 'jump' | 'slide' | 'erase', kind: 'both' | 'move' | 'take', reach: 'far' | 'here', mirror }
    function moveFor(x, y, brush) {
        if (brush.tool === 'slide') {
            if (x && y && Math.abs(x) !== Math.abs(y)) return null;
            const move = slide([Math.sign(x), Math.sign(y)]);
            if (brush.reach === 'here') move.limit = Math.max(Math.abs(x), Math.abs(y));
            if (brush.kind === 'move') move.impotent = true;
            if (brush.kind === 'take') move.takeOnly = true;
            return move;
        }
        if (brush.kind === 'take') return { type: 'takeMove', x, y };
        return brush.kind === 'move' ? { ...jump([x, y]), impotent: true } : jump([x, y]);
    }

    // Returns the new list of moves, or null when this brush can't be used on that square
    function paint(moves, x, y, brush, range) {
        const targets = mirrored(x, y, brush.mirror);
        if (brush.tool === 'erase') return moves.filter(m => !targets.some(([tx, ty]) => covers(m, tx, ty, range)));
        const wanted = targets.map(([tx, ty]) => moveFor(tx, ty, brush));
        if (wanted.includes(null)) return null;
        // Clicking the same thing again takes it away
        if (hasMove(moves, wanted[0])) return moves.filter(m => !hasMove(wanted, m));
        const sameSpot = (a, b) => a.x === b.x && a.y === b.y && (a.type === 'blockable') === (b.type === 'blockable');
        return [...moves.filter(m => isUnusual(m) || !wanted.some(w => sameSpot(m, w))), ...wanted];
    }

    // ---- Plain words ----

    const list = words => words.length < 2 ? words.join('') : words.slice(0, -1).join(', ') + ' and ' + words[words.length - 1];
    const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

    // Takes y growing downwards, like moves do
    function squareName(x, y) {
        const parts = [];
        if (y) parts.push(`${Math.abs(y)} ${y < 0 ? 'forward' : 'back'}`);
        if (x) parts.push(`${Math.abs(x)} ${x < 0 ? 'left' : 'right'}`);
        return parts.join(' and ') || 'its own square';
    }

    const sameSpots = (moves, spots) => moves.length === spots.length &&
        spots.every(([x, y]) => moves.some(m => m.x === x && m.y === y));

    function directions(moves) {
        if (sameSpots(moves, STRAIGHT)) return 'in straight lines';
        if (sameSpots(moves, DIAGONAL)) return 'diagonally';
        if (sameSpots(moves, [...STRAIGHT, ...DIAGONAL])) return 'in every direction';
        return list(moves.map(m => [m.y < 0 ? 'forward' : m.y > 0 ? 'back' : '', m.x < 0 ? 'left' : m.x > 0 ? 'right' : '']
            .filter(Boolean).join('-')));
    }

    function describeMoves(moves) {
        const ending = { both: '', move: ', but can’t capture that way', take: ', only to capture' };
        const lines = [];
        const usual = moves.filter(m => !isUnusual(m));
        ['both', 'move', 'take'].forEach(kind => {
            const mine = usual.filter(m => kindOf(m) === kind);
            const slides = mine.filter(m => m.type === 'blockable');
            [...new Set(slides.map(m => m.limit || 0))].forEach(limit => {
                const far = limit ? `up to ${plural(limit, 'square')}` : 'any distance';
                lines.push(`Slides ${far} ${directions(slides.filter(m => (m.limit || 0) === limit))}${ending[kind]}`);
            });
            let jumps = mine.filter(m => m.type !== 'blockable');
            [[KNIGHT, 'Jumps like a knight'], [[...STRAIGHT, ...DIAGONAL], 'Steps one square in any direction']].forEach(([spots, text]) => {
                const matching = jumps.filter(m => spots.some(([x, y]) => m.x === x && m.y === y));
                if (!sameSpots(matching, spots)) return;
                lines.push(text + ending[kind]);
                jumps = jumps.filter(m => !matching.includes(m));
            });
            if (jumps.length && jumps.length <= 3) {
                lines.push(`Jumps ${list(jumps.map(m => squareName(m.x, m.y)).map((s, i) => i ? 'or ' + s : s)).replace(/ and or /g, ' or ').replace(/, or /g, ', ')}${ending[kind]}`);
            } else if (jumps.length) {
                lines.push(`Jumps to ${jumps.length} marked squares${ending[kind]}`);
            }
        });
        const unusual = moves.length - usual.length;
        if (unusual) lines.push(`Has ${plural(unusual, 'unusual move')} the painting tools can’t change, only erase`);
        return lines;
    }

    // ---- Special powers ----

    const freeSquare = settings => ({ name: 'ifEmpty', settings: { offsetX: settings.offsetX || 0, offsetY: settings.offsetY || 0 } });
    const usesPickedSquare = power => power.effect.name === 'spawn' && power.effect.settings.target !== 'previousSquare';

    // Index of the condition that only repeats "the square we create on is empty", or -1
    function freeCheck(power) {
        if (!usesPickedSquare(power)) return -1;
        const { offsetX = 0, offsetY = 0 } = power.effect.settings;
        return power.condition.findIndex(c => c.name === 'ifEmpty' &&
            (c.settings.offsetX || 0) === offsetX && (c.settings.offsetY || 0) === offsetY);
    }

    const create = (hook, pieceType, offsetX, offsetY) => ({
        hook, condition: [freeSquare({ offsetX, offsetY })],
        effect: { name: 'spawn', settings: { offsetX, offsetY, pieceType } }
    });
    const leaveBehind = (hook, pieceType) => ({
        hook, condition: [], effect: { name: 'spawn', settings: { target: 'previousSquare', pieceType } }
    });
    const turnInto = (hook, pieceType, rank) => ({
        hook, condition: rank ? [{ name: 'Rank', settings: { rank, axis: 'Vertical' } }] : [],
        effect: { name: 'morph', settings: { offsetX: 0, offsetY: 0, pieceType } }
    });
    const endGame = (hook, winner) => ({
        hook, condition: [], effect: { name: 'causeVictory', settings: { offsetX: 0, offsetY: 0, pieceType: winner } }
    });

    const newPower = () => create('afterPieceMove', 'pawnFactory', 0, 1);

    const READY_POWERS = [
        { name: 'Leaves a pawn behind when it moves', powers: [leaveBehind('afterPieceMove', 'pawnFactory')] },
        { name: 'Creates a piece when it captures', powers: [leaveBehind('afterEnemyPieceTaken', 'queenbugFactory')] },
        { name: 'Leaves a ghost when it is captured', powers: [create('afterThisPieceTaken', 'ghostFactory', 0, -1)] },
        { name: 'Becomes a queen after 6 squares', powers: [turnInto('afterPieceMove', 'queenFactory', 6)] },
        { name: 'You lose if it is captured', powers: [endGame('afterThisPieceTaken', 'Enemy')] }
    ];

    // Settles anything a changed sentence can no longer mean
    function tidyPower(power) {
        const { effect, hook } = power;
        // The game loses track of a piece that turns into another while it is being captured
        if (effect.name === 'morph' && hook === 'afterThisPieceTaken') effect.name = 'spawn';
        const settings = effect.settings;
        if (effect.name === 'causeVictory') {
            if (!['You', 'Enemy'].includes(settings.pieceType)) settings.pieceType = 'You';
            delete settings.customDef;
        } else if (['You', 'Enemy'].includes(settings.pieceType)) {
            settings.pieceType = 'queenFactory';
        }
        if (effect.name !== 'spawn') delete settings.target;
        if (settings.target === 'previousSquare' && !MOVER_HOOKS.includes(hook)) delete settings.target;
        if (settings.target === 'previousSquare') {
            delete settings.offsetX;
            delete settings.offsetY;
        } else if (effect.name === 'spawn' && !settings.offsetX && !settings.offsetY) {
            settings.offsetX = 0;
            settings.offsetY = 1;
            power.condition.push(freeSquare(settings));
        }
        return power;
    }

    function resultName(settings) {
        if (settings.customDef) return settings.customDef.name || 'custom piece';
        const known = byFactory(settings.pieceType);
        return known ? known.name : settings.pieceType;
    }

    function describeCondition(c) {
        if (c.name === 'Rank') {
            return `it is ${plural(c.settings.rank, 'square')} or more from its start, ${c.settings.axis === 'Horizontal' ? 'sideways' : 'forward or back'}`;
        }
        return `the square ${squareName(c.settings.offsetX || 0, -(c.settings.offsetY || 0))} is empty`;
    }

    function describePower(power) {
        const { effect } = power;
        const hook = HOOKS.find(h => h[0] === power.hook);
        const free = freeCheck(power);
        const conditions = power.condition.filter((c, i) => i !== free).map(describeCondition);
        let result;
        if (effect.name === 'causeVictory') {
            result = effect.settings.pieceType === 'You' ? 'you win' : 'you lose';
        } else if (effect.name === 'morph') {
            result = `it turns into: ${resultName(effect.settings)}`;
        } else {
            const where = usesPickedSquare(power)
                ? `on the square ${squareName(effect.settings.offsetX || 0, -(effect.settings.offsetY || 0))}`
                : 'on the square it came from';
            result = `create: ${resultName(effect.settings)}, ${where}${free > -1 ? ' if it’s empty' : ''}`;
        }
        return `When ${hook ? hook[1] : power.hook}${conditions.length ? ', if ' + list(conditions) : ''}, ${result}`;
    }

    // ---- Starting from a built-in piece ----

    const COPIED_POWERS = {
        queenBugImage: () => [leaveBehind('afterPieceMove', 'queenbugFactory'), turnInto('afterPieceMove', 'antFactory')],
        brainBugImage: () => [leaveBehind('afterEnemyPieceTaken', 'queenbugFactory')],
        ricarImage: () => [create('afterThisPieceTaken', 'ghostFactory', 0, -1)],
        antImage: () => [turnInto('afterPieceMove', 'queenbugFactory', 6)],
        pawnImage: () => [turnInto('afterPieceMove', 'queenFactory', 6)]
    };
    ['kingImage', 'shroomImage', 'hatImage', 'blindCatImage', 'northernKingImage'].forEach(key => {
        COPIED_POWERS[key] = () => [endGame('afterThisPieceTaken', 'Enemy')];
    });
    const FULLY_COPIED = ['queenBugImage', 'brainBugImage', 'ricarImage', 'shroomImage', 'hatImage', 'rookImage'];
    const COPY_NOTES = {
        pawnImage: 'The two-square first move and en passant weren’t copied. It becomes a queen after 6 squares, not on the last row.',
        antImage: 'It becomes a Queen Bug after 6 squares, not on the last row.',
        kingImage: 'Check, checkmate and castling weren’t copied. You lose if it’s captured.'
    };

    // `original` is the piece the game itself creates, for White
    function copyOf(entry, original) {
        const piece = blankPiece();
        piece.name = 'My ' + entry.name;
        piece.imageName = entry.key;
        // Moves onto your own pieces need a built-in rule that custom pieces don't have
        piece.moves = clone(original.moves.filter(m => m.type !== 'allMine' && !m.friendlyPieces));
        if (original.value) piece.value = original.value;
        if (original.posValue) piece.posValue = original.posValue;
        piece.specialMoves = COPIED_POWERS[entry.key] ? COPIED_POWERS[entry.key]() : [];
        let note = COPY_NOTES[entry.key] || '';
        const hasRules = Object.keys(original).some(k => typeof original[k] === 'function');
        if (!note && hasRules && !FULLY_COPIED.includes(entry.key)) {
            note = `${entry.name} has a built-in rule this editor can’t copy, so yours will play a little differently.`;
        }
        if (!piece.moves.length) note += ' Its moves come from that rule too, so add your own in the Moves step.';
        return { piece, note };
    }

    // ---- Saving ----

    function fromSaved(saved) {
        const piece = { ...blankPiece(), ...clone(saved) };
        ['_id', '__v', 'authorId', 'id'].forEach(k => delete piece[k]);
        piece.flipForBlack = saved.flipForBlack !== false;
        piece.moves = piece.moves || [];
        // Older pieces hold one condition instead of a list
        piece.specialMoves = (piece.specialMoves || []).filter(sm => sm && sm.effect).map(sm => ({
            ...sm,
            condition: !sm.condition ? [] : Array.isArray(sm.condition) ? sm.condition : [sm.condition],
            effect: { ...sm.effect, settings: sm.effect.settings || {} }
        }));
        return piece;
    }

    function toSaved(piece, id) {
        return { ...clone(piece), id, name: piece.name.trim(), imageName: piece.imageUrl || piece.imageName };
    }

    // The first thing that stops this piece from being saved
    function problem(piece) {
        if (!piece.imageName && !piece.imageUrl) return { step: 0, text: 'Pick a picture for your piece first.' };
        if (!piece.name.trim()) return { step: 0, text: 'Give your piece a name first.' };
        if (!piece.moves.length) return { step: 1, text: 'Give your piece at least one move first.' };
        return null;
    }

    // Undo and redo over plain data
    function createHistory(limit = 200) {
        const past = [], future = [];
        return {
            record(state) {
                past.push(JSON.stringify(state));
                if (past.length > limit) past.shift();
                future.length = 0;
            },
            undo(state) {
                if (!past.length) return null;
                future.push(JSON.stringify(state));
                return JSON.parse(past.pop());
            },
            redo(state) {
                if (!future.length) return null;
                past.push(JSON.stringify(state));
                return JSON.parse(future.pop());
            },
            get canUndo() { return past.length > 0; },
            get canRedo() { return future.length > 0; }
        };
    }

    const PieceModel = {
        PIECES, HOOKS, MOVER_HOOKS, PRESETS, READY_POWERS, byKey, byFactory, clone, blankPiece, hasPreset, togglePreset,
        squaresOf, covers, kindOf, isUnusual, paint, squareName, describeMoves, describePower, freeSquare, freeCheck,
        usesPickedSquare, newPower, tidyPower, resultName, copyOf, fromSaved, toSaved, problem, createHistory
    };

    if (typeof module !== 'undefined' && module.exports) module.exports = PieceModel;
    else window.PieceModel = PieceModel;
})();
