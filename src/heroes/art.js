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
    function town(faction, size) {
        const big = size ? 1 : 0;
        return sprite(`town-${faction}-${big}`, 200, 168, (p, g) => {
            p.shadow(100, 156, 88, 11);
            if (faction === 'classic') {
                const w = '#efe6d3', r = '#d8475c', s = '#d5c8af';
                p.rect(66, 44, 24, 70, s).cone(66, 44, 24, 34, r).rect(110, 44, 24, 70, s).cone(110, 44, 24, 34, r);
                p.crenel(76, 64, 48, 60, w, 4).cone(88, 40, 24, 36, r).rect(88, 40, 24, 26, w).win(100, 52, 4);
                p.crenel(24, 104, 152, 50, w, 9);
                p.crenel(12, 80, 32, 76, w, 3).cone(12, 74, 32, 38, r).crenel(156, 80, 32, 76, w, 3).cone(156, 74, 32, 38, r);
                p.door(84, 156, 32, 40).line([[92, 130], [92, 155]], 1.6).line([[100, 124], [100, 155]], 1.6).line([[108, 130], [108, 155]], 1.6);
                p.win(28, 100, 4).win(172, 100, 4).win(64, 122, 3.5).win(136, 122, 3.5);
            } else if (faction === 'bugs') { // the same mound and mushroom roofs as in the town, between a ladybug home and an ant hill
                const k = bugKit(p, g);
                k.spire(62, 156, 52, 104, MUD2).spire(140, 156, 52, 94, MUD2).lit(60, 100, 4).lit(141, 106, 4, true);
                k.cap(62, 64, 46, 26, PLUM).cap(140, 74, 42, 24, PLUM);
                k.spire(100, 156, 92, 128, MUD).lit(82, 104, 4.5).lit(118, 100, 4.5, true).lit(100, 82, 4.5).gate(100, 157, 32, 38);
                k.cap(100, 46, 74, 38, PINK);
                g.save(); g.translate(168, 157); g.scale(.52, .52); g.lineWidth = 4.6; BUG_HOMES.ladybug(p, g, k, 0, 0); g.restore();
                g.save(); g.translate(30, 157); g.scale(.46, .46); g.lineWidth = 5; BUG_HOMES.ant(p, g, k, 0, 0); g.restore();
            } else if (faction === 'medieval') {
                p.path('M74 156 Q84 110 70 74 L88 70 L100 40 L112 70 L130 74 Q116 110 128 156 Z', '#6b4a38');
                p.path('M22 74 Q8 48 34 40 Q36 14 66 20 Q84 -2 108 10 Q136 -2 148 24 Q180 22 178 50 Q196 74 166 82 Q150 98 128 84 Q100 98 74 84 Q44 98 22 74 Z', '#4f8577');
                p.path('M30 48 Q38 20 66 24 Q84 4 108 14 Q134 4 146 28 Q170 26 172 44 Q150 34 138 44 Q118 28 98 38 Q78 30 62 46 Q46 38 30 48 Z', '#f3f8fa', 1.8);
                p.round(18, 108, 44, 46, 4, '#8c6a4c').roof(18, 110, 44, 26, '#f3f8fa').door(32, 154, 16, 24).round(140, 112, 42, 42, 4, '#8c6a4c').roof(140, 114, 42, 26, '#f3f8fa').door(153, 154, 16, 22);
                p.door(86, 156, 28, 38, '#2c1d16').win(92, 96, 5).win(112, 92, 5).line([[62, 86], [62, 98]], 1.6).oval(62, 102, 5, 6, '#ffd96a').line([[142, 86], [142, 96]], 1.6).oval(142, 100, 5, 6, '#ffd96a');
            } else if (faction === 'promoters') { // a grey keep, half potion shop, with a dragon asleep on the roof
                const w = '#aeb4c4', d = '#8a90a3', r = '#3f5a86';
                p.rect(58, 62, 84, 92, w).poly([[48, 64], [70, 34], [130, 34], [152, 64]], r);
                p.path('M70 36 Q72 16 96 18 Q128 14 134 34 Q138 42 148 36 Q140 50 124 40 Q96 46 70 36 Z', '#6fa06a').path('M88 20 l5 -9 l5 9 M102 18 l5 -9 l5 9 M116 20 l5 -8 l4 10', '#4f7f4c', 2).path('M72 32 q5 4 10 0', null, 2);
                p.rect(14, 84, 38, 70, d).roof(14, 86, 38, 44, r).rect(148, 84, 38, 70, d).roof(148, 86, 38, 44, r);
                p.crenel(44, 122, 112, 32, w, 7);
                p.door(84, 154, 32, 34).win(76, 88, 4.5).win(100, 84, 4.5).win(124, 88, 4.5).win(33, 106, 4).win(167, 106, 4);
                p.path('M160 154 V140 L152 126 H182 L174 140 V154 Z', '#7fd0a0', 2).rect(159, 121, 16, 5, '#a8713f', 2);
                p.line([[26, 152], [42, 122]], 3).line([[42, 152], [26, 122]], 3).round(26, 130, 16, 16, 7, PINK, 2);
            } else {
                const w = '#8b8f99', d = '#6d717c', c = '#d9764a';
                p.rect(30, 34, 18, 90, c).rect(26, 28, 26, 10, d).rect(152, 24, 18, 100, c).rect(148, 18, 26, 10, d);
                p.oval(44, 14, 10, 8, '#e6e0da', 2).oval(56, 6, 7, 6, '#e6e0da', 2).oval(166, 7, 9, 6, '#e6e0da', 2);
                p.rect(20, 92, 160, 62, w).poly([[52, 92], [52, 62], [78, 78], [78, 62], [104, 78], [104, 62], [130, 78], [130, 62], [150, 78], [150, 92]], d);
                p.oval(100, 60, 22, 22, '#c9ccd3').oval(100, 60, 13, 13, PINK).oval(100, 60, 5, 5, INK);
                for (let a = 0; a < 8; a++) p.oval(100 + 25 * Math.cos(a * .785), 60 + 25 * Math.sin(a * .785), 4.5, 4.5, '#c9ccd3', 2);
                p.door(80, 156, 40, 40, '#3a3d47').line([[80, 138], [120, 138]], 2);
                for (const x of [34, 56, 136, 158]) p.rect(x - 7, 106, 14, 16, '#ffd96a', 2);
                for (let x = 28; x < 180; x += 16) p.oval(x, 148, 1.6, 1.6, INK, 0);
            }
        });
    }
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
    function site(o) {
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
            if (id === 'encyclopedia') { p.round(9, 6, 30, 36, 3, c).rect(13, 10, 22, 28, BONE, 2).line([[17, 17], [31, 17]], 2).line([[17, 23], [31, 23]], 2).line([[17, 29], [26, 29]], 2); return; }
            if (id === 'whistle') { p.path('M8 8 Q24 26 38 10', null, 2.5).oval(18, 29, 11, 11, c).rect(18, 18, 24, 9, c).oval(18, 29, 4, 4, INK, 0); return; }
            if (id === 'gloves') { for (const x of [5, 25]) p.path(`M${x + 2} 32 L${x} 16 Q${x + 2} 12 ${x + 5} 16 L${x + 5} 10 Q${x + 8} 5 ${x + 11} 10 L${x + 11} 14 Q${x + 15} 10 ${x + 17} 15 L${x + 16} 32 Z`, BONE).rect(x + 1, 31, 16, 9, c); return; }
            if (id === 'drum') { p.rect(8, 17, 32, 20, c).oval(24, 37, 16, 5, c).rect(9.5, 32, 29, 5, c, 0).oval(24, 17, 16, 6, BONE).line([[9, 22], [16, 38], [24, 24], [32, 38], [39, 22]], 2).line([[8, 5], [21, 16]], 3).line([[40, 5], [27, 16]], 3); return; }
            if (id === 'firstbanner') { p.line([[11, 4], [11, 44]], 5).path('M13 7 L41 7 L34 17 L41 28 L13 28 Z', c).oval(23, 14, 3.5, 3.5, BONE, 2).poly([[19, 25], [21, 17], [25, 17], [27, 25]], BONE, 2); return; }
            if (id === 'whiterobe') { p.path('M17 6 L31 6 L43 18 L36 24 L38 43 L10 43 L12 24 L5 18 Z', BONE).path('M17 6 L24 17 L31 6', c).line([[24, 17], [24, 43]], 2.5).rect(12, 26, 24, 5, '#f7c948', 2).rect(20, 35, 8, 3, c, 0); return; }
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
        const col = { bolt: '#f7c948', haste: '#f4a340', ants: '#a5c96a', stone: '#a3a8a8', clairvoyance: '#7fb8ff', polymorph: '#ff9aaa', blink: '#b79ad6', sight: '#e8c48f', fleet: '#a5c96a', fireball: '#f0703a', sword: '#a3a8a8', storm: '#8f7fe0', freeze: '#9fd8ec', flash: '#f7e27a', brood: '#6f9a4a', apocalypse: '#6a4fb8', death: '#5c4d49', swarm: '#4d7a3a', winter: '#7fb8ff', incinerate: '#d8432f', revive: '#ff9aaa', swords: '#7d8794', astrology: '#5b6fc0', portal: '#7fd0c0' }[id];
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
                portal: () => p.path('M14 38 V22 a10 10 0 0 1 20 0 V38 Z', '#fff', 2.2).path('M20 38 V25 a4 4 0 0 1 8 0 V38', null, 2),
            })[id]();
        });
    }
    function skillIcon(id) {
        const m = { pathfinding: '⛰', marching: '➤', scouting: '◉', estates: '¤', tradesman: '⚒', learning: '✎', wisdom: '✦', mysticism: '☾', intelligence: '✺', resistance: '⛨', medic: '✚', diplomacy: '❦' };
        return m[id];
    }

    // ---- The ground, painted once per game ----
    const G_T = 40; // pixels per tile in the ground picture
    function hash(x, y, s) { let h = (x * 374761393 + y * 668265263 + (s || 0) * 982451653) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
    function ground(G) {
        const N = G.size, c = document.createElement('canvas');
        c.width = c.height = N * G_T;
        const g = c.getContext('2d');
        const ter = (x, y) => G.terrain[Math.min(N - 1, Math.max(0, y)) * N + Math.min(N - 1, Math.max(0, x))];
        g.fillStyle = LAND[0].base; g.fillRect(0, 0, c.width, c.height);
        const blob = (x, y, r, col, seed) => {
            g.fillStyle = col; g.beginPath();
            for (let i = 0; i <= 10; i++) { const a = i / 10 * Math.PI * 2, q = r * (0.86 + 0.28 * hash(x, y, seed + i % 10)); g[i ? 'lineTo' : 'moveTo']((x + .5) * G_T + Math.cos(a) * q, (y + .5) * G_T + Math.sin(a) * q); }
            g.fill();
        };
        for (let k = 0; k < LAND.length; k++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (ter(x, y) === k) blob(x, y, G_T * .84, LAND[k].base, 3);
        for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
            const L = LAND[ter(x, y)], h = hash(x, y, 77);
            if (h < .34) blob(x + hash(x, y, 5) * .5, y + hash(x, y, 6) * .5, G_T * (.2 + h), h < .17 ? L.dark : L.light, 20);
            g.strokeStyle = L.dark; g.lineWidth = 2; g.lineCap = 'round';
            if (h > .55) for (let i = 0; i < 2; i++) {
                const px = (x + hash(x, y, 30 + i)) * G_T, py = (y + hash(x, y, 40 + i)) * G_T;
                g.beginPath(); g.moveTo(px - 3, py - 4); g.lineTo(px - 1, py); g.moveTo(px + 1, py - 6); g.lineTo(px + 1, py); g.moveTo(px + 5, py - 4); g.lineTo(px + 3, py); g.stroke();
            }
        }
        // water with a sandy shore
        for (const [r, col] of [[.86, '#c9b48a'], [.7, '#3f7f9e'], [.6, '#5fa8c4']]) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (G.obst[y * N + x] === 3) blob(x, y, G_T * r, col, 9);
        for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (G.obst[y * N + x] === 3) {
            g.strokeStyle = '#a7d6e4'; g.lineWidth = 2; const px = (x + .25 + hash(x, y, 3) * .3) * G_T, py = (y + .3 + hash(x, y, 4) * .4) * G_T;
            g.beginPath(); g.moveTo(px, py); g.quadraticCurveTo(px + 5, py - 5, px + 10, py); g.quadraticCurveTo(px + 15, py + 5, px + 20, py); g.stroke();
        }
        // roads
        const road = (x, y) => x >= 0 && y >= 0 && x < N && y < N && G.road[y * N + x];
        for (const [w, col] of [[20, 'rgba(70,45,25,.45)'], [15, '#d3b283'], [5, '#dfc399']]) {
            g.strokeStyle = col; g.lineWidth = w; g.lineCap = 'round'; g.beginPath();
            for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (road(x, y)) for (const [dx, dy] of [[1, 0], [0, 1]]) if (road(x + dx, y + dy)) {
                const j = (a, b) => (hash(a, b, 60) - .5) * 10;
                g.moveTo((x + .5) * G_T + j(x, y), (y + .5) * G_T + j(y, x)); g.lineTo((x + dx + .5) * G_T + j(x + dx, y + dy), (y + dy + .5) * G_T + j(y + dy, x + dx));
            }
            g.stroke();
        }
        return c;
    }

    // ---- The Bugs town: earth mounds, mushroom roofs and homes that look like who lives in them ----
    const MUD = '#b98f63', MUD2 = '#9c744c', DIRT = '#5a3b28', DARK = '#3b2719', GLOW = '#ffd96a', PLUM = '#7d5a8f', WEB = 'rgba(255,255,255,.85)';
    // Bigger pieces both the town view and the map picture are put together from.
    function bugKit(p, g) {
        const o = {
            // a filled shape with a soft shadow along its right side
            solid(d, fill, s, line) {
                const q = new Path2D(d), rest = new Path2D();
                g.save(); g.fillStyle = fill; g.fill(q); g.clip(q);
                rest.rect(-2000, -2000, 5000, 5000); rest.addPath(q, new DOMMatrix().translate(-s, -s * .25));
                g.fillStyle = 'rgba(58,20,48,.2)'; g.fill(rest, 'evenodd'); g.restore();
                return p.path(d, null, line);
            },
            // a mushroom cap whose rim is centred on (x, y)
            cap(x, y, w, h, fill, line) {
                const a = w / 2;
                p.path(`M${x - a * .8} ${y} Q${x} ${y + h * .34} ${x + a * .8} ${y} Z`, '#f3dcc3', line);
                o.solid(`M${x - a} ${y} Q${x - a * .9} ${y - h * .72} ${x} ${y - h} Q${x + a * .9} ${y - h * .72} ${x + a} ${y} Q${x} ${y + h * .2} ${x - a} ${y} Z`, fill, w * .13, line);
                for (const [u, v, r] of [[-.5, .3, .1], [-.12, .62, .12], [.34, .36, .1], [.04, .2, .07]]) p.oval(x + a * u, y - h * v, w * r, h * r * 1.15, BONE, 0);
                return o;
            },
            // a mushroom with its foot on (x, y)
            shroom(x, y, w, h, fill, line) {
                const s = w * .17;
                o.solid(`M${x - s * 1.25} ${y} Q${x - s * .6} ${y - h * .4} ${x - s} ${y - h * .62} H${x + s} Q${x + s * .6} ${y - h * .4} ${x + s * 1.25} ${y} Z`, BONE, s * .7, line);
                return o.cap(x, y - h * .55, w, h * .5, fill, line);
            },
            // a spire of baked earth
            spire(x, y, w, h, fill, line) {
                const a = w / 2;
                o.solid(`M${x - a} ${y} Q${x - a * .86} ${y - h * .42} ${x - a * .5} ${y - h * .6} Q${x - a * .42} ${y - h * .9} ${x} ${y - h} Q${x + a * .46} ${y - h * .88} ${x + a * .52} ${y - h * .58} Q${x + a * .9} ${y - h * .4} ${x + a} ${y} Z`, fill, w * .16, line);
                for (const [u, v, r] of [[-.42, .2, .3], [.1, .34, .32], [-.24, .52, .24], [.02, .74, .16]]) p.path(`M${x + a * (u - r)} ${y - h * v} q${a * r} ${a * r * .5} ${a * r * 2} 0`, null, 1.6);
                return o;
            },
            lit(x, y, r, dark) { p.oval(x, y, r * 1.35, r * 1.7, MUD2, 1.6); return p.oval(x, y, r * .85, r * 1.15, dark ? DARK : GLOW, 1.4), o; },
            // a round doorway with a warm light inside
            gate(x, y, w, h) {
                p.path(`M${x - w * .66} ${y} v${-h * .5} a${w * .66} ${h * .58} 0 0 1 ${w * 1.32} 0 v${h * .5} Z`, MUD2, 2);
                p.path(`M${x - w / 2} ${y} v${-h * .46} a${w / 2} ${h * .46} 0 0 1 ${w} 0 v${h * .46} Z`, DARK, 2);
                return p.path(`M${x - w * .3} ${y - 1} v${-h * .28} a${w * .3} ${h * .3} 0 0 1 ${w * .6} 0 v${h * .28} Z`, '#c9793a', 0), o;
            },
            feelers(x, y, s, line) { p.path(`M${x - s * .25} ${y} Q${x - s * .3} ${y - s} ${x - s} ${y - s * 1.05} M${x + s * .25} ${y} Q${x + s * .3} ${y - s} ${x + s} ${y - s * 1.05}`, null, line || 2.6); p.oval(x - s, y - s * 1.05, s * .16, s * .16, INK, 0).oval(x + s, y - s * 1.05, s * .16, s * .16, INK, 0); return o; },
            // threads from (x, y) out to each point, tied together ring by ring
            web(x, y, ends) {
                for (const [a, b] of ends) p.line([[x, y], [a, b]], 1.3, WEB);
                for (const k of [.28, .52, .76, .96]) for (let i = 1; i < ends.length; i++) {
                    const [a, b] = ends[i - 1], [c, d] = ends[i], m = k * .86;
                    g.strokeStyle = WEB; p.path(`M${x + (a - x) * k} ${y + (b - y) * k} Q${x + ((a + c) / 2 - x) * m} ${y + ((b + d) / 2 - y) * m} ${x + (c - x) * k} ${y + (d - y) * k}`, null, 1.2); g.strokeStyle = INK;
                }
                return o;
            },
        };
        return o;
    }
    const BUG_HOMES = {
        ant(p, g, k, x, y) { // a hill of three round parts, like an ant
            k.solid(`M${x - 58} ${y} Q${x - 56} ${y - 46} ${x - 26} ${y - 52} Q${x - 30} ${y - 80} ${x - 14} ${y - 86} Q${x - 16} ${y - 112} ${x + 4} ${y - 112} Q${x + 22} ${y - 110} ${x + 18} ${y - 86} Q${x + 34} ${y - 78} ${x + 28} ${y - 52} Q${x + 58} ${y - 44} ${x + 60} ${y} Z`, '#c79a6a', 12);
            p.path(`M${x - 26} ${y - 52} q27 11 54 0 M${x - 14} ${y - 86} q16 8 32 0`, null, 2); k.feelers(x + 2, y - 111, 17);
            k.gate(x - 2, y, 28, 32); k.lit(x - 34, y - 24, 5, true).lit(x + 36, y - 26, 5).lit(x - 8, y - 66, 4.5).lit(x + 14, y - 68, 4.5, true).lit(x + 2, y - 98, 4);
            for (const [a, b] of [[-66, -3], [-54, 2], [66, 0], [54, 3]]) p.oval(x + a, y + b, 5, 3.6, '#c79a6a', 1.6);
        },
        queenbug(p, g, k, x, y) { // striped like the queen, with her horns and wings
            for (const s of [-1, 1]) { p.path(`M${x + s * 38} ${y - 58} Q${x + s * 78} ${y - 98} ${x + s * 72} ${y - 50} Q${x + s * 62} ${y - 26} ${x + s * 40} ${y - 36} Z`, PINK); p.path(`M${x + s * 50} ${y - 56} q${s * 10} -8 ${s * 12} 4`, null, 2); }
            p.path(`M${x - 22} ${y - 100} Q${x - 34} ${y - 118} ${x - 26} ${y - 130} M${x + 22} ${y - 100} Q${x + 34} ${y - 118} ${x + 26} ${y - 130}`, null, 9);
            k.solid(`M${x - 40} ${y} Q${x - 58} ${y - 40} ${x - 38} ${y - 72} Q${x - 34} ${y - 112} ${x} ${y - 113} Q${x + 34} ${y - 112} ${x + 38} ${y - 72} Q${x + 58} ${y - 40} ${x + 40} ${y} Z`, '#f4f1ee', 13);
            for (const [a, b] of [[-46, 26], [-44, 54], [45, 26], [43, 54]]) p.path(`M${x + a} ${y - b} q${a < 0 ? 12 : -12} 3 ${a < 0 ? 15 : -15} -4`, null, 5);
            for (const [a, b] of [[-20, 48], [2, 54], [20, 46], [-12, 70], [12, 72]]) p.line([[x + a, y - b], [x + a + 7, y - b - 3]], 2.2);
            k.lit(x - 13, y - 88, 5).lit(x + 13, y - 88, 5); k.gate(x, y, 28, 34);
            for (const [a, b] of [[-54, 1], [-43, 5], [52, 3]]) p.oval(x + a, y + b - 7, 7.5, 10, BONE, 2);
        },
        spider(p, g, k, x, y) { // a hollow with the spider's face, slung in a web between dead trees
            const l = `M${x - 78} ${y} Q${x - 66} ${y - 60} ${x - 76} ${y - 108} Q${x - 74} ${y - 128} ${x - 54} ${y - 140} Q${x - 62} ${y - 122} ${x - 62} ${y - 108} Q${x - 52} ${y - 58} ${x - 58} ${y} Z`;
            const r = `M${x + 80} ${y} Q${x + 66} ${y - 56} ${x + 76} ${y - 100} Q${x + 74} ${y - 122} ${x + 50} ${y - 134} Q${x + 60} ${y - 116} ${x + 60} ${y - 100} Q${x + 50} ${y - 56} ${x + 58} ${y} Z`;
            k.web(x, y - 74, [[x - 60, y - 40], [x - 66, y - 84], [x - 62, y - 124], [x - 24, y - 126], [x + 16, y - 126], [x + 56, y - 122], [x + 66, y - 82], [x + 60, y - 40]]);
            k.solid(l, '#5f4a5c', 6); k.solid(r, '#5f4a5c', 6);
            p.line([[x - 73, y - 96], [x - 92, y - 116]], 5).line([[x + 72, y - 90], [x + 92, y - 108]], 5);
            for (const s of [-1, 1]) for (const [a, b, c] of [[60, 62, 46], [54, 44, 58]]) p.path(`M${x + s * 24} ${y - b + 14} Q${x + s * a} ${y - b - 16} ${x + s * c} ${y}`, null, 5);
            k.solid(`M${x - 34} ${y} Q${x - 46} ${y - 36} ${x - 24} ${y - 50} Q${x - 36} ${y - 92} ${x} ${y - 94} Q${x + 36} ${y - 92} ${x + 24} ${y - 50} Q${x + 46} ${y - 36} ${x + 34} ${y} Z`, '#f4f1ee', 10);
            for (const s of [-1, 1]) p.path(`M${x + s * 5} ${y - 66} Q${x + s * 5} ${y - 84} ${x + s * 16} ${y - 82} Q${x + s * 24} ${y - 72} ${x + s * 16} ${y - 62} Z`, PINK, 2.4).path(`M${x + s * 2} ${y - 52} q${s * 9} -9 ${s * 10} 4`, null, 3);
            k.gate(x, y, 24, 32);
        },
        goliath(p, g, k, x, y) { // a black shell as big as a boulder, its beak hanging over the door
            k.solid(`M${x - 58} ${y} Q${x - 62} ${y - 92} ${x + 6} ${y - 100} Q${x + 66} ${y - 90} ${x + 60} ${y} Z`, '#3a3138', 14);
            p.path(`M${x - 6} ${y - 86} Q${x + 34} ${y - 88} ${x + 46} ${y - 52} Q${x + 30} ${y - 66} ${x - 2} ${y - 68} Z`, '#6a5c68', 0);
            k.solid(`M${x - 40} ${y} Q${x - 48} ${y - 58} ${x - 12} ${y - 64} Q${x + 26} ${y - 62} ${x + 24} ${y} Z`, '#f4f1ee', 9);
            k.gate(x - 8, y, 30, 34); k.solid(`M${x - 26} ${y - 46} Q${x - 50} ${y - 52} ${x - 62} ${y - 70} Q${x - 66} ${y - 36} ${x - 24} ${y - 32} Z`, PINK, 5);
            p.oval(x + 6, y - 46, 5, 6, INK, 0).oval(x + 7.5, y - 48, 1.7, 2, '#fff', 0); k.lit(x + 42, y - 26, 5);
            for (const [a, r] of [[-64, 10], [66, 12], [54, 7]]) p.oval(x + a, y - r * .5, r, r * .75, '#93907f', 2);
        },
        ladybug(p, g, k, x, y) { // two spotted wings folded over a door
            k.feelers(x, y - 96, 17, 4); k.solid(`M${x - 24} ${y - 72} Q${x - 24} ${y - 102} ${x} ${y - 102} Q${x + 24} ${y - 102} ${x + 24} ${y - 72} Z`, '#f4f1ee', 7); k.lit(x - 9, y - 84, 3.6).lit(x + 9, y - 84, 3.6);
            k.solid(`M${x - 52} ${y} Q${x - 60} ${y - 80} ${x} ${y - 82} Q${x + 60} ${y - 80} ${x + 52} ${y} Z`, PINK, 13); p.path(`M${x} ${y - 82} V${y - 30}`, null, 2.6);
            for (const [a, b, r] of [[-30, 56, 8], [-36, 26, 7], [-13, 43, 5.5], [30, 56, 8], [37, 26, 7], [13, 43, 5.5]]) p.oval(x + a, y - b, r, r * 1.1, INK, 0);
            k.gate(x, y, 26, 32);
        },
    };
    function bugLand(p, g, k) {
        const sky = g.createLinearGradient(0, 0, 0, 260); sky.addColorStop(0, '#6f5f9c'); sky.addColorStop(.55, '#c98aa6'); sky.addColorStop(1, '#ffd2a0');
        g.fillStyle = sky; g.fillRect(0, 0, 1000, 460);
        for (const [r, a] of [[74, .16], [56, .22], [40, 1]]) { g.fillStyle = `rgba(255,240,200,${a})`; g.beginPath(); g.arc(806, 86, r, 0, 7); g.fill(); }
        for (const [x, y, s] of [[150, 58, 1], [610, 46, .8], [930, 150, .7]]) { g.fillStyle = 'rgba(255,236,226,.5)'; for (const [a, b, r] of [[0, 0, 22], [26, -8, 28], [54, 0, 20]]) { g.beginPath(); g.ellipse(x + a * s, y + b * s, r * s, r * .6 * s, 0, 0, 7); g.fill(); } }
        // far away: mounds and giant mushrooms, in the haze
        const haze = (x, y, w, h, c) => { p.path(`M${x - w * .1} ${y} Q${x - w * .03} ${y - h * .4} ${x - w * .06} ${y - h * .66} H${x + w * .06} Q${x + w * .03} ${y - h * .4} ${x + w * .1} ${y} Z`, c, 0).path(`M${x - w / 2} ${y - h * .6} Q${x - w * .42} ${y - h} ${x} ${y - h} Q${x + w * .42} ${y - h} ${x + w / 2} ${y - h * .6} Q${x} ${y - h * .5} ${x - w / 2} ${y - h * .6} Z`, c, 0); };
        for (const [x, w, h] of [[60, 120, 160], [340, 90, 120], [670, 100, 130], [940, 140, 150]]) haze(x, 250, w, h, '#a97a9e');
        p.path('M0 214 Q30 176 60 200 Q88 120 118 196 Q150 150 186 214 Q250 190 300 216 Q330 160 352 206 Q376 116 408 204 Q440 170 470 216 Q600 196 700 214 Q728 148 752 200 Q780 104 812 198 Q840 160 868 212 Q940 188 1000 208 V460 H0 Z', '#8f6f8c', 0);
        for (const [x, w, h] of [[196, 110, 128], [470, 80, 92], [604, 70, 84], [892, 100, 112]]) haze(x, 256, w, h, '#79597c');
        p.path('M0 250 Q200 206 420 238 T1000 228 V460 H0 Z', '#66714c', 2.5).path('M0 330 Q260 290 520 322 T1000 306 V460 H0 Z', '#7d8a5e', 2.5);
        for (const [x, y, r] of [[210, 300, 30], [700, 292, 26], [930, 330, 34], [370, 440, 30], [30, 440, 26]]) p.oval(x, y, r * 1.7, r * .32, 'rgba(143,156,108,.8)', 0);
        // the way in, and a pond beside it
        p.path('M446 460 Q478 384 500 334 Q508 306 500 284 L526 284 Q536 312 552 342 Q584 400 632 460 Z', '#c9a877', 2);
        for (const [x, y] of [[520, 360], [508, 392], [548, 408], [520, 436], [570, 446]]) p.oval(x, y, 9, 4, '#b08f60', 0);
        p.oval(388, 392, 62, 17, '#4d6b63', 2.5).oval(388, 394, 52, 11, '#6f9a8a', 0);
        p.oval(364, 396, 13, 4.5, '#a5c96a', 1.8).oval(412, 390, 11, 4, '#a5c96a', 1.8).oval(412, 386, 4, 4, PINK, 1.6);
        for (const [x, h] of [[330, 46], [338, 34], [446, 40]]) { p.line([[x, 396], [x + 2, 396 - h]], 2.4).round(x - 1.6, 396 - h - 14, 7, 16, 3.5, '#8a5f3a', 1.8); }
    }
    // Grass, little mushrooms and fireflies in front of everything.
    function bugFront(p, g, k) {
        for (const [x, s] of [[6, 1], [330, .9], [470, .6], [634, .9], [812, .7], [992, 1]]) for (const d of [-14, -7, 0, 8, 15]) p.path(`M${x + d * s - 3} 462 Q${x + d * s} ${446 - 12 * s} ${x + d * 1.7 * s} ${444 - (26 - Math.abs(d) * .7) * s} Q${x + d * s + 5} ${446 - 8 * s} ${x + d * s + 4} 462 Z`, d % 2 ? '#5d7a3e' : '#7f9f4e', 1.8);
        k.shroom(24, 458, 26, 30, PINK, 2).shroom(352, 458, 22, 24, PLUM, 2).shroom(972, 459, 28, 32, PLUM, 2).shroom(612, 459, 20, 22, PINK, 2);
        for (const [x, y] of [[164, 312], [268, 286], [420, 350], [584, 262], [640, 384], [742, 330], [850, 262], [964, 300], [100, 280]]) { g.fillStyle = 'rgba(255,230,120,.28)'; g.beginPath(); g.arc(x, y, 8, 0, 7); g.fill(); g.fillStyle = '#fff3b0'; g.beginPath(); g.arc(x, y, 2.6, 0, 7); g.fill(); }
    }
    function bugTown(g, W, H, t, C, opts) {
        const f = D.FACTIONS.bugs, p = pen(g), k = bugKit(p, g), spots = [], has = id => C.hasBuilding(t, id);
        const spot = (id, x, y, w, h) => spots.push({ id, x: x * W / 1000, y: y * H / 460, w: w * W / 1000, h: h * H / 460 });
        g.save(); g.scale(W / 1000, H / 460); g.lineJoin = g.lineCap = 'round'; g.strokeStyle = INK; g.lineWidth = 3;
        bugLand(p, g, k);
        // walls first, behind everything: a bank of earth grown over with thorns, between mushroom towers
        const wl = C.wallLevel(t);
        if (wl) {
            const hh = [0, 32, 44, 56][wl], y = 264; let d = `M116 ${y}`;
            for (let x = 116; x < 884; x += 32) d += ` L${x} ${y - hh} Q${x + 16} ${y - hh - 13} ${x + 32} ${y - hh}`;
            k.solid(d + ` L884 ${y} Z`, MUD2, 5);
            for (let x = 132; x < 880; x += 32) p.poly([[x - 5, y - hh - 5], [x + 1, y - hh - 20 - wl * 2], [x + 6, y - hh - 5]], BONE, 2);
            for (let x = 124; x < 876; x += 64) p.path(`M${x} ${y - 6} q16 ${-hh * .8} 32 ${-hh * .42} t30 ${-hh * .2}`, null, 3.4).path(`M${x + 15} ${y - 6 - hh * .5} l-4 -8 M${x + 34} ${y - 6 - hh * .42} l5 -8 M${x + 50} ${y - 6 - hh * .5} l2 8`, null, 2);
            for (const x of [[], [126, 874], [126, 372, 650, 874], [126, 262, 398, 626, 742, 874]][wl]) {
                k.solid(`M${x - 23} ${y + 5} Q${x - 15} ${y - hh * .6} ${x - 17} ${y - hh - 20} H${x + 17} Q${x + 15} ${y - hh * .6} ${x + 23} ${y + 5} Z`, MUD, 8); k.lit(x, y - hh + 2, 5);
                k.cap(x, y - hh - 16, 58, 32 + wl * 3, PLUM);
            }
            spot(['', 'fort', 'citadel', 'castle'][wl], 100, y - hh - 54, 800, hh + 58);
        }
        // the hall: one mound that grows a spire and a roof with every level
        const hl = has('hall4') ? 4 : has('hall3') ? 3 : has('hall2') ? 2 : 1, y = 296, top = [0, 84, 116, 146, 176][hl];
        p.shadow(512, y, 74 + hl * 8, 9);
        if (hl > 2) for (const [x, h] of [[446, 122], [578, 112]]) { k.spire(x, y, 58, h, MUD2); k.lit(x, y - h * .5, 4.5); k.cap(x, y - h + 12, 48, 27, PLUM); }
        if (hl > 1) for (const [x, h] of [[470, 84], [556, 76]]) { k.spire(x, y, 58, h, '#ab8157'); k.lit(x, y - h * .5, 4.5, x > 500); if (hl === 2) k.cap(x, y - h + 10, 40, 23, PLUM); }
        k.spire(512, y, 92 + hl * 8, top, MUD); k.gate(512, y, 32, 38);
        for (const [a, b, d] of [[-24, .42], [22, .46, 1], [0, .6], [-9, .76, 1], [10, .8]].slice(0, hl + 1)) k.lit(512 + a, y - top * b, 5, d);
        p.flag(512, y - top - 24 - hl * 3, 24, opts.flag); k.cap(512, y - top + 16, 62 + hl * 9, 38 + hl * 3, PINK);
        if (hl === 4) p.poly([[494, y - top - 28], [490, y - top - 48], [503, y - top - 38], [512, y - top - 52], [521, y - top - 38], [534, y - top - 48], [530, y - top - 28]], '#f7c948', 2.4);
        spot('hall' + hl, 512 - 48 - hl * 8, y - top - 34, 96 + hl * 16, top + 36);
        // the spell tower: a glowing mushroom with a cap for every level
        if (has('mage1')) {
            const lv = C.mageLevel(t), x = 672, b = 300, h = 66 + lv * 38, cols = ['#7fd0c0', '#8f7fe0', '#7fb8ff'];
            const glow = g.createRadialGradient(x, b - h, 6, x, b - h, 80); glow.addColorStop(0, 'rgba(190,240,255,.6)'); glow.addColorStop(1, 'rgba(190,240,255,0)'); g.fillStyle = glow; g.fillRect(x - 80, b - h - 80, 160, 160);
            p.shadow(x, b, 34, 6); k.solid(`M${x - 25} ${b} Q${x - 11} ${b - h * .4} ${x - 13} ${b - h} H${x + 13} Q${x + 11} ${b - h * .4} ${x + 25} ${b} Z`, '#e9dfef', 9); p.door(x - 9, b, 18, 26);
            for (let i = 0; i < lv; i++) k.cap(x, b - 62 - i * 38, 80 - i * 13, 34 - i * 2, cols[i]);
            k.cap(x, b - h + 4, 46 - lv * 2, 26, PINK);
            for (const [a, c] of [[-34, 20], [30, 34], [-22, 50], [40, 4]]) p.oval(x + a, b - h - c + 26, 2.6, 2.6, '#e8fbff', 0);
            spot('mage' + lv, x - 42, b - h - 26, 84, h + 28);
        }
        if (has('tavern')) { // a honey pot, dripping, with a mug on its sign
            const x = 334, b = 306; p.shadow(x, b, 46, 6);
            k.solid(`M${x - 28} ${b} Q${x - 54} ${b - 34} ${x - 26} ${b - 60} H${x + 26} Q${x + 54} ${b - 34} ${x + 28} ${b} Z`, '#d98a3a', 10);
            p.path(`M${x - 32} ${b - 62} H${x + 32} Q${x + 36} ${b - 48} ${x + 28} ${b - 44} Q${x + 24} ${b - 30} ${x + 18} ${b - 44} Q${x + 8} ${b - 50} ${x} ${b - 42} Q${x - 6} ${b - 22} ${x - 13} ${b - 42} Q${x - 24} ${b - 50} ${x - 32} ${b - 46} Q${x - 38} ${b - 54} ${x - 32} ${b - 62} Z`, '#f7c948', 2.4);
            p.round(x - 34, b - 72, 68, 12, 5, '#b8692c'); k.cap(x, b - 72, 74, 26, PLUM); p.door(x - 21, b, 20, 26).win(x + 18, b - 18, 6);
            p.line([[x + 40, b - 44], [x + 62, b - 44]], 3).round(x + 46, b - 41, 14, 15, 2, '#f7c948', 2).path(`M${x + 60} ${b - 37} q7 3 0 8`, null, 2).path(`M${x + 45} ${b - 40} q4 -6 8 -1 q5 -4 8 1 Z`, '#fff', 1.6);
            spot('tavern', x - 46, b - 100, 114, 102);
        }
        if (has('market')) { // a stall under a leaf
            const x = 432, b = 338; p.shadow(x, b, 40, 5); p.line([[x - 27, b], [x - 25, b - 46]], 4).line([[x + 27, b], [x + 25, b - 46]], 4);
            k.solid(`M${x - 48} ${b - 38} Q${x - 26} ${b - 72} ${x + 14} ${b - 66} Q${x + 40} ${b - 64} ${x + 52} ${b - 44} Q${x + 24} ${b - 38} ${x + 4} ${b - 42} Q${x - 24} ${b - 46} ${x - 48} ${b - 38} Z`, '#8fbf5a', 7);
            p.path(`M${x - 46} ${b - 39} Q${x} ${b - 62} ${x + 50} ${b - 45} M${x - 16} ${b - 51} l6 -12 M${x + 8} ${b - 53} l8 -9 M${x - 2} ${b - 53} l-2 9`, null, 1.8);
            p.round(x - 34, b - 20, 68, 20, 4, '#a8713f'); [PINK, '#f7c948', PLUM, '#a5c96a', PINK].forEach((c, i) => p.oval(x - 25 + i * 12.5, b - 23, 6, 5.5, c, 1.8));
            spot('market', x - 50, b - 72, 104, 74);
        }
        if (has('silo')) { // cells of honeycomb
            const x = 768, b = 306, r = 15; p.shadow(x, b, 44, 6);
            const cell = (cx, cy, c) => p.poly([0, 1, 2, 3, 4, 5].map(i => [cx + r * Math.sin(i * 1.0472), cy - r * Math.cos(i * 1.0472)]), c, 2.6);
            [[-26, 15, '#e8a93a'], [0, 15, '#f7c948'], [26, 15, '#d98a3a'], [-13, 37.5, '#f7c948'], [13, 37.5, '#e8a93a'], [0, 60, '#f7c948']].forEach(([a, c, col]) => { cell(x + a, b - c, col); p.path(`M${x + a - 6} ${b - c - 4} q3 -5 8 -4`, null, 1.4); });
            g.drawImage(resource(f.rare).c, x - 15, b - 32, 30, 30); spot('silo', x - 42, b - 78, 84, 80);
        }
        if (has('special')) { specialArt(p, g, 'bugs', 584, 366); spot('special', 574, 326, 92, 56); }
        // homes of the creatures, each with one of them outside, the farthest first
        const at = { ant: [72, 406], queenbug: [246, 438], spider: [722, 440], goliath: [908, 356], ladybug: [866, 448] };
        f.tiers.map((c, i) => ({ c, id: 'dwell' + (i + 1), at: at[c] })).filter(q => has(q.id)).sort((a, b) => a.at[1] - b.at[1]).forEach(({ c, id, at: [x, b] }) => {
            const s = { spider: .88, ladybug: .84 }[c] || 1, w = { ant: 60, queenbug: 60, spider: 80, goliath: 62, ladybug: 52 }[c] * s;
            p.shadow(x, b, w + 8, 8); g.save(); g.translate(x, b); g.scale(s, s); BUG_HOMES[c](p, g, k, 0, 0); g.restore();
            drawPiece(g, D.CREATURES[c].icon, 'white', x + w + 10, b + 8, 44, 48); spot(id, x - w, b - 128 * s, w * 2 + 30, 136 * s);
        });
        // ants carry leaves home
        if (has('dwell1')) for (const [x, b] of [[372, 436], [404, 440], [436, 435]]) { drawPiece(g, 'Ant', 'white', x, b, 20, 22); p.path(`M${x - 13} ${b - 22} Q${x} ${b - 38} ${x + 14} ${b - 24} Q${x} ${b - 18} ${x - 13} ${b - 22} Z`, '#a5c96a', 1.8); }
        bugFront(p, g, k);
        g.restore();
        return spots;
    }

    // ---- The view of a town. `spots` collects clickable areas ----
    function townView(g, W, H, t, C, opts) {
        if (t.faction === 'bugs') return bugTown(g, W, H, t, C, opts);
        const L = LAND[D.FACTIONS[t.faction].terrain];
        const f = D.FACTIONS[t.faction], p = pen(g);
        const spots = [];
        g.save(); g.scale(W / 1000, H / 460); g.lineJoin = g.lineCap = 'round'; g.strokeStyle = INK; g.lineWidth = 3;
        const sky = { classic: ['#8fc7e8', '#fdeccb'], medieval: ['#5b7fae', '#dbe9f2'], cyborgs: ['#7a5a5a', '#f0a070'], promoters: ['#6f7fb0', '#f3d3dc'] }[t.faction];
        const gr = g.createLinearGradient(0, 0, 0, 260); gr.addColorStop(0, sky[0]); gr.addColorStop(1, sky[1]);
        g.fillStyle = gr; g.fillRect(0, 0, 1000, 460);
        p.oval(840, 66, 32, 32, '#fff3c9', 0);
        for (const [x, y] of [[180, 60], [560, 44]]) { g.fillStyle = 'rgba(255,255,255,.65)'; for (const [a, b, r] of [[0, 0, 22], [26, -8, 28], [54, 0, 20]]) { g.beginPath(); g.ellipse(x + a, y + b, r, r * .7, 0, 0, 7); g.fill(); } }
        p.path('M0 230 L90 120 L170 210 L270 90 L380 220 L480 140 L600 230 L720 110 L820 210 L920 130 L1000 220 V460 H0 Z', L.hill, 2.5);
        p.path('M0 250 Q200 200 420 236 T1000 226 V460 H0 Z', L.dark, 2.5);
        p.path('M0 330 Q260 290 520 322 T1000 306 V460 H0 Z', L.base, 2.5);
        p.path('M430 460 Q470 380 500 330 Q506 300 498 268 L526 268 Q540 310 552 340 Q580 400 640 460 Z', '#d3b283', 2);
        const has = id => C.hasBuilding(t, id);
        const wood = '#a8713f';
        const pal = { classic: { w: '#efe6d3', r: '#d8475c', s: '#cdbfa5' }, medieval: { w: '#8c6a4c', r: '#f3f8fa', s: '#6b4a38' }, cyborgs: { w: '#8b8f99', r: '#d9764a', s: '#6d717c' }, promoters: { w: '#aeb4c4', r: '#3f5a86', s: '#8a90a3' } }[t.faction];
        const body = (x, y, w, h) => p.rect(x, y - h, w, h, pal.w);
        const top = (x, y, w, h) => { if (t.faction === 'classic') p.cone(x, y, w, h, pal.r); else if (t.faction === 'medieval' || t.faction === 'promoters') p.roof(x, y, w, h, pal.r); else p.rect(x - 4, y - 10, w + 8, 12, pal.r); };
        const spot = (id, x, y, w, h) => spots.push({ id, x: x * W / 1000, y: y * H / 460, w: w * W / 1000, h: h * H / 460 });

        // walls first, behind everything
        const wl = C.wallLevel(t);
        if (wl) {
            const hh = [0, 34, 48, 62][wl], y = 262;
            p.crenel(120, y - hh, 760, hh, pal.s, 34);
            for (const x of wl === 1 ? [110, 840] : wl === 2 ? [110, 350, 620, 840] : [110, 270, 430, 570, 710, 840]) { p.crenel(x, y - hh - 26, 50, hh + 30, pal.w, 3); if (wl > 1) top(x, y - hh - 32, 50, 34); }
            spot(['', 'fort', 'citadel', 'castle'][wl], 110, y - hh - 50, 780, hh + 40);
        }
        // hall: grows with every level
        const hl = has('hall4') ? 4 : has('hall3') ? 3 : has('hall2') ? 2 : 1;
        { const w = 70 + hl * 22, h = 40 + hl * 18, x = 512 - w / 2, y = 292;
            if (hl > 2) for (const q of [x - 20, x + w - 12]) { body(q, y, 32, h + 26); top(q, y - h - 26, 32, 34); }
            body(x, y, w, h); top(x, y - h, w, 30 + hl * 6);
            if (hl === 4) { body(495, y - h - 6, 34, 44); top(495, y - h - 48, 34, 40); }
            p.door(500, y, 24, 32); for (let q = x + 14; q < x + w - 8; q += 24) if (Math.abs(q - 512) > 18) p.win(q, y - h * .55, 4.5);
            p.flag(512, y - h - (hl === 4 ? (t.faction === 'cyborgs' ? 58 : 86) : t.faction === 'cyborgs' ? 10 : 26 + hl * 6), 26, opts.flag); spot('hall' + hl, x - 20, y - h - 60, w + 40, h + 60); }
        if (has('mage1')) { const lv = C.mageLevel(t), h = 60 + lv * 34, x = 640, y = 296; p.path(`M${x} ${y} L${x + 7} ${y - h} H${x + 41} L${x + 48} ${y} Z`, t.faction === 'cyborgs' ? '#8b8f99' : '#cfc5dc'); p.cone(x + 2, y - h, 44, 46, '#7a5b8f'); for (let i = 0; i <= lv; i++) p.win(x + 24, y - 24 - i * 32, 5); p.oval(x + 24, y - h - 48, 6, 6, '#7fd0e8', 2); spot('mage' + lv, x, y - h - 50, 48, h + 50); }
        if (has('tavern')) { const x = 300, y = 304; p.rect(x, y - 44, 74, 44, '#e8d7b5'); p.roof(x, y - 44, 74, 34, wood); p.door(x + 12, y, 18, 28).win(x + 52, y - 24, 6); p.line([[x + 74, y - 40], [x + 94, y - 40]], 3).round(x + 80, y - 38, 18, 16, 2, PINK, 2); spot('tavern', x - 4, y - 80, 100, 82); }
        if (has('market')) { const x = 402, y = 322; p.rect(x, y - 24, 62, 24, wood); p.line([[x + 3, y - 24], [x + 3, y - 52]], 4).line([[x + 59, y - 24], [x + 59, y - 52]], 4); for (let i = 0; i < 4; i++) p.path(`M${x - 6 + i * 18.5} ${y - 50} l4 -16 h16 l-2 16 q-9 8 -18 0 Z`, i % 2 ? '#fff' : PINK, 2); for (let i = 0; i < 4; i++) p.oval(x + 10 + i * 14, y - 27, 6, 5, ['#f7c948', '#e2506b', '#3fbf8e', '#a8713f'][i], 1.8); spot('market', x - 8, y - 70, 78, 72); }
        if (has('silo')) { const x = 726, y = 312; p.rect(x, y - 58, 34, 58, '#c9c0ae').oval(x + 17, y - 58, 17, 12, pal.r).rect(x + 38, y - 42, 28, 42, '#c9c0ae').oval(x + 52, y - 42, 14, 10, pal.r); g.drawImage(resource(f.rare).c, x + 4, y - 34, 30, 30); spot('silo', x, y - 72, 68, 74); }
        if (has('special')) { const x = 566, y = 340; specialArt(p, g, t.faction, x, y); spot('special', x - 6, y - 60, 84, 64); }
        // homes of the creatures, each with one of them outside
        const at = f.tiers.length < 6 ? [[60, 400, 100, 54], [226, 434, 106, 62], [664, 436, 106, 66], [862, 384, 108, 84], [786, 446, 104, 66]].slice(0, f.tiers.length) : [[30, 396, 96, 50], [150, 420, 100, 54], [272, 442, 104, 58], [660, 436, 104, 62], [786, 412, 104, 70], [884, 360, 104, 84]];
        const cols = ['#c98f5a', '#8fa6b8', '#b98aa6', '#93a86c', '#c9a64a', '#a0607a'];
        at.forEach(([x, y, w, h], i) => {
            const id = 'dwell' + (i + 1);
            if (!has(id)) return;
            const w2 = w * .66;
            p.rect(x + 4, y - h * .62, w2 - 8, h * .62, pal.w); if (t.faction === 'cyborgs') p.poly([[x, y - h * .6], [x, y - h], [x + w2 / 2, y - h * .72], [x + w2 / 2, y - h], [x + w2, y - h * .72], [x + w2, y - h * .6]], cols[i]); else p.roof(x + 4, y - h * .6, w2 - 8, h * .55, cols[i]); p.door(x + w2 / 2 - 10, y, 20, h * .4); if (i > f.tiers.length - 3) p.flag(x + w2 / 2, y - h * (t.faction === 'cyborgs' ? .72 : 1.12), 18, cols[i]);
            drawPiece(g, D.CREATURES[f.tiers[i]].icon, 'white', x + w - 14, y + 6, 48, 52);
            spot(id, x, y - h - 10, w + 12, h + 18);
        });
        g.restore();
        return spots;
    }
    function specialArt(p, g, faction, x, y) {
        if (faction === 'promoters') { // a market stall with three relics on the counter
            p.rect(x + 2, y - 44, 5, 44, '#7a4f2c', 2).rect(x + 61, y - 44, 5, 44, '#7a4f2c', 2).rect(x - 2, y - 18, 72, 18, '#a8713f');
            for (let i = 0; i < 4; i++) p.poly([[x - 6 + i * 20, y - 38], [x + 2 + i * 16, y - 56], [x + 18 + i * 16, y - 56], [x + 14 + i * 20, y - 38]], i % 2 ? '#f6efe2' : '#7f6bb0', 2);
            p.oval(x + 14, y - 23, 6, 6, '#e8b93e', 2).poly([[x + 34, y - 33], [x + 41, y - 25], [x + 34, y - 18], [x + 27, y - 25]], '#5fb7c9', 2).rect(x + 49, y - 29, 10, 11, '#d8475c', 2);
        }
        if (faction === 'classic') { p.rect(x, y - 30, 66, 30, '#a8713f').poly([[x - 6, y - 28], [x + 6, y - 50], [x + 60, y - 50], [x + 72, y - 28]], '#d8475c'); drawPiece(g, 'Horse', 'white', x + 18, y, 22, 28); drawPiece(g, 'Horse', 'white', x + 48, y, 22, 28); }
        if (faction === 'bugs') { p.oval(x + 34, y - 8, 38, 12, '#5a3b28').oval(x + 34, y - 10, 28, 7, '#8fbf5a', 2); for (const q of [14, 32, 52]) p.oval(x + q, y - 16, 8, 10, '#f6efe2', 2); }
        if (faction === 'medieval') { p.oval(x + 34, y - 8, 38, 13, '#b4c3ca').oval(x + 34, y - 9, 28, 8, '#4f7fc0', 2).path(`M${x + 40} ${y - 14} a7 7 0 1 0 4 9 a6 6 0 0 1 -4 -9`, '#fff3c9', 1.6); }
        if (faction === 'cyborgs') { p.rect(x - 2, y - 16, 74, 16, '#6d717c'); for (const q of [8, 28, 48, 66]) p.oval(x + q - 2, y - 4, 5, 5, '#c9ccd3', 2); p.rect(x + 20, y - 54, 30, 30, '#d9764a').rect(x + 30, y - 24, 10, 10, '#c9ccd3', 2); }
    }

    const api = { T, G_T, INK, LAND, piece, drawPiece, preload, portrait, drawPieces, leaderPic, sprite, pen, tree, mountain, rock, resource, town, mine, site, chest, campfire, artifact, spell, skillIcon, ground, hash, townView, setOnLoad: f => { onLoad = f; } };
    root.HeroesArt = api;
})(self);
