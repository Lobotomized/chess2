let memoizedSquares = {};
let memoizedPieces = {};
let lastRenderedMoveHistoryLength = 0;


// ---- Constant-time lookups (exactly the same results as the linear scans) ----
// Integer coordinates map to one number; anything else (undefined, -0 is fine,
// fractions, strings, NaN) returns -1 and the caller falls back to the scan.
function __coordKey(x, y) {
    return (Number.isInteger(x) && Number.isInteger(y) && x > -32768 && x < 32767 && y > -32768 && y < 32767)
        ? (x + 32768) * 65536 + (y + 32768) : -1;
}
// Board index, cached per board array. Boards are only ever rebuilt wholesale
// (length reset + push), so length + first/last square identity detects a change.
const __boardIndexCache = (typeof WeakMap !== 'undefined') ? new WeakMap() : null;
function __boardIndex(board) {
    let idx = __boardIndexCache.get(board);
    const len = board.length;
    if (idx && idx.len === len && idx.first === board[0] && idx.last === board[len - 1]) return idx;
    const map = new Map();
    for (let i = 0; i < len; i++) {
        const sq = board[i];
        const k = __coordKey(sq.x, sq.y);
        if (k >= 0 && !map.has(k)) map.set(k, sq); // first match, like the scan
    }
    idx = { len: len, first: board[0], last: board[len - 1], map: map };
    __boardIndexCache.set(board, idx);
    return idx;
}

function findSquareByXY(board,x,y){
    const k = __boardIndexCache && board.length > 16 ? __coordKey(x, y) : -1;
    if (k >= 0) {
        const sq = __boardIndex(board).map.get(k);
        // the index only holds squares with integer coordinates; a square with
        // other coordinates can never be === to an integer query, so a miss is exact
        if (sq === undefined || (sq.x === x && sq.y === y)) return sq;
    }
    for (let i = 0; i < board.length; i++) {
        if (board[i].x === x && board[i].y === y) return board[i];
    }
    return undefined;
 }

// Piece grid for one call during which no piece can move (the caller ensures
// that). Returns null if any piece has a coordinate a loose (==) comparison
// could treat specially; callers then use the original scans.
function __pieceGrid(pieces) {
    const map = new Map();
    for (let i = 0; i < pieces.length; i++) {
        const p = pieces[i];
        const px = p.x, py = p.y;
        if (px === undefined || py === undefined || px === null || py === null) continue; // never == an integer
        if (typeof px !== 'number' || typeof py !== 'number') return null;
        const k = __coordKey(px, py);
        if (k < 0) continue; // fractional/NaN/out of range: never equal to an integer query
        if (!map.has(k)) map.set(k, p);
    }
    return map;
}
// First piece at (x, y). strict: same as pieces.find(p => x === p.x && y === p.y)
// (pieceFromSquare / pieceFromXY); loose: same as pieces[findPieceByXY(pieces, x, y)] (==).
// For integer queries both agree with the grid; anything else uses the original scan.
function __pieceAt(grid, pieces, x, y, loose) {
    if (grid) {
        const k = __coordKey(x, y);
        if (k >= 0) return grid.get(k);
    }
    if (loose) {
        for (let i = 0; i < pieces.length; i++) { const p = pieces[i]; if (p.x == x && p.y == y) return p; }
        return undefined;
    }
    for (let i = 0; i < pieces.length; i++) { const p = pieces[i]; if (x === p.x && y === p.y) return p; }
    return undefined;
}


function revertGameState(state, targetLength) {
    if (targetLength === 0) {
        state.pieces = (typeof JSONfn !== 'undefined') ? JSONfn.parse(JSONfn.stringify(state.initialPieces)) : JSON.parse(JSON.stringify(state.initialPieces));
        state.board = (typeof JSONfn !== 'undefined') ? JSONfn.parse(JSONfn.stringify(state.initialBoard)) : JSON.parse(JSON.stringify(state.initialBoard));
        state.turn = 'white';
        state.moveHistory = [];
    } else {
        const targetMove = state.moveHistory[targetLength - 1];
        state.pieces = (typeof JSONfn !== 'undefined') ? JSONfn.parse(JSONfn.stringify(targetMove.snapshotPieces)) : JSON.parse(JSON.stringify(targetMove.snapshotPieces));
        state.turn = targetMove.snapshotTurn === 'white' ? 'black' : 'white';
        state.moveHistory = state.moveHistory.slice(0, targetLength);
    }
    
    if (typeof rpgState !== 'undefined') {
        rpgState.divinationUsed = true;
    }
    
    if (state.board) {
        state.board.forEach(sq => { sq.light = false; sq.specialLight = false; });
    }
    state.pieceSelected = undefined;
    
    lastRenderedMoveHistoryLength = 0;

    if (typeof renderMoveHistory === 'function') {
        renderMoveHistory(state);
    }
}

if (typeof window !== 'undefined') {
    window.revertGameState = revertGameState;
}

function renderMoveHistory(state) {
    if (typeof document === 'undefined') return;

    const containers = [
        document.getElementById('moveHistoryContainer'),
        document.getElementById('moveHistoryContainerDesktop'),
        document.getElementById('moveHistoryContainerMobile')
    ].filter(Boolean);
    
    const lists = [
        document.getElementById('moveHistoryList'),
        document.getElementById('moveHistoryListDesktop'),
        document.getElementById('moveHistoryListMobile')
    ].filter(Boolean);

    if (containers.length === 0 || lists.length === 0) return;

    if (!state.moveHistory || state.moveHistory.length === 0) {
        containers.forEach(container => {
            if (container.style.display !== 'none' || container.classList.contains('mobile-only') || container.classList.contains('desktop-only')) {
                // Don't force display flex on elements hidden by media queries, rely on CSS classes if they exist
                if (!container.classList.contains('mobile-only') && !container.classList.contains('desktop-only')) {
                    container.style.display = 'flex';
                }
            }
        });
        lists.forEach(list => {
            list.innerHTML = '<div style="text-align: center; color: var(--piece-black, #333); font-style: italic; padding: 10px;">No moves yet</div>';
        });
        lastRenderedMoveHistoryLength = 0;
        return;
    }

    if (lastRenderedMoveHistoryLength === state.moveHistory.length) {
        return; // No need to re-render if nothing changed
    }

    lastRenderedMoveHistoryLength = state.moveHistory.length;

    containers.forEach(container => {
        if (!container.classList.contains('mobile-only') && !container.classList.contains('desktop-only')) {
            container.style.display = 'flex';
        }
    });
    lists.forEach(list => list.innerHTML = '');

    let boardHeightY = 7;
            if (state.board && state.board.length > 0) {
                boardHeightY = Math.max(...state.board.map(sq => sq.y));
            }

            const reversedHistory = [...state.moveHistory].reverse();

            reversedHistory.forEach((move, index) => {
                const moveEntry = document.createElement('div');
                moveEntry.style.display = 'flex';
                moveEntry.style.flexDirection = 'row';
                moveEntry.style.alignItems = 'center';
                moveEntry.style.justifyContent = 'space-between';
                moveEntry.style.padding = '4px 8px';
                moveEntry.style.background = index % 2 === 0 ? 'rgba(255, 255, 255, 0.5)' : 'transparent';
                moveEntry.style.borderRadius = '6px';
                moveEntry.style.border = '1px solid var(--border-color, rgba(0,0,0,0.1))';
                moveEntry.style.color = 'var(--piece-black, #000)';

                const leftSide = document.createElement('div');
                leftSide.style.display = 'flex';
                leftSide.style.alignItems = 'center';
                leftSide.style.gap = '8px';

                const pieceImg = document.createElement('img');
                let iconSrc = move.piece;
                if (iconSrc) {
                    if(!iconSrc.includes('/')) iconSrc = '/static/lg/' + iconSrc;
                    if(!iconSrc.endsWith('.png') && !iconSrc.includes('.')) iconSrc += '.png';
                } else {
                    // fallback
                    iconSrc = '/static/lg/' + move.color + 'Pawn.png';
                }
                pieceImg.src = iconSrc;
                pieceImg.style.width = '24px';
                pieceImg.style.height = '24px';
                pieceImg.style.objectFit = 'contain';

                const moveNumber = document.createElement('span');
                moveNumber.style.fontWeight = 'bold';
                moveNumber.style.fontSize = '14px';
                moveNumber.innerText = (state.moveHistory.length - index) + '.';

                leftSide.appendChild(moveNumber);
                leftSide.appendChild(pieceImg);

                const rightSide = document.createElement('div');
                rightSide.style.display = 'flex';
                rightSide.style.alignItems = 'center';
                rightSide.style.gap = '8px';

                const moveText = document.createElement('div');
                moveText.style.fontSize = '14px';
                moveText.style.fontWeight = 'bold';
                moveText.style.fontFamily = "'Lilita One', cursive, sans-serif";

                const fromSquare = String.fromCharCode(97 + move.from.x) + ((boardHeightY - move.from.y) + 1);
                const toSquare = String.fromCharCode(97 + move.to.x) + ((boardHeightY - move.to.y) + 1);

                moveText.innerText = `${fromSquare} ➔ ${toSquare}`;

                rightSide.appendChild(moveText);

                const backwardsIndex = index + 1;
                if (typeof rpgState !== 'undefined' && rpgState && typeof RPGStats !== 'undefined' && RPGStats.divinationLevel > 0 && !rpgState.divinationUsed && !state.won) {
                    if (backwardsIndex <= RPGStats.divinationLevel * 2) {
                        const clockBtn = document.createElement('button');
                        clockBtn.innerHTML = '<img src="/static/bigMap/clockIcon.png" style="width: 24px; height: 24px; vertical-align: middle;">';
                        clockBtn.style.background = 'transparent';
                        clockBtn.style.border = 'none';
                        clockBtn.style.cursor = 'pointer';
                        clockBtn.title = 'Use Divination to revert to before this move';
                        clockBtn.onclick = async () => {
                            if(await showConfirm('Use Divination to go back to this move? (Once per battle)')) {
                                if (typeof revertGameState === 'function') {
                                    revertGameState(state, state.moveHistory.length - backwardsIndex);
                                }
                            }
                        };
                        rightSide.appendChild(clockBtn);
                    }
                }

                moveEntry.appendChild(leftSide);
                moveEntry.appendChild(rightSide);

                lists.forEach(list => {
                    // Clone the node so we can append it to multiple lists
                    const entryClone = moveEntry.cloneNode(true);
                    
                    // We need to re-attach the event listener since cloneNode doesn't copy JS events
                    if (entryClone.querySelector('button')) {
                        entryClone.querySelector('button').onclick = async () => {
                            if(await showConfirm('Use Divination to go back to this move? (Once per battle)')) {
                                if (typeof revertGameState === 'function') {
                                    revertGameState(state, state.moveHistory.length - backwardsIndex);
                                }
                            }
                        };
                    }
                    list.appendChild(entryClone);
                });
            });
        }

function findCopyPieceByXY(pieces,x,y){
    return pieces.find((piece) => {
        return piece.x == x && piece.y == y;
    })
}


function findPieceByXY(pieces,x,y){
    let index =  pieces.findIndex((piece) => {
         return piece .x == x && piece.y == y;
     })
     return index
 }




 function checkEmptyHorizontalBetween(state,pieceOne, pieceTwo){

    let direction = false;
    let checker = true;
    let actor = pieceOne
    
    if(pieceOne.x > pieceTwo.x){
        direction = true;
    }
    let distance = 0;

    if(direction){
        distance = pieceOne.x - pieceTwo.x;
    }
    else{
        distance = pieceTwo.x - pieceOne.x;
        actor = pieceTwo
    }
    distance -=1;
    while(distance > 0){            
        if(state.pieces[findPieceByXY(state.pieces,actor.x-distance, actor.y)]){
            checker = false;
        }
        distance--;
    }
    return checker;
}


function giveOppositeColor (color){
    if(color == 'white'){
        return 'black'
    }
    else if(color == 'black'){
        return 'white'
    }
}

function areYouChecked (state,enemyColor,me){
    for (let i = state.pieces.length - 1; i >= 0; i--) {
        const piece = state.pieces[i]
        let tempMoves = [];
        if (piece.conditionalMoves) {
            if(typeof piece.conditionalMoves === 'string'){
                let midObj = {conditionalMoves:piece.conditionalMoves}
               piece.conditionalMoves = JSONfnHelper.parse(JSONfnHelper.stringify(midObj)).conditionalMoves;
            }
            // Only enemy pieces' moves are inspected below. Friendly pieces'
            // conditionalMoves results were never used (their only side effect,
            // the classic King's pre-selection highlight, is not read here).
            if (piece.color == enemyColor) {
                tempMoves = piece.conditionalMoves(state);
            }
        }
        if (piece.color != enemyColor) continue;
        const allMoves = tempMoves.length ? [...piece.moves, ...tempMoves] : piece.moves;
        for(let ii = allMoves.length-1; ii>=0; ii--){
            const move = allMoves[ii];
            {
                if ((move.type == 'absolute' || move.type == 'takeMove') && !move.impotent) {
                    if(piece.x + move.x == me.x && piece.y + move.y == me.y){
                        return true;
                    }
                }
                else if (move.type == 'blockable' && !move.impotent) {
                    if (move.repeat) {
                        const limit = move.limit || 100;
                        const offsetX = move.offsetX || 0;
                        const offsetY = move.offsetY || 0;
                        if(blockableCheck(state, move.x, move.y, piece.x + offsetX, piece.y + offsetY, move, limit, me) == 'block'){
                            return true;
                        }
                    }
                }
            }
        }
    }

    return false

}

function areYouCheckedWithoutTempMoves(state,enemyColor,me, flag){
    // Pure query (blockableCheck has no side effects), so it can stop at the
    // first attacker and skip non-enemy pieces without changing the result.
    const pieces = state.pieces;
    let grid; // built on the first ray; nothing can move a piece during this call
    for (let i = pieces.length - 1; i >= 0; i--) {
        const piece = pieces[i]
        if (piece.color != enemyColor) continue;
        const moves = piece.moves;
        for(let ii = moves.length-1; ii>=0; ii--){
            const move = moves[ii];
            if ((move.type == 'absolute' || move.type == 'takeMove') && !move.impotent) {
                if(piece.x + move.x == me.x && piece.y + move.y == me.y){
                    return true;
                }
            }
            else if (move.type == 'blockable' && !move.impotent) {
                if (move.repeat) {
                    const limit = move.limit || 100;
                    const offsetX = move.offsetX || 0;
                    const offsetY = move.offsetY || 0;
                    if (grid === undefined) grid = __pieceGrid(pieces);
                    if(blockableCheck(state, move.x, move.y, piece.x + offsetX, piece.y + offsetY, move, limit, me,'rokado', undefined, grid) == 'block'){
                        return true;
                    }
                }
            }
        }
    }

    return false

}

function isPositionAttacked(state,myColor,x,y){
    let enemyColor = 'white';
    if(myColor == 'white'){
        enemyColor = 'black'
    }
    if(areYouCheckedWithoutTempMoves(state,enemyColor,{x:x,y:y,color:myColor}, 'rokado')){
        return true;
    }
    return false;
}

function isPositionAttackedWithTempMoves(state,myColor,x,y){
    let enemyColor = 'white';
    if(myColor == 'white'){
        enemyColor = 'black'
    }
    if(areYouChecked(state,enemyColor,{x:x,y:y,color:myColor}, 'rokado')){
        return true;
    }
    return false;
}

function isRoadAttacked(state,enemyColor,pointOne,pointTwo){
    let direction = false;
    let checker = false;
    let actor = pointOne

    let myColor = 'white';
    if(enemyColor == 'white'){
        myColor = 'black'
    }
    
    if(pointOne.x > pointTwo.x){
        direction = true;
    }
    let distance = 0;

    if(direction){
        distance = pointOne.x - pointTwo.x;
    }
    else{
        distance = pointTwo.x - pointOne.x;
        actor = pointTwo
    }
    for(let c = distance-1; c > 0; c--){
        if(areYouCheckedWithoutTempMoves(state,enemyColor,{x:actor.x-c,y:actor.y,color:myColor}, 'rokado')){
            return true; // pure query: the first attacked square decides
        }

    }
    return checker;
}

function pieceFromSquare(square, pieces) {
    const piece = pieces.find((p) => {
        return square.x === p.x && square.y === p.y;
    })  

    return piece;
}

function blockableCheck(state, powerX, powerY, x, y, move, limit,myPiece, flag,counter, grid) {
    let toReturn;
    let missedSquareX = move.missedSquareX;
    let missedSquareY = move.missedSquareY
    if (limit === 0) {
        return;
    }
    const square = findSquareByXY(state.board,powerX+x,powerY+y)

    if (!square) {
        return;
    }// If such a square does not exist return undefined
    let directionX = 0;
    if (powerX < 0) {
        directionX = -1;
    }
    else if (powerX > 0) {
        directionX = 1;
    }

    let directionY = 0;
    
    if (powerY < 0) {
        directionY = -1;
    }
    else if (powerY > 0) {
        directionY = 1;
    }
    else { 
        directionY = 0;
    }

    if(!move.missedSquareX){
        missedSquareX = 0;
    }
    if(!move.missedSquareY){
        missedSquareY = 0;
    }

    const secondPiece = __pieceAt(grid, state.pieces, x+powerX, y + powerY, true) // The piece on the attacked square (first match, loose ==)
    //Find the direction in which we are going
    if (!secondPiece && !(x+powerX == myPiece.x && y+powerY == myPiece.y)) {
        //If there is  no such piece continue
        return blockableCheck(state, powerX+directionX+missedSquareX, powerY+directionY+missedSquareY, x, y, move, limit - 1, myPiece,flag,counter+1, grid)
    }
    else{
        if(secondPiece){
            if(secondPiece.x == myPiece.x && secondPiece.y == myPiece.y){
                toReturn = 'block';
                return 'block'
            }
        }
        else{
            if(x+powerX == myPiece.x && y+powerY == myPiece.y){
                toReturn = 'block'
                return 'block'
            }
        }

    }
    return toReturn
}


function getParams (url) {
    var params = {};
    var parser = document.createElement('a');
    parser.href = url;
    var query = parser.search.substring(1);
    var vars = query.split('&');
    for (var i = 0; i < vars.length; i++) {
        var pair = vars[i].split('=');
        params[pair[0]] = decodeURIComponent(pair[1]);
    }
    return params;
};


function checkRemi(state){
    let yourPieces = state.pieces.filter((piece) => {
        return piece.color === state.turn;
    })
    let i = yourPieces.length -1;
    let isItRemi = true;
    while(i >= 0){
        lightBoardFE(yourPieces[i],state,'counted');

        let availableSquares = state.board.filter((sq) => {
            return sq.counted;
        });

        if(availableSquares.length){
            isItRemi = false;
            i = -1;
        }
        i--;
    }
    if(!yourPieces.length){
        isItRemi = false;
    }

    return isItRemi;
}

function getSinglePlayerGame() {
    const g = new newGame({
        baseState: {
            //Starting State
            gameType:'classic',
            board: [],
            pieceSelected: undefined,
            turn: 'white',
            white: undefined,
            black: undefined,
            whiteRace:undefined,
            blackRace: undefined,
            whiteClock: 6000,
            blackClock: 6000,
            pieces: [],
            won: undefined,
            message:'',
            started:false,
            recordMoves: true,
            gameRecordId: Date.now() + '_' + Math.random(),
            gameMetadata: {
                mode: window.location.href.includes('rpg') ? 'rpg' : (getParams(window.location.href).gameType ? 'campaign' : 'hotseat'),
                vsBot: window.location.href.includes('rpg') ? true : (getParams(window.location.href).AIColor !== undefined && getParams(window.location.href).AIColor !== 'none')
            }
        },
        moveFunction: function (player, move, state) {
            if(state.turn == 'menu'){

                    if(player.ref == state.white){
                        if(move.x == 1  && move.y == 1){
                            state.whiteRace = 'classic'
                        }
                        else if(move.x === 1 && move.y ==2){
                            state.whiteRace = 'medieval'
                        }
                        else if(move.x === 1 && move.y ==3){
                            state.whiteRace = 'bug'
                        }
                    }
                    else if(player.ref == state.black){
                        if(move.x  == 1 && move.y == 1){
                            state.blackRace = 'classic'
                        }
                        else if(move.x == 1 && move.y == 2){
                            state.blackRace = 'medieval'
                        }
                        else if(move.x === 1 && move.y ==3){
                            state.blackRace = 'bug'
                        }
                    }

                if(state.whiteRace && state.blackRace){
                    state.turn = 'white'
                    if (state.gameType === 'morphingRaceChoiceChess') {
                        morphingRaceChoiceChess(state, state.whiteRace, state.blackRace);
                    } else if (state.gameType === 'rpgArmyChess') {
                        rpgArmyChess(state, state.whiteRace, state.blackRace, 25);
                    } else {
                        raceChoiceChess(state,state.whiteRace,state.blackRace)
                    }
                }
            }   
            else{
                const cont = checkTurn(state, player.ref);
                if (!cont) {
                    return
                }
                if(state.on){
                    return;
                }
                if (state.pieceSelected) {
                    if (playerMove(move, state)) {
                        if(state.specialOnMoveEffects && state.specialOnMoveEffects.length){
                            state.specialOnMoveEffects.forEach((effect) => {
                                effect(state);
                            })
                        }
                        changeTurn(state)
                        if(!state.won && checkRemi(state)){
                            state.won = 'tie'
                            if(state.specialOnDrawEffects){
                                state.specialOnDrawEffects.forEach((effect) => {
                                    effect(state);
                                })
                            }
                            return;
                        }

                        for (let i = state.pieces.length - 1; i >= 0; i--) {
                            if(state.pieces[i].color ==  state.turn){
                                if (state.pieces[i].afterEnemyPlayerMove) {
                                    state.pieces[i].afterEnemyPlayerMove(state, playerMove)
                                }
                            }
                        }
                    }
                    else {
                        closeLights(state.board);
                        state.pieceSelected = undefined;
                    }
                }
                else {
                    selectPiece(move, state)
                    if (state.pieceSelected) {
                        lightBoardFE(state.pieceSelected, state)
                    }
                }
            }
        },
        maxPlayers: 2, // Number of Players you want in a single game

        statePresenter: function (copyState, playerRef) {
            let search = {x:undefined,y:undefined}
            copyState.playerRef = playerRef;
            if(!copyState.blackRace || !copyState.whiteRace){
                if(copyState.black == playerRef){
                    if(copyState.blackRace == 'medieval'){
                        search.x = 1;
                        search.y = 2;
                    }
                    else if(copyState.blackRace == 'classic'){
                        search.x = 1;
                        search.y = 1;
                    }
                    else if(copyState.blackRace == 'bug'){
                        search.x = 1;
                        search.y = 3;
                    }
                }
                else{
                    if(copyState.whiteRace == 'medieval'){
                        search.x = 1;
                        search.y = 2;
                    }
                    else if(copyState.whiteRace == 'classic'){
                        search.x = 1;
                        search.y = 1;
                    }
                    else if(copyState.whiteRace == 'bug'){
                        search.x = 1;
                        search.y = 3;
                    }
                }
            }
            copyState.board.forEach((sq) => {
                if(sq.x == search.x && sq.y == search.y){
                    sq.light = true;
                }
            })
            if (checkTurn(copyState, playerRef)) {
                copyState.yourTurn = true;

                return copyState
            }

            copyState.yourTurn = false;
            return copyState;

        },
        timeFunction: function (state) {
            
            if(state.gameType == 'raceChoiceChess'){
                if(state.blackRace && state.whiteRace){
                    if (state.turn == 'white') {
                        state.whiteClock -= 1;
                        if (state.whiteClock < 0) {
                            state.won = 'black'
                        }
                        return
                    }
            
                    state.blackClock -= 1;
                    if (state.blackClock < 0) {
                        state.won = 'white'
                    }
                    return
                }
            }
            else{
                if (state.turn == 'white') {
                    state.whiteClock -= 1;
                    if (state.whiteClock < 0) {
                        state.won = 'black'
                    }
                    return
                }
        
                state.blackClock -= 1;
                if (state.blackClock < 0) {
                    state.won = 'white'
                }
                return
            }
        },
        exitFunction: function(state,playerRef){
            io.emit(lobby.games)

            if(state.white == playerRef){
                state.won = 'black'
            }
            else{
                state.won = 'white'
            }
        },
        connectFunction: function (state, playerRef) {
            const roomData = {mode:'raceChoiceChess'}
            if (!state.white) {
                state.white = playerRef;
            }
            else if (!state.black) {
                state.black = playerRef;
                if(roomData.mode == 'minichess'){
                    state.gameType = 'minichess'
                    miniChess(state.pieces, state.board);
                }
                else if(roomData.mode == 'randomchess' || roomData.mode == 'randomChess'){
                    state.gameType = 'randomchess'
                    randomChess(state.pieces,state.board)
                }
                else if(roomData.mode == 'catchthedragon'){
                    state.gameType = 'catchthedragon'
                    catchTheDragon(state.pieces,state.board)
                }
                else if(roomData.mode == 'mongolianChess'){
                    state.gameType = 'mongolianChess'
                    mongolianChess(state.pieces,state.board)
                }
                else if(roomData.mode == 'classicChess'){
                    state.gameType = 'classiChess'
                    classicChess(state.pieces,state.board)
                }
                else if(roomData.mode == 'raceChess'){
                    state.gameType = 'raceChess'
                    raceChess(state.pieces,state.board)
                }
                else if(roomData.mode == 'raceChoiceChess'){
                    state.pieces.length = 0;
                    state.board.length = 0;
                    for (let x = 0; x <= 7; x++) {
                        for (let y = 0; y <= 7; y++) {
                                state.board.push({ light: false, x: x, y: y })
                        }
                    }

                    state.pieces.push(kingFactory('white',1,1), hatFactory('white',1,2), shroomFactory('white', 1, 3))
                    state.gameType = 'raceChoiceChess'
                    state.turn = 'menu'
                }
                else if(roomData.mode == 'morphingRaceChoiceChess'){
                    state.pieces.length = 0;
                    state.board.length = 0;
                    for (let x = 0; x <= 7; x++) {
                        for (let y = 0; y <= 7; y++) {
                                state.board.push({ light: false, x: x, y: y })
                        }
                    }

                    state.pieces.push(kingFactory('white',1,1), hatFactory('white',1,2), shroomFactory('white', 1, 3))
                    state.gameType = 'morphingRaceChoiceChess'
                    state.turn = 'menu'
                }
                else if(roomData.mode == 'customMap'){
                    state.gameType = 'customMap';
                    state.customGameId = roomData.customGameId;
                    state.board.length = 0;
                    state.pieces.length = 0;
                    
                    let MapModel, pDefs, applyEffectsFunc;
                    if (typeof module !== 'undefined' && module.exports) {
                        MapModel = require('./models/map');
                        pDefs = require('./pieceDefinitions.js');
                        applyEffectsFunc = require('./customEffects.js').applyCustomEffects;
                    }
                    
                    if (MapModel) {
                        MapModel.findById(state.customGameId).then(json => {
                            if (!json) return;
                            const thePieces = json.pieces.map((piece) => {
                                if (piece.isCustom) {
                                    let adjustedMoves = JSON.parse(JSON.stringify(piece.customDef.moves));
                                    if (piece.color === 'black' && piece.customDef.flipForBlack !== false) {
                                        adjustedMoves = adjustedMoves.map(move => {
                                            if (move.y !== undefined) move.y = -move.y;
                                            if (move.offsetY !== undefined) move.offsetY = -move.offsetY;
                                            if (move.x !== undefined) move.x = -move.x;
                                            if (move.offsetX !== undefined) move.offsetX = -move.offsetX;
                                            return move;
                                        });
                                    }
                                    let pieceIcon = piece.color + piece.pieceType;
                                    if (piece.customDef.imageUrl) {
                                        if (piece.color === 'black' && piece.customDef.blackImageUrl) {
                                            pieceIcon = piece.customDef.blackImageUrl;
                                        } else {
                                            pieceIcon = piece.customDef.imageUrl;
                                        }
                                    }
                                    const newPiece = {
                                        x: piece.x, y: piece.y, initialX: piece.x, initialY: piece.y, color: piece.color,
                                        moves: adjustedMoves, name: piece.customDef.name, icon: pieceIcon,
                                        value: piece.customDef.value !== undefined ? piece.customDef.value : 3,
                                        posValue: piece.customDef.posValue !== undefined ? piece.customDef.posValue : 2,
                                        isCustom: true,
                                        customDef: piece.customDef
                                    };
                                    
                                    if (typeof applyEffectsFunc === 'function') {
                                        applyEffectsFunc(newPiece, piece.customDef);
                                    }
                                    return newPiece;
                                }
                                let pieceString = piece.pieceType.slice(0, -4).toLowerCase() + 'Factory';
                                if (pDefs && pDefs[pieceString]) {
                                    return pDefs[pieceString](piece.color, piece.x, piece.y);
                                } else {
                                    console.error("Factory not found:", pieceString);
                                }
                            });
                            state.board.push(...json.squares);
                            state.pieces.push(...thePieces.filter(p => p));
                        }).catch(err => console.error('Error loading custom map:', err));
                    }
                }
            }
        },
        rooms:true,
        delay: 100
    })
    return g;
}

function getMaxX(arr,x) {
    return arr.reduce((max, p) => p[x] > max ? p[x] : max, arr[0][x]);
}

function drawWhiteSquare(x, y, size) {
    if(size == undefined){
        size = 50;
    }
    ctx.fillStyle = whiteSquareColor;

    ctx.beginPath();
    ctx.fillRect(x, y, size, size);
    ctx.stroke();

    ctx.fillStyle = whiteSquareColor;

    ctx.beginPath();
    ctx.fillRect(x+1, y+1, size-2, size-2);
    ctx.stroke();
}

function drawColoredSquare(x, y, color, size) {
    ctx.fillStyle = color;

    ctx.beginPath();
    ctx.fillRect(x, y, size, size);
    ctx.stroke();

    ctx.fillStyle = color;

    ctx.beginPath();
    ctx.fillRect(x+1, y+1, size-2, size-2);
    ctx.stroke();
}

function drawBlackSquare(x, y, size) {
    if(size == undefined){
        size = 50;
    }
    ctx.fillStyle = blackSquareColor;

    ctx.beginPath();
    ctx.fillRect(x, y, size, size);
    ctx.stroke();

    ctx.fillStyle = blackSquareColor;

    ctx.beginPath();
    ctx.fillRect(x+1, y+1, size-2, size-2);
    ctx.stroke();
}

function drawLightedSquare(x, y, size) {
    if(size == undefined){
        size = 50;
    }
    ctx.fillStyle = lightedSquareColor;

    ctx.beginPath();
    ctx.fillRect(x, y, size, size);
    ctx.stroke();
    ctx.fillStyle = lightedSquareColor;

    ctx.beginPath();
    ctx.fillRect(x+1, y+1, size-2, size-2);
    ctx.stroke();
}

function getMousePos(canvas, evt) {
    var rect = canvas.getBoundingClientRect();
    var scaleX = canvas.width / rect.width;
    var scaleY = canvas.height / rect.height;

    var clientX = evt.clientX;
    var clientY = evt.clientY;

    if (evt.touches && evt.touches.length > 0) {
        clientX = evt.touches[0].clientX;
        clientY = evt.touches[0].clientY;
    } else if (evt.changedTouches && evt.changedTouches.length > 0) {
        clientX = evt.changedTouches[0].clientX;
        clientY = evt.changedTouches[0].clientY;
    }

    return {
      x: (clientX - rect.left) * scaleX,
      y: (clientY - rect.top) * scaleY
    };
}


function pieceFromXY(x,y, pieces) {
    const piece = pieces.find((p) => {
        return x === p.x && y === p.y;
    })

    return piece;
}


function lightBoardFE(piece, state, flag,blockedFlag, minimal) {
    if (!flag) {
        flag = 'light'
    }
    closeLights(state.board, flag);
    if (!piece) {
        return;
    }
    let tempMoves = null;
    
    if (piece.conditionalMoves) {
        if(typeof piece.conditionalMoves === 'string'){
            let midObj = {conditionalMoves:piece.conditionalMoves}
           piece.conditionalMoves = JSONfnHelper.parse(JSONfnHelper.stringify(midObj)).conditionalMoves;
        }

        tempMoves = piece.conditionalMoves(state);
    }
    
    const moves = piece.moves;
    const movesLen = moves.length;
    // Lighting only reads pieces, so one position->piece grid serves the whole call.
    const grid = __pieceGrid(state.pieces);
    
    // Process regular moves
    for (let i = 0; i < movesLen; i++) {
        processMove(moves[i], piece, state, flag, blockedFlag, minimal, grid);
    }
    
    // Process conditional moves if any
    if (tempMoves) {
        const tempLen = tempMoves.length;
        for (let i = 0; i < tempLen; i++) {
            processMove(tempMoves[i], piece, state, flag, blockedFlag, minimal, grid);
        }
    }
}

function processMove(move, piece, state, flag, blockedFlag, minimal, grid) {
    if (move.type == 'absolute') {
            const square = findSquareByXY(state.board, piece.x + move.x, piece.y + move.y);
            if (square) {
                const innerPiece = __pieceAt(grid, state.pieces, square.x, square.y, false)
                if (innerPiece) {
                    if (innerPiece.color != piece.color && !move.impotent) {
                        let checkForEnemies = innerPiece.color != piece.color && !move.friendlyPieces && !move.impotent;
                        let checkForFriends = innerPiece.color === piece.color && move.friendlyPieces && !move.impotent;
                        if ((checkForFriends || checkForEnemies) && !move.impotent) {
                            square[flag] = true;
                        }    
                    }
                    else{
                        square[blockedFlag] = true;
                    }
                }
                else if (!innerPiece) {
                    square[flag] = true;
                }
            }
        }
        else if (move.type == 'allMine') {
            const boardLen = state.board.length;
            for (let i = 0; i < boardLen; i++) {
                const square = state.board[i];
                const innerPiece = __pieceAt(grid, state.pieces, square.x, square.y, false);
                if (innerPiece) {
                    if (innerPiece.color == piece.color && innerPiece.icon != piece.icon) {
                        square[flag] = true;
                    }
                }
            }
        }
        else if (move.type == 'takeMove') {
            const square = findSquareByXY(state.board, piece.x + move.x, piece.y + move.y);
            if (square) {
                const innerPiece = __pieceAt(grid, state.pieces, square.x, square.y, false)

                if (innerPiece) {
                    let checkForEnemies = innerPiece.color != piece.color && !move.friendlyPieces;
                    let checkForFriends = innerPiece.color === piece.color && move.friendlyPieces;

                    if ((checkForFriends || checkForEnemies) && !move.impotent) {
                        square[flag] = true;
                    }
                }
                else{
                    square[blockedFlag] = true;
                }
            }
        }
        else if (move.type == 'blockable') {
            if (move.repeat) {
                const limit = move.limit || 100;
                const offsetX = move.offsetX || 0;
                const offsetY = move.offsetY || 0;
                const properties = {
                    state:state,
                    powerX:move.x,
                    powerY:move.y,
                    x:piece.x+offsetX,
                    y:piece.y+offsetY,
                    move:move,
                    limit:limit,
                    flag:flag,
                    secondFlag:blockedFlag,
                    missedSquareX:move.missedSquareX,
                    missedSquareY:move.missedSquareY,
                    minimal:minimal,
                    operatedPiece:piece,
                    offsetX:offsetX,
                    offsetY:offsetY,
                    grid:grid
                }
                blockableSpecialFunction(properties);
            }
        }
}

function blockableSpecialFunction(properties) {
    let {state, powerX, powerY, x, y, move, limit, flag,secondFlag,operatedPiece,offsetX,offsetY} = properties;
    let missedSquareX = properties.missedSquareX;
    let missedSquareY = properties.missedSquareY;
    /*
    properties

        state:state,
        powerX:move.x,
        powerY:move.y,
        x:piece.x+offsetX,
        y:piece.y+offsetY,
        move:move,
        limit:limit,
        flag:flag,
        blockedFlag:blockedFlag,
        missedSquareX:missedSquareX,
        missedSquareY:missedSquareY

    */

    if (!flag) {
        flag = 'light'
    }
    if (limit === 0) {
        return;
    }
    
    
    if(!missedSquareX){
        missedSquareX = 0;
    }

    if(!missedSquareY){
        missedSquareY = 0;
    }
    const square = findSquareByXY(state.board,powerX+x,powerY+y)

    if (!square) {
        return;
    }
    const piece = __pieceAt(properties.grid, state.pieces, square.x, square.y, false)

    let directionX = 0;
    if (powerX < 0) {
        directionX = -1;
    }
    else if (powerX > 0) {
        directionX = 1;
    }

    let directionY = 0;

    if (powerY < 0) {
        directionY = -1;
    }
    else if (powerY > 0) {
        directionY = 1;
    }
    else {
        directionY = 0;
    } 


    if (!piece) {
        square[flag] = true;
        const props = {
            state:state,
            powerX:powerX+ directionX+missedSquareX,
            powerY:powerY+ directionY+missedSquareY,
            x:x,
            y:y,
            move:move,
            limit:limit-1,
            flag:flag,
            secondFlag:secondFlag,
            missedSquareX:missedSquareX,
            missedSquareY:missedSquareY,
            minimal:properties.minimal,
            operatedPiece:operatedPiece,
            offsetX:offsetX,
            offsetY:offsetY,
            grid:properties.grid
        }

        blockableSpecialFunction(props)
    }
    else if((piece.color != operatedPiece.color  && !move.friendlyPieces || piece.color === operatedPiece.color  && move.friendlyPieces) && properties.minimal  && !move.impotent){
        square[flag] = true;
    }
    else if (piece && !move.impotent && !properties.minimal) {
        let selectedPiece = __pieceAt(properties.grid, state.pieces, x-offsetX, y-offsetY, false)
        // let checkForEnemies = innerPiece.color != piece.color && !move.friendlyPieces;
        // let checkForFriends = innerPiece.color === piece.color && move.friendlyPieces;
        // square[flag] = true;

        
        if(selectedPiece){
            if(!(selectedPiece.color == piece.color && !move.friendlyPieces || selectedPiece.color != piece.color && move.friendlyPieces) ){
                if(secondFlag){

                    square[secondFlag] = true;
                }
                square[flag] = true;
            }
        }
        if(secondFlag){
            square[flag] = true;
            const props = {
                state:state,
                powerX:move.x+ directionX+missedSquareX,
                powerY:move.y+ directionY+missedSquareY,
                x:x,
                y:y,
                move:move,
                limit:limit-1,
                flag:secondFlag,
                missedSquareX:missedSquareX,
                missedSquareY:missedSquareY,
                minimal:properties.minimal,
                operatedPiece:operatedPiece,
                grid:properties.grid
            }
            blockableSpecialFunction(props)
        }
    }

    return;
}

function closeLights(board, flag) {
    if (!flag) {
        flag = 'light'
    }
    if(board){
        board.forEach((square) => {
            square[flag] = false;
        })
    }

}

function reverseNumber(number,size){
    let sizePlusOne = size;
    return (number - sizePlusOne)*-1
}

function getColorPieces(pieces,color){
    const myPieces = pieces.filter((piece) => {
        if(color === piece.color){
            return true;
        }
    })

    return myPieces
}


function copyLinkToClipboard(){
    navigator.clipboard.writeText(window.location)
}

function returnPieceWithColor(x,y,color,state){
    return state.pieces.find((el) => {
        return el.x === x && el.y === y && el.color === color;
    })
}

function conditionalSplice(array,index){
    if(index> -1){
        array.splice(index,1)
    }
}

function conditionalSpliceWithBonus(state,index,color){

    if(index> -1){
        if(state.pieces[index].afterThisPieceTaken){
            state.pieces[index].afterThisPieceTaken(state);
        }
        if(state.pieces[index].color != color || !color){
            state.pieces.splice(index,1)
        }
    }
}

function pieceAroundMe(state,aroundWhat,pieceTypeIcon){
    let gore =  state.pieces[findPieceByXY(state.pieces,aroundWhat.x,aroundWhat.y+1)]?.icon?.includes(pieceTypeIcon) && aroundWhat.color === state.pieces[findPieceByXY(state.pieces,aroundWhat.x,aroundWhat.y+1)]?.color;
    let dolu = state.pieces[findPieceByXY(state.pieces,aroundWhat.x,aroundWhat.y-1)]?.icon?.includes(pieceTypeIcon) && aroundWhat.color === state.pieces[findPieceByXY(state.pieces,aroundWhat.x,aroundWhat.y-1)]?.color;
    let lqvo = state.pieces[findPieceByXY(state.pieces,aroundWhat.x+1,aroundWhat.y)]?.icon?.includes(pieceTypeIcon)&& aroundWhat.color === state.pieces[findPieceByXY(state.pieces,aroundWhat.x+1,aroundWhat.y)]?.color;
    let dqsno = state.pieces[findPieceByXY(state.pieces,aroundWhat.x-1,aroundWhat.y)]?.icon?.includes(pieceTypeIcon) && aroundWhat.color === state.pieces[findPieceByXY(state.pieces,aroundWhat.x-1,aroundWhat.y)]?.color;;
    let lqvoGore = state.pieces[findPieceByXY(state.pieces,aroundWhat.x+1,aroundWhat.y+1)]?.icon?.includes(pieceTypeIcon)&& aroundWhat.color === state.pieces[findPieceByXY(state.pieces,aroundWhat.x+1,aroundWhat.y+1)]?.color;;
    let dqsnoGore = state.pieces[findPieceByXY(state.pieces,aroundWhat.x-1,aroundWhat.y+1)]?.icon?.includes(pieceTypeIcon)&& aroundWhat.color === state.pieces[findPieceByXY(state.pieces,aroundWhat.x-1,aroundWhat.y+1)]?.color;
    let lqvoDolu = state.pieces[findPieceByXY(state.pieces,aroundWhat.x+1,aroundWhat.y-1)]?.icon?.includes(pieceTypeIcon)&& aroundWhat.color === state.pieces[findPieceByXY(state.pieces,aroundWhat.x+1,aroundWhat.y-1)]?.color;;
    let dqsnoDolu = state.pieces[findPieceByXY(state.pieces,aroundWhat.x-1,aroundWhat.y-1)]?.icon?.includes(pieceTypeIcon)&& aroundWhat.color === state.pieces[findPieceByXY(state.pieces,aroundWhat.x-1,aroundWhat.y-1)]?.color;;
    
    return gore || dolu || lqvo || dqsno || lqvoGore || dqsnoGore || lqvoDolu || dqsnoDolu;
}

function cyborgTeleport(state,me,toReturn){
    let piece = returnPieceWithColor(me.x+0,me.y-1,me.color,state);
    if(piece && piece?.icon != me.icon){
        toReturn.push({ type: 'takeMove', x: 0, y: -1, friendlyPieces:true })
    }
    piece = returnPieceWithColor(me.x+0,me.y+1,me.color,state)
    if(piece && piece?.icon != me.icon){
        toReturn.push({ type: 'takeMove', x: 0, y: 1, friendlyPieces:true })
    }
    piece = returnPieceWithColor(me.x+1,me.y-1,me.color,state)
    if(piece && piece?.icon != me.icon){
        toReturn.push({ type: 'takeMove', x: 1, y: -1, friendlyPieces:true })
    }
    piece = returnPieceWithColor(me.x+1,me.y+1,me.color,state)
    if(piece && piece?.icon != me.icon){
        toReturn.push({ type: 'takeMove', x: 1, y: 1, friendlyPieces:true })
    }
    piece = returnPieceWithColor(me.x+1,me.y+0,me.color,state)
    if(piece && piece?.icon != me.icon){
        toReturn.push({ type: 'takeMove', x: 1, y: 0, friendlyPieces:true })
    }
    piece = returnPieceWithColor(me.x-1,me.y+0,me.color,state)
    if(piece && piece?.icon != me.icon){
        toReturn.push({ type: 'takeMove', x: -1, y: 0, friendlyPieces:true })
    }
    piece = returnPieceWithColor(me.x-1,me.y-1,me.color,state)

    if(piece && piece?.icon != me.icon){
        toReturn.push({ type: 'takeMove', x: -1, y:-1, friendlyPieces:true })
    }
    piece = returnPieceWithColor(me.x-1,me.y+1,me.color,state)

    if(piece && piece?.icon != me.icon){
        toReturn.push({ type: 'takeMove', x: -1, y: 1, friendlyPieces:true })
    }
}

function getRndInteger(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
}

function formatTime(ticks) {
    const totalSeconds = Math.max(0, Math.floor(ticks / 10));
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
}

var posValue = [
    0.1,
    0.5,
    1,
    2,
    3,
    4
]

var JSONfnHelper = (typeof JSONfn !== 'undefined') ? JSONfn : {};

JSONfnHelper.stringify = function(obj) {
    return JSON.stringify(obj,function(key, value){
            return (typeof value === 'function' ) ? value.toString() : value;
        });
}

JSONfnHelper.parse = function(str) {
    return JSON.parse(str,function(key, value){
        if(typeof value != 'string') return value;
        return ( value.substring(0,8) == 'function') ? new Function('return (' + value + ')')() : value;
    });
}

try{
    module.exports = {
        JSONfn: JSONfnHelper,
        returnPieceWithColor,
        conditionalSplice,
        conditionalSpliceWithBonus,
        pieceAroundMe,
        cyborgTeleport,
        getRndInteger,
        posValue,
        findCopyPieceByXY,
        findPieceByXY,
        findSquareByXY,
        checkEmptyHorizontalBetween,
        giveOppositeColor,
        areYouChecked,
        areYouCheckedWithoutTempMoves,
        isRoadAttacked,
        pieceFromSquare,
        blockableCheck,
        lightBoardFE,
        isPositionAttacked,
        checkRemi,
        getColorPieces,
        renderMoveHistory
    }
}
catch(err){

}