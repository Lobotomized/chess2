const { applyCustomEffects, effects, effectHooks } = require('../customEffects.js');
const { playerMove } = require('../moveMethods.js');
const { JSONfn, lightBoardFE } = require('../helperFunctions.js');
const { shroomFactory, antFactory } = require('../pieces/bugs.js');
const { fatcatFactory } = require('../pieces/cats.js');

const anywhere = [{ type: 'blockable', repeat: true, x: 0, y: -1 }, { type: 'blockable', repeat: true, x: 0, y: 1 },
    { type: 'blockable', repeat: true, x: -1, y: 0 }, { type: 'blockable', repeat: true, x: 1, y: 0 }];

function plain(color, x, y, extra) {
    return { icon: color + 'Rook.png', color, x, y, moves: anywhere, value: 5, posValue: 1, ...extra };
}

function custom(color, x, y, ...specialMoves) {
    const piece = plain(color, x, y, { icon: color + 'Knight.png', name: 'Custom' });
    applyCustomEffects(piece, {
        specialMoves: specialMoves.map(([hook, name, settings, condition]) => ({ hook, condition: condition || [], effect: { name, settings: settings || {} } }))
    });
    return piece;
}

function game(...pieces) {
    const board = [];
    for (let x = 0; x < 8; x++) for (let y = 0; y < 8; y++) board.push({ x, y, light: false });
    return { board, pieces, turn: 'white' };
}

function move(state, piece, x, y) {
    state.pieceSelected = piece;
    lightBoardFE(piece, state, undefined, undefined, true);
    return playerMove({ x, y }, state);
}

const at = (state, x, y) => state.pieces.filter(p => p.x === x && p.y === y);

describe('custom piece effects', () => {
    it('explode only hits the chosen side within its radius', () => {
        const bomb = custom('white', 0, 4, ['afterPieceMove', 'explode', { radius: 1, target: 'Enemies' }]);
        const near = plain('black', 4, 5), far = plain('black', 5, 6), friend = plain('white', 2, 4 + 1);
        const state = game(bomb, near, far, friend);
        expect(move(state, bomb, 3, 4)).toBe(true);
        expect(state.pieces).toEqual([bomb, far, friend]);

        bomb.x = 4; bomb.y = 4;
        effects.explode(state, bomb, { radius: 2, target: 'Everyone' });
        expect(state.pieces).toEqual([bomb]);
    });

    it('exploding when taken also destroys the attacker, and nothing else is lost', () => {
        const bomb = custom('black', 4, 4, ['afterThisPieceTaken', 'explode', { radius: 1, target: 'Enemies' }]);
        const attacker = plain('white', 4, 0), bystander = plain('black', 0, 0);
        const state = game(bomb, attacker, bystander);
        expect(move(state, attacker, 4, 4)).toBe(true);
        expect(state.pieces).toEqual([bystander]);
    });

    it('bombs can set each other off without looping', () => {
        const boom = ['afterThisPieceTaken', 'explode', { radius: 1, target: 'Everyone' }];
        const a = custom('black', 4, 4, boom), b = custom('black', 5, 4, boom), c = custom('black', 6, 4, boom);
        const attacker = plain('white', 4, 0), bystander = plain('black', 0, 7);
        const state = game(a, b, c, attacker, bystander);
        expect(move(state, attacker, 4, 4)).toBe(true);
        expect(state.pieces).toEqual([bystander]);
    });

    it('a built-in explosion next to a bomb removes the right pieces', () => {
        const bomb = custom('black', 4, 5, ['afterThisPieceTaken', 'explode', { radius: 1, target: 'Allies' }]);
        const cat = fatcatFactory('white', 2, 4);
        const electric = plain('white', 4, 4, { icon: 'whiteElectricCat.png' });
        const ally = plain('black', 5, 6), bystander = plain('black', 0, 0);
        const state = game(ally, bomb, cat, electric, bystander);
        expect(move(state, cat, 4, 4)).toBe(true);
        expect(state.pieces).toEqual([cat, bystander]);
    });

    it('destroying a piece runs its own taken logic', () => {
        const bomb = custom('white', 0, 4, ['afterPieceMove', 'explode', { radius: 1, target: 'Enemies' }]);
        const state = game(bomb, shroomFactory('black', 4, 4));
        move(state, bomb, 3, 4);
        expect(state.won).toBe('white');
    });

    it('destroySelf removes the piece and stops its later effects', () => {
        const piece = custom('white', 0, 4, ['afterPieceMove', 'destroySelf'], ['afterPieceMove', 'spawn', { offsetX: 1, offsetY: 0, pieceType: 'antFactory' }]);
        const other = plain('black', 7, 7);
        const state = game(piece, other);
        expect(move(state, piece, 3, 4)).toBe(true);
        expect(state.pieces).toEqual([other]);
    });

    it('destroyAt is relative to the side the piece plays for', () => {
        ['white', 'black'].forEach(color => {
            const enemy = color === 'white' ? 'black' : 'white';
            const piece = custom(color, 0, 4, ['afterPieceMove', 'destroyAt', { offsetX: 0, offsetY: 1, target: 'Enemies' }]);
            const state = game(piece, plain(enemy, 3, 3), plain(enemy, 3, 5));
            move(state, piece, 3, 4);
            expect(at(state, 3, color === 'white' ? 3 : 5)).toEqual([]);
            expect(state.pieces).toHaveLength(2);
        });
    });

    it('spawnBehind leaves a piece on the previous square', () => {
        ['white', 'black'].forEach(color => {
            const piece = custom(color, 1, 4, ['afterPieceMove', 'spawnBehind', { pieceType: 'antFactory' }]);
            const state = game(piece);
            move(state, piece, 5, 4);
            expect(piece).toMatchObject({ x: 5, y: 4 });
            expect(at(state, 1, 4)).toMatchObject([{ icon: color + 'Ant.png', color }]);
        });
    });

    it('layPiece stays put and puts the new piece on the target square', () => {
        ['white', 'black'].forEach(color => {
            const piece = custom(color, 4, 4, ['afterPieceMove', 'layPiece', { pieceType: 'antFactory' }]);
            const state = game(piece);
            move(state, piece, 4, 6);
            expect(piece).toMatchObject({ x: 4, y: 4 });
            expect(at(state, 4, 6)).toMatchObject([{ icon: color + 'Ant.png' }]);
        });
    });

    it('copyCaptured takes the moves and look of the captured piece', () => {
        const piece = custom('white', 0, 4, ['afterEnemyPieceTaken', 'copyCaptured']);
        const ant = antFactory('black', 3, 4);
        const state = game(piece, ant);
        move(state, piece, 3, 4);
        expect(piece.icon).toBe('whiteAnt.png');
        expect(piece.moves).toEqual(ant.moves);
        expect(piece.moves).not.toBe(ant.moves);
        expect(state.pieces).toEqual([piece]);
    });

    it('transformAllies changes only friendly pieces of the chosen type', () => {
        const piece = custom('white', 0, 4, ['afterPieceMove', 'transformAllies', { targetImage: 'SleepingDragon.png', pieceType: 'dragonFactory' }]);
        const sleeping = (color, x) => plain(color, x, 0, { icon: color + 'SleepingDragon.png' });
        const state = game(piece, sleeping('white', 1), sleeping('white', 2), sleeping('black', 3), plain('white', 5, 0));
        move(state, piece, 3, 4);
        expect(state.pieces.map(p => p.icon)).toEqual(['whiteKnight.png', 'whiteDragon.png', 'whiteDragon.png', 'blackSleepingDragon.png', 'whiteRook.png']);
    });

    it('several special moves on the same hook all run, also after a state copy', () => {
        const spawn = (offsetX) => ['afterPieceMove', 'spawn', { offsetX, offsetY: 0, pieceType: 'antFactory' }];
        let state = JSONfn.parse(JSONfn.stringify(game(custom('white', 0, 4, spawn(1), spawn(2), spawn(3)))));
        expect(move(state, state.pieces[0], 3, 4)).toBe(true);
        expect(state.pieces.map(p => p.x)).toEqual([3, 4, 5, 6]);
    });

    it('a piece that morphs when taken is still taken', () => {
        const piece = custom('black', 4, 4, ['afterThisPieceTaken', 'morph', { pieceType: 'antFactory' }]);
        const attacker = plain('white', 4, 0), bystander = plain('black', 0, 0);
        const state = game(piece, attacker, bystander);
        move(state, attacker, 4, 4);
        expect(state.pieces).toEqual([attacker, bystander]);
    });

    it('can create every piece the builder offers', () => {
        const html = require('fs').readFileSync(__dirname + '/../static/boardEditorUpgraded.html', 'utf8');
        const images = [...html.split('const unitImages = {')[1].split('}')[0].matchAll(/"(\w+)\.png"/g)].map(m => m[1]);
        expect(images.length).toBeGreaterThan(30);
        images.forEach(name => {
            const factory = name === 'QueenBug' ? 'queenbugFactory' : name[0].toLowerCase() + name.slice(1) + 'Factory';
            const state = game(plain('white', 4, 4));
            effects.spawn(state, state.pieces[0], { offsetX: 0, offsetY: 1, pieceType: factory });
            expect([name, state.pieces[1] && state.pieces[1].icon]).toEqual([name, 'white' + name + '.png']);
        });
    });

    it('the builder offers every effect and only known hooks', () => {
        const html = require('fs').readFileSync(__dirname + '/../static/boardEditorUpgraded.html', 'utf8');
        const values = id => [...html.split(`<select id="${id}"`)[1].split('</select>')[0].matchAll(/value="(\w+)"/g)].map(m => m[1]);
        expect(values('specialEffect').sort()).toEqual(Object.keys(effects).sort());
        Object.values(effectHooks).flat().forEach(hook => expect(values('specialHook')).toContain(hook));
    });
});
