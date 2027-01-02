// The picture library: ready-made white and black pairs, sorted by theme. Both map editors use it.
// A picture is stored on a piece as its address, the same way as an uploaded one.
(function () {
    const ROOT = '/static/library/';
    const urls = id => ({ white: `${ROOT}${id}-white.webp`, black: `${ROOT}${id}-black.webp` });

    let loading = null;
    function load() {
        loading = loading || fetch(ROOT + 'pieces.json').then(res => {
            if (!res.ok) throw new Error('The picture list did not load');
            return res.json();
        }).catch(err => { loading = null; throw err; });
        return loading;
    }

    // Matches the start of any word first, then anywhere in the name
    function search(themes, text) {
        const wanted = text.trim().toLowerCase();
        const starts = [], contains = [];
        themes.forEach(({ pieces }) => pieces.forEach(piece => {
            const name = piece[1].toLowerCase();
            if ((' ' + name).includes(' ' + wanted)) starts.push(piece);
            else if (name.includes(wanted)) contains.push(piece);
        }));
        return starts.concat(contains);
    }

    // isPicked(whiteUrl) says which picture is in use; onPick({ white, black }, name) runs on a tap.
    // color() says which side to show; call refresh() when it changes
    function create({ isPicked, onPick, color = () => 'white' }) {
        const node = document.createElement('div');
        node.className = 'pieceLibrary';
        node.innerHTML = `
            <div class="libraryControls">
                <select aria-label="Theme"></select>
                <input type="search" placeholder="Search…" aria-label="Search all pictures">
            </div>
            <div class="libraryGrid"></div>`;
        const theme = node.querySelector('select');
        const find = node.querySelector('input');
        const grid = node.querySelector('.libraryGrid');
        let themes = null;
        let scrolled = 0;
        grid.addEventListener('scroll', () => { scrolled = grid.scrollTop; });

        function refresh() {
            grid.querySelectorAll('.libraryTile').forEach(tile => {
                const pair = urls(tile.dataset.id);
                tile.setAttribute('aria-pressed', isPicked(pair.white));
                const img = tile.querySelector('img');
                if (img.getAttribute('src') !== pair[color()]) img.src = pair[color()];
            });
        }

        function message(text) {
            grid.textContent = '';
            const p = document.createElement('p');
            p.textContent = text;
            grid.appendChild(p);
        }

        function draw() {
            const shown = find.value.trim() ? search(themes, find.value) : themes[theme.value].pieces;
            if (!shown.length) return message('No pictures with that name.');
            grid.textContent = '';
            shown.forEach(([id, name]) => {
                const tile = document.createElement('button');
                tile.type = 'button';
                tile.className = 'libraryTile';
                tile.dataset.id = id;
                // Only the pictures on screen are downloaded
                const img = document.createElement('img');
                img.loading = 'lazy';
                img.alt = '';
                img.src = urls(id)[color()];
                const label = document.createElement('span');
                label.textContent = name;
                tile.append(img, label);
                tile.addEventListener('click', () => { onPick(urls(id), name); refresh(); });
                grid.appendChild(tile);
            });
            grid.scrollTop = scrolled = 0;
            refresh();
        }

        // Call when the library comes on screen. Opens on the theme of the picture in use, if it has one
        async function open() {
            if (!themes) {
                message('Loading pictures…');
                try {
                    themes = await load();
                } catch (err) {
                    return message('The pictures did not load. Open this tab again to retry.');
                }
                themes.forEach((t, i) => theme.add(new Option(`${t.theme} (${t.pieces.length})`, i)));
                showPicked();
            } else {
                grid.scrollTop = scrolled; // lost when the page is drawn again around the library
                refresh();
            }
        }

        function showPicked() {
            if (!themes) return;
            const index = themes.findIndex(t => t.pieces.some(([id]) => isPicked(urls(id).white)));
            if (index > -1) theme.value = index;
            find.value = '';
            draw();
            const picked = grid.querySelector('[aria-pressed="true"]');
            if (picked) grid.scrollTop = scrolled = picked.offsetTop - grid.offsetTop;
        }

        theme.addEventListener('change', () => { find.value = ''; draw(); });
        find.addEventListener('input', draw);
        return { node, open, refresh, showPicked };
    }

    window.PieceLibrary = { create, has: url => !!url && url.startsWith(ROOT) };
})();
