


try{
    var {lightBoardFE} = require('./helperFunctions')
    
}
catch(err){

}


function pieceFromSquare(square, pieces) {
    const piece = pieces.find((p) => {
        return square.x === p.x && square.y === p.y;
    })

    return piece;
}

function closeLights(board, flag) {
    if (!flag) {
        flag = 'light'
    }
    board.forEach((square) => {
        square[flag] = false;
    })
}

function changeTurn(state) {
    if (state.turn == 'white') {
        state.turn = 'black'
    }
    else {
        state.turn = 'white'
    }
}

function checkTurn(state, playerRef) {

    //Return true if it's your turn and false if it's not
    if (state.turn == 'white' && state.white == playerRef || state.turn == 'black' && state.black == playerRef) {
        return true
    }
    return false
}

function pickARace(race,state,playerRef){
    if(state.white == playerRef){
        state.whiteRace  = race;
    }
    else if(state.black == playerRef){
        state.blackRace = race;
    }
}

function playerMove(playerMove, state,alwaysLight,selectedForced, specialFlag) {
    // if legal move return true else return false
    let light = specialFlag || 'light';
    const x = playerMove.x;
    const y = playerMove.y;
    const operatedPiece = selectedForced ? selectedForced : state.pieceSelected
    const square = state.board.find((sq) => {
        return sq.x === x && sq.y === y;
    })

    if (!square) {
        return false;
    }
    if (!square[light] && !alwaysLight) {
        return false; // Square wasn't lighted in the lightBoard stage so the move is not legal
    }

    const enemyPiece = state.pieces.find((ePiece) => {
        return ePiece.x === x && ePiece.y === y && ePiece.color != operatedPiece.color
    })


    const friendlyPiece = state.pieces.find((ePiece) => {
        return ePiece.x === x && ePiece.y === y && ePiece.color == operatedPiece.color
    })

    const friendlyPieceOldX = friendlyPiece && friendlyPiece.x;
    const friendlyPieceOldY = friendlyPiece && friendlyPiece.y;
    const oldX = operatedPiece.x;
    const oldY = operatedPiece.y;

    operatedPiece.x = x;
    operatedPiece.y = y;

    // let oldState = JSON.parse(JSON.stringify(state));
    let continueTurn = true;

    for (let i = state.pieces.length - 1; i >= 0; i--) {
        if (state.pieces[i].afterPlayerMove) {
            if(state.pieces[i].afterPlayerMove(state, playerMove, {x:oldX, y:oldY})){
                continueTurn = false;
            }
        }
    }
    if(operatedPiece.friendlyPieceInteraction){
        if(operatedPiece.friendlyPieceInteraction(state, friendlyPiece, {x:oldX, y:oldY})){
            if(friendlyPiece){
                friendlyPiece.x = friendlyPieceOldX;
                friendlyPiece.y = friendlyPieceOldY;
            }
            continueTurn = false;
        }    
    }
    if(!continueTurn){
        // state = oldState;
        if(friendlyPiece){
            friendlyPiece.x = friendlyPieceOldX;
            friendlyPiece.y = friendlyPieceOldY;
        }
        operatedPiece.x = oldX;
        operatedPiece.y = oldY;
        return false;
    }
    else{
        if (enemyPiece) {
            if (enemyPiece.afterThisPieceTaken) {
                if(enemyPiece.afterThisPieceTaken(state)){
                    operatedPiece.x = oldX;
                    operatedPiece.y = oldY;
                    return false;
                }
            }
            if (operatedPiece.afterEnemyPieceTaken) {
                operatedPiece.afterEnemyPieceTaken(enemyPiece, state, {x: oldX, y: oldY});
            }
            enemyPiece.x = undefined;
            enemyPiece.y = undefined;
            // An effect may have already removed the taken piece, or replaced it with another one
            let takenIndex = state.pieces.indexOf(enemyPiece);
            if (takenIndex === -1) {
                takenIndex = state.pieces.findIndex((p) => {
                    return p !== operatedPiece && p.x === x && p.y === y && p.color === enemyPiece.color;
                });
            }
            if (takenIndex !== -1) {
                state.pieces.splice(takenIndex, 1);
            }
        }
    }
    if (operatedPiece.afterPieceMove) {

        const continueTurn = operatedPiece.afterPieceMove(state, playerMove, {x:oldX, y:oldY});
            
        if (!continueTurn) {
            operatedPiece.x = oldX;
            operatedPiece.y = oldY;
            return false;
        }
    }
    state.oldMove = {oldX:oldX,oldY:oldY,currentY:operatedPiece.y,currentX:operatedPiece.x}
    if (state.recordMoves) {
        if (!state.moveHistory) {
            state.moveHistory = [];
            
            // Capture initial pieces and board exactly as they were before the first move
            // We use JSONfn if available, otherwise fallback to deep clone via JSON
            if (typeof JSONfn !== 'undefined') {
                state.initialPieces = JSONfn.parse(JSONfn.stringify(state.pieces));
                state.initialBoard = JSONfn.parse(JSONfn.stringify(state.board));
            } else {
                state.initialPieces = JSON.parse(JSON.stringify(state.pieces));
                state.initialBoard = JSON.parse(JSON.stringify(state.board));
            }
            
            // Restore the moved piece's original position in the snapshot
            const initialOperatedPiece = state.initialPieces.find(p => p.x === x && p.y === y && p.color === operatedPiece.color && p.icon === operatedPiece.icon);
            if (initialOperatedPiece) {
                initialOperatedPiece.x = oldX;
                initialOperatedPiece.y = oldY;
            }
            
            // If a friendly piece was interacted with, restore its position in the snapshot
            if (friendlyPiece) {
                const initialFriendly = state.initialPieces.find(p => p.x === friendlyPiece.x && p.y === friendlyPiece.y && p.color === friendlyPiece.color && p.icon === friendlyPiece.icon);
                if (initialFriendly) {
                    initialFriendly.x = friendlyPieceOldX;
                    initialFriendly.y = friendlyPieceOldY;
                }
            }
            
            // If an enemy piece was taken, it's already removed from state.pieces, so we must add it back to the snapshot
            if (enemyPiece) {
                // Since enemyPiece was removed, we just push it back to initialPieces
                const enemyClone = typeof JSONfn !== 'undefined' ? JSONfn.parse(JSONfn.stringify(enemyPiece)) : JSON.parse(JSON.stringify(enemyPiece));
                enemyClone.x = x;
                enemyClone.y = y;
                state.initialPieces.push(enemyClone);
            }
        }
        state.moveHistory.push({
            color: operatedPiece.color,
            from: {x: oldX, y: oldY},
            to: {x: x, y: y},
            piece: operatedPiece.icon,
            snapshotPieces: (typeof JSONfn !== 'undefined') ? JSONfn.parse(JSONfn.stringify(state.pieces)) : JSON.parse(JSON.stringify(state.pieces)),
            snapshotTurn: state.turn
        });
    }
    state.pieceSelected = undefined;
    closeLights(state.board)

    return true;
}

function selectPiece(playerMove, state) {
    const x = playerMove.x;
    const y = playerMove.y;


    const piece = state.pieces.find((el) => {
        return x == el.x && y == el.y;
    })
    if (!piece) {
        closeLights(state.board);
        return;
    }

    if (piece.color !== state.turn) {
        closeLights(state.board);
        return;
    }
    state.pieceSelected = piece;

    lightBoardFE(piece, state,undefined,undefined,true)
}

try{
    module.exports = {
        selectPiece: selectPiece,
        playerMove: playerMove,
        checkTurn: checkTurn,
        changeTurn: changeTurn,
        closeLights: closeLights,
        pickARace: pickARace
    }
}

catch(err){
    
}