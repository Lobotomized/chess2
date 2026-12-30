// Chess Lords: all pictures. Creatures and heroes use the game's own piece
// images; land, buildings and icons are drawn here in the same flat style with
// thick black outlines. Every sprite is drawn once and cached.
(function (root) {
    'use strict';
    const D = root.HeroesData;
    const T = 64; // sprite pixels per map tile
    const INK = '#1c1512', PINK = '#f4586d', BONE = '#f6efe2';

    // Preview builds can hand in their own picture addresses.
    const url = file => (root.HEROES_ASSETS && root.HEROES_ASSETS[file]) || '/static/lg/' + file;

    // ---- Piece images, trimmed to their drawing so they all sit alike ----
    const pieces = new Map();
    let onLoad = () => {};
    function piece(icon, color) {
        const file = (color || 'white') + icon + '.png';
        if (!pieces.has(file)) {
            const img = new Image(), rec = { canvas: null };
            pieces.set(file, rec);
            rec.ready = new Promise(done => {
                img.onload = () => { rec.canvas = trim(img); onLoad(); done(); };
                img.onerror = done;
            });
            img.src = url(file);
        }
        return pieces.get(file).canvas;
    }
    function trim(img) {
        const S = 200, a = document.createElement('canvas');
        const k = S / Math.max(img.width, img.height);
        a.width = Math.ceil(img.width * k); a.height = Math.ceil(img.height * k);
        const g = a.getContext('2d', { willReadFrequently: true });
        g.drawImage(img, 0, 0, a.width, a.height);
        const d = g.getImageData(0, 0, a.width, a.height).data;
        let x0 = a.width, y0 = a.height, x1 = 0, y1 = 0;
        for (let y = 0; y < a.height; y++) for (let x = 0; x < a.width; x++) {
            if (d[(y * a.width + x) * 4 + 3] > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
        }
        if (x1 <= x0) return a;
        const c = document.createElement('canvas');
        c.width = x1 - x0 + 1; c.height = y1 - y0 + 1;
        c.getContext('2d').drawImage(a, x0, y0, c.width, c.height, 0, 0, c.width, c.height);
        return c;
    }
    // Draws a piece standing on (x, y), fitted in a box of w by h.
    function drawPiece(g, icon, color, x, y, w, h) {
        const c = piece(icon, color);
        if (!c) return;
        const k = Math.min(w / c.width, h / c.height);
        g.drawImage(c, x - c.width * k / 2, y - c.height * k, c.width * k, c.height * k);
    }
    function preload() {
        const all = [];
        const add = (i, c) => { piece(i, c); all.push(pieces.get(c + i + '.png').ready); };
        for (const c of Object.values(D.CREATURES)) { add(c.icon, 'white'); add(c.icon, 'black'); }
        for (const l of Object.values(D.LEADERS)) for (const i of l.icons) { add(i, 'white'); add(i, 'black'); }
        return Promise.all(all);
    }
    // A hero looks like the piece it is on the board; pairs show both.
    const portrait = h => D.LEADERS[h.leader].icons;
    function drawPieces(g, icons, color, x, y, w, h) {
        if (icons.length === 1) { drawPiece(g, icons[0], color, x, y, w, h); return; }
        drawPiece(g, icons[1], color, x + w * .2, y - h * .1, w * .66, h * .82);
        drawPiece(g, icons[0], color, x - w * .2, y, w * .66, h * .82);
    }
    // The same as a picture of its own, or null while the pieces still load.
    const pairs = new Map();
    function leaderPic(leader, color) {
        const icons = D.LEADERS[leader].icons, key = leader + color;
        if (icons.length === 1) return piece(icons[0], color);
        if (!icons.every(i => piece(i, color))) return null;
        if (!pairs.has(key)) {
            const c = document.createElement('canvas');
            c.width = 200; c.height = 190;
            drawPieces(c.getContext('2d'), icons, color, 100, 188, 196, 200);
            pairs.set(key, c);
        }
        return pairs.get(key);
    }

    // ---- Sprite cache ----
    const cache = new Map();
    function sprite(key, w, h, draw) {
        if (!cache.has(key)) {
            const c = document.createElement('canvas');
            c.width = w * 2; c.height = h * 2;
            const g = c.getContext('2d');
            g.scale(2, 2); g.lineJoin = g.lineCap = 'round'; g.lineWidth = 2.6; g.strokeStyle = INK;
            draw(pen(g), g);
            cache.set(key, { c, w, h });
        }
        return cache.get(key);
    }
    // A tiny drawing language: every shape is filled, then outlined.
    function pen(g) {
        const done = (fill, line) => { if (fill) { g.fillStyle = fill; g.fill(); } if (line !== 0) { const w = g.lineWidth; if (line) g.lineWidth = line; g.stroke(); g.lineWidth = w; } };
        const o = {
            poly(pts, fill, line) { g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.closePath(); done(fill, line); return o; },
            rect(x, y, w, h, fill, line) { g.beginPath(); g.rect(x, y, w, h); done(fill, line); return o; },
            round(x, y, w, h, r, fill, line) { g.beginPath(); g.roundRect(x, y, w, h, r); done(fill, line); return o; },
            oval(x, y, rx, ry, fill, line) { g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 7); done(fill, line); return o; },
            path(d, fill, line) { const p = new Path2D(d); if (fill) { g.fillStyle = fill; g.fill(p); } if (line !== 0) { const w = g.lineWidth; if (line) g.lineWidth = line; g.stroke(p); g.lineWidth = w; } return o; },
            line(pts, w, color) { g.save(); g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); if (w) g.lineWidth = w; if (color) g.strokeStyle = color; g.stroke(); g.restore(); return o; },
            shadow(x, y, rx, ry) { g.fillStyle = 'rgba(20,10,5,.22)'; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 7); g.fill(); return o; },
            // little building blocks
            roof(x, y, w, h, fill) { return o.poly([[x - 4, y], [x + w / 2, y - h], [x + w + 4, y]], fill); },
            cone(x, y, w, h, fill) { return o.path(`M${x - 3} ${y} Q${x + w * .35} ${y - h * .45} ${x + w / 2} ${y - h} Q${x + w * .65} ${y - h * .45} ${x + w + 3} ${y} Z`, fill); },
            crenel(x, y, w, h, fill, n) {
                const s = w / (2 * n - 1); const pts = [[x, y + h]];
                for (let i = 0; i < n; i++) { pts.push([x + 2 * i * s, y - 6], [x + (2 * i + 1) * s, y - 6]); if (i < n - 1) pts.push([x + (2 * i + 1) * s, y], [x + (2 * i + 2) * s, y]); }
                pts.push([x + w, y + h]); return o.poly(pts, fill);
            },
            door(x, y, w, h, fill) { return o.path(`M${x} ${y} v${-h + w / 2} a${w / 2} ${w / 2} 0 0 1 ${w} 0 v${h - w / 2} Z`, fill || '#4a2f22', 2); },
            win(x, y, r) { return o.oval(x, y, r, r * 1.3, '#ffd96a', 1.8); },
            flag(x, y, h, color) { o.line([[x, y], [x, y - h]], 2.6); return o.path(`M${x} ${y - h} q6 -4 11 0 t11 0 v10 q-6 4 -11 0 t-11 0 Z`, color, 2); },
        };
        return o;
    }

    // ---- Landscape ----
    const LAND = [
        { base: '#8fb356', dark: '#7da04a', light: '#a3c468', leaf: '#5f8f3c', leaf2: '#76a84a', trunk: '#6d4a2f', hill: '#a9b48c', cap: '#f2efe2', rock: '#b9b3a3' },
        { base: '#7d8a5e', dark: '#6b7850', light: '#8f9c6c', leaf: '#8c5a8f', leaf2: '#a874a4', trunk: '#e9dfc8', hill: '#8d8a78', cap: '#b9c795', rock: '#93907f' },
        { base: '#e3ebef', dark: '#cddae2', light: '#f7fbfd', leaf: '#4f8577', leaf2: '#f3f8fa', trunk: '#5d4636', hill: '#a9c0c9', cap: '#ffffff', rock: '#b4c3ca' },
        { base: '#8e7f78', dark: '#7b6d67', light: '#a19189', leaf: '#5c4d49', leaf2: '#6e5d58', trunk: '#463632', hill: '#756863', cap: '#e8704f', rock: '#6f635f' },
        { base: '#d9b679', dark: '#c9a466', light: '#e6c78f', leaf: '#8a7a2e', leaf2: '#a5943d', trunk: '#8a6236', hill: '#c79c63', cap: '#eccf97', rock: '#c4a883' },
        { base: '#a99bb0', dark: '#968a9e', light: '#bbafc2', leaf: '#54688a', leaf2: '#7d93b5', trunk: '#4d4350', hill: '#8a8fa3', cap: '#e9eef6', rock: '#aab0bf' },
    ];
    function tree(land, v) {
        const L = LAND[land];
        return sprite(`tree${land}-${v}`, 76, 92, p => {
            p.shadow(38, 84, 24, 6);
            if (land === 0) {
                p.path(`M33 86 L35 58 L43 58 L45 86 Z`, L.trunk);
                if (v % 2) p.path('M16 52 Q6 38 20 30 Q20 12 38 12 Q56 10 58 28 Q72 36 62 52 Q54 66 38 60 Q24 66 16 52 Z', L.leaf).path('M22 36 Q28 20 40 22 Q34 30 30 40 Z', L.leaf2, 0);
                else p.oval(38, 40, 22, 26, L.leaf).path('M24 38 Q26 22 38 20 Q34 32 32 44 Z', L.leaf2, 0);
            } else if (land === 1) { // giant mushrooms and curly stalks
                if (v % 3 === 0) p.path('M32 86 Q36 70 30 50 L46 50 Q42 70 46 86 Z', L.trunk).path('M8 50 Q12 18 38 18 Q64 18 68 50 Q38 60 8 50 Z', L.leaf).oval(26, 38, 5, 4, '#ecd9e8', 0).oval(44, 30, 6, 4, '#ecd9e8', 0).oval(54, 43, 4, 3, '#ecd9e8', 0);
                else p.path('M34 86 Q28 60 40 44 Q54 28 42 18 Q30 14 30 26 Q34 30 36 26', null, 7).path('M34 86 Q28 60 40 44 Q54 28 42 18 Q30 14 30 26 Q34 30 36 26', null, 7).oval(50, 58, 9, 7, L.leaf2).oval(26, 66, 8, 6, L.leaf);
            } else if (land === 2 || land === 5) {
                p.rect(34, 70, 8, 16, L.trunk);
                for (const [y, w] of [[74, 25], [56, 20], [38, 14]]) p.poly([[38 - w, y], [38, y - 26], [38 + w, y]], L.leaf).path(`M${38 - w * .55} ${y - 11} L38 ${y - 26} L${38 + w * .55} ${y - 11} Q${38 + w * .3} ${y - 6} 38 ${y - 12} Q${38 - w * .3} ${y - 5} ${38 - w * .55} ${y - 11} Z`, L.leaf2, 1.8);
            } else if (land === 3) {
                p.path('M32 86 Q36 60 30 44 L20 28 L24 26 L35 42 L36 20 L41 20 L41 44 L54 28 L58 31 L45 52 Q42 68 47 86 Z', L.leaf);
                if (v % 2) p.oval(56, 27, 4, 4, '#e8704f', 1.6).oval(21, 25, 3.5, 3.5, '#e8704f', 1.6);
            } else {
                p.path('M32 86 V34 Q32 24 38 24 Q45 24 45 34 V86 Z', L.leaf).path('M32 62 H24 Q16 62 16 54 V44 Q16 39 20 39 Q24 39 24 44 V53 H32', L.leaf).path('M45 54 H51 V42 Q51 37 55 37 Q60 37 60 42 V56 Q60 63 52 63 H45', L.leaf);
                p.line([[38, 34], [38, 80]], 1.4).oval(38, 23, 4, 3, PINK, 1.6);
            }
        });
    }
    function mountain(land, v) {
        const L = LAND[land];
        return sprite(`mount${land}-${v}`, 100, 104, (p, g) => {
            p.shadow(50, 96, 42, 7);
            const s = v % 2 ? 1 : -1;
            g.save(); if (s < 0) { g.translate(100, 0); g.scale(-1, 1); }
            p.path('M52 97 L66 52 Q73 38 79 52 L96 97 Z', L.hill);
            p.path('M4 97 Q22 56 34 24 Q42 6 51 24 Q60 58 78 97 Z', L.hill);
            p.path('M34 24 Q42 6 51 24 L56 40 Q50 48 46 40 Q41 50 36 41 Q32 47 27 41 Z', L.cap, 2);
            p.path('M54 50 Q58 72 70 95 L56 95 Q50 72 54 50 Z', 'rgba(30,15,10,.16)', 0);
            if (land === 3) p.path('M42 14 Q36 2 46 -4', null, 2);
            g.restore();
        });
    }
    function rock(land, v) {
        const L = LAND[land];
        return sprite(`rock${land}-${v}`, 72, 60, p => {
            p.shadow(36, 53, 28, 5);
            if (v % 2) p.path('M8 52 L14 30 L28 20 L40 30 L44 52 Z', L.rock).path('M36 53 L42 36 L56 34 L66 52 Z', L.rock).path('M14 30 L28 20 L30 34 Z', 'rgba(255,255,255,.35)', 0);
            else p.path('M10 53 Q6 34 24 24 Q42 14 54 32 Q66 42 62 53 Z', L.rock).path('M18 38 Q24 26 38 25 Q28 32 24 42 Z', 'rgba(255,255,255,.35)', 0);
        });
    }

    // ---- Resource icons (also used by the resource bar) ----
    function resource(k) {
        return sprite('res-' + k, 44, 44, p => {
            p.shadow(22, 38, 17, 4);
            if (k === 'wood') for (const [x, y] of [[4, 25], [9, 14]]) { p.round(x, y, 30, 12, 5, '#a8713f').oval(x + 30, y + 6, 4.5, 6, '#e8c48f').oval(x + 30, y + 6, 1.6, 2.4, null, 1.3); }
            if (k === 'ore') p.path('M5 38 L8 24 L18 16 L26 22 L28 38 Z', '#8d98a3').path('M20 38 L24 24 L34 22 L40 38 Z', '#a9b4be').path('M8 24 L18 16 L18 28 Z', '#c8d1d8', 0);
            if (k === 'mercury') p.path('M17 6 h10 v9 q12 6 12 16 q0 8 -17 8 q-17 0 -17 -8 q0 -10 12 -16 Z', '#e8eef2').path('M7 28 q8 -5 15 0 t15 -1 q2 9 -15 9 q-16 0 -15 -8 Z', '#b04a3c', 1.6).round(15, 3, 14, 6, 2, '#a8713f');
            if (k === 'sulfur') p.path('M4 38 Q8 22 15 24 Q18 8 25 20 Q34 18 40 38 Z', '#f2cf3f').path('M12 32 Q14 26 18 28', null, 1.6).path('M26 28 Q30 26 31 32', null, 1.6);
            if (k === 'crystal') p.poly([[10, 38], [5, 20], [12, 10], [18, 22], [18, 38]], '#e2506b').poly([[17, 38], [15, 14], [22, 3], [29, 14], [27, 38]], '#ff8397').poly([[27, 38], [28, 22], [35, 14], [40, 24], [36, 38]], '#e2506b').line([[22, 6], [21, 34]], 1.3);
            if (k === 'gems') p.poly([[5, 18], [13, 8], [31, 8], [39, 18], [22, 38]], '#3fbf8e').line([[5, 18], [39, 18]], 1.6).line([[15, 18], [22, 37], [29, 18], [22, 8], [15, 18]], 1.6).poly([[13, 8], [20, 8], [15, 17], [6, 17]], '#9be6c8', 0);
            if (k === 'gold') { for (const [x, y] of [[4, 32], [4, 27], [4, 22], [21, 32], [21, 27], [21, 22], [21, 17], [21, 12]]) p.round(x, y, 18, 6, 3, '#f7c948', 2); p.path('M8 23.5 h7', null, 1.2).path('M25 13.5 h7', null, 1.2); }
        });
    }

    // ---- Buildings on the map. All stand on the bottom middle of their sprite ----
    const town = faction => sprite('town-' + faction, 200, 168, (p, g) => towns.townSprite(faction, p, g));
    function mine(k) {
        return sprite('mine-' + k, 104, 100, (p, g) => {
            p.shadow(52, 92, 44, 7);
            if (k === 'wood') {
                p.rect(20, 48, 50, 42, '#b98654').roof(20, 48, 50, 26, '#7e5636').door(30, 90, 18, 26);
                p.oval(74, 72, 17, 17, '#c9d0d6'); for (let a = 0; a < 10; a++) p.poly([[74 + 16 * Math.cos(a * .628), 72 + 16 * Math.sin(a * .628)], [74 + 22 * Math.cos(a * .628 + .25), 72 + 22 * Math.sin(a * .628 + .25)], [74 + 16 * Math.cos(a * .628 + .5), 72 + 16 * Math.sin(a * .628 + .5)]], '#c9d0d6', 1.8);
                p.oval(74, 72, 4, 4, INK).round(60, 80, 38, 12, 5, '#a8713f').oval(97, 86, 4, 6, '#e8c48f');
                return;
            }
            const hill = { ore: '#a39a8c', mercury: '#b89a8c', sulfur: '#c9b04e', crystal: '#b08a96', gems: '#86a88c', gold: '#b08d5a' }[k];
            p.path('M6 92 Q10 44 36 34 Q50 12 68 30 Q96 42 98 92 Z', hill).path('M20 60 Q28 42 42 40 Q32 50 30 64 Z', 'rgba(255,255,255,.28)', 0);
            p.door(34, 92, 36, 40, '#2c1d16').line([[34, 92], [34, 62]], 6).line([[70, 92], [70, 62]], 6).line([[30, 60], [74, 60]], 7, '#8a5f3a').line([[34, 90], [34, 63]], 3.4, '#8a5f3a').line([[70, 90], [70, 63]], 3.4, '#8a5f3a');
            const r = resource(k);
            g.drawImage(r.c, 30, 58, 42, 42);
            g.drawImage(r.c, 4, 68, 28, 28);
        });
    }
    // A hollow mountain full of gold, with a dragon on top until somebody has beaten them
    const utopia = looted => sprite('site-utopia' + (looted ? '-open' : ''), 116, 124, (p, g) => {
        p.shadow(58, 115, 52, 7);
        p.path('M6 114 Q8 78 22 70 L28 50 Q40 46 46 38 L72 38 Q80 48 90 50 L95 72 Q110 82 110 114 Z', '#7b5a6b').path('M15 102 Q18 80 30 74 L35 56 Q42 54 48 46 Q46 62 38 72 Q24 86 15 102 Z', 'rgba(255,255,255,.2)', 0);
        p.line([[88, 60], [84, 72], [92, 82]], 2).line([[27, 88], [21, 98]], 2);
        p.path('M34 114 V84 Q36 60 58 60 Q80 60 82 84 V114 Z', '#2c1d16');
        for (const s of [-1, 1]) p.path(`M${58 + s * 31} 114 V84 L${58 + s * 27} 72 L${58 + s * 23} 84 V114 Z`, '#efe0c0');
        if (looted) { p.oval(50, 111, 3.5, 2.5, '#f7c948', 1.6).line([[62, 112], [72, 108]], 3); return; }
        p.path('M37 114 Q44 94 58 92 Q72 94 79 114 Z', '#f7c948');
        for (const [x, y] of [[48, 108], [58, 101], [68, 108], [58, 111]]) p.oval(x, y, 4, 3, '#ffe28a', 1.6);
        p.poly([[58, 86], [63, 91], [58, 97], [53, 91]], PINK, 1.8);
        drawPiece(g, 'Dragon', 'black', 58, 58, 66, 57);
    });
    function site(o) {
        if (o.type === 'utopia') return utopia(o.looted);
        const key = o.type + (o.stat || '') + (o.type === 'vault' && o.looted ? '-open' : '') + (o.type === 'dwelling' && o.big ? '-big' : '');
        return sprite('site-' + key, 88, 100, (p, g) => {
            p.shadow(44, 92, 36, 6);
            switch (o.type) {
                case 'dwelling':
                    p.rect(16, 50, 56, 42, '#e8d7b5').roof(12, 52, 64, 34, o.big ? '#7a5b8f' : '#8c5a3a').door(34, 92, 20, 28).win(24, 66, 4).win(64, 66, 4).rect(56, 18, 9, 18, '#b9b3a3', 2);
                    break;
                case 'stat':
                    if (o.stat === 'pow') p.poly([[30, 92], [36, 26], [44, 12], [52, 26], [58, 92]], '#7a6f9c').path('M46 34 l-8 16 h9 l-6 18', null, 3).path('M18 40 l6 6 l-4 4 l8 8 M70 34 l-5 7 l5 3 l-6 8', null, 2);
                    if (o.stat === 'lead') p.rect(10, 80, 68, 12, '#b98654').flag(20, 80, 52, PINK).flag(44, 80, 66, '#f7c948').flag(62, 80, 48, '#4c6f9c').round(30, 62, 28, 18, 3, '#e8d7b5', 2).line([[34, 71], [54, 71]], 2);
                    if (o.stat === 'log') p.rect(14, 48, 48, 44, '#b98654').roof(12, 50, 52, 26, '#3f5a86').door(22, 92, 16, 24).round(42, 60, 14, 10, 2, BONE, 2).line([[72, 92], [72, 36]], 5).poly([[58, 34], [78, 34], [86, 41], [78, 48], [58, 48]], '#f7c948');
                    if (o.stat === 'know') p.rect(12, 46, 64, 46, BONE).roof(10, 48, 68, 28, '#4c6f9c').door(36, 92, 16, 24).line([[24, 50], [24, 91]], 4).line([[64, 50], [64, 91]], 4).round(32, 52, 24, 10, 2, PINK, 2);
                    break;
                case 'stone':
                    p.path('M24 92 Q20 30 44 16 Q68 28 64 92 Z', '#a3a8a8').path('M44 34 l-8 8 l8 8 l8 -8 Z M36 60 h16 M38 68 h12 M36 76 h16', null, 2.4).path('M30 40 Q34 26 42 22', null, 2);
                    break;
                case 'windmill':
                    p.path('M28 92 L34 42 H54 L60 92 Z', BONE).roof(32, 44, 24, 16, '#d8475c').door(37, 92, 14, 20).win(44, 60, 3.5);
                    g.save(); g.translate(44, 38); for (let i = 0; i < 4; i++) { g.rotate(Math.PI / 2); p.poly([[-2, 0], [-9, -34], [5, -34], [2, 0]], '#efe0c0', 2).line([[-2, -4], [-2, -33]], 1.4); } g.restore();
                    p.oval(44, 38, 4, 4, INK);
                    break;
                case 'waterwheel':
                    p.rect(34, 44, 44, 48, '#b98654').roof(32, 46, 48, 26, '#7e5636').door(54, 92, 14, 22);
                    p.oval(28, 68, 23, 23, null).oval(28, 68, 15, 15, null, 2); for (let a = 0; a < 8; a++) p.line([[28, 68], [28 + 23 * Math.cos(a * .785), 68 + 23 * Math.sin(a * .785)]], 2.4, '#7e5636');
                    p.path('M2 90 q8 -6 15 0 t15 0 t15 0', '#6fb6d6', 2);
                    break;
                case 'well':
                    p.path('M20 92 V66 H68 V92 Q44 100 20 92 Z', '#b9b3a3').oval(44, 66, 24, 8, '#4c8fb8').line([[24, 64], [24, 34]], 4).line([[64, 64], [64, 34]], 4).roof(16, 38, 56, 22, '#8c5a3a').line([[44, 34], [44, 56]], 1.8).rect(39, 54, 10, 8, '#8a5f3a', 2);
                    break;
                case 'stables':
                    p.rect(12, 48, 64, 44, '#a8713f').poly([[6, 50], [18, 26], [70, 26], [82, 50]], '#d8475c').rect(20, 62, 20, 30, '#3b2719').rect(48, 62, 20, 30, '#3b2719').line([[20, 78], [40, 78]], 3).line([[48, 78], [68, 78]], 3);
                    drawPiece(g, 'Horse', 'white', 31, 82, 20, 26);
                    break;
                case 'tower':
                    p.path('M32 92 L36 36 H52 L56 92 Z', '#c9c0ae').crenel(28, 26, 32, 14, '#efe6d3', 3).door(38, 92, 12, 18).win(44, 56, 3.5).flag(44, 22, 16, PINK);
                    break;
                case 'shrine':
                    p.rect(18, 84, 52, 9, '#c9c0ae').rect(24, 42, 8, 42, BONE).rect(56, 42, 8, 42, BONE).poly([[14, 42], [44, 20], [74, 42]], '#7a5b8f').oval(44, 66, 9, 9, '#7fd0e8').oval(41, 63, 2.5, 2.5, '#fff', 0).rect(36, 75, 16, 9, '#c9c0ae', 2);
                    break;
                case 'hut':
                    p.path('M14 92 Q14 56 44 40 Q74 56 74 92 Z', '#b08d5a').path('M44 40 L38 24 M44 40 L52 26', null, 3).door(34, 92, 20, 28).path('M22 72 q8 -12 14 -14 M66 72 q-8 -12 -14 -14', null, 1.8).oval(66, 84, 5, 5, '#ffd96a', 2);
                    break;
                case 'sign':
                    p.rect(40, 50, 8, 42, '#8a5f3a').poly([[14, 40], [68, 40], [78, 53], [68, 66], [14, 66]], '#d9a866').line([[22, 49], [62, 49]], 2.4).line([[22, 57], [54, 57]], 2.4);
                    break;
                case 'vault':
                    p.rect(12, 42, 64, 50, '#8f8a99').poly([[8, 44], [18, 26], [70, 26], [80, 44]], '#6c6776').oval(44, 68, 17, 17, o.looted ? '#2c1d16' : '#c9ccd3');
                    if (!o.looted) { p.oval(44, 68, 6, 6, PINK); for (let a = 0; a < 4; a++) p.line([[44 + 6 * Math.cos(a * 1.57), 68 + 6 * Math.sin(a * 1.57)], [44 + 13 * Math.cos(a * 1.57), 68 + 13 * Math.sin(a * 1.57)]], 3); }
                    break;
            }
        });
    }
    const chest = () => sprite('chest', 56, 48, p => p.shadow(28, 43, 23, 4).round(6, 20, 44, 22, 2, '#a8713f').path('M6 22 Q6 6 28 6 Q50 6 50 22 Z', '#c08850').rect(23, 17, 10, 13, '#f7c948').oval(28, 23, 1.8, 2.6, INK, 0).line([[14, 9], [14, 41]], 2).line([[42, 9], [42, 41]], 2));
    const campfire = () => sprite('campfire', 56, 56, p => p.shadow(28, 49, 22, 4).path('M28 6 Q46 24 42 38 Q38 46 28 46 Q18 46 14 38 Q12 28 20 22 Q22 28 26 26 Q30 18 28 6 Z', '#f08a35').path('M28 24 Q38 34 34 42 Q28 46 23 42 Q20 34 28 24 Z', '#ffd96a', 1.6).line([[10, 50], [46, 42]], 7).line([[46, 50], [10, 42]], 7).line([[11, 49.6], [45, 42.4]], 3, '#8a5f3a').line([[45, 49.6], [11, 42.4]], 3, '#8a5f3a'));

    function artifact(id) {
        const a = D.ARTIFACTS[id], c = ['', '#c9ccd3', '#f7c948', PINK, '#9a7fd6', '#5fd0c0'][a.tier];
        return sprite('art-' + id, 48, 48, p => {
            p.shadow(24, 43, 16, 3.5);
            if (id === 'goldboard') {
                p.round(6, 6, 36, 36, 4, '#f7c948');
                for (let i = 0; i < 16; i++) p.rect(10 + (i % 4) * 7, 10 + Math.floor(i / 4) * 7, 7, 7, (i + Math.floor(i / 4)) % 2 ? '#a86a1c' : '#fff0b8', 1);
                return;
            }
            if (id === 'ransom' || id === 'treasury') { // a chest, open and overflowing at tier 5
                if (a.tier === 5) for (const [x, y] of [[14, 15], [24, 11], [34, 15], [19, 19], [29, 19]]) p.oval(x, y, 5.5, 5.5, '#f7c948', 2);
                else p.path('M7 22 Q8 9 24 9 Q40 9 41 22 Z', c);
                p.rect(7, 21, 34, 20, a.tier === 5 ? c : '#8a5f3a').rect(20, 18, 8, 11, '#f7c948', 2);
                return;
            }
            if (id === 'mageorb') { p.path('M10 42 Q12 33 24 33 Q36 33 38 42 Z', '#8a5f3a').oval(24, 21, 15, 15, c).path('M15 25 Q20 16 25 22 Q30 28 34 18', null, 2.5).oval(18, 14, 3, 3, BONE, 0); return; }
            if (id === 'magiccrown') { p.poly([[8, 40], [5, 18], [14, 27], [16, 11], [24, 25], [32, 11], [34, 27], [43, 18], [40, 40]], c); for (const [x, y] of [[5, 16], [16, 9], [32, 9], [43, 16]]) p.oval(x, y, 3.5, 3.5, PINK, 2); p.rect(8, 34, 32, 7, '#f7c948', 2); return; }
            if (id === 'sorcery') { p.round(9, 6, 30, 36, 3, '#7a3b5e').rect(9, 6, 7, 36, '#5a3b28', 2).poly([[27, 13], [30, 21], [37, 24], [30, 27], [27, 35], [24, 27], [18, 24], [24, 21]], '#f7c948', 2); return; }
            if (id === 'encyclopedia') { p.round(9, 6, 30, 36, 3, c).rect(13, 10, 22, 28, BONE, 2).line([[17, 17], [31, 17]], 2).line([[17, 23], [31, 23]], 2).line([[17, 29], [26, 29]], 2); return; }
            if (id === 'whistle') { p.path('M8 8 Q24 26 38 10', null, 2.5).oval(18, 29, 11, 11, c).rect(18, 18, 24, 9, c).oval(18, 29, 4, 4, INK, 0); return; }
            if (id === 'gloves') { for (const x of [5, 25]) p.path(`M${x + 2} 32 L${x} 16 Q${x + 2} 12 ${x + 5} 16 L${x + 5} 10 Q${x + 8} 5 ${x + 11} 10 L${x + 11} 14 Q${x + 15} 10 ${x + 17} 15 L${x + 16} 32 Z`, BONE).rect(x + 1, 31, 16, 9, c); return; }
            if (id === 'drum') { p.rect(8, 17, 32, 20, c).oval(24, 37, 16, 5, c).rect(9.5, 32, 29, 5, c, 0).oval(24, 17, 16, 6, BONE).line([[9, 22], [16, 38], [24, 24], [32, 38], [39, 22]], 2).line([[8, 5], [21, 16]], 3).line([[40, 5], [27, 16]], 3); return; }
            if (id === 'firstbanner') { p.line([[11, 4], [11, 44]], 5).path('M13 7 L41 7 L34 17 L41 28 L13 28 Z', c).oval(23, 14, 3.5, 3.5, BONE, 2).poly([[19, 25], [21, 17], [25, 17], [27, 25]], BONE, 2); return; }
            if (id === 'whiterobe') { p.path('M17 6 L31 6 L43 18 L36 24 L38 43 L10 43 L12 24 L5 18 Z', BONE).path('M17 6 L24 17 L31 6', c).line([[24, 17], [24, 43]], 2.5).rect(12, 26, 24, 5, '#f7c948', 2).rect(20, 35, 8, 3, c, 0); return; }
            if (id === 'haunted') { p.path('M8 5 Q12 15 24 16 Q36 15 40 5', null, 3).oval(24, 29, 14, 14, '#5a4a78').oval(24, 29, 14, 14, null, 2.5).path('M16 37 V27 Q16 19 24 19 Q32 19 32 27 V37 L29 34 L26.5 37 L24 34 L21.5 37 L19 34 Z', BONE, 2).oval(21, 27, 1.8, 2.4, INK, 0).oval(27, 27, 1.8, 2.4, INK, 0); return; }
            if (id === 'arachnid') { p.path('M8 5 Q12 15 24 16 Q36 15 40 5', null, 3).oval(24, 29, 14, 14, c).oval(24, 29, 14, 14, null, 2.5); for (const s of [-1, 1]) for (const [x, y, u, v] of [[6, 20, 9, 24], [8, 25, 11, 29], [8, 32, 11, 34], [6, 35, 9, 39]]) p.line([[24, 29], [24 + s * x, y], [24 + s * u, v]], 1.8); p.oval(24, 32, 5, 6, INK, 0).oval(24, 24, 3.5, 3.5, INK, 0).oval(24, 33, 1.8, 2.4, PINK, 0); return; }
            if (id === 'lantern') { p.path('M17 11 Q24 1 31 11', null, 3).rect(14, 11, 20, 5, '#5a3b28', 2).round(15, 16, 18, 20, 3, '#fff0b8').path('M24 19 Q31 27 24 33 Q17 27 24 19 Z', '#f0703a', 2).rect(12, 36, 24, 6, '#5a3b28', 2); return; }
            if (id === 'spyglass') { p.poly([[5, 34], [11, 42], [25, 31], [19, 23]], '#8a5f3a').poly([[19, 23], [25, 31], [41, 17], [33, 7]], c).line([[25, 18], [32, 26]], 2); return; }
            if (a.gold) { // a bag of coins, the better one bursting with them
                if (a.tier > 1) p.oval(17, 11, 5, 5, '#f7c948', 2).oval(31, 11, 5, 5, '#f7c948', 2).oval(24, 8, 5, 5, '#f7c948', 2);
                p.path('M17 16 Q4 27 9 38 Q13 43 24 43 Q35 43 39 38 Q44 27 31 16 Z', a.tier > 1 ? '#a4506a' : '#b98654').rect(15, 13, 18, 5, '#5a3b28', 2).oval(24, 30, 6.5, 6.5, '#f7c948', 2);
                return;
            }
            switch (a.slot) {
                case 'weapon': p.poly([[24, 3], [29, 10], [28, 30], [20, 30], [19, 10]], c).rect(13, 29, 22, 5, '#8a5f3a').rect(21, 33, 6, 9, '#5a3b28'); break;
                case 'shield': p.path('M8 9 Q24 2 40 9 Q42 32 24 43 Q6 32 8 9 Z', c).line([[24, 6], [24, 41]], 2.4).line([[9, 21], [39, 21]], 2.4); break;
                case 'helm': /crown/.test(id) ? p.poly([[7, 38], [5, 14], [15, 24], [24, 8], [33, 24], [43, 14], [41, 38]], '#f7c948').oval(24, 31, 3.5, 3.5, c, 2) : p.path('M8 36 Q6 8 24 8 Q42 8 40 36 Z', c).rect(5, 33, 38, 7, '#8a5f3a').oval(24, 7, 3.5, 3.5, PINK, 2); break;
                case 'armor': p.path('M10 8 L18 5 Q24 11 30 5 L38 8 L43 19 L36 23 V42 H12 V23 L5 19 Z', c).line([[24, 12], [24, 41]], 2).line([[13, 30], [35, 30]], 2); break;
                case 'boots': p.path('M9 7 H21 V28 Q33 28 33 38 V41 H9 Z', c).path('M24 7 H35 V24 Q45 26 44 36 V38 H34', c).line([[9, 14], [21, 14]], 2); break;
                case 'neck': p.path('M8 7 Q10 30 24 32 Q38 30 40 7', null, 3).poly([[24, 27], [32, 35], [24, 44], [16, 35]], c); break;
                case 'ring': p.oval(24, 29, 12, 12, null, 8).oval(24, 29, 12, 12, null, 3).line([[12, 29], [12, 28.9]], 1); p.poly([[24, 6], [31, 12], [24, 20], [17, 12]], c); break;
                default: p.oval(24, 26, 15, 15, c).oval(24, 26, 9, 9, BONE, 2).line([[24, 26], [24, 19]], 2).line([[24, 26], [29, 28]], 2).rect(21, 5, 6, 7, '#8a5f3a', 2);
            }
        });
    }
    function spell(id) {
        const col = { bolt: '#f7c948', haste: '#f4a340', ants: '#a5c96a', stone: '#a3a8a8', clairvoyance: '#7fb8ff', polymorph: '#ff9aaa', blink: '#b79ad6', sight: '#e8c48f', fleet: '#a5c96a', fireball: '#f0703a', sword: '#a3a8a8', storm: '#8f7fe0', freeze: '#9fd8ec', flash: '#f7e27a', brood: '#6f9a4a', apocalypse: '#6a4fb8', death: '#5c4d49', swarm: '#4d7a3a', winter: '#7fb8ff', incinerate: '#d8432f', revive: '#ff9aaa', swords: '#7d8794', astrology: '#5b6fc0', portal: '#7fd0c0', swap: '#f2a65a', silence: '#8a93b8', prospect: '#c99a5b', martyr: '#d86a5a', leak: '#5fa0e0', conscription: '#a5c96a', control: '#8f5fc0', masshaste: '#e07a3a', townportal: '#5b8fc0' }[id];
        return sprite('spell-' + id, 48, 48, p => {
            p.oval(24, 24, 21, 21, col);
            ({
                bolt: () => p.path('M27 8 L15 26 H23 L20 40 L34 21 H25 Z', '#fff', 2.2),
                stone: () => p.rect(11, 14, 26, 21, '#e8ecec', 2.2).line([[11, 21], [37, 21]], 2).line([[11, 28], [37, 28]], 2).line([[24, 14], [24, 21]], 2).line([[17, 21], [17, 28]], 2).line([[31, 21], [31, 28]], 2).line([[24, 28], [24, 35]], 2),
                clairvoyance: () => p.path('M8 25 Q24 9 40 25 Q24 41 8 25 Z', '#fff', 2.2).oval(24, 25, 7, 7, '#b79ad6', 2).line([[24, 25], [24, 20]], 2).line([[24, 25], [21, 27]], 2),
                polymorph: () => p.path('M15 38 H34 V34 Q34 14 21 11 L20 15 Q12 21 12 27 L16 29 L23 25 Q22 31 16 34 Z', '#fff', 2.2).oval(21, 19, 1.6, 1.6, '#3a2320', 0),
                haste: () => p.path('M29 10 L19 24 L29 38 M39 10 L29 24 L39 38', null, 4).line([[8, 17], [16, 17]], 2.6).line([[6, 24], [13, 24]], 2.6).line([[8, 31], [16, 31]], 2.6),
                ants: () => p.line([[13, 15], [35, 33]], 2.2).line([[35, 15], [13, 33]], 2.2).line([[11, 24], [37, 24]], 2.2).line([[21, 12], [17, 6]], 2).line([[27, 12], [31, 6]], 2).oval(24, 34, 6, 8, '#8a5f3a', 2).oval(24, 23, 4.5, 5, '#8a5f3a', 2).oval(24, 14, 5, 5, '#8a5f3a', 2),
                blink: () => p.oval(16, 30, 6, 6, '#fff', 2).path('M22 24 Q30 10 36 18 M36 18 l-7 -1 M36 18 l1 -7', null, 2.6),
                sight: () => p.path('M8 24 Q24 9 40 24 Q24 39 8 24 Z', '#fff', 2.2).oval(24, 24, 6, 6, PINK, 2), fleet: () => p.path('M14 10 h9 v14 q12 1 12 10 h-21 Z', '#fff', 2.2),
                fireball: () => p.path('M24 7 Q38 20 35 30 Q32 40 24 40 Q14 40 13 29 Q13 23 18 19 Q19 25 22 24 Q26 17 24 7 Z', '#f7c948', 2.2).oval(24, 32, 5, 6, '#fff', 0),
                sword: () => p.poly([[33, 8], [39, 9], [40, 15], [23, 32], [16, 25]], '#fff', 2.2).line([[12, 22], [26, 36]], 4).line([[17, 31], [10, 38]], 4),
                storm: () => p.path('M12 25 Q6 24 8 18 Q10 13 16 15 Q19 7 27 10 Q32 11 33 15 Q41 14 41 20 Q41 25 35 25 Z', '#fff', 2.2).poly([[17, 27], [12, 35], [16, 35], [14, 42], [22, 32], [18, 32], [20, 27]], '#f7c948', 1.6).poly([[31, 27], [26, 35], [30, 35], [28, 42], [36, 32], [32, 32], [34, 27]], '#f7c948', 1.6),
                freeze: () => { for (let a = 0; a < 3; a++) p.line([[24 - 14 * Math.cos(a * 1.047), 24 - 14 * Math.sin(a * 1.047)], [24 + 14 * Math.cos(a * 1.047), 24 + 14 * Math.sin(a * 1.047)]], 3); },
                flash: () => p.oval(13, 33, 5, 5, '#fff', 2).poly([[34, 6], [36.5, 13], [43, 15], [36.5, 18], [34, 25], [31, 18], [25, 15], [31, 13]], '#fff', 2).line([[18, 28], [27, 21]], 2.6),
                brood: () => p.line([[12, 17], [36, 35]], 2.2).line([[36, 17], [12, 35]], 2.2).line([[10, 27], [38, 27]], 2.2).oval(24, 34, 8, 9, '#8a5f3a', 2).oval(24, 22, 5, 5, '#8a5f3a', 2).poly([[17, 15], [15, 6], [20, 10], [24, 5], [28, 10], [33, 6], [31, 15]], '#f7c948', 2),
                apocalypse: () => { for (const [x, y] of [[13, 9], [23, 13], [33, 9]]) p.poly([[x + 4, y], [x - 3, y + 14], [x + 1, y + 14], [x - 2, y + 25], [x + 7, y + 10], [x + 2, y + 10], [x + 6, y]], '#f7c948', 1.6); },
                death: () => p.path('M24 9 Q38 9 38 23 Q38 29 33 32 V39 H15 V32 Q10 29 10 23 Q10 9 24 9 Z', '#fff', 2.2).oval(18, 23, 4, 4.5, '#3a2320', 0).oval(30, 23, 4, 4.5, '#3a2320', 0).line([[21, 34], [21, 39]], 2).line([[27, 34], [27, 39]], 2),
                swarm: () => { for (const [x, y] of [[24, 13], [14, 30], [34, 30]]) p.oval(x, y + 4, 6, 7, '#8a5f3a', 2).oval(x, y - 5, 3.6, 3.6, '#8a5f3a', 2).poly([[x - 5, y - 8], [x - 4, y - 14], [x, y - 10], [x + 4, y - 14], [x + 5, y - 8]], '#f7c948', 1.4); },
                winter: () => { p.rect(20, 6, 8, 6, '#8a5f3a', 2).path('M20 12 H28 V18 Q37 21 37 31 Q37 41 24 41 Q11 41 11 31 Q11 21 20 18 Z', '#fff', 2.2); for (let a = 0; a < 3; a++) p.line([[24 - 8 * Math.cos(a * 1.047), 30 - 8 * Math.sin(a * 1.047)], [24 + 8 * Math.cos(a * 1.047), 30 + 8 * Math.sin(a * 1.047)]], 2); },
                incinerate: () => { for (const [x, y] of [[15, 25], [33, 25], [24, 16]]) p.path(`M${x} ${y - 12} Q${x + 9} ${y} ${x + 7} ${y + 7} Q${x + 5} ${y + 13} ${x} ${y + 13} Q${x - 6} ${y + 13} ${x - 7} ${y + 6} Q${x - 7} ${y - 2} ${x} ${y - 12} Z`, '#f7c948', 2); },
                revive: () => p.path('M24 38 Q6 26 12 15 Q19 8 24 17 Q29 8 36 15 Q42 26 24 38 Z', '#fff', 2.2).line([[24, 18], [24, 30]], 3).line([[18, 24], [30, 24]], 3),
                swords: () => { for (const [x, y] of [[13, 6], [24, 11], [35, 6]]) p.poly([[x - 3, y + 8], [x + 3, y + 8], [x + 3, y + 24], [x, y + 30], [x - 3, y + 24]], '#fff', 1.8).line([[x - 5, y + 8], [x + 5, y + 8]], 2.6).line([[x, y + 2], [x, y + 8]], 2.6); },
                astrology: () => p.oval(21, 24, 11, 11, '#f7e9b0', 2.2).oval(26, 21, 9, 9, '#5b6fc0', 0).poly([[34, 12], [35.5, 16], [39, 17], [35.5, 18.5], [34, 22], [32.5, 18.5], [29, 17], [32.5, 16]], '#fff', 1.6).oval(35, 31, 1.8, 1.8, '#fff', 1),
                swap: () => p.path('M11 19 H29 V12 L40 21 L29 30 V24 H11 Z', '#fff', 2.2).path('M37 31 H22 V25 L9 34 L22 42 V37 H37 Z', '#f7c948', 2.2),
                silence: () => p.path('M9 13 H39 V32 H25 L17 40 V32 H9 Z', '#fff', 2.2).line([[19, 17], [29, 28]], 3.4).line([[29, 17], [19, 28]], 3.4),
                prospect: () => p.line([[15, 11], [30, 30]], 4).path('M6 22 Q9 9 25 8 Q17 13 11 23 Z', '#e8ecec', 2.2).poly([[25, 28], [30, 22], [38, 22], [42, 28], [33, 40]], '#7fd0e8', 2.2).line([[25, 28], [42, 28]], 1.8),
                martyr: () => p.path('M24 40 Q10 32 10 13 L24 8 L38 13 Q38 32 24 40 Z', '#fff', 2.2).poly([[24, 14], [27, 21], [34, 22], [29, 27], [30, 34], [24, 30], [18, 34], [19, 27], [14, 22], [21, 21]], '#f7c948', 1.8),
                leak: () => p.path('M20 8 Q33 22 31 29 Q29 36 20 36 Q11 36 9 29 Q7 22 20 8 Z', '#fff', 2.2).path('M35 24 Q41 32 40 36 Q39 40 35 40 Q31 40 30 36 Q29 32 35 24 Z', '#b79ad6', 2),
                conscription: () => { for (const [x, y] of [[14, 19], [34, 19], [24, 14]]) p.path(`M${x - 8} ${y + 21} Q${x - 3} ${y + 14} ${x - 3} ${y + 5} H${x + 3} Q${x + 3} ${y + 14} ${x + 8} ${y + 21} Z`, '#fff', 2).oval(x, y, 5.5, 5.5, '#fff', 2); },
                masshaste: () => { for (const [x, y] of [[19, 13], [13, 24], [19, 35]]) p.poly([[x, y - 5], [x + 8, y - 5], [x + 14, y], [x + 8, y + 5], [x, y + 5], [x + 5, y]], '#fff', 2); },
                control: () => p.path('M14 40 V31 Q9 27 9 20 Q10 9 23 9 Q36 9 37 21 L40 28 H36 V34 H29 V40 Z', '#fff', 2.2).path('M23 15 Q31 15 30 21 Q29 27 23 26 Q18 25 19 21 Q20 18 24 20', null, 2.4),
                townportal: () => p.path('M8 39 V18 H13 V22 H17 V13 H22 V17 H26 V13 H31 V22 H35 V18 H40 V39 Z', '#fff', 2.2).path('M18 39 V31 a6 6 0 0 1 12 0 V39 Z', '#b79ad6', 2),
                portal: () => p.path('M14 38 V22 a10 10 0 0 1 20 0 V38 Z', '#fff', 2.2).path('M20 38 V25 a4 4 0 0 1 8 0 V38', null, 2),
            })[id]();
        });
    }
    function skillIcon(id) {
        const m = { pathfinding: '⛰', marching: '➤', scouting: '◉', estates: '¤', tradesman: '⚒', learning: '✎', wisdom: '✦', mysticism: '☾', intelligence: '✺', resistance: '⛨', medic: '✚', diplomacy: '❦' };
        return m[id];
    }

    // ---- The ground ----
    const G_T = 40; // pixels per tile in the ground picture
    function hash(x, y, s) { let h = (x * 374761393 + y * 668265263 + (s || 0) * 982451653) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
    // One picture of a map above Large would take more memory than a phone has to spare.
    // Those are painted in pieces of PART by PART tiles, each when it first comes into view,
    // and only the last KEEP of them are kept. From far away one small picture does.
    const PART = 12, KEEP = 40, FAR_T = 16;
    // `draw(g, T, x, y, w, h)` paints what the view at (x, y) shows, with T pixels to a tile.
    // The map editor hands in the ground it has and the tiles that changed, `box`, and
    // only the land around them is painted again.
    function ground(G, old, box) {
        if (old) { old.repaint(G, box); return old; }
        const N = G.size, P = N > 60 ? PART : N, parts = new Map();
        let now = G, far = null;
        const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
        const cut = v => Math.max(0, Math.min(N, v)), all = { x0: 0, y0: 0, x1: N, y1: N };
        const paintFar = b => { const g = far.getContext('2d'); g.setTransform(FAR_T / G_T, 0, 0, FAR_T / G_T, 0, 0); land(g, now, b); };
        const paintPart = (p, b) => { const g = p.c.getContext('2d'); g.setTransform(1, 0, 0, 1, -p.x, -p.y); land(g, now, b || p.b); };
        function part(i, j) {
            const key = j * N + i;
            let p = parts.get(key);
            if (p) parts.delete(key); // the last one used goes to the end
            else {
                // two pixels more on every side, so that no seams show between them
                const lo = v => Math.max(0, v * P * G_T - 2), hi = v => Math.min(N, (v + 1) * P) * G_T, end = v => Math.min(N * G_T, hi(v) + 2);
                p = { x: lo(i), y: lo(j), c: canvas(end(i) - lo(i), end(j) - lo(j)), b: { x0: cut(i * P - 1), y0: cut(j * P - 1), x1: cut((i + 1) * P + 1), y1: cut((j + 1) * P + 1) } };
                paintPart(p);
            }
            parts.set(key, p);
            return p;
        }
        return {
            draw(g, T, x, y, w, h) {
                if (P < N && T < 20) {
                    if (!far) { far = canvas(N * FAR_T, N * FAR_T); paintFar(all); }
                    g.drawImage(far, 0, 0, N * T, N * T);
                    return;
                }
                const k = T / G_T, last = Math.ceil(N / P) - 1, at = v => Math.max(0, Math.min(last, Math.floor(v / T / P)));
                let used = 0;
                for (let j = at(y); j <= at(y + h); j++) for (let i = at(x); i <= at(x + w); i++) { const p = part(i, j); used++; g.drawImage(p.c, p.x * k, p.y * k, p.c.width * k, p.c.height * k); }
                for (const key of parts.keys()) { if (parts.size <= Math.max(KEEP, used)) break; parts.delete(key); }
            },
            repaint(map, box) {
                now = map;
                const b = { x0: cut(box.x0 - 2), y0: cut(box.y0 - 2), x1: cut(box.x1 + 3), y1: cut(box.y1 + 3) };
                for (const p of parts.values()) {
                    const q = { x0: Math.max(b.x0, p.b.x0), y0: Math.max(b.y0, p.b.y0), x1: Math.min(b.x1, p.b.x1), y1: Math.min(b.y1, p.b.y1) };
                    if (q.x0 < q.x1 && q.y0 < q.y1) paintPart(p, q);
                }
                if (far) paintFar(b);
            },
        };
    }
    // Paints the land of the tiles in `b`
    function land(g, G, b) {
        const N = G.size;
        // what lies on a tile reaches less than two tiles far
        const cut = v => Math.max(0, Math.min(N, v));
        const X0 = cut(b.x0 - 2), Y0 = cut(b.y0 - 2), X1 = cut(b.x1 + 2), Y1 = cut(b.y1 + 2);
        g.save();
        g.beginPath(); g.rect(b.x0 * G_T, b.y0 * G_T, (b.x1 - b.x0) * G_T, (b.y1 - b.y0) * G_T); g.clip();
        const ter = (x, y) => G.terrain[Math.min(N - 1, Math.max(0, y)) * N + Math.min(N - 1, Math.max(0, x))];
        g.fillStyle = LAND[0].base; g.fillRect(0, 0, N * G_T, N * G_T);
        const blob = (x, y, r, col, seed) => {
            g.fillStyle = col; g.beginPath();
            for (let i = 0; i <= 10; i++) { const a = i / 10 * Math.PI * 2, q = r * (0.86 + 0.28 * hash(x, y, seed + i % 10)); g[i ? 'lineTo' : 'moveTo']((x + .5) * G_T + Math.cos(a) * q, (y + .5) * G_T + Math.sin(a) * q); }
            g.fill();
        };
        for (let k = 0; k < LAND.length; k++) for (let y = Y0; y < Y1; y++) for (let x = X0; x < X1; x++) if (ter(x, y) === k) blob(x, y, G_T * .84, LAND[k].base, 3);
        for (let y = Y0; y < Y1; y++) for (let x = X0; x < X1; x++) {
            const L = LAND[ter(x, y)], h = hash(x, y, 77);
            if (h < .34) blob(x + hash(x, y, 5) * .5, y + hash(x, y, 6) * .5, G_T * (.2 + h), h < .17 ? L.dark : L.light, 20);
            g.strokeStyle = L.dark; g.lineWidth = 2; g.lineCap = 'round';
            if (h > .55) for (let i = 0; i < 2; i++) {
                const px = (x + hash(x, y, 30 + i)) * G_T, py = (y + hash(x, y, 40 + i)) * G_T;
                g.beginPath(); g.moveTo(px - 3, py - 4); g.lineTo(px - 1, py); g.moveTo(px + 1, py - 6); g.lineTo(px + 1, py); g.moveTo(px + 5, py - 4); g.lineTo(px + 3, py); g.stroke();
            }
        }
        // water with a sandy shore
        for (const [r, col] of [[.86, '#c9b48a'], [.7, '#3f7f9e'], [.6, '#5fa8c4']]) for (let y = Y0; y < Y1; y++) for (let x = X0; x < X1; x++) if (G.obst[y * N + x] === 3) blob(x, y, G_T * r, col, 9);
        for (let y = Y0; y < Y1; y++) for (let x = X0; x < X1; x++) if (G.obst[y * N + x] === 3) {
            g.strokeStyle = '#a7d6e4'; g.lineWidth = 2; const px = (x + .25 + hash(x, y, 3) * .3) * G_T, py = (y + .3 + hash(x, y, 4) * .4) * G_T;
            g.beginPath(); g.moveTo(px, py); g.quadraticCurveTo(px + 5, py - 5, px + 10, py); g.quadraticCurveTo(px + 15, py + 5, px + 20, py); g.stroke();
        }
        // roads
        const road = (x, y) => x >= 0 && y >= 0 && x < N && y < N && G.road[y * N + x];
        for (const [w, col] of [[20, 'rgba(70,45,25,.45)'], [15, '#d3b283'], [5, '#dfc399']]) {
            g.strokeStyle = col; g.lineWidth = w; g.lineCap = 'round'; g.beginPath();
            for (let y = Y0; y < Y1; y++) for (let x = X0; x < X1; x++) if (road(x, y)) for (const [dx, dy] of [[1, 0], [0, 1]]) if (road(x + dx, y + dy)) {
                const j = (a, b) => (hash(a, b, 60) - .5) * 10;
                g.moveTo((x + .5) * G_T + j(x, y), (y + .5) * G_T + j(y, x)); g.lineTo((x + dx + .5) * G_T + j(x + dx, y + dy), (y + dy + .5) * G_T + j(y + dy, x + dx));
            }
            g.stroke();
        }
        g.restore();
    }

    // ---- Towns, inside and on the map: see towns.js ----
    const towns = root.HeroesTowns({ pen, INK, PINK, BONE, D, piece, drawPiece, resource });

    const api = { T, G_T, INK, LAND, piece, drawPiece, preload, portrait, drawPieces, leaderPic, sprite, pen, tree, mountain, rock, resource, town, mine, site, chest, campfire, artifact, spell, skillIcon, ground, hash, townView: towns.townView, setOnLoad: f => { onLoad = f; } };
    root.HeroesArt = api;
})(self);
