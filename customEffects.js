const conditions = {
    ifEmpty: function(state, piece, settings) {
        // Calculate direction based on piece color (so forward is relative)
        // Note: For white pieces, "forward" is generally decreasing Y (up the screen),
        // and for black pieces, "forward" is increasing Y (down the screen).
        // Since Y=0 is at the top of the board, standard movement logic usually treats:
        // White moving +Y as "backwards" or "down".
        // Let's match the standard convention used in animals.js where Black direction = 1, White direction = -1
        // OR we can explicitly define that "offsetY: 1" means "1 square forward relative to the piece's starting side".
        
        let directionY = -1; // Assuming White moves UP the board (decreasing Y)
        let directionX = 1;
        if (piece.color === 'black' && settings.flipForBlack !== false) {
            directionY = 1; // Black moves DOWN the board (increasing Y)
            directionX = -1; // Black's X is mirrored
        } 
        
        const targetX = piece.x + ((settings.offsetX || 0) * directionX);
        const targetY = piece.y + ((settings.offsetY || 0) * directionY);

        // Check if the target square exists on the board
        const squareExists = state.board.find(sq => sq.x === targetX && sq.y === targetY);
        if (!squareExists) return false;

        // Check if there is any piece on that target square
        const pieceOnSquare = state.pieces.find(p => p.x === targetX && p.y === targetY);
        
        // Return true only if no piece is there
        return !pieceOnSquare;
    },
    Rank: function(state, piece, settings) {
        // Calculate original starting position
        // When pieces are restored or parsed, they don't explicitly store their initial position natively,
        // but we can look it up from state.initialPieces if available, or infer from board size.
        // However, the cleanest way to measure "squares moved from start" without keeping complex history
        // is to compare current position against the initial position saved in state.
        
        let initialX, initialY;
        
        if (state.initialPieces) {
            // Find the original piece that corresponds to this one.
            // Since piece instances can be morphed or replaced, we might have to rely on ID if we added one,
            // or we just find the piece that started at this piece's exact starting location.
            // Since we need to know *this* piece's start location, and we might not have an ID,
            // the best way is to inject an initialX/initialY property onto custom pieces when they are created
            // in boardGeneration.js. Assuming that is done:
            
            initialX = piece.initialX !== undefined ? piece.initialX : piece.x;
            initialY = piece.initialY !== undefined ? piece.initialY : piece.y;
        } else {
            // Fallback if state.initialPieces isn't tracking it properly
            initialX = piece.initialX !== undefined ? piece.initialX : piece.x;
            initialY = piece.initialY !== undefined ? piece.initialY : piece.y;
        }

        const requiredRank = parseInt(settings.rank) || 0;
        const axis = settings.axis || 'Vertical';
        
        // Calculate the absolute distance moved from the starting position
        let distance = 0;
        if (axis === 'Vertical') {
            distance = Math.abs(piece.y - initialY);
        } else {
            distance = Math.abs(piece.x - initialX);
        }
        
        return distance >= requiredRank;
    }
};

const _ceUnitImages = {
    queenBugImage: "QueenBug.png",
    kingImage: "King.png",
    shroomImage: "Shroom.png",
    pawnImage: "Pawn.png",
    goliathBugImage: "GoliathBug.png",
    antImage: "Ant.png",
    knightImage: "Knight.png",
    rookImage: "Rook.png",
    queenImage: "Queen.png",
    bishopImage: "Bishop.png",
    dragonImage: "Dragon.png",
    ricarImage: "Ricar.png",
    horseImage: "Horse.png",
    ghostImage: "Ghost.png",
    hatImage: "Hat.png",
    clownImage: "Clown.png",
    pigImage: "Pig.png",
    ladyBugImage: "LadyBug.png",
    spiderImage: "Spider.png",
    brainBugImage: "BrainBug.png",
    swordsMenImage: "Swordsmen.png",
    northernKingImage: "NorthernKing.png",
    pikemanImage: "Pikeman.png",
    gargoyleImage: "Gargoyle.png",
    fencerImage: "Fencer.png",
    generalImage: "General.png",
    shieldImage: "Shield.png",
    plagueDoctorImage: "PlagueDoctor.png",
    starManImage: "StarMan.png",
    sleepingDragonImage: "SleepingDragon.png",
    cyborgImage: "Cyborg.png",
    crystalImage: "Crystal.png",
    empoweredCrystalImage: "CrystalEmpowered.png",
    executorImage: "Executor.png",
    juggernautImage: "Juggernaut.png",
    bootVesselImage: "Bootvessel.png",

    electricCatImage: "ElectricCat.png",
    longCatImage: "LongCat.png",
    scaryCatImage: "ScaryCat.png",
    blindCatImage: "BlindCat.png",
    fatCatImage: "FatCat.png",
    cuteCatImage: "CuteCat.png"
};

// Built-in pieces whose factory is not simply "<imageName>Factory".
const _ceFactoryAliases = {
    starmanfactory: "starManWeakFactory",
    crystalempoweredfactory: "empoweredCrystalFactory"
};

let _ceFactoryLookup = null;

// The builder stores factory names derived from the image names (e.g. "fatCatFactory"),
// which don't always match the real function ("fatcatFactory", "swordsMen", ...).
function _ceFindFactory(factoryName) {
    if (!factoryName) return undefined;
    const _globalObj = typeof window !== 'undefined' ? window : (typeof self !== 'undefined' ? self : global);

    const wanted = _ceFactoryAliases[factoryName.toLowerCase()] || factoryName;
    if (typeof _globalObj[wanted] === 'function') return _globalObj[wanted];

    if (!_ceFactoryLookup) {
        // On the server the factories are modules, in the browser and in workers they are globals
        let source = _globalObj;
        if (typeof window === 'undefined' && typeof self === 'undefined' && typeof require === 'function') {
            source = require('./pieceDefinitions.js');
        }
        const lookup = {};
        Object.getOwnPropertyNames(source).forEach(name => {
            const lower = name.toLowerCase();
            const isPiece = lower.endsWith('factory') || _ceNamesWithoutSuffix.includes(name);
            if (isPiece && typeof source[name] === 'function') {
                lookup[lower.replace(/factory$/, '')] = source[name];
            }
        });
        _ceFactoryLookup = lookup;
    }
    return _ceFactoryLookup[wanted.toLowerCase().replace(/factory$/, '')];
}

const _ceNamesWithoutSuffix = [
    "swordsMen", "northernKing", "pikeman", "fencer", "general", "shield", "plagueDoctor", "sleepingDragon"
];

function _ceSquareExists(state, x, y) {
    return state.board.some(sq => sq.x === x && sq.y === y);
}

function _cePieceAt(state, x, y) {
    return state.pieces.find(p => p.x === x && p.y === y);
}

function _ceIsTarget(piece, other, target) {
    if (target === 'Everyone') return true;
    if (target === 'Allies') return other.color === piece.color;
    return other.color !== piece.color;
}

// Remove a piece as if it was captured, so its own "taken" logic (losing a king, exploding...) still runs
function _ceDestroy(state, victim) {
    const index = state.pieces.indexOf(victim);
    if (index === -1) return;
    state.pieces.splice(index, 1);
    if (typeof victim.afterThisPieceTaken === 'function') {
        victim.afterThisPieceTaken(state);
    }
}

const effects = {
    spawn: function(state, piece, settings) {
        // Assume offsetY = 1 means "1 square forward"
        // White starts at bottom (high Y), so moving forward means decreasing Y (-1).
        // Black starts at top (low Y), so moving forward means increasing Y (+1).
        let directionY = -1;
        let directionX = 1;
        if (piece.color === 'black' && settings.flipForBlack !== false) {
            directionY = 1;
            directionX = -1;
        }
        
        const targetX = piece.x + ((settings.offsetX || 0) * directionX);
        const targetY = piece.y + ((settings.offsetY || 0) * directionY);
        
        // Piece type to spawn, passed in settings.pieceType (e.g., 'ghostFactory')
        const factoryName = settings.pieceType;
        
        let spawnedPiece;
        if (factoryName === 'customPiece' && settings.customDef) {
            // It's a custom piece
            let adjustedMoves = JSON.parse(JSON.stringify(settings.customDef.moves));
            if (piece.color === 'black' && settings.customDef.flipForBlack !== false) {
                adjustedMoves = adjustedMoves.map(move => {
                    if (move.y !== undefined) move.y = -move.y;
                    if (move.offsetY !== undefined) move.offsetY = -move.offsetY;
                    if (move.x !== undefined) move.x = -move.x;
                    if (move.offsetX !== undefined) move.offsetX = -move.offsetX;
                    return move;
                });
            }
            let finalIcon = '';
            if (settings.customDef.imageUrl) {
                if (piece.color === 'black' && settings.customDef.blackImageUrl) {
                    finalIcon = settings.customDef.blackImageUrl;
                } else {
                    finalIcon = settings.customDef.imageUrl;
                }
            } else {
                finalIcon = piece.color + (_ceUnitImages[settings.customDef.imageName] || settings.customDef.imageName);
            }

            spawnedPiece = {
                x: targetX,
                y: targetY,
                initialX: targetX,
                initialY: targetY,
                color: piece.color,
                moves: adjustedMoves,
                name: settings.customDef.name,
                icon: finalIcon,
                value: settings.customDef.value !== undefined ? settings.customDef.value : 3,
                posValue: settings.customDef.posValue !== undefined ? settings.customDef.posValue : 2,
                customDef: settings.customDef,
                isCustom: true,
                id: "spawned_" + Date.now() + "_" + Math.floor(Math.random() * 1000)
            };
        } else {
            const factoryFunc = _ceFindFactory(factoryName);
            
            if (typeof factoryFunc === 'function') {
                spawnedPiece = factoryFunc(piece.color, targetX, targetY);
                spawnedPiece.initialX = targetX;
                spawnedPiece.initialY = targetY;
                if (!spawnedPiece.id) {
                    spawnedPiece.id = "spawned_" + Date.now() + "_" + Math.floor(Math.random() * 1000);
                }
            } else {
                console.error(`customEffects spawn error: Factory function '${factoryName}' not found.`);
                return;
            }
        }
        
        // Re-apply custom effects logic if the spawned piece actually returned a custom piece definition.
        if (spawnedPiece.customDef) {
            const _globalObj = typeof window !== 'undefined' ? window : (typeof self !== 'undefined' ? self : global);
            if (typeof _globalObj.applyCustomEffects === 'function') {
                _globalObj.applyCustomEffects(spawnedPiece, spawnedPiece.customDef);
            } else if (typeof applyCustomEffects === 'function') {
                applyCustomEffects(spawnedPiece, spawnedPiece.customDef);
            }
        }
        
        state.pieces.push(spawnedPiece);
    },
    morph: function(state, piece, settings) {
        const factoryName = settings.pieceType;
        
        let newPiece;
        if (factoryName === 'customPiece' && settings.customDef) {
            let adjustedMoves = JSON.parse(JSON.stringify(settings.customDef.moves));
            if (piece.color === 'black' && settings.customDef.flipForBlack !== false) {
                adjustedMoves = adjustedMoves.map(move => {
                    if (move.y !== undefined) move.y = -move.y;
                    if (move.offsetY !== undefined) move.offsetY = -move.offsetY;
                    if (move.x !== undefined) move.x = -move.x;
                    if (move.offsetX !== undefined) move.offsetX = -move.offsetX;
                    return move;
                });
            }
            let finalIcon = '';
            if (settings.customDef.imageUrl) {
                if (piece.color === 'black' && settings.customDef.blackImageUrl) {
                    finalIcon = settings.customDef.blackImageUrl;
                } else {
                    finalIcon = settings.customDef.imageUrl;
                }
            } else {
                finalIcon = piece.color + (_ceUnitImages[settings.customDef.imageName] || settings.customDef.imageName);
            }

            newPiece = {
                x: piece.x,
                y: piece.y,
                initialX: piece.initialX,
                initialY: piece.initialY,
                color: piece.color,
                moves: adjustedMoves,
                name: settings.customDef.name,
                icon: finalIcon,
                value: settings.customDef.value !== undefined ? settings.customDef.value : 3,
                posValue: settings.customDef.posValue !== undefined ? settings.customDef.posValue : 2,
                isCustom: true,
                customDef: settings.customDef,
                id: piece.id || ("morphed_" + Date.now() + "_" + Math.floor(Math.random() * 1000))
            };
            // Note: morph intentionally removes customDef to prevent infinite loops (see original comment)
            // Wait, we need customDef to render custom pieces correctly. We shouldn't remove it entirely if it's a custom piece,
            // we just need to ensure the morph effect itself doesn't infinite loop. Let's keep it.
        } else {
            const factoryFunc = _ceFindFactory(factoryName);
            
            if (typeof factoryFunc === 'function') {
                newPiece = factoryFunc(piece.color, piece.x, piece.y);
                newPiece.initialX = piece.initialX;
                newPiece.initialY = piece.initialY;
                newPiece.id = piece.id || ("morphed_" + Date.now() + "_" + Math.floor(Math.random() * 1000));
                delete newPiece.customDef;
            } else {
                console.error(`customEffects morph error: Factory function '${factoryName}' not found.`);
                return;
            }
        }
        
        // Replace the piece in state.pieces
        const index = state.pieces.indexOf(piece);
        if (index !== -1) {
            state.pieces[index] = newPiece;
        } else {
            state.pieces.push(newPiece);
        }
        
        if (state.pieceSelected === piece) {
            state.pieceSelected = newPiece;
        }
    },
    causeVictory: function(state, piece, settings) {
        const param = settings.pieceType; // Re-using pieceType to store 'You' or 'Enemy'
        if (param === 'You') {
            state.won = piece.color;
        } else {
            state.won = piece.color === 'white' ? 'black' : 'white';
        }
        
        if (piece.options && typeof piece.options.gameEndedEvent === 'function') {
            piece.options.gameEndedEvent(state.won);
        }
        console.log(state)
    },
    // Destroy the pieces around this one
    explode: function(state, piece, settings) {
        // Two bombs that catch each other must not trigger each other forever
        if (piece._exploding) return;
        piece._exploding = true;

        const radius = Math.max(1, parseInt(settings.radius) || 1);
        const { x, y } = piece;
        // The same square counts too: when this piece is taken, its attacker is standing on it
        const victims = state.pieces.filter(p => p !== piece && !p._exploding &&
            Math.abs(p.x - x) <= radius && Math.abs(p.y - y) <= radius &&
            _ceIsTarget(piece, p, settings.target));
        victims.forEach(victim => _ceDestroy(state, victim));

        delete piece._exploding;
    },
    // Remove this piece from the board. This is not a capture, so afterThisPieceTaken doesn't run
    destroySelf: function(state, piece) {
        const index = state.pieces.indexOf(piece);
        if (index !== -1) state.pieces.splice(index, 1);
    },
    // Destroy whatever stands on one square relative to this piece
    destroyAt: function(state, piece, settings) {
        const flip = piece.color === 'black' && settings.flipForBlack !== false;
        const targetX = piece.x + (settings.offsetX || 0) * (flip ? -1 : 1);
        const targetY = piece.y + (settings.offsetY || 0) * (flip ? 1 : -1);
        const victim = state.pieces.find(p => p !== piece && p.x === targetX && p.y === targetY &&
            _ceIsTarget(piece, p, settings.target));
        if (victim) _ceDestroy(state, victim);
    },
    // Leave a new piece on the square this piece just moved from
    spawnBehind: function(state, piece, settings, context) {
        const from = context && context.prevMove;
        if (!from || !_ceSquareExists(state, from.x, from.y) || _cePieceAt(state, from.x, from.y)) return;
        effects.spawn(state, piece, {
            pieceType: settings.pieceType,
            customDef: settings.customDef,
            offsetX: from.x - piece.x,
            offsetY: piece.y - from.y,
            flipForBlack: false
        });
    },
    // Go back to where the move started and put a new piece on the chosen square instead
    layPiece: function(state, piece, settings, context) {
        const from = context && context.prevMove;
        if (!from || _cePieceAt(state, from.x, from.y)) return;
        const offsetX = piece.x - from.x;
        const offsetY = from.y - piece.y;
        piece.x = from.x;
        piece.y = from.y;
        effects.spawn(state, piece, {
            pieceType: settings.pieceType,
            customDef: settings.customDef,
            offsetX: offsetX,
            offsetY: offsetY,
            flipForBlack: false
        });
    },
    // Take over the moves, look and value of the piece that was just captured
    copyCaptured: function(state, piece, settings, context) {
        const taken = context && context.enemyPiece;
        // Some pieces only have conditional moves. Copying those would leave this piece unable to move
        if (!taken || !taken.moves || !taken.moves.length) return;
        piece.moves = JSON.parse(JSON.stringify(taken.moves));
        piece.value = taken.value;
        piece.posValue = taken.posValue;
        // Uploaded images are full URLs without a color prefix, so there is no own-color version to switch to
        if (taken.icon && taken.icon.startsWith(taken.color)) {
            piece.icon = piece.color + taken.icon.slice(taken.color.length);
        }
    },
    // Turn every friendly piece of one type into another type
    transformAllies: function(state, piece, settings) {
        const allies = state.pieces.filter(p => {
            if (p === piece || p.color !== piece.color) return false;
            if (settings.targetCustomName) return p.name === settings.targetCustomName;
            return !p.name && p.icon === p.color + settings.targetImage;
        });
        allies.forEach(ally => effects.morph(state, ally, settings));
    }
};

// The hooks each effect can run on. Effects that aren't listed work on all of them.
// afterPlayerMove runs before a move is final (it can still be rejected), so nothing is destroyed there.
const effectHooks = {
    explode: ['afterPieceMove', 'afterThisPieceTaken', 'afterEnemyPieceTaken', 'afterEnemyPlayerMove'],
    destroySelf: ['afterPieceMove', 'afterEnemyPieceTaken', 'afterEnemyPlayerMove'],
    destroyAt: ['afterPieceMove', 'afterThisPieceTaken', 'afterEnemyPieceTaken', 'afterEnemyPlayerMove'],
    spawnBehind: ['afterPieceMove', 'afterEnemyPieceTaken'],
    layPiece: ['afterPieceMove'],
    copyCaptured: ['afterEnemyPieceTaken'],
    transformAllies: ['afterPieceMove', 'afterThisPieceTaken', 'afterEnemyPieceTaken', 'afterEnemyPlayerMove']
};

function applyCustomEffects(piece, customDef) {
    if (!customDef || !customDef.specialMoves) return;

    // Group by hook so that a piece can have several special moves on the same one.
    const movesByHook = {};
    customDef.specialMoves.forEach(specialMove => {
        const hookName = specialMove.hook;
        const effectDef = specialMove.effect;
        if (!hookName || !effectDef) return;

        // Support legacy single condition format or new array format
        const conditionsList = specialMove.condition ? (Array.isArray(specialMove.condition) ? specialMove.condition : [specialMove.condition]) : [];
        if (!movesByHook[hookName]) movesByHook[hookName] = [];
        movesByHook[hookName].push({ conditions: conditionsList, effect: effectDef });
    });

    Object.keys(movesByHook).forEach(hookName => {
        // Save the original hook if the piece already has one
        const originalHook = piece[hookName];

        // Create a self-contained stringified function body for JSONfn serialization
        // This avoids closure scope issues when the AI worker parses the state
        const wrapperString = `
            const currentHook = ${JSON.stringify(hookName)};
            const specialMoves = ${JSON.stringify(movesByHook[hookName])};

            const state = currentHook === 'afterEnemyPieceTaken' ? args[1] : args[0];
            const context = {
                enemyPiece: currentHook === 'afterEnemyPieceTaken' ? args[0] : undefined,
                prevMove: currentHook === 'afterEnemyPieceTaken' || currentHook === 'afterPieceMove' ? args[2] : undefined
            };

            let returnVal;
            const originalHookName = '_original_' + currentHook;
            if (typeof this[originalHookName] === 'function') {
                returnVal = this[originalHookName](...args);
            }
            
            // Re-resolve condition and effect functions from global scope during evaluation
            // WebWorkers use 'self', Node uses 'global', Browsers use 'window'
            const _globalObj = typeof window !== 'undefined' ? window : (typeof self !== 'undefined' ? self : global);
            
            for (const specialMove of specialMoves) {
                // An earlier effect may have destroyed or replaced this piece
                if (currentHook !== 'afterThisPieceTaken' && !state.pieces.includes(this)) break;

                let allConditionsMet = true;
                for (const condDef of specialMove.conditions) {
                    const condFunc = _globalObj.conditions[condDef.name];
                    if (!condFunc) {
                        console.error("customEffects error: Condition function not found:", condDef.name);
                    }
                    if (!condFunc || !condFunc(state, this, condDef.settings)) {
                        allConditionsMet = false;
                        break;
                    }
                }
                if (!allConditionsMet) continue;

                const effFunc = _globalObj.effects[specialMove.effect.name];
                if (effFunc) {
                    const effectReturn = effFunc(state, this, specialMove.effect.settings || {}, context);
                    if (effectReturn !== undefined) returnVal = effectReturn;
                } else {
                    console.error("customEffects error: Effect function not found:", specialMove.effect.name);
                }
            }
            
            // For hooks like afterPieceMove that require a truthy return value to validate the move
            if (returnVal === undefined && currentHook === 'afterPieceMove') {
                return true;
            }
            return returnVal;
        `;

        // Assign the original hook to a hidden property so the new function can access it
        if (typeof originalHook === 'function') {
            piece[`_original_${hookName}`] = originalHook;
        }

        // Evaluate the wrapper string into a real function and attach it without using eval
        piece[hookName] = new Function('...args', wrapperString);
    });
}

try {
    module.exports = {
        conditions,
        effects,
        effectHooks,
        applyCustomEffects
    };
} catch(err) {
    // Ignore in browser environment
}

const _globalEnv = typeof window !== 'undefined' ? window : (typeof self !== 'undefined' ? self : global);
if (_globalEnv) {
    _globalEnv.conditions = conditions;
    _globalEnv.effects = effects;
    _globalEnv.effectHooks = effectHooks;
    _globalEnv.applyCustomEffects = applyCustomEffects;
}