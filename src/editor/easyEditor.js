// The easy editor: builds pieces step by step and places them on a board.
// The page is drawn again from `S` after every change.
(function () {
    const M = window.PieceModel;
    const PREVIEW = !!window.EDITOR_PREVIEW; // a copy of this page without the game's server
    const picture = file => (window.EDITOR_IMAGES && window.EDITOR_IMAGES[file]) || '/static/' + file;
    const DRAFT_KEY = 'chess2_easyEditorDraft';
    const STEPS = ['Look', 'Moves', 'Special powers', 'Try and save'];
    const RANGE = 4; // the painting board shows this many squares each way

    const $ = id => document.getElementById(id);
    const esc = text => String(text === undefined || text === null ? '' : text)
        .replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

    const S = {
        mode: 'piece', step: 0,
        doc: { piece: M.blankPiece(), editingId: null, note: '' },
        map: { name: '', cols: 8, rows: 8, removed: [], pieces: [] },
        brush: { tool: 'jump', kind: 'both', reach: 'far', mirror: 'none' },
        imageTab: PREVIEW ? 'classic' : 'library',
        place: { tool: 'place', color: 'white', source: 'classic', key: 'pawnImage' },
        mine: [], uploads: [],
        game: null, opponent: 'random', busy: false
    };
    const histories = { piece: M.createHistory(), board: M.createHistory() };
    const history = () => histories[S.mode];

    // ---- Changes, undo and drafts ----

    const current = () => S.mode === 'piece' ? S.doc : S.map;
    function setCurrent(value) {
        if (S.mode === 'piece') S.doc = value;
        else S.map = value;
    }

    function change(edit) {
        const before = M.clone(current());
        edit(current());
        if (JSON.stringify(before) !== JSON.stringify(current())) history().record(before);
        S.game = null;
        saveDraft();
        render();
    }

    function timeTravel(direction) {
        const state = history()[direction](current());
        if (!state) return;
        setCurrent(state);
        S.game = null;
        saveDraft();
        render();
    }

    function saveDraft() {
        try {
            localStorage.setItem(DRAFT_KEY, JSON.stringify({ doc: S.doc, map: S.map, mode: S.mode, step: S.step }));
        } catch (e) { /* private browsing: the draft just isn't kept */ }
    }

    function loadDraft() {
        try {
            const draft = JSON.parse(localStorage.getItem(DRAFT_KEY));
            if (!draft) return;
            S.doc = { ...S.doc, ...draft.doc, piece: { ...M.blankPiece(), ...draft.doc.piece } };
            S.map = { ...S.map, ...draft.map };
            S.mode = draft.mode === 'board' ? 'board' : 'piece';
            S.step = STEPS[draft.step] ? draft.step : 0;
        } catch (e) { /* unreadable draft: start fresh */ }
    }

    // ---- Server ----

    async function api(url, options = {}) {
        const headers = { ...Auth.getAuthHeaders(), ...(options.json ? { 'Content-Type': 'application/json' } : {}) };
        const res = await fetch(url, {
            method: options.method || 'GET', headers, cache: 'no-store',
            body: options.json ? JSON.stringify(options.json) : options.body
        });
        const data = await res.json().catch(() => ({}));
        if (res.status === 401 || res.status === 403) {
            Auth.showAuthModal();
            const error = new Error('Log in to save. Your work is kept on this page.');
            error.needsLogin = true;
            throw error;
        }
        if (!res.ok) throw new Error(data.error || 'The server had a problem. Please try again.');
        return data;
    }

    const PREVIEW_PIECES = 'chess2_previewPieces';
    async function fetchMine() {
        if (PREVIEW) {
            try { return JSON.parse(localStorage.getItem(PREVIEW_PIECES)) || []; } catch (e) { return S.mine; }
        }
        return api('/api/custom-pieces');
    }

    // The server replaces the whole list and deletes what is missing from it, so always
    // change a fresh copy: pieces made meanwhile in another tab must survive
    async function savePiece(saved) {
        const pieces = await fetchMine();
        if (!Array.isArray(pieces)) throw new Error('Your pieces could not be loaded, so nothing was saved.');
        const index = pieces.findIndex(p => p.id === saved.id);
        if (index > -1) pieces[index] = { ...pieces[index], ...saved };
        else pieces.push(saved);
        if (PREVIEW) {
            try { localStorage.setItem(PREVIEW_PIECES, JSON.stringify(pieces)); } catch (e) { /* kept until reload */ }
            S.mine = pieces;
        } else {
            S.mine = await api('/api/custom-pieces', { method: 'POST', json: pieces });
        }
    }

    async function deletePiece(id) {
        if (PREVIEW) {
            S.mine = (await fetchMine()).filter(p => p.id !== id);
            try { localStorage.setItem(PREVIEW_PIECES, JSON.stringify(S.mine)); } catch (e) { /* kept until reload */ }
        } else {
            await api('/api/custom-pieces/' + encodeURIComponent(id), { method: 'DELETE' });
            S.mine = S.mine.filter(p => p.id !== id);
        }
    }

    async function loadAccount() {
        if (!PREVIEW && !Auth.getToken()) return;
        try {
            S.mine = await fetchMine();
            // Newest first, and the black half of a pair is always uploaded last
            const urls = PREVIEW ? [] : await api('/api/user-images');
            S.uploads = [];
            for (let i = 0; i < urls.length; i += 2) {
                S.uploads.push(urls[i + 1] ? { white: urls[i + 1], black: urls[i] } : { white: urls[i], black: null });
            }
        } catch (e) {
            console.error('Could not load your pieces', e);
        }
        render();
    }

    async function busy(work) {
        if (S.busy) return;
        S.busy = true;
        render();
        try {
            await work();
        } catch (e) {
            if (!e.needsLogin) console.error(e);
            toast(e.message);
        } finally {
            S.busy = false;
            render();
        }
    }

    // ---- Small pieces of page ----

    let toastTimer;
    function toast(text) {
        $('toast').textContent = text;
        $('toast').classList.add('shown');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => $('toast').classList.remove('shown'), 6000);
    }

    function pictureOf(def, color = 'white') {
        if (def.imageUrl) return color === 'black' && def.blackImageUrl ? def.blackImageUrl : def.imageUrl;
        const entry = M.byKey(def.imageName);
        return entry ? picture(color + entry.file) : null;
    }
    const img = (src, alt = '') => src ? `<img src="${esc(src)}" alt="${esc(alt)}" draggable="false">` : '<span class="nopic">?</span>';
    const entryImg = (entry, color = 'white') => img(picture(color + entry.file));
    const resultImg = settings => {
        if (settings.customDef) return img(pictureOf(settings.customDef));
        const entry = M.byFactory(settings.pieceType);
        return entry ? entryImg(entry) : img(null);
    };

    // data-do names the action a click runs, and data-arg is passed to it
    const button = (label, action, arg, extra = '') =>
        `<button type="button" data-do="${action}"${arg === undefined ? '' : ` data-arg="${esc(arg)}"`} ${extra}>${label}</button>`;

    const choices = (label, action, value, options) => `
        <div class="choices" role="group" aria-label="${esc(label)}"><span class="label">${label}</span>
            ${options.map(([key, text, off]) => button(text, action, key, `aria-pressed="${key === value}"${off ? ' disabled' : ''}`)).join('')}
        </div>`;

    const select = (action, arg, value, options, label) =>
        `<select data-change="${action}" data-arg="${esc(arg)}" aria-label="${esc(label)}">${options.map(([key, text]) =>
            `<option value="${esc(key)}"${String(key) === String(value) ? ' selected' : ''}>${esc(text)}</option>`).join('')}</select>`;

    // A board of clickable squares around a piece. `cell(x, y)` returns { cls, html }; y grows downwards
    function squares(range, action, arg, cell, name) {
        let html = '';
        for (let y = -range; y <= range; y++) {
            for (let x = -range; x <= range; x++) {
                const { cls = '', html: inside = '' } = cell(x, y) || {};
                const dark = (x + y + 2 * range) % 2 ? 'dark' : 'light';
                html += `<button type="button" class="sq ${dark} ${cls}" data-do="${action}" data-arg="${esc(arg)}" data-x="${x}" data-y="${y}" aria-label="${M.squareName(x, y)}"${x || y ? '' : ' disabled'}>${inside}</button>`;
            }
        }
        return `<div class="board ${name}" style="--n:${range * 2 + 1}">${html}</div>`;
    }

    // ---- Step 1: Look ----

    // Kept between renders, so its search and scroll position survive a pick
    const library = window.PieceLibrary && PieceLibrary.create({
        isPicked: white => S.doc.piece.imageUrl === white,
        onPick: ({ white, black }) => change(doc => Object.assign(doc.piece, { imageName: white, imageUrl: white, blackImageUrl: black }))
    });

    function lookStep() {
        const { piece } = S.doc;
        const classic = M.PIECES.map(p =>
            button(entryImg(p), 'image', p.key, `class="tile" title="${p.name}" aria-label="${p.name}" aria-pressed="${!piece.imageUrl && piece.imageName === p.key}"`)).join('');
        const uploads = S.uploads.map((u, i) => `
            <div class="upload">
                ${button(img(u.white, 'White') + img(u.black || u.white, 'Black'), 'upload-pick', i, `class="tile" aria-pressed="${piece.imageUrl === u.white}"`)}
                ${u.black ? button('Swap colors', 'upload-swap', i, 'class="quiet"') + button('Delete', 'upload-delete', i, 'class="quiet"') : ''}
            </div>`).join('');
        const uploadForm = PREVIEW ? '<p class="hint">Uploading your own pictures works in the game, not in this preview.</p>' : `
            <form id="uploadForm" class="uploadForm">
                <label>White picture <input type="file" name="whiteImage" accept="image/*" required></label>
                <label>Black picture <input type="file" name="blackImage" accept="image/*" required></label>
                <button class="main">Upload pair</button><span class="hint">Up to 500 KB each</span>
            </form>`;
        return `
            <h2>Start from something</h2>
            <div class="starts">
                ${button('<strong>An existing piece</strong><span>Copy a Knight, Queen Bug or any other, then change it</span>', 'start-copy', undefined, 'class="start"')}
                ${button(`<strong>One of my pieces</strong><span>${S.mine.length ? `Change one of the ${S.mine.length} you made` : 'You haven’t saved any yet'}</span>`, 'start-mine', undefined, `class="start"${S.mine.length ? '' : ' disabled'}`)}
                ${button('<strong>A blank piece</strong><span>Clear everything and start over</span>', 'start-blank', undefined, 'class="start"')}
            </div>
            <h2>Name and picture</h2>
            <input type="text" id="pieceName" class="name" placeholder="Name your piece" maxlength="40" value="${esc(piece.name)}" aria-label="Piece name">
            ${choices('Pictures', 'image-tab', S.imageTab, [...(PREVIEW ? [] : [['library', 'New']]), ['classic', 'From the game'], ['uploads', 'My pictures']])}
            ${S.imageTab === 'classic' ? `<div class="tiles">${classic}</div>` : S.imageTab === 'library' ? '<div id="library"></div>' : `${uploadForm}<div class="uploads">${uploads || '<p class="hint">No pictures of your own yet.</p>'}</div>`}`;
    }

    // ---- Step 2: Moves ----

    function paintedCell(moves) {
        return (x, y) => {
            if (!x && !y) return { cls: 'self', html: img(pictureOf(S.doc.piece)) };
            const here = moves.filter(m => M.covers(m, x, y, RANGE));
            if (!here.length) return {};
            const kinds = here.map(M.kindOf);
            const kind = kinds.includes('both') || (kinds.includes('move') && kinds.includes('take')) ? 'both' : kinds[0];
            return { cls: `can ${kind}`, html: '<i></i>' };
        };
    }

    function movesStep() {
        const { piece } = S.doc;
        const { brush } = S;
        const sliding = brush.tool === 'slide';
        const presets = M.PRESETS.map((p, i) =>
            button(`${entryImg(M.byKey(p.key))}<span>${p.name}</span>`, 'preset', i, `class="preset" aria-pressed="${M.hasPreset(piece.moves, p)}"`)).join('');
        const help = {
            jump: 'Click a square to let the piece jump there. Nothing in between blocks it.',
            slide: 'Click a square in a straight or diagonal line to let the piece slide that way. Other pieces block it.',
            erase: 'Click a marked square to remove the moves that reach it.'
        }[brush.tool];
        return `
            <h2>Moves like a…</h2>
            <p class="hint">Click to add or remove. You can combine several.</p>
            <div class="presets">${presets}</div>
            <h2>Or paint your own</h2>
            <div class="painting">
                <div>
                    <div class="forward">▲ Forward, toward the enemy</div>
                    ${squares(RANGE, 'paint', '', paintedCell(piece.moves), 'paint')}
                    <div class="key">
                        <span><b class="can both"><i></i></b> Move or capture</span>
                        <span><b class="can move"><i></i></b> Move only</span>
                        <span><b class="can take"><i></i></b> Capture only</span>
                    </div>
                </div>
                <div class="tools">
                    ${choices('Tool', 'tool', brush.tool, [['jump', 'Jump'], ['slide', 'Slide'], ['erase', 'Erase']])}
                    <p class="hint">${help}</p>
                    ${brush.tool === 'erase' ? '' : choices('On that square it can', 'kind', brush.kind,
                        [['both', 'Move or capture'], ['move', 'Only move'], ['take', 'Only capture', sliding]])}
                    ${sliding ? choices('How far', 'reach', brush.reach, [['far', 'Any distance'], ['here', 'Up to where I click']]) : ''}
                    ${choices('Also paint', 'mirror', brush.mirror, [['none', 'Just this'], ['sides', 'Left and right'], ['all', 'All around']])}
                    ${button('Clear all moves', 'clear-moves', undefined, `class="quiet"${piece.moves.length ? '' : ' disabled'}`)}
                </div>
            </div>`;
    }

    // ---- Step 3: Special powers ----

    const squareLabel = (x, y) => `the square ${M.squareName(x, y)}`;

    function offsetBoard(action, arg, settings, picture) {
        const ox = settings.offsetX || 0, oy = -(settings.offsetY || 0);
        const range = Math.min(8, Math.max(2, Math.abs(ox), Math.abs(oy)));
        return `<div class="pick"><div class="forward">▲ Forward</div>${squares(range, action, arg, (x, y) => {
            if (!x && !y) return { cls: 'self', html: img(pictureOf(S.doc.piece)) };
            return x === ox && y === oy ? { cls: 'chosen', html: picture } : {};
        }, 'small')}<span class="hint">Click the square: ${M.squareName(ox, oy)}</span></div>`;
    }

    function powerCard(power, i) {
        const { effect, hook } = power;
        const settings = effect.settings;
        const free = M.freeCheck(power);
        const actions = [['spawn', 'create'], ['morph', 'it turns into'], ['causeVictory', 'the game ends:']]
            .filter(([key]) => !(key === 'morph' && hook === 'afterThisPieceTaken'));

        const conditions = power.condition.map((c, ci) => {
            if (ci === free) return '';
            const arg = `${i}:${ci}`;
            const kind = select('cond-kind', arg, c.name, [['ifEmpty', 'a square is empty'], ['Rank', 'it is far from its start']], 'Condition');
            const detail = c.name === 'Rank'
                ? `at least <input type="number" min="1" max="50" value="${esc(c.settings.rank)}" data-change="cond-rank" data-arg="${arg}" aria-label="Squares from its start"> squares
                   ${select('cond-axis', arg, c.settings.axis, [['Vertical', 'forward or back'], ['Horizontal', 'sideways']], 'Direction')}`
                : offsetBoard('cond-square', arg, c.settings, '<i class="empty"></i>');
            return `<div class="line"><span>and only if</span> ${kind} ${detail} ${button('Remove', 'cond-remove', arg, 'class="quiet"')}</div>`;
        }).join('');

        let result = '';
        if (effect.name === 'causeVictory') {
            result = select('winner', i, settings.pieceType, [['You', 'you win'], ['Enemy', 'you lose']], 'Who wins');
        } else {
            result = button(`${resultImg(settings)} ${esc(M.resultName(settings))} <span aria-hidden="true">▾</span>`, 'power-piece', i, 'class="pill"');
        }

        let where = '';
        if (effect.name === 'spawn') {
            const picked = M.usesPickedSquare(power);
            const places = [['pick', squareLabel(settings.offsetX || 0, -(settings.offsetY || 0))]];
            if (M.MOVER_HOOKS.includes(hook)) places.push(['previousSquare', 'the square it came from']);
            where = `<div class="line"><span>on</span> ${select('where', i, picked ? 'pick' : 'previousSquare', places, 'Where')}</div>
                ${picked ? `<div class="line">${offsetBoard('power-square', i, settings, resultImg(settings))}
                    <label class="check"><input type="checkbox" data-change="free" data-arg="${i}"${free > -1 ? ' checked' : ''}> Only if that square is empty</label></div>` : ''}`;
        }

        return `
            <section class="power">
                <div class="line"><strong>When</strong> ${select('hook', i, hook, M.HOOKS, 'When')}</div>
                ${conditions}
                <div class="line"><strong>then</strong> ${select('effect', i, effect.name, actions, 'What happens')} ${result}</div>
                ${where}
                <div class="powerEnd">${button('+ Add a condition', 'cond-add', i, 'class="quiet"')}${button('Delete power', 'power-remove', i, 'class="quiet danger"')}</div>
            </section>`;
    }

    function powersStep() {
        const powers = S.doc.piece.specialMoves;
        return `
            <h2>Special powers</h2>
            <p class="hint">Optional. Each power is a sentence: change any part of it.</p>
            ${powers.map(powerCard).join('')}
            ${button('+ Write a new power', 'power-add', undefined, 'class="main"')}
            <h2>Or add a ready-made one</h2>
            <div class="ready">${M.READY_POWERS.map((r, i) => button(r.name, 'power-ready', i, 'class="chip"')).join('')}</div>`;
    }

    // ---- Step 4: Try and save ----

    function tryBoardHtml() {
        const { state, size, at } = S.game;
        let html = '';
        for (let y = 0; y < size; y++) {
            for (let x = 0; x < size; x++) {
                const piece = at(x, y);
                const light = state.board.find(sq => sq.x === x && sq.y === y).light;
                const old = state.oldMove && ((state.oldMove.oldX === x && state.oldMove.oldY === y) || (state.oldMove.currentX === x && state.oldMove.currentY === y));
                const cls = [(x + y) % 2 ? 'dark' : 'light', light ? 'can both' : '', old ? 'old' : '',
                    piece && piece === state.pieceSelected ? 'selected' : '', piece && piece.isTested ? 'tested' : ''].join(' ');
                const src = piece && (piece.icon.includes('/') ? piece.icon : picture(piece.icon));
                html += `<button type="button" class="sq ${cls}" data-do="try-click" data-x="${x}" data-y="${y}" aria-label="Column ${x + 1}, row ${size - y}${piece ? ', ' + esc(piece.color + ' ' + (piece.name || piece.icon.replace(/^(white|black)|\.\w+$/g, ''))) : ''}">${piece ? img(src) : ''}${light ? '<i></i>' : ''}</button>`;
            }
        }
        return `<div class="board try" style="--n:${size}">${html}</div>`;
    }

    function trySummary() {
        const { state } = S.game;
        if (state.won) return `<strong>${state.won === 'white' ? 'White' : 'Black'} wins.</strong> Restart to play again.`;
        if (state.message) return esc(state.message);
        if (state.turn === 'black') return 'Black to move. Click a black piece.';
        return state.pieceSelected ? 'Click a marked square to move there.' : 'White to move. Your piece is outlined.';
    }

    function tryStep() {
        const { piece, editingId } = S.doc;
        const stop = M.problem(piece);
        const playable = piece.moves.length && (piece.imageName || piece.imageUrl);
        if (playable && !S.game) S.game = createTryBoard({ ...M.clone(piece), name: piece.name || 'Your piece' });
        const board = !playable
            ? `<p class="hint">Your piece needs a picture and at least one move before you can play it.</p>${button('Go to ' + STEPS[stop.step], 'step', stop.step, 'class="main"')}`
            : `<div class="painting"><div>${tryBoardHtml()}</div>
                <div class="tools">
                    <p id="tryStatus" class="status">${trySummary()}</p>
                    ${choices('Black', 'opponent', S.opponent, [['random', 'Moves by itself'], ['me', 'I move it'], ['still', 'Never moves']])}
                    ${button('Take back a move', 'try-undo', undefined, `class="quiet"${S.game.canUndo ? '' : ' disabled'}`)}
                    ${button('Restart', 'try-restart', undefined, 'class="quiet"')}
                    <p class="hint">Black has a copy of your piece too, so you can see how it plays from the other side.</p>
                </div></div>`;
        return `
            <h2>Try it</h2>
            ${board}
            <h2>Save it</h2>
            <details class="advanced">
                <summary>Advanced: settings for computer players</summary>
                <div class="line">
                    <label>How much is it worth? <input type="number" min="0" step="any" id="pieceValue" value="${esc(piece.value)}"></label>
                    <span class="hint">A pawn is 1, a knight 2.5 and a queen 9.</span>
                </div>
                <div class="line">
                    <label>How much does its square matter? <input type="number" min="0" step="any" id="piecePosValue" value="${esc(piece.posValue)}"></label>
                    <span class="hint">Most pieces use 1 or 2.</span>
                </div>
                <label class="check"><input type="checkbox" data-change="flip"${piece.flipForBlack ? ' checked' : ''}> Black’s copy faces the other way</label>
            </details>
            <div class="saveRow">
                ${button(S.busy ? 'Saving…' : editingId ? 'Save changes' : 'Save piece', 'save-piece', undefined, `class="main big"${S.busy ? ' disabled' : ''}`)}
                ${editingId ? button('Save as a new piece', 'save-copy', undefined, `class="quiet"${S.busy ? ' disabled' : ''}`) : ''}
                ${editingId ? button('Place it on a board', 'place-this', undefined, 'class="quiet"') : ''}
            </div>
            ${PREVIEW ? '<p class="hint">In this preview, pieces are saved in this browser only.</p>' : ''}`;
    }

    function pieceMode() {
        const { piece, note } = S.doc;
        const steps = STEPS.map((name, i) =>
            button(`<b>${i + 1}</b> ${name}`, 'step', i, i === S.step ? 'aria-current="step"' : '')).join('');
        const lines = M.describeMoves(piece.moves);
        const powers = piece.specialMoves.map(M.describePower);
        return `
            <nav class="steps" aria-label="Steps">${steps}</nav>
            <div class="columns">
                <div class="panel">
                    ${[lookStep, movesStep, powersStep, tryStep][S.step]()}
                    <div class="stepEnd">
                        ${S.step ? button('Back', 'step', S.step - 1, 'class="quiet"') : '<span></span>'}
                        ${S.step < 3 ? button('Next: ' + STEPS[S.step + 1], 'step', S.step + 1, 'class="main"') : ''}
                    </div>
                </div>
                <aside class="panel card">
                    <div class="portrait">${img(pictureOf(piece))}</div>
                    <h2 id="cardName">${esc(piece.name || 'Unnamed piece')}</h2>
                    ${note ? `<p class="note">${esc(note)}</p>` : ''}
                    <h3>Moves</h3>
                    ${lines.length ? `<ul>${lines.map(l => `<li>${esc(l)}</li>`).join('')}</ul>` : '<p class="hint">None yet</p>'}
                    <h3>Special powers</h3>
                    ${powers.length ? `<ul>${powers.map(l => `<li>${esc(l)}</li>`).join('')}</ul>` : '<p class="hint">None</p>'}
                </aside>
            </div>`;
    }

    // ---- Board mode ----

    const isRemoved = (x, y) => S.map.removed.some(r => r[0] === x && r[1] === y);
    const customDef = placed => S.mine.find(p => p.id === placed.customId) || placed.customDef;

    function boardMode() {
        const { map, place } = S;
        let cells = '';
        for (let y = 0; y < map.rows; y++) {
            for (let x = 0; x < map.cols; x++) {
                const placed = map.pieces.find(p => p.x === x && p.y === y);
                const src = placed && (placed.customId ? pictureOf(customDef(placed), placed.color) : picture(placed.color + M.byKey(placed.key).file));
                const cls = isRemoved(x, y) ? 'removed' : (x + y) % 2 ? 'dark' : 'light';
                cells += `<button type="button" class="sq ${cls}" data-do="map-click" data-x="${x}" data-y="${y}" aria-label="Column ${x + 1}, row ${map.rows - y}">${placed ? img(src) : ''}</button>`;
            }
        }
        const classic = place.source === 'classic';
        const palette = classic
            ? M.PIECES.map(p => button(entryImg(p, place.color), 'pick-piece', p.key, `class="tile" title="${p.name}" aria-label="${p.name}" aria-pressed="${place.key === p.key}"`)).join('')
            : S.mine.map(p => button(`${img(pictureOf(p, place.color))}<span>${esc(p.name)}</span>`, 'pick-piece', p.id, `class="tile named" aria-pressed="${place.key === p.id}"`)).join('');
        return `
            <div class="columns boardMode">
                <div class="panel boardPanel"><div class="board map" style="--n:${map.cols};--rows:${map.rows}">${cells}</div></div>
                <div class="panel">
                    <h2>Build a board</h2>
                    <div class="line">
                        <label>Columns <input type="number" min="1" max="30" value="${map.cols}" data-change="size" data-arg="cols"></label>
                        <label>Rows <input type="number" min="1" max="30" value="${map.rows}" data-change="size" data-arg="rows"></label>
                    </div>
                    ${choices('When I click a square', 'place-tool', place.tool, [['place', 'Place a piece'], ['erase', 'Take a piece away'], ['square', 'Remove or restore the square']])}
                    ${place.tool === 'place' ? `
                        ${choices('Color', 'place-color', place.color, [['white', 'White'], ['black', 'Black']])}
                        ${choices('Pieces', 'place-source', place.source, [['classic', 'From the game'], ['mine', 'My pieces']])}
                        <div class="tiles short">${palette || '<p class="hint">You haven’t saved any pieces yet.</p>'}</div>` : ''}
                    <h2>Save and play</h2>
                    <input type="text" id="mapName" class="name" placeholder="Name your board" maxlength="60" value="${esc(map.name)}" aria-label="Board name">
                    ${button(S.busy ? 'Saving…' : 'Save and play', 'save-map', undefined, `class="main big"${S.busy || PREVIEW ? ' disabled' : ''}`)}
                    ${PREVIEW ? '<p class="hint">Saving a board works in the game, not in this preview.</p>' : ''}
                </div>
            </div>`;
    }

    // ---- Drawing the page ----

    function render() {
        const focus = document.activeElement;
        const focusKey = focus && focus.dataset && (focus.dataset.do || focus.dataset.change)
            ? ['do', 'change', 'arg', 'x', 'y'].filter(k => focus.dataset[k] !== undefined).map(k => `[data-${k}="${CSS.escape(focus.dataset[k])}"]`).join('')
            : focus && focus.id ? '#' + CSS.escape(focus.id) : null;
        const scrolls = [...document.querySelectorAll('.tiles')].map(t => t.scrollTop);
        const openAdvanced = !!document.querySelector('.advanced[open]');

        $('modes').innerHTML = button('Create a piece', 'mode', 'piece', `aria-pressed="${S.mode === 'piece'}"`) +
            button('Build a board', 'mode', 'board', `aria-pressed="${S.mode === 'board'}"`);
        $('history').innerHTML = button('↶ Undo', 'undo', undefined, `title="Ctrl+Z"${history().canUndo ? '' : ' disabled'}`) +
            button('Redo ↷', 'redo', undefined, `title="Ctrl+Shift+Z"${history().canRedo ? '' : ' disabled'}`);
        $('app').innerHTML = S.mode === 'piece' ? pieceMode() : boardMode();
        if ($('library')) {
            $('library').appendChild(library.node);
            library.open();
        }

        [...document.querySelectorAll('.tiles')].forEach((t, i) => { if (scrolls[i]) t.scrollTop = scrolls[i]; });
        if (openAdvanced && document.querySelector('.advanced')) document.querySelector('.advanced').open = true;
        const again = focusKey && document.querySelector(focusKey);
        if (again) again.focus({ preventScroll: true });
    }

    // Asks for one piece and passes the choice on: { entry } or { mine }
    function choosePiece(title, options, done) {
        const dialog = $('dialog');
        const builtIn = options.builtIn === false ? '' : `<div class="tiles">${M.PIECES.map(p =>
            `<button type="button" class="tile named" data-entry="${p.key}">${entryImg(p)}<span>${p.name}</span></button>`).join('')}</div>`;
        const mine = options.mine && S.mine.length ? `<h3>My pieces</h3><div class="tiles">${S.mine.map(p => `
            <div class="mineTile"><button type="button" class="tile named" data-mine="${esc(p.id)}">${img(pictureOf(p))}<span>${esc(p.name)}</span></button>
            ${options.canDelete ? `<button type="button" class="quiet danger" data-delete="${esc(p.id)}">Delete</button>` : ''}</div>`).join('')}</div>` : '';
        dialog.innerHTML = `<div class="dialogHead"><h2>${esc(title)}</h2><button type="button" class="quiet" data-close>Close</button></div>${mine}${mine && builtIn ? '<h3>From the game</h3>' : ''}${builtIn}`;
        dialog.onclick = async event => {
            if (event.target === dialog || event.target.closest('[data-close]')) return dialog.close();
            const hit = event.target.closest('button');
            if (!hit) return;
            if (hit.dataset.delete) {
                const piece = S.mine.find(p => p.id === hit.dataset.delete);
                dialog.close();
                if (await showConfirm(`Delete “${esc(piece.name)}”? This can’t be undone.`)) {
                    busy(async () => {
                        await deletePiece(piece.id);
                        if (S.doc.editingId === piece.id) S.doc.editingId = null;
                        toast(`Deleted ${piece.name}.`);
                    });
                }
                return;
            }
            dialog.close();
            if (hit.dataset.entry) done({ entry: M.byKey(hit.dataset.entry) });
            if (hit.dataset.mine) done({ mine: S.mine.find(p => p.id === hit.dataset.mine) });
        };
        dialog.showModal();
    }

    // ---- What clicks do ----

    const power = (doc, i) => doc.piece.specialMoves[i];
    const editPower = (i, edit) => change(doc => {
        edit(power(doc, i));
        M.tidyPower(power(doc, i));
    });
    const editCondition = (arg, edit) => {
        const [i, ci] = arg.split(':').map(Number);
        editPower(i, p => edit(p.condition[ci], p, ci));
    };

    // Lets the computer answer in the try board
    function answer() {
        const game = S.game;
        if (!game || game.state.turn !== 'black' || game.state.won) return;
        if (S.opponent === 'still') game.passTurn();
        if (S.opponent !== 'random') return;
        setTimeout(() => {
            if (S.game !== game || game.state.turn !== 'black' || S.opponent !== 'random') return;
            playSafely(() => game.autoMove());
            render();
        }, 450);
    }

    function playSafely(play) {
        try {
            return play();
        } catch (e) {
            console.error(e);
            toast('A special power went wrong during that move. Restart the board and check your powers.');
            return false;
        }
    }

    function placeOnBoard(id) {
        S.mode = 'board';
        S.place = { ...S.place, tool: 'place', source: 'mine', key: id };
        saveDraft();
        render();
    }

    function storePiece(asNew) {
        const stop = M.problem(S.doc.piece);
        if (stop) {
            S.step = stop.step;
            render();
            return toast(stop.text);
        }
        busy(async () => {
            const id = !asNew && S.doc.editingId ? S.doc.editingId : 'custom_' + Date.now() + '_' + Math.random().toString(36).slice(2, 11);
            const saved = M.toSaved(S.doc.piece, id);
            await savePiece(saved);
            S.doc.editingId = id;
            saveDraft();
            toast(`${saved.name} is saved. You can place it on a board now.`);
        });
    }

    const actions = {
        mode(arg) { S.mode = arg; saveDraft(); render(); },
        step(arg) { S.step = Number(arg); saveDraft(); render(); window.scrollTo({ top: 0 }); },
        undo() { timeTravel('undo'); },
        redo() { timeTravel('redo'); },

        'start-copy'() {
            choosePiece('Which piece do you want to start from?', {}, ({ entry }) => change(doc => {
                const copy = M.copyOf(entry, window[entry.factory]('white', 4, 4));
                Object.assign(doc, { piece: copy.piece, note: copy.note, editingId: null });
            }));
        },
        'start-mine'() {
            choosePiece('Which piece do you want to change?', { builtIn: false, mine: true, canDelete: true }, ({ mine }) => change(doc => {
                Object.assign(doc, { piece: M.fromSaved(mine), note: '', editingId: mine.id });
            }));
        },
        'start-blank'() { change(doc => Object.assign(doc, { piece: M.blankPiece(), note: '', editingId: null })); },
        'image-tab'(arg) { S.imageTab = arg; render(); },
        image(key) { change(doc => Object.assign(doc.piece, { imageName: key, imageUrl: null, blackImageUrl: null })); },
        'upload-pick'(i) {
            const u = S.uploads[i];
            change(doc => Object.assign(doc.piece, { imageName: u.white, imageUrl: u.white, blackImageUrl: u.black }));
        },
        'upload-swap'(i) {
            const u = S.uploads[i];
            busy(async () => {
                await api('/api/swap-image-pair', { method: 'POST', json: { whiteImageUrl: u.white, blackImageUrl: u.black } });
                // The files trade places but keep their addresses, so ask the browser for them again
                await Promise.all([u.white, u.black].map(url => fetch(url, { cache: 'reload' })));
                toast('Swapped. Reload the page if you still see the old colors.');
            });
        },
        async 'upload-delete'(i) {
            const u = S.uploads[i];
            if (!await showConfirm('Delete this pair of pictures? Pieces that use them will lose their picture.')) return;
            busy(async () => {
                await api('/api/delete-image-pair', { method: 'DELETE', json: { whiteImageUrl: u.white, blackImageUrl: u.black } });
                S.uploads = S.uploads.filter(other => other !== u);
                if (S.doc.piece.imageUrl === u.white) Object.assign(S.doc.piece, { imageName: null, imageUrl: null, blackImageUrl: null });
            });
        },

        preset(i) { change(doc => { doc.piece.moves = M.togglePreset(doc.piece.moves, M.PRESETS[i]); }); },
        tool(arg) {
            S.brush.tool = arg;
            if (arg === 'slide' && S.brush.kind === 'take') S.brush.kind = 'both';
            render();
        },
        kind(arg) { S.brush.kind = arg; render(); },
        reach(arg) { S.brush.reach = arg; render(); },
        mirror(arg) { S.brush.mirror = arg; render(); },
        paint(arg, x, y) {
            const moves = M.paint(S.doc.piece.moves, x, y, S.brush, RANGE);
            if (!moves) return toast('Slides only go in straight or diagonal lines. Use Jump for that square.');
            change(doc => { doc.piece.moves = moves; });
        },
        'clear-moves'() { change(doc => { doc.piece.moves = []; }); },

        'power-add'() { change(doc => doc.piece.specialMoves.push(M.newPower())); },
        'power-ready'(i) { change(doc => doc.piece.specialMoves.push(...M.clone(M.READY_POWERS[i].powers))); },
        'power-remove'(i) { change(doc => doc.piece.specialMoves.splice(i, 1)); },
        'power-piece'(i) {
            const { effect } = S.doc.piece.specialMoves[i];
            choosePiece(effect.name === 'morph' ? 'What does it turn into?' : 'Which piece is created?', { mine: true }, ({ entry, mine }) => editPower(i, p => {
                delete p.effect.settings.customDef;
                p.effect.settings.pieceType = entry ? entry.factory : 'customPiece';
                if (mine) p.effect.settings.customDef = M.toSaved(M.fromSaved(mine), mine.id);
            }));
        },
        'power-square'(i, x, y) {
            editPower(i, p => {
                const free = M.freeCheck(p);
                Object.assign(p.effect.settings, { offsetX: x, offsetY: -y });
                if (free > -1) p.condition[free] = M.freeSquare(p.effect.settings);
            });
        },
        'cond-add'(i) { editPower(i, p => p.condition.push({ name: 'Rank', settings: { rank: 3, axis: 'Vertical' } })); },
        'cond-remove'(arg) { editCondition(arg, (c, p, ci) => p.condition.splice(ci, 1)); },
        'cond-square'(arg, x, y) { editCondition(arg, c => { c.settings = { offsetX: x, offsetY: -y }; }); },

        opponent(arg) { S.opponent = arg; answer(); render(); },
        'try-click'(arg, x, y) {
            if (S.opponent === 'random' && S.game.state.turn === 'black') return;
            if (playSafely(() => S.game.click(x, y))) answer();
            render();
        },
        'try-undo'() {
            S.game.undo();
            // Go back to White's turn when Black answers by itself
            while (S.opponent !== 'me' && S.game.state.turn === 'black' && S.game.canUndo) S.game.undo();
            render();
        },
        'try-restart'() { S.game = null; render(); },
        'save-piece'() { storePiece(false); },
        'save-copy'() { storePiece(true); },
        'place-this'() { placeOnBoard(S.doc.editingId); },

        'place-tool'(arg) { S.place.tool = arg; render(); },
        'place-color'(arg) { S.place.color = arg; render(); },
        'place-source'(arg) {
            S.place.source = arg;
            S.place.key = arg === 'classic' ? 'pawnImage' : S.mine.length ? S.mine[0].id : null;
            render();
        },
        'pick-piece'(arg) { S.place.key = arg; render(); },
        'map-click'(arg, x, y) {
            const { tool, color, source, key } = S.place;
            if (tool === 'place' && !key) return toast('Pick a piece to place first.');
            if (tool === 'place' && isRemoved(x, y)) return toast('That square was removed. Restore it before placing a piece there.');
            change(map => {
                const old = map.pieces.find(p => p.x === x && p.y === y);
                map.pieces = map.pieces.filter(p => p !== old);
                if (tool === 'square') {
                    if (isRemoved(x, y)) map.removed = map.removed.filter(r => r[0] !== x || r[1] !== y);
                    else map.removed.push([x, y]);
                }
                if (tool !== 'place') return;
                const mine = source === 'mine' && S.mine.find(p => p.id === key);
                const same = old && old.color === color && (old.key === key || old.customId === key);
                // Clicking with the same piece again takes it away
                if (!same) map.pieces.push(mine ? { x, y, color, customId: key, customDef: M.toSaved(M.fromSaved(mine), key) } : { x, y, color, key });
            });
        },
        'save-map'() {
            const { map } = S;
            if (!map.name.trim()) return toast('Give your board a name first.');
            if (!map.pieces.length) return toast('Place at least one piece first.');
            busy(async () => {
                const boardSquares = [];
                for (let y = 0; y < map.rows; y++) for (let x = 0; x < map.cols; x++) if (!isRemoved(x, y)) boardSquares.push({ light: false, x, y });
                const saved = await api('/maps', {
                    method: 'POST',
                    json: {
                        name: map.name.trim(), squares: boardSquares,
                        pieces: map.pieces.map(p => {
                            const base = { x: p.x, y: p.y, color: p.color };
                            if (!p.customId) return { ...base, pieceType: M.byKey(p.key).file };
                            const def = customDef(p);
                            const entry = M.byKey(def.imageName);
                            return { ...base, pieceType: entry ? entry.file : undefined, isCustom: true, customDef: def };
                        })
                    }
                });
                window.location.href = `/hotseat?gameType=customMap&customGameId=${saved._id}&AIColor=black&AIPowerBlack=customEvolution`;
            });
        }
    };

    const changes = {
        hook(value, i) { editPower(i, p => { p.hook = value; }); },
        effect(value, i) { editPower(i, p => { p.effect.name = value; }); },
        winner(value, i) { editPower(i, p => { p.effect.settings.pieceType = value; }); },
        where(value, i) {
            editPower(i, p => {
                const free = M.freeCheck(p);
                if (value === 'pick') delete p.effect.settings.target;
                else {
                    if (free > -1) p.condition.splice(free, 1);
                    p.effect.settings.target = 'previousSquare';
                }
            });
        },
        free(checked, i) {
            editPower(i, p => {
                const free = M.freeCheck(p);
                if (checked && free < 0) p.condition.push(M.freeSquare(p.effect.settings));
                if (!checked && free > -1) p.condition.splice(free, 1);
            });
        },
        'cond-kind'(value, arg) {
            editCondition(arg, c => {
                c.name = value;
                // Not the created piece's square: that condition is shown as the checkbox
                c.settings = value === 'Rank' ? { rank: 3, axis: 'Vertical' } : { offsetX: 0, offsetY: 2 };
            });
        },
        'cond-rank'(value, arg) { editCondition(arg, c => { c.settings.rank = Math.max(1, parseInt(value, 10) || 1); }); },
        'cond-axis'(value, arg) { editCondition(arg, c => { c.settings.axis = value; }); },
        flip(checked) { change(doc => { doc.piece.flipForBlack = checked; }); },
        size(value, side) {
            const size = Math.min(30, Math.max(1, parseInt(value, 10) || 8));
            change(map => {
                map[side] = size;
                map.pieces = map.pieces.filter(p => p.x < map.cols && p.y < map.rows);
                map.removed = map.removed.filter(([x, y]) => x < map.cols && y < map.rows);
            });
        }
    };

    // Text fields: one undo step per visit to the field, and no redraw while typing
    const fields = {
        pieceName: v => { S.doc.piece.name = v; $('cardName').textContent = v || 'Unnamed piece'; },
        pieceValue: v => { S.doc.piece.value = Math.max(0, parseFloat(v) || 0); },
        piecePosValue: v => { S.doc.piece.posValue = Math.max(0, parseFloat(v) || 0); },
        mapName: v => { S.map.name = v; }
    };
    let typingIn = null;

    document.addEventListener('click', event => {
        const el = event.target.closest('[data-do]');
        if (!el || el.disabled) return;
        const { arg, x, y } = el.dataset;
        actions[el.dataset.do](arg, Number(x), Number(y));
    });

    document.addEventListener('change', event => {
        const el = event.target;
        if (el.dataset.change) changes[el.dataset.change](el.type === 'checkbox' ? el.checked : el.value, el.dataset.arg);
    });

    document.addEventListener('input', event => {
        const field = fields[event.target.id];
        if (!field) return;
        if (typingIn !== event.target) {
            typingIn = event.target;
            history().record(current());
            $('history').querySelector('[data-do="undo"]').disabled = false;
            $('history').querySelector('[data-do="redo"]').disabled = true;
        }
        field(event.target.value);
        saveDraft();
    });
    document.addEventListener('focusout', () => { typingIn = null; });

    document.addEventListener('keydown', event => {
        const key = event.key.toLowerCase();
        if (!(event.ctrlKey || event.metaKey) || (key !== 'z' && key !== 'y')) return;
        // Leave text fields and open dialogs to the browser
        if (event.target.matches('input[type="text"], input[type="number"], input[type="email"], input[type="password"]') || $('dialog').open) return;
        event.preventDefault();
        timeTravel(key === 'y' || event.shiftKey ? 'redo' : 'undo');
    });

    document.addEventListener('submit', event => {
        if (event.target.id !== 'uploadForm') return;
        event.preventDefault();
        const body = new FormData(event.target);
        if ([...body.values()].some(file => file.size > 500 * 1024)) return toast('Each picture can be up to 500 KB. Please choose smaller ones.');
        busy(async () => {
            const pair = await api('/api/upload-image-pair', { method: 'POST', body });
            S.uploads.unshift({ white: pair.whiteImageUrl, black: pair.blackImageUrl });
            actions['upload-pick'](0);
            toast('Uploaded, and picked for your piece.');
        });
    });

    loadDraft();
    render();
    loadAccount();
})();
