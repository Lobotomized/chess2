// Chess Lords: how the towns look, both the view inside and the castle on the map.
// Every town is drawn from the same list of parts (land, walls, hall, homes and so
// on), each in the style of its race. art.js hands over its drawing tools.
(function (root) {
    'use strict';
    root.HeroesTowns = function ({ pen, INK, PINK, BONE, D, piece, drawPiece, resource }) {
    const DARK = '#3b2719', GLOW = '#ffd96a', SNOW = '#f3f8fa', IVORY = '#f1e8d6', GOLD = '#f7c948';
    const TAU = Math.PI * 2;

    // Bigger pieces the towns are put together from. `p` is the pen from art.js.
    function toolkit(p, g) {
        const k = {
            // a filled shape with a soft shadow along its right side
            solid(d, fill, s, line) {
                const q = new Path2D(d), rest = new Path2D();
                g.save(); g.fillStyle = fill; g.fill(q); g.clip(q);
                rest.rect(-2000, -2000, 5000, 5000); rest.addPath(q, new DOMMatrix().translate(-s, -s * .25));
                g.fillStyle = 'rgba(58,20,48,.2)'; g.fill(rest, 'evenodd'); g.restore();
                return p.path(d, null, line);
            },
            // paints at its own scale, with (0, 0) at (x, y)
            at(x, y, s, draw) { g.save(); g.translate(x, y); g.scale(s, s); g.lineWidth = 2.8 / Math.sqrt(s); draw(0, 0); g.restore(); return k; },
            sky(...cols) { const c = g.createLinearGradient(0, 0, 0, 270); cols.forEach((q, i) => c.addColorStop(i / (cols.length - 1), q)); g.fillStyle = c; g.fillRect(0, 0, 1000, 460); return k; },
            disc(x, y, r, col) { g.fillStyle = col; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); return k; },
            halo(x, y, r, rgb, a) { const c = g.createRadialGradient(x, y, 2, x, y, r); c.addColorStop(0, `rgba(${rgb},${a})`); c.addColorStop(1, `rgba(${rgb},0)`); g.fillStyle = c; g.fillRect(x - r, y - r, r * 2, r * 2); return k; },
            cloud(x, y, s, col) { g.fillStyle = col; for (const [a, b, r] of [[0, 0, 22], [26, -8, 28], [54, 0, 20]]) { g.beginPath(); g.ellipse(x + a * s, y + b * s, r * s, r * .64 * s, 0, 0, TAU); g.fill(); } return k; },
            // the shape of a piece, far away in the haze
            shade(icon, x, y, w, h, col) {
                const c = piece(icon, 'white');
                if (!c) return k;
                const t = document.createElement('canvas'), q = t.getContext('2d'), m = Math.min(w / c.width, h / c.height);
                t.width = c.width; t.height = c.height; q.drawImage(c, 0, 0); q.globalCompositeOperation = 'source-in'; q.fillStyle = col; q.fillRect(0, 0, t.width, t.height);
                g.drawImage(t, x - c.width * m / 2, y - c.height * m, c.width * m, c.height * m); return k;
            },
            path(col, stones) {
                p.path('M446 460 Q478 384 500 334 Q508 306 500 284 L526 284 Q536 312 552 342 Q584 400 632 460 Z', col, 2);
                for (const [x, y] of [[520, 360], [508, 392], [548, 408], [520, 436], [570, 446]]) p.oval(x, y, 9, 4, stones, 0);
                return k;
            },
            tufts(list, a, b) { for (const [x, s] of list) for (const d of [-14, -7, 0, 8, 15]) p.path(`M${x + d * s - 3} 462 Q${x + d * s} ${446 - 12 * s} ${x + d * 1.7 * s} ${444 - (26 - Math.abs(d) * .7) * s} Q${x + d * s + 5} ${446 - 8 * s} ${x + d * s + 4} 462 Z`, d % 2 ? a : b, 1.8); return k; },
            box(x, y, w, h, fill, s) { return k.solid(`M${x - w / 2} ${y} V${y - h} H${x + w / 2} V${y} Z`, fill, s || w * .12), k; },
            gable(x, y, w, h, fill, line) { return k.solid(`M${x - w / 2} ${y} L${x} ${y - h} L${x + w / 2} ${y} Z`, fill, w * .14, line), k; },
            cone(x, y, w, h, fill) { return k.solid(`M${x - w / 2} ${y} Q${x - w * .14} ${y - h * .45} ${x} ${y - h} Q${x + w * .14} ${y - h * .45} ${x + w / 2} ${y} Q${x} ${y + w * .1} ${x - w / 2} ${y} Z`, fill, w * .12), k; },
            // an arched door with light behind it
            door(x, y, w, h, frame, inner) {
                p.path(`M${x - w * .66} ${y} v${-h * .5} a${w * .66} ${h * .58} 0 0 1 ${w * 1.32} 0 v${h * .5} Z`, frame, 2);
                p.path(`M${x - w / 2} ${y} v${-h * .46} a${w / 2} ${h * .46} 0 0 1 ${w} 0 v${h * .46} Z`, inner || DARK, 2);
                if (!inner) p.path(`M${x - w * .3} ${y - 1} v${-h * .28} a${w * .3} ${h * .3} 0 0 1 ${w * .6} 0 v${h * .28} Z`, '#c9793a', 0);
                return k;
            },
            arch(x, y, w, h, col) { p.path(`M${x - w / 2} ${y} v${-h + w / 2} a${w / 2} ${w / 2} 0 0 1 ${w} 0 v${h - w / 2} Z`, col || GLOW, 1.8); return k; },
            // the drooping eyes of the pieces, used as windows
            eyes(x, y, s, col) { for (const q of [-1, 1]) p.path(`M${x + q * s * .3} ${y - s} Q${x + q * s * 1.15} ${y - s * .2} ${x + q * s * .95} ${y + s * .6} Q${x + q * s * .6} ${y + s} ${x + q * s * .32} ${y + s * .5} Q${x + q * s * .42} ${y - s * .3} ${x + q * s * .3} ${y - s} Z`, col || GLOW, 1.8); return k; },
            // the pink collar of the chess pieces
            ruffle(x, y, w, h) {
                const n = Math.max(3, Math.round(w / 13)), s = w / n; let d = `M${x - w / 2} ${y} Q${x} ${y - h * .6} ${x + w / 2} ${y}`;
                for (let i = 0; i < n; i++) d += ` q${s * .12} ${h * 1.5} ${-s / 2} ${h * 1.1} t${-s / 2} ${-h * 1.1}`;
                p.path(d + ' Z', PINK, 2.4); return k;
            },
            crown(x, y, w, h, col) { p.path(`M${x - w * .42} ${y} L${x - w / 2} ${y - h * .8} L${x - w * .22} ${y - h * .42} L${x} ${y - h} L${x + w * .22} ${y - h * .42} L${x + w / 2} ${y - h * .8} L${x + w * .42} ${y} Z`, col, 2.4); return k; },
            banner(x, y, w, h, col) { p.path(`M${x - w / 2} ${y} H${x + w / 2} V${y + h} L${x} ${y + h * .76} L${x - w / 2} ${y + h} Z`, col, 1.8); return k; },
            bricks(list, col) { for (const [x, y] of list) p.round(x - 6, y - 3, 12, 6, 2, col, 0); return k; },
            smoke(x, y, s, col) { for (const [a, b, r] of [[0, 0, 6], [7, -12, 9], [18, -27, 12]]) k.disc(x + a * s, y + b * s, r * s, col); return k; },
            mug(x, y) { p.line([[x, y], [x + 24, y]], 3).round(x + 7, y + 3, 14, 15, 2, GOLD, 2).path(`M${x + 21} ${y + 7} q7 3 0 8`, null, 2).path(`M${x + 6} ${y + 4} q4 -6 8 -1 q5 -4 8 1 Z`, '#fff', 1.6); return k; },
            goods(x, y, cols) { cols.forEach((c, i) => p.oval(x + (i - (cols.length - 1) / 2) * 12.5, y, 6, 5.5, c, 1.8)); return k; },
            lantern(x, y, r) { k.disc(x, y, r * 3, 'rgba(255,217,106,.22)'); p.rect(x - r * .7, y - r * 1.5, r * 1.4, r * .7, INK, 0).oval(x, y, r, r * 1.2, GLOW, 1.6); return k; },
            // a crooked witch hat standing on its brim
            hat(x, y, w, h, fill, band, snow) {
                p.oval(x, y, w / 2, w * .1, fill);
                k.solid(`M${x - w * .3} ${y} Q${x - w * .12} ${y - h * .4} ${x - w * .06} ${y - h * .72} Q${x} ${y - h} ${x + w * .24} ${y - h * .94} Q${x + w * .1} ${y - h * .84} ${x + w * .14} ${y - h * .62} Q${x + w * .18} ${y - h * .3} ${x + w * .3} ${y} Q${x} ${y + w * .1} ${x - w * .3} ${y} Z`, fill, w * .1);
                if (band) p.path(`M${x - w * .29} ${y - h * .04} Q${x} ${y + w * .06} ${x + w * .29} ${y - h * .04} L${x + w * .23} ${y - h * .2} Q${x} ${y - h * .12} ${x - w * .22} ${y - h * .2} Z`, band, 2);
                if (snow) p.path(`M${x - w * .5} ${y - 1} Q${x - w * .42} ${y - w * .1} ${x - w * .28} ${y - w * .04} L${x - w * .3} ${y + w * .05} Q${x - w * .44} ${y + w * .05} ${x - w * .5} ${y - 1} Z M${x + w * .28} ${y - w * .04} Q${x + w * .42} ${y - w * .1} ${x + w * .5} ${y - 1} Q${x + w * .44} ${y + w * .05} ${x + w * .3} ${y + w * .05} Z`, SNOW, 1.6);
                return k;
            },
            pine(x, y, s, col, snow) { p.rect(x - 3 * s, y - 12 * s, 6 * s, 12 * s, '#5d4636', 2); for (const [a, w, h] of [[8, 46, 34], [28, 36, 30], [46, 26, 28]]) { k.gable(x, y - a * s, w * s, h * s, col, 2); if (snow) p.path(`M${x} ${y - (a + h) * s} L${x + w * .22 * s} ${y - (a + h * .56) * s} q${-w * .11 * s} ${6 * s} ${-w * .2 * s} 0 q${-w * .11 * s} ${7 * s} ${-w * .24 * s} 0 Z`, SNOW, 1.6); } return k; },
            gear(x, y, r, col, n, hub) {
                let d = ''; n = n || 8;
                for (let i = 0; i < n; i++) for (const [a, q] of [[-.3, .8], [-.2, 1], [.2, 1], [.3, .8]]) { const t = (i + a) / n * TAU; d += `${d ? 'L' : 'M'}${(x + r * q * Math.cos(t)).toFixed(1)} ${(y + r * q * Math.sin(t)).toFixed(1)} `; }
                k.solid(d + 'Z', col, r * .18, 2.4); p.oval(x, y, r * .36, r * .36, hub || '#3a3d47', 2); return k;
            },
            bolts(list, col) { for (const [x, y] of list) k.disc(x, y, 1.9, col || INK); return k; },
            hazard(x, y, w, h) {
                g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.fillStyle = GOLD; g.fillRect(x, y, w, h); g.fillStyle = '#3a3138';
                for (let q = x - h; q < x + w; q += h * 1.5) { g.beginPath(); g.moveTo(q, y + h); g.lineTo(q + h, y); g.lineTo(q + h * 1.75, y); g.lineTo(q + h * .75, y + h); g.fill(); }
                g.restore(); p.rect(x, y, w, h, null, 2); return k;
            },
            crystal(x, y, w, h, band) {
                k.solid(`M${x} ${y} L${x - w / 2} ${y - h / 2} L${x} ${y - h} L${x + w / 2} ${y - h / 2} Z`, '#f6f2f4', w * .16);
                p.poly([[x, y], [x - w * .1, y - h * .1], [x + w * .1, y - h * .1]], PINK, 1.8).poly([[x, y - h], [x - w * .1, y - h * .9], [x + w * .1, y - h * .9]], PINK, 1.8);
                if (band) p.poly([[x - w / 2, y - h / 2], [x - w * .42, y - h * .58], [x + w * .42, y - h * .58], [x + w / 2, y - h / 2], [x + w * .42, y - h * .42], [x - w * .42, y - h * .42]], PINK, 2);
                return k;
            },
        };
        return k;
    }
    const towersAt = wl => [[], [126, 874], [126, 372, 650, 874], [126, 262, 398, 626, 742, 874]][wl];
    const spread = (a, b, step) => { const r = []; for (let x = a; x <= b; x += step) r.push(x); return r; };
    const flagAt = (p, x, y, flag) => { if (flag) p.flag(x, y, 24, flag); };

    // ==== Classic: a castle made of chess pieces ====
    function classic(p, g, k) {
        const WALL = '#d9ccb2', ROOF = '#d8475c', WOOD = '#a8713f', TILE = '#6b5560';
        // a strip of board squares
        const checks = (x, y, w, s, rows) => { p.rect(x - w / 2, y, w, s * rows, IVORY, 0); const n = Math.round(w / s), q = w / n; for (let r = 0; r < rows; r++) for (let i = r % 2; i < n; i += 2) p.rect(x - w / 2 + i * q, y + r * s, q, s, TILE, 0); p.rect(x - w / 2, y, w, s * rows, null, 2); };
        const rookTop = (x, y, w, h, col) => { const a = w / 2; k.solid(`M${x - a * .78} ${y} L${x - a} ${y - h} h${w * .22} v${h * .36} h${w * .17} v${-h * .36} h${w * .22} v${h * .36} h${w * .17} v${-h * .36} h${w * .22} L${x + a * .78} ${y} Z`, col, w * .12); };
        const pawn = (x, y, s, gate) => k.at(x, y, s, () => {
            p.oval(0, -62, 17, 18, IVORY); k.solid('M-34 0 Q-30 -12 -14 -44 H14 Q30 -12 34 0 Z', IVORY, 8); k.eyes(0, -63, 8).ruffle(0, -46, 36, 8);
            if (gate) k.door(0, 0, 16, 22, WALL);
        });
        const kingTower = (x, y, w, h) => { // the king himself, as tall as a tower
            k.solid(`M${x - w * .6} ${y} Q${x - w * .3} ${y - h * .4} ${x - w * .3} ${y - h} H${x + w * .3} Q${x + w * .3} ${y - h * .4} ${x + w * .6} ${y} Z`, IVORY, w * .14);
            k.solid(`M${x - w * .28} ${y - h - 4} L${x - w * .44} ${y - h - w * .74} Q${x} ${y - h - w * .98} ${x + w * .44} ${y - h - w * .74} L${x + w * .28} ${y - h - 4} Z`, IVORY, w * .12);
            k.eyes(x, y - h - w * .42, w * .18).ruffle(x, y - h - 2, w * .95, w * .17);
            p.line([[x, y - h - w * .86], [x, y - h - w * 1.3]], 5).line([[x - w * .14, y - h - w * 1.12], [x + w * .14, y - h - w * 1.12]], 5);
        };
        const turret = (x, y, w, h) => { k.box(x, y, w, h, IVORY); k.arch(x, y - h * .62, 9, 15).cone(x, y - h, w + 12, w * 1.25, ROOF); };
        const T = {
            land() {
                k.sky('#6fb4e0', '#bfe2ee', '#fdeccb').disc(820, 74, 62, 'rgba(255,248,214,.4)').disc(820, 74, 38, '#fff6cf');
                for (const [x, y, s] of [[120, 62, 1.1], [300, 110, .7], [620, 54, .9], [900, 140, .8]]) k.cloud(x, y, s, 'rgba(255,255,255,.8)');
                for (const [i, x, w, h] of [['Rook', 60, 90, 120], ['Bishop', 196, 80, 150], ['Knight', 330, 90, 118], ['Queen', 604, 90, 140], ['Pawn', 700, 80, 92], ['King', 912, 90, 150]]) k.shade(i, x, 252, w, h, '#b5d3cf');
                p.path('M0 226 Q80 178 170 214 Q260 168 360 214 Q470 180 600 216 Q700 172 800 212 Q900 176 1000 210 V460 H0 Z', '#a9c98c', 0);
                p.path('M0 250 Q200 206 420 238 T1000 228 V460 H0 Z', '#7da04a', 2.5);
                // the near meadow is a chess board seen from the side
                p.path('M0 330 Q260 290 520 322 T1000 306 V460 H0 Z', '#8fb356', 2.5);
                g.save(); g.clip(new Path2D('M0 332 Q260 292 520 324 T1000 308 V460 H0 Z')); g.fillStyle = 'rgba(163,204,104,.55)';
                const row = [300, 326, 356, 394, 440, 496], px = (c, y) => 512 + (c - 8) * (52 + (y - 300) * .32);
                for (let r = 0; r < 5; r++) for (let c = r % 2; c < 17; c += 2) { g.beginPath(); g.moveTo(px(c, row[r]), row[r]); g.lineTo(px(c + 1, row[r]), row[r]); g.lineTo(px(c + 1, row[r + 1]), row[r + 1]); g.lineTo(px(c, row[r + 1]), row[r + 1]); g.fill(); }
                g.restore(); k.path('#dcc290', '#c4a56c');
                // a fountain
                p.shadow(392, 402, 56, 8); p.oval(392, 394, 52, 15, '#cdbfa5').oval(392, 391, 42, 10, '#5fa8c4', 2); pawn(392, 392, .55);
                p.path('M392 350 Q374 344 366 384 M392 350 Q410 344 418 384', null, 5); g.strokeStyle = '#cdeef6'; p.path('M392 350 Q374 344 366 384 M392 350 Q410 344 418 384', null, 2.6); g.strokeStyle = INK;
            },
            front() {
                for (const [x, s] of [[14, .9], [338, .62], [640, .62], [986, .9]]) { p.oval(x, 462 - 46 * s, 13 * s, 13 * s, '#5f8f3c', 2).path(`M${x - 24 * s} 462 Q${x - 18 * s} ${462 - 30 * s} ${x} ${462 - 36 * s} Q${x + 18 * s} ${462 - 30 * s} ${x + 24 * s} 462 Z`, '#76a84a', 2); for (const [a, b] of [[-9, 8], [5, 16], [10, 5]]) p.oval(x + a * s, 462 - b * s, 3 * s, 3 * s, PINK, 1.2); }
                k.tufts([[470, .6], [812, .6]], '#5f8f3c', '#7da04a');
            },
            wall(wl, hh, y) {
                let d = `M116 ${y} V${y - hh}`; for (let x = 116; x < 884; x += 32) d += ` V${y - hh - 11} h18 V${y - hh} h14`;
                k.solid(d + ` V${y} Z`, WALL, 5); checks(500, y - hh + 8, 768, 9, wl > 1 ? 2 : 1);
                for (const x of towersAt(wl)) {
                    k.solid(`M${x - 25} ${y + 5} L${x - 18} ${y - hh - 6} H${x + 18} L${x + 25} ${y + 5} Z`, IVORY, 7); rookTop(x, y - hh - 6, 50, 30, IVORY);
                    k.ruffle(x, y - hh - 6, 48, 9).arch(x, y - hh * .36, 11, 18); if (wl === 3) flagAt(p, x, y - hh - 34, ROOF);
                }
            },
            hall(x, y, hl, flag) {
                const w = 84 + hl * 14, h = 40 + hl * 10, top = 62 + hl * 18; p.shadow(x, y, w / 2 + 34, 9);
                if (hl > 2) for (const q of [-1, 1]) turret(x + q * (w / 2 + 14), y, 30, h + 30);
                kingTower(x, y - h + 16, 46 + hl * 2, top - h + 24);
                k.box(x, y, w, h, IVORY); if (hl > 1) for (const q of [-1, 1]) turret(x + q * (w / 2 - 6), y, 28, h + 8);
                checks(x, y - h, w - (hl > 1 ? 40 : 0), 8, 2); k.door(x, y, 26, 36, WALL);
                for (const q of [-1, 1]) k.arch(x + q * 28, y - 10, 11, 20); if (hl > 2) for (const q of [-1, 1]) k.banner(x + q * (w / 2 + 14), y - 34, 14, 26, ROOF);
                const t = y - h + 16 - (top - h + 24) - (46 + hl * 2) * .9; flagAt(p, x + (hl > 2 ? w / 2 + 14 : hl > 1 ? w / 2 - 6 : w / 2 - 8), hl > 2 ? y - h - 66 : hl > 1 ? y - h - 42 : y - h, flag);
                return [w + (hl > 2 ? 70 : 20), y - t + 18];
            },
            mage(x, y, lv) { // a bishop with a floor for every level of spells
                const h = 56 + lv * 30; p.shadow(x, y, 36, 6); k.halo(x, y - h - 30, 74, '255,240,170', .6);
                k.solid(`M${x - 32} ${y} Q${x - 34} ${y - 16} ${x - 20} ${y - 20} L${x - 15} ${y - h} H${x + 15} L${x + 20} ${y - 20} Q${x + 34} ${y - 16} ${x + 32} ${y} Z`, '#e9dfef', 8);
                for (let i = 0; i < lv; i++) { p.round(x - 23 + i * 1.5, y - 52 - i * 30, 46 - i * 3, 9, 4, '#b79ad6', 2.2); k.arch(x, y - 60 - i * 30, 9, 15); }
                k.solid(`M${x - 17} ${y - h - 2} Q${x - 26} ${y - h - 24} ${x} ${y - h - 54} Q${x + 26} ${y - h - 24} ${x + 17} ${y - h - 2} Z`, '#e9dfef', 7); p.oval(x, y - h - 57, 6, 6, '#7fd0e8', 2);
                p.path(`M${x + 3} ${y - h - 42} L${x + 13} ${y - h - 28}`, null, 4); k.eyes(x - 1, y - h - 18, 7).ruffle(x, y - h - 1, 44, 8); k.door(x, y, 15, 22, '#b79ad6'); return h + 64;
            },
            tavern(x, y) {
                p.shadow(x, y, 48, 6); k.smoke(x + 22, y - 92, .8, 'rgba(255,255,255,.7)'); p.rect(x + 16, y - 86, 12, 26, '#b9a58a', 2.4); k.box(x, y, 78, 44, '#f3e3c0');
                for (const q of [-39, -8, 20, 39]) p.line([[x + q, y], [x + q, y - 44]], 3.6, '#7e5636'); p.line([[x - 39, y - 22], [x - 8, y - 44]], 3.4, '#7e5636').line([[x + 20, y - 22], [x + 39, y - 44]], 3.4, '#7e5636');
                k.gable(x, y - 42, 96, 40, ROOF); p.oval(x, y - 56, 6, 6, GLOW, 2); k.door(x - 23, y, 15, 24, WOOD); p.win(x + 6, y - 21, 6); k.mug(x + 39, y - 38);
            },
            market(x, y) {
                p.shadow(x, y, 40, 5).line([[x - 29, y], [x - 29, y - 46]], 4).line([[x + 29, y], [x + 29, y - 46]], 4); p.round(x - 34, y - 22, 68, 22, 3, WOOD); checks(x, y - 15, 60, 6, 2);
                for (let i = 0; i < 6; i++) p.path(`M${x - 39 + i * 13} ${y - 42} L${x - 30 + i * 10} ${y - 66} h10 L${x - 26 + i * 13} ${y - 42} q-6.5 9 -13 0 Z`, i % 2 ? '#fff' : TILE, 2);
                k.goods(x, y - 25, [GOLD, PINK, '#3fbf8e', '#e8c48f', PINK]);
            },
            silo(x, y) {
                p.shadow(x, y, 44, 6); k.box(x - 10, y, 40, 56, IVORY); rookTop(x - 10, y - 54, 52, 22, IVORY); k.ruffle(x - 10, y - 54, 48, 8);
                p.round(x + 14, y - 24, 24, 24, 4, WOOD).line([[x + 14, y - 16], [x + 38, y - 16]], 2).line([[x + 14, y - 8], [x + 38, y - 8]], 2).oval(x + 26, y - 24, 11, 5, '#3fbf8e', 2);
                p.oval(x - 10, y - 24, 16, 16, '#fff6e2', 2);
            },
            special(x, y) { // the royal stables
                p.shadow(x, y, 46, 6); k.box(x, y, 82, 36, '#b98654'); k.solid(`M${x - 50} ${y - 32} L${x - 34} ${y - 58} H${x + 34} L${x + 50} ${y - 32} Z`, ROOF, 10); p.path(`M${x - 7} ${y - 40} v-6 a7 7 0 0 0 14 0 v6 M${x - 7} ${y - 46} a7 7 0 1 1 14 0`, null, 0); k.crown(x, y - 57, 22, 13, GOLD);
                for (const q of [-21, 21]) { p.rect(x + q - 15, y - 28, 30, 28, DARK, 2); drawPiece(g, 'Horse', 'white', x + q, y, 24, 29); p.rect(x + q - 15, y - 9, 30, 9, WOOD, 2); }
            },
            homes: {
                pawn: { at: [82, 408, 1], w: 62, h: 88, draw(x, y) { pawn(x - 36, y - 6, .82, true); pawn(x + 34, y - 6, .82, true); pawn(x, y, 1, true); } },
                knight: { at: [250, 438, 1], w: 62, h: 122, draw(x, y) { // a knight watching over the riding ring
                    k.box(x, y - 14, 92, 26, IVORY); checks(x, y - 40, 92, 8, 1); drawPiece(g, 'Knight', 'white', x, y - 38, 84, 84); k.door(x, y - 14, 20, 22, WALL);
                    for (const q of [-58, -36, 36, 58]) p.rect(x + q - 2.5, y - 20, 5, 22, WOOD, 1.8); for (const q of [-1, 1]) for (const b of [15, 7]) p.rect(x + (q < 0 ? -60 : 32), y - b, 28, 4, '#c98f5a', 1.6);
                } },
                bishop: { at: [716, 440, 1], w: 58, h: 126, draw(x, y) { // a chapel with a bishop for a steeple
                    k.solid(`M${x - 22} ${y - 40} L${x - 16} ${y - 74} H${x + 16} L${x + 22} ${y - 40} Z`, IVORY, 6); k.solid(`M${x - 18} ${y - 76} Q${x - 27} ${y - 96} ${x} ${y - 118} Q${x + 27} ${y - 96} ${x + 18} ${y - 76} Z`, IVORY, 7); p.oval(x, y - 121, 6, 6, IVORY, 2.2).path(`M${x + 4} ${y - 109} L${x + 14} ${y - 96}`, null, 3.6); k.eyes(x - 1, y - 90, 7).ruffle(x, y - 76, 46, 9);
                    k.box(x, y, 88, 32, IVORY); k.solid(`M${x - 54} ${y - 30} L${x - 32} ${y - 56} H${x + 32} L${x + 54} ${y - 30} Z`, ROOF, 9); p.oval(x, y - 43, 9, 9, '#7fb8ff', 2).line([[x - 9, y - 43], [x + 9, y - 43]], 1.4).line([[x, y - 52], [x, y - 34]], 1.4);
                    k.door(x, y, 17, 24, WALL); for (const [q, c] of [[-31, '#b79ad6'], [31, '#7fd0c0']]) k.arch(x + q, y - 7, 11, 19, c);
                } },
                rook: { at: [922, 346, .96], w: 48, h: 112, draw(x, y) {
                    k.solid(`M${x - 44} ${y} Q${x - 46} ${y - 20} ${x - 30} ${y - 24} L${x - 24} ${y - 74} H${x + 24} L${x + 30} ${y - 24} Q${x + 46} ${y - 20} ${x + 44} ${y} Z`, IVORY, 11); rookTop(x, y - 72, 74, 38, IVORY); k.eyes(x, y - 50, 11).ruffle(x, y - 24, 72, 10); k.door(x, y, 20, 21, WALL).bricks([[x - 13, y - 82], [x + 15, y - 80]], WALL);
                } },
                queen: { at: [856, 450, .86], w: 54, h: 132, draw(x, y) {
                    k.solid(`M${x - 52} ${y} Q${x - 54} ${y - 34} ${x - 24} ${y - 40} Q${x - 18} ${y - 60} ${x - 15} ${y - 80} H${x + 15} Q${x + 18} ${y - 60} ${x + 24} ${y - 40} Q${x + 54} ${y - 34} ${x + 52} ${y} Z`, IVORY, 12); p.path(`M${x - 24} ${y - 40} Q${x} ${y - 32} ${x + 24} ${y - 40}`, null, 2.4);
                    k.crown(x, y - 112, 34, 20, GOLD).solid(`M${x - 14} ${y - 82} L${x - 26} ${y - 108} Q${x} ${y - 120} ${x + 26} ${y - 108} L${x + 14} ${y - 82} Z`, IVORY, 6); k.eyes(x, y - 97, 8).ruffle(x, y - 80, 48, 10);
                    k.door(x, y, 22, 28, WALL); for (const q of [-1, 1]) k.arch(x + q * 32, y - 8, 11, 17); k.arch(x, y - 48, 9, 16);
                } },
            },
            map() {
                for (const [x, h] of [[26, 44], [174, 44]]) { k.box(x, 156, 34, h, IVORY); rookTop(x, 156 - h, 44, 24, IVORY); k.ruffle(x, 158 - h, 42, 7).arch(x, 134, 9, 15); }
                k.box(100, 156, 130, 30, WALL); checks(100, 128, 116, 8, 1); k.at(100, 157, .72, (x, y) => T.hall(x, y, 4)); pawn(40, 158, .56); pawn(160, 158, .56);
            },
        };
        return T;
    }

    // ==== Bugs: earth mounds, mushroom roofs and homes that look like who lives in them ====
    function bugs(p, g, k) {
        const MUD = '#b98f63', MUD2 = '#9c744c', DIRT = '#5a3b28', PLUM = '#7d5a8f', WEB = 'rgba(255,255,255,.85)';
        const o = k = Object.assign({}, k, {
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
        });
        const T = {
            land() {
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
            },
            front() {
                for (const [x, s] of [[6, 1], [330, .9], [470, .6], [634, .9], [812, .7], [992, 1]]) for (const d of [-14, -7, 0, 8, 15]) p.path(`M${x + d * s - 3} 462 Q${x + d * s} ${446 - 12 * s} ${x + d * 1.7 * s} ${444 - (26 - Math.abs(d) * .7) * s} Q${x + d * s + 5} ${446 - 8 * s} ${x + d * s + 4} 462 Z`, d % 2 ? '#5d7a3e' : '#7f9f4e', 1.8);
                k.shroom(24, 458, 26, 30, PINK, 2).shroom(352, 458, 22, 24, PLUM, 2).shroom(972, 459, 28, 32, PLUM, 2).shroom(612, 459, 20, 22, PINK, 2);
                for (const [x, y] of [[164, 312], [268, 286], [420, 350], [584, 262], [640, 384], [742, 330], [850, 262], [964, 300], [100, 280]]) { g.fillStyle = 'rgba(255,230,120,.28)'; g.beginPath(); g.arc(x, y, 8, 0, 7); g.fill(); g.fillStyle = '#fff3b0'; g.beginPath(); g.arc(x, y, 2.6, 0, 7); g.fill(); }
            },
            wall(wl, hh, y) { // a bank of earth grown over with thorns, between mushroom towers
                let d = `M116 ${y}`;
                for (let x = 116; x < 884; x += 32) d += ` L${x} ${y - hh} Q${x + 16} ${y - hh - 13} ${x + 32} ${y - hh}`;
                k.solid(d + ` L884 ${y} Z`, MUD2, 5);
                for (let x = 132; x < 880; x += 32) p.poly([[x - 5, y - hh - 5], [x + 1, y - hh - 20 - wl * 2], [x + 6, y - hh - 5]], BONE, 2);
                for (let x = 124; x < 876; x += 64) p.path(`M${x} ${y - 6} q16 ${-hh * .8} 32 ${-hh * .42} t30 ${-hh * .2}`, null, 3.4).path(`M${x + 15} ${y - 6 - hh * .5} l-4 -8 M${x + 34} ${y - 6 - hh * .42} l5 -8 M${x + 50} ${y - 6 - hh * .5} l2 8`, null, 2);
                for (const x of towersAt(wl)) {
                    k.solid(`M${x - 23} ${y + 5} Q${x - 15} ${y - hh * .6} ${x - 17} ${y - hh - 20} H${x + 17} Q${x + 15} ${y - hh * .6} ${x + 23} ${y + 5} Z`, MUD, 8); k.lit(x, y - hh + 2, 5);
                    k.cap(x, y - hh - 16, 58, 32 + wl * 3, PLUM);
                }
            },
            hall(x, y, hl, flag) { // one mound that grows a spire and a roof with every level
                const top = [0, 84, 116, 146, 176][hl];
                p.shadow(x, y, 74 + hl * 8, 9);
                if (hl > 2) for (const [q, h] of [[-66, 122], [66, 112]]) { k.spire(x + q, y, 58, h, MUD2); k.lit(x + q, y - h * .5, 4.5); k.cap(x + q, y - h + 12, 48, 27, PLUM); }
                if (hl > 1) for (const [q, h] of [[-42, 84], [44, 76]]) { k.spire(x + q, y, 58, h, '#ab8157'); k.lit(x + q, y - h * .5, 4.5, q > 0); if (hl === 2) k.cap(x + q, y - h + 10, 40, 23, PLUM); }
                k.spire(x, y, 92 + hl * 8, top, MUD); k.gate(x, y, 32, 38);
                for (const [a, b, d] of [[-24, .42], [22, .46, 1], [0, .6], [-9, .76, 1], [10, .8]].slice(0, hl + 1)) k.lit(x + a, y - top * b, 5, d);
                flagAt(p, x, y - top - 24 - hl * 3, flag); k.cap(x, y - top + 16, 62 + hl * 9, 38 + hl * 3, PINK);
                if (hl === 4) p.poly([[x - 18, y - top - 28], [x - 22, y - top - 48], [x - 9, y - top - 38], [x, y - top - 52], [x + 9, y - top - 38], [x + 22, y - top - 48], [x + 18, y - top - 28]], '#f7c948', 2.4);
                return [96 + hl * 16, top + 36];
            },
            mage(x, y, lv) { // a glowing mushroom with a cap for every level
                const b = y, h = 66 + lv * 38, cols = ['#7fd0c0', '#8f7fe0', '#7fb8ff'];
                const glow = g.createRadialGradient(x, b - h, 6, x, b - h, 80); glow.addColorStop(0, 'rgba(190,240,255,.6)'); glow.addColorStop(1, 'rgba(190,240,255,0)'); g.fillStyle = glow; g.fillRect(x - 80, b - h - 80, 160, 160);
                p.shadow(x, b, 34, 6); k.solid(`M${x - 25} ${b} Q${x - 11} ${b - h * .4} ${x - 13} ${b - h} H${x + 13} Q${x + 11} ${b - h * .4} ${x + 25} ${b} Z`, '#e9dfef', 9); p.door(x - 9, b, 18, 26);
                for (let i = 0; i < lv; i++) k.cap(x, b - 62 - i * 38, 80 - i * 13, 34 - i * 2, cols[i]);
                k.cap(x, b - h + 4, 46 - lv * 2, 26, PINK);
                for (const [a, c] of [[-34, 20], [30, 34], [-22, 50], [40, 4]]) p.oval(x + a, b - h - c + 26, 2.6, 2.6, '#e8fbff', 0);
                return h + 28;
            },
            tavern(x, y) { // a honey pot, dripping, with a mug on its sign
                const b = y;
                p.shadow(x, b, 46, 6);
                k.solid(`M${x - 28} ${b} Q${x - 54} ${b - 34} ${x - 26} ${b - 60} H${x + 26} Q${x + 54} ${b - 34} ${x + 28} ${b} Z`, '#d98a3a', 10);
                p.path(`M${x - 32} ${b - 62} H${x + 32} Q${x + 36} ${b - 48} ${x + 28} ${b - 44} Q${x + 24} ${b - 30} ${x + 18} ${b - 44} Q${x + 8} ${b - 50} ${x} ${b - 42} Q${x - 6} ${b - 22} ${x - 13} ${b - 42} Q${x - 24} ${b - 50} ${x - 32} ${b - 46} Q${x - 38} ${b - 54} ${x - 32} ${b - 62} Z`, '#f7c948', 2.4);
                p.round(x - 34, b - 72, 68, 12, 5, '#b8692c'); k.cap(x, b - 72, 74, 26, PLUM); p.door(x - 21, b, 20, 26).win(x + 18, b - 18, 6);
                p.line([[x + 40, b - 44], [x + 62, b - 44]], 3).round(x + 46, b - 41, 14, 15, 2, '#f7c948', 2).path(`M${x + 60} ${b - 37} q7 3 0 8`, null, 2).path(`M${x + 45} ${b - 40} q4 -6 8 -1 q5 -4 8 1 Z`, '#fff', 1.6);
            },
            market(x, y) { // a stall under a leaf
                const b = y;
                p.shadow(x, b, 40, 5); p.line([[x - 27, b], [x - 25, b - 46]], 4).line([[x + 27, b], [x + 25, b - 46]], 4);
                k.solid(`M${x - 48} ${b - 38} Q${x - 26} ${b - 72} ${x + 14} ${b - 66} Q${x + 40} ${b - 64} ${x + 52} ${b - 44} Q${x + 24} ${b - 38} ${x + 4} ${b - 42} Q${x - 24} ${b - 46} ${x - 48} ${b - 38} Z`, '#8fbf5a', 7);
                p.path(`M${x - 46} ${b - 39} Q${x} ${b - 62} ${x + 50} ${b - 45} M${x - 16} ${b - 51} l6 -12 M${x + 8} ${b - 53} l8 -9 M${x - 2} ${b - 53} l-2 9`, null, 1.8);
                p.round(x - 34, b - 20, 68, 20, 4, '#a8713f'); [PINK, '#f7c948', PLUM, '#a5c96a', PINK].forEach((c, i) => p.oval(x - 25 + i * 12.5, b - 23, 6, 5.5, c, 1.8));
            },
            silo(x, y) { // cells of honeycomb
                const b = y, r = 15; p.shadow(x, b, 44, 6);
                const cell = (cx, cy, c) => p.poly([0, 1, 2, 3, 4, 5].map(i => [cx + r * Math.sin(i * 1.0472), cy - r * Math.cos(i * 1.0472)]), c, 2.6);
                [[-26, 15, '#e8a93a'], [0, 15, '#f7c948'], [26, 15, '#d98a3a'], [-13, 37.5, '#f7c948'], [13, 37.5, '#e8a93a'], [0, 60, '#f7c948']].forEach(([a, c, col]) => { cell(x + a, b - c, col); p.path(`M${x + a - 6} ${b - c - 4} q3 -5 8 -4`, null, 1.4); });
            },
            special(x, y) { p.oval(x, y - 8, 38, 12, DIRT).oval(x, y - 10, 28, 7, '#8fbf5a', 2); for (const q of [-20, -2, 18]) p.oval(x + q, y - 16, 8, 10, BONE, 2); },
            extra(has) { // ants carry leaves home
                if (has('dwell1')) for (const [x, b] of [[372, 436], [404, 440], [436, 435]]) { drawPiece(g, 'Ant', 'white', x, b, 20, 22); p.path(`M${x - 13} ${b - 22} Q${x} ${b - 38} ${x + 14} ${b - 24} Q${x} ${b - 18} ${x - 13} ${b - 22} Z`, '#a5c96a', 1.8); }
            },
            homes: {
                ant: { at: [72, 406, 1], w: 60, h: 128, draw(x, y) { // a hill of three round parts, like an ant
                    k.solid(`M${x - 58} ${y} Q${x - 56} ${y - 46} ${x - 26} ${y - 52} Q${x - 30} ${y - 80} ${x - 14} ${y - 86} Q${x - 16} ${y - 112} ${x + 4} ${y - 112} Q${x + 22} ${y - 110} ${x + 18} ${y - 86} Q${x + 34} ${y - 78} ${x + 28} ${y - 52} Q${x + 58} ${y - 44} ${x + 60} ${y} Z`, '#c79a6a', 12);
                    p.path(`M${x - 26} ${y - 52} q27 11 54 0 M${x - 14} ${y - 86} q16 8 32 0`, null, 2); k.feelers(x + 2, y - 111, 17);
                    k.gate(x - 2, y, 28, 32); k.lit(x - 34, y - 24, 5, true).lit(x + 36, y - 26, 5).lit(x - 8, y - 66, 4.5).lit(x + 14, y - 68, 4.5, true).lit(x + 2, y - 98, 4);
                    for (const [a, b] of [[-66, -3], [-54, 2], [66, 0], [54, 3]]) p.oval(x + a, y + b, 5, 3.6, '#c79a6a', 1.6);
                } },
                queenbug: { at: [246, 438, 1], w: 60, h: 128, draw(x, y) { // striped like the queen, with her horns and wings
                    for (const s of [-1, 1]) { p.path(`M${x + s * 38} ${y - 58} Q${x + s * 78} ${y - 98} ${x + s * 72} ${y - 50} Q${x + s * 62} ${y - 26} ${x + s * 40} ${y - 36} Z`, PINK); p.path(`M${x + s * 50} ${y - 56} q${s * 10} -8 ${s * 12} 4`, null, 2); }
                    p.path(`M${x - 22} ${y - 100} Q${x - 34} ${y - 118} ${x - 26} ${y - 130} M${x + 22} ${y - 100} Q${x + 34} ${y - 118} ${x + 26} ${y - 130}`, null, 9);
                    k.solid(`M${x - 40} ${y} Q${x - 58} ${y - 40} ${x - 38} ${y - 72} Q${x - 34} ${y - 112} ${x} ${y - 113} Q${x + 34} ${y - 112} ${x + 38} ${y - 72} Q${x + 58} ${y - 40} ${x + 40} ${y} Z`, '#f4f1ee', 13);
                    for (const [a, b] of [[-46, 26], [-44, 54], [45, 26], [43, 54]]) p.path(`M${x + a} ${y - b} q${a < 0 ? 12 : -12} 3 ${a < 0 ? 15 : -15} -4`, null, 5);
                    for (const [a, b] of [[-20, 48], [2, 54], [20, 46], [-12, 70], [12, 72]]) p.line([[x + a, y - b], [x + a + 7, y - b - 3]], 2.2);
                    k.lit(x - 13, y - 88, 5).lit(x + 13, y - 88, 5); k.gate(x, y, 28, 34);
                    for (const [a, b] of [[-54, 1], [-43, 5], [52, 3]]) p.oval(x + a, y + b - 7, 7.5, 10, BONE, 2);
                } },
                spider: { at: [722, 440, .88], w: 80, h: 128, draw(x, y) { // a hollow with the spider's face, slung in a web between dead trees
                    const l = `M${x - 78} ${y} Q${x - 66} ${y - 60} ${x - 76} ${y - 108} Q${x - 74} ${y - 128} ${x - 54} ${y - 140} Q${x - 62} ${y - 122} ${x - 62} ${y - 108} Q${x - 52} ${y - 58} ${x - 58} ${y} Z`;
                    const r = `M${x + 80} ${y} Q${x + 66} ${y - 56} ${x + 76} ${y - 100} Q${x + 74} ${y - 122} ${x + 50} ${y - 134} Q${x + 60} ${y - 116} ${x + 60} ${y - 100} Q${x + 50} ${y - 56} ${x + 58} ${y} Z`;
                    k.web(x, y - 74, [[x - 60, y - 40], [x - 66, y - 84], [x - 62, y - 124], [x - 24, y - 126], [x + 16, y - 126], [x + 56, y - 122], [x + 66, y - 82], [x + 60, y - 40]]);
                    k.solid(l, '#5f4a5c', 6); k.solid(r, '#5f4a5c', 6);
                    p.line([[x - 73, y - 96], [x - 92, y - 116]], 5).line([[x + 72, y - 90], [x + 92, y - 108]], 5);
                    for (const s of [-1, 1]) for (const [a, b, c] of [[60, 62, 46], [54, 44, 58]]) p.path(`M${x + s * 24} ${y - b + 14} Q${x + s * a} ${y - b - 16} ${x + s * c} ${y}`, null, 5);
                    k.solid(`M${x - 34} ${y} Q${x - 46} ${y - 36} ${x - 24} ${y - 50} Q${x - 36} ${y - 92} ${x} ${y - 94} Q${x + 36} ${y - 92} ${x + 24} ${y - 50} Q${x + 46} ${y - 36} ${x + 34} ${y} Z`, '#f4f1ee', 10);
                    for (const s of [-1, 1]) p.path(`M${x + s * 5} ${y - 66} Q${x + s * 5} ${y - 84} ${x + s * 16} ${y - 82} Q${x + s * 24} ${y - 72} ${x + s * 16} ${y - 62} Z`, PINK, 2.4).path(`M${x + s * 2} ${y - 52} q${s * 9} -9 ${s * 10} 4`, null, 3);
                    k.gate(x, y, 24, 32);
                } },
                goliath: { at: [908, 356, 1], w: 62, h: 128, draw(x, y) { // a black shell as big as a boulder, its beak hanging over the door
                    k.solid(`M${x - 58} ${y} Q${x - 62} ${y - 92} ${x + 6} ${y - 100} Q${x + 66} ${y - 90} ${x + 60} ${y} Z`, '#3a3138', 14);
                    p.path(`M${x - 6} ${y - 86} Q${x + 34} ${y - 88} ${x + 46} ${y - 52} Q${x + 30} ${y - 66} ${x - 2} ${y - 68} Z`, '#6a5c68', 0);
                    k.solid(`M${x - 40} ${y} Q${x - 48} ${y - 58} ${x - 12} ${y - 64} Q${x + 26} ${y - 62} ${x + 24} ${y} Z`, '#f4f1ee', 9);
                    k.gate(x - 8, y, 30, 34); k.solid(`M${x - 26} ${y - 46} Q${x - 50} ${y - 52} ${x - 62} ${y - 70} Q${x - 66} ${y - 36} ${x - 24} ${y - 32} Z`, PINK, 5);
                    p.oval(x + 6, y - 46, 5, 6, INK, 0).oval(x + 7.5, y - 48, 1.7, 2, '#fff', 0); k.lit(x + 42, y - 26, 5);
                    for (const [a, r] of [[-64, 10], [66, 12], [54, 7]]) p.oval(x + a, y - r * .5, r, r * .75, '#93907f', 2);
                } },
                ladybug: { at: [866, 448, .84], w: 52, h: 108, draw(x, y) { // two spotted wings folded over a door
                    k.feelers(x, y - 96, 17, 4); k.solid(`M${x - 24} ${y - 72} Q${x - 24} ${y - 102} ${x} ${y - 102} Q${x + 24} ${y - 102} ${x + 24} ${y - 72} Z`, '#f4f1ee', 7); k.lit(x - 9, y - 84, 3.6).lit(x + 9, y - 84, 3.6);
                    k.solid(`M${x - 52} ${y} Q${x - 60} ${y - 80} ${x} ${y - 82} Q${x + 60} ${y - 80} ${x + 52} ${y} Z`, PINK, 13); p.path(`M${x} ${y - 82} V${y - 30}`, null, 2.6);
                    for (const [a, b, r] of [[-30, 56, 8], [-36, 26, 7], [-13, 43, 5.5], [30, 56, 8], [37, 26, 7], [13, 43, 5.5]]) p.oval(x + a, y - b, r, r * 1.1, INK, 0);
                    k.gate(x, y, 26, 32);
                } },
            },
            map() {
                k.spire(62, 156, 52, 104, MUD2).spire(140, 156, 52, 94, MUD2).lit(60, 100, 4).lit(141, 106, 4, true);
                k.cap(62, 64, 46, 26, PLUM).cap(140, 74, 42, 24, PLUM);
                k.spire(100, 156, 92, 128, MUD).lit(82, 104, 4.5).lit(118, 100, 4.5, true).lit(100, 82, 4.5).gate(100, 157, 32, 38);
                k.cap(100, 46, 74, 38, PINK); k.at(168, 157, .52, T.homes.ladybug.draw).at(30, 157, .46, T.homes.ant.draw);
            },
        };
        return T;
    }

    // ==== Medieval: a snowy grove at night, lit by lanterns ====
    function medieval(p, g, k) {
        const BARK = '#7a5642', BARK2 = '#5f4234', LEAF = '#4f8577', NIGHT = '#4b4a78', LOG = '#9a7150', LOG2 = '#7d5a40', ICE = '#b9d9ea';
        const snowRoof = (x, y, w, h) => { k.gable(x, y, w, h, SNOW); p.path(`M${x - w / 2} ${y} q${w * .06} 9 ${w * .12} 0 q${w * .07} 12 ${w * .14} 0 q${w * .06} 8 ${w * .13} 0 q${w * .07} 11 ${w * .14} 0 q${w * .06} 8 ${w * .12} 0 q${w * .08} 13 ${w * .17} 0 q${w * .09} 8 ${w * .18} 0`, SNOW, 2.4); };
        const logs = (x, y, w, h) => { k.box(x, y, w, h, LOG); for (let q = 10; q < h - 2; q += 10) p.line([[x - w / 2, y - q], [x + w / 2, y - q]], 1.6); for (const s of [-1, 1]) for (let q = 5; q < h; q += 10) p.oval(x + s * w / 2, y - q, 3.6, 4.6, '#d9b98c', 1.6); };
        const drift = (x, y, w) => p.path(`M${x - w} ${y + 3} Q${x - w * .7} ${y - 9} ${x - w * .3} ${y - 3} Q${x} ${y - 10} ${x + w * .4} ${y - 3} Q${x + w * .8} ${y - 8} ${x + w} ${y + 3} Z`, SNOW, 0);
        const tree = (x, y, h, r) => { // the old hollow tree with snow in its crown
            k.solid(`M${x - r * .62} ${y} Q${x - r * .3} ${y - h * .14} ${x - r * .32} ${y - h * .6} H${x + r * .32} Q${x + r * .3} ${y - h * .14} ${x + r * .62} ${y} Q${x + r * .3} ${y - 6} ${x} ${y} Q${x - r * .3} ${y - 6} ${x - r * .62} ${y} Z`, BARK, r * .12);
            p.path(`M${x - r * .16} ${y - h * .2} q-5 ${-h * .16} 2 ${-h * .34} M${x + r * .18} ${y - h * .24} q4 ${-h * .12} -2 ${-h * .26}`, null, 1.8);
            const c = y - h * .7, blob = (s, o) => `M${x - r} ${c + o} Q${x - r * 1.22} ${c - r * .42 * s} ${x - r * .74} ${c - r * .5 * s} Q${x - r * .62} ${c - r * .98 * s} ${x - r * .12} ${c - r * .84 * s} Q${x + r * .3} ${c - r * 1.08 * s} ${x + r * .62} ${c - r * .62 * s} Q${x + r * 1.16} ${c - r * .56 * s} ${x + r} ${c + o}`;
            k.solid(`${blob(1, 0)} Q${x + r * .7} ${c + r * .3} ${x + r * .34} ${c + r * .12} Q${x} ${c + r * .34} ${x - r * .34} ${c + r * .12} Q${x - r * .7} ${c + r * .3} ${x - r} ${c} Z`, LEAF, r * .14);
            p.path(`${blob(1, -r * .24)} Q${x + r * .74} ${c - r * .5} ${x + r * .5} ${c - r * .24} Q${x + r * .22} ${c - r * .52} ${x} ${c - r * .3} Q${x - r * .24} ${c - r * .54} ${x - r * .46} ${c - r * .24} Q${x - r * .74} ${c - r * .5} ${x - r} ${c - r * .24} Z`, SNOW, 2.2);
        };
        const string = (a, b, c, d, n) => { const m = [(a + c) / 2, (b + d) / 2 + 26]; p.path(`M${a} ${b} Q${m[0]} ${m[1]} ${c} ${d}`, null, 1.8); for (let i = 1; i <= n; i++) { const t = i / (n + 1), q = 1 - t; k.lantern(q * q * a + 2 * q * t * m[0] + t * t * c, q * q * b + 2 * q * t * m[1] + t * t * d + 7, 3.6); } };
        const T = {
            land() {
                k.sky('#28345f', '#5a6ba6', '#d9c3da');
                for (const [d, c] of [['M0 92 Q180 34 360 82 T740 58 T1000 84 V54 Q860 14 720 32 T340 46 T0 56 Z', 'rgba(127,224,192,.3)'], ['M0 150 Q260 84 520 128 T1000 104 V84 Q760 70 520 100 T0 112 Z', 'rgba(160,190,255,.22)']]) p.path(d, c, 0);
                for (let i = 0; i < 46; i++) k.disc((i * 173) % 1000, 8 + (i * 67) % 150, 1 + (i % 3) * .5, 'rgba(255,255,255,.85)');
                k.disc(822, 78, 66, 'rgba(255,244,205,.18)'); p.path('M842 36 A44 44 0 1 0 862 100 A36 36 0 1 1 842 36 Z', '#fff3c9', 0);
                p.path('M0 230 L70 150 L150 214 L250 116 L352 220 L452 150 L560 226 L690 128 L800 220 L900 140 L1000 214 V460 H0 Z', '#7f8dbb', 0).path('M250 116 L214 151 L236 146 L252 160 L270 144 L286 151 Z M690 128 L652 157 L676 152 L692 166 L710 150 L728 160 Z M900 140 L870 164 L890 160 L904 172 L926 160 Z M70 150 L48 176 L66 170 L84 176 L92 168 Z', '#e8eefa', 0);
                for (const x of spread(-6, 1010, 34)) { const h = 60 + (x * 37 % 41 + 41) % 41; p.path(`M${x - 20} 258 L${x} ${258 - h} L${x + 20} 258 Z`, '#51618f', 0); }
                p.path('M0 250 Q200 206 420 238 T1000 228 V460 H0 Z', '#c5d4e4', 2.5).path('M0 330 Q260 290 520 322 T1000 306 V460 H0 Z', '#e3ebf3', 2.5);
                for (const [x, y, r] of [[190, 300, 34], [700, 290, 30], [940, 330, 36], [360, 440, 30], [30, 440, 30], [600, 430, 24]]) p.oval(x, y, r * 1.8, r * .3, 'rgba(178,198,220,.6)', 0);
                k.path('#b9a89c', '#9d8b80'); for (const [x, s] of [[24, .9], [946, .8], [198, .8]]) k.pine(x, 296, s, LEAF, true);
                p.oval(392, 396, 58, 15, '#9fb6cc', 2.5).oval(392, 396, 50, 11, '#cfe8f4', 0).path('M366 394 l16 6 l10 -8 M402 402 l18 -8', null, 1.4); // a frozen pond
                for (const [x, y] of [[456, 414], [630, 440]]) { p.line([[x, y], [x, y - 40]], 4, BARK2).line([[x, y - 40], [x + 10, y - 40]], 3); k.lantern(x + 10, y - 31, 5); }
            },
            front() {
                p.path('M0 462 V448 Q60 432 130 450 T300 450 T452 456 L446 462 Z M632 462 L626 454 Q720 440 800 454 T1000 444 V462 Z', SNOW, 2); k.pine(8, 462, .8, LEAF, true).pine(992, 462, .8, LEAF, true);
                for (let i = 0; i < 70; i++) k.disc((i * 149 + 31) % 1000, (i * 97) % 440, 1.3 + (i % 4) * .5, 'rgba(255,255,255,.8)');
            },
            wall(wl, hh, y) { // sharpened logs
                for (const x of spread(124, 868, 16)) { const h = hh + (x / 16 | 0) % 3 * 4; k.solid(`M${x} ${y} V${y - h} L${x + 8} ${y - h - 13} L${x + 16} ${y - h} V${y} Z`, (x / 16 | 0) % 2 ? LOG : LOG2, 3); p.path(`M${x + 1} ${y - h + 1} L${x + 8} ${y - h - 13} L${x + 15} ${y - h + 1} q-3 5 -7 0 q-4 4 -7 0 Z`, SNOW, 1.4); }
                p.rect(118, y - hh * .5, 764, 7, BARK2, 2); const tw = towersAt(wl);
                for (let i = 1; i < tw.length && wl > 1; i++) if (i !== tw.length / 2) string(tw[i - 1] + 18, y - hh + 2, tw[i] - 18, y - hh + 2, 3);
                for (const x of tw) { k.solid(`M${x - 25} ${y + 5} Q${x - 16} ${y - hh * .5} ${x - 18} ${y - hh - 18} H${x + 18} Q${x + 16} ${y - hh * .5} ${x + 25} ${y + 5} Z`, BARK, 7); p.oval(x, y - hh * .72, 6, 8, GLOW, 2); k.hat(x, y - hh - 15, 62, 42 + wl * 4, NIGHT, PINK, true); drift(x, y + 4, 30); }
            },
            hall(x, y, hl, flag) {
                const h = 116 + hl * 20, r = 58 + hl * 9; p.shadow(x, y, r + 18, 9);
                if (hl > 1) for (const [q, w] of [[-1, 46], [1, 46]].slice(0, hl > 2 ? 2 : 1)) { logs(x + q * r * .98, y, w, 30); snowRoof(x + q * r * .98, y - 28, w + 14, 28); k.arch(x + q * r * .98, y, 13, 21, DARK); }
                tree(x, y, h, r); k.door(x, y, 26, 36, BARK2); for (const [a, b] of [[-9, .33], [10, .42], [-4, .52]].slice(0, hl + 1)) p.win(x + a, y - h * b, 4.6);
                if (hl > 2) { const b = y - h * .72; logs(x - r * .5, b, 36, 22); snowRoof(x - r * .5, b - 20, 46, 20); p.win(x - r * .5, b - 9, 4).rect(x - r * .5 - 23, b, 46, 5, BARK2, 2); }
                if (hl > 3) { const b = y - h * .8; logs(x + r * .48, b, 34, 22); k.hat(x + r * .48, b - 19, 54, 38, PINK, NIGHT, true); p.win(x + r * .48, b - 9, 4).rect(x + r * .48 - 22, b, 44, 5, BARK2, 2); }
                for (const [a, l] of [[-.82, 16], [-.2, 12], [.24, 20], [.86, 13]]) { const b = y - h * .68 + r * .13; p.line([[x + r * a, b - 6], [x + r * a, b + l]], 1.8); k.lantern(x + r * a, b + l + 5, 4.4); }
                const t = y - h * .7 - r * .94; flagAt(p, x, t + 4, flag); drift(x - r * .5, y + 3, 26); drift(x + r * .56, y + 3, 22);
                return [r * 2 + (hl > 1 ? 56 : 14), y - t + 20];
            },
            mage(x, y, lv) { // a leaning tower under a witch hat full of stars
                const h = 58 + lv * 32; p.shadow(x, y, 32, 6); k.halo(x, y - h - 20, 84, '190,160,255', .6);
                k.solid(`M${x - 24} ${y} Q${x - 12} ${y - h * .5} ${x - 19} ${y - h} H${x + 19} Q${x + 12} ${y - h * .5} ${x + 24} ${y} Z`, '#a9a3c4', 8); k.bricks([[x - 11, y - 34], [x + 8, y - 48], [x - 6, y - 72], [x + 7, y - 96], [x - 8, y - 118]].slice(0, lv + 2), '#918bb0');
                for (let i = 0; i < lv; i++) { k.arch(x, y - 44 - i * 32, 11, 18, ['#7fd0c0', '#b79ad6', '#7fb8ff'][i]); if (i) p.path(`M${x - 20} ${y - 34 - i * 32} Q${x} ${y - 26 - i * 32} ${x + 20} ${y - 34 - i * 32} l3 -6 Q${x} ${y - 34 - i * 32} ${x - 23} ${y - 40 - i * 32} Z`, SNOW, 2); }
                k.hat(x, y - h + 3, 76, 66, NIGHT, PINK, true); for (const [a, b] of [[-7, 26], [6, 36], [2, 18]]) p.path(`M${x + a} ${y - h - b - 4} l1.4 2.8 l3 .4 l-2.2 2 l.6 3 l-2.8 -1.5 l-2.8 1.5 l.6 -3 l-2.2 -2 l3 -.4 Z`, GLOW, 0);
                k.door(x, y, 14, 22, '#6d678e'); drift(x - 16, y + 3, 16); return h + 66;
            },
            tavern(x, y) {
                p.shadow(x, y, 50, 6); p.rect(x + 18, y - 88, 13, 30, '#93907f', 2.4).round(x + 15, y - 92, 19, 7, 3, SNOW, 2); k.smoke(x + 26, y - 100, .8, 'rgba(240,240,255,.5)'); logs(x, y, 80, 44); snowRoof(x, y - 40, 104, 42);
                k.door(x - 20, y, 17, 27, BARK2); p.rect(x + 6, y - 30, 22, 15, GLOW, 2).line([[x + 17, y - 30], [x + 17, y - 15]], 1.6); k.mug(x + 43, y - 34); drift(x + 30, y + 3, 20);
            },
            market(x, y) {
                p.shadow(x, y, 42, 5).line([[x - 30, y], [x - 30, y - 46]], 4).line([[x + 30, y], [x + 30, y - 46]], 4); p.round(x - 35, y - 21, 70, 21, 3, LOG); for (const q of [-12, 12]) p.line([[x + q, y], [x + q, y - 18]], 1.6);
                k.solid(`M${x - 44} ${y - 40} L${x - 28} ${y - 64} H${x + 28} L${x + 44} ${y - 40} Z`, NIGHT, 8); p.path(`M${x - 44} ${y - 40} L${x - 28} ${y - 64} H${x + 28} L${x + 34} ${y - 55} q-8 9 -16 0 q-9 11 -18 0 q-9 9 -18 0 q-9 13 -17 4 Z`, SNOW, 2);
                for (const q of [-22, 0, 22]) k.lantern(x + q, y - 34, 3.6); k.goods(x, y - 23, [PINK, '#a5c96a', GOLD, PINK, '#b79ad6']);
            },
            silo(x, y) { // casks and a sledge load of sulfur
                p.shadow(x, y, 44, 6); for (const [a, b] of [[-22, 0], [8, 0], [-7, 27]]) { p.oval(x + a, y - 14 - b, 15, 14, LOG).oval(x + a, y - 14 - b, 10, 9.5, '#c99f70', 1.8); p.path(`M${x + a - 13} ${y - 21 - b} Q${x + a} ${y - 36 - b} ${x + a + 13} ${y - 21 - b} Q${x + a} ${y - 27 - b} ${x + a - 13} ${y - 21 - b} Z`, SNOW, 1.8); }
                k.box(x + 34, y, 26, 26, '#a9a3c4'); k.hat(x + 34, y - 24, 38, 28, PINK, NIGHT, true);
            },
            special(x, y) { // the moon pool between standing stones
                k.halo(x, y - 14, 74, '170,215,255', .75); for (const [a, h] of [[-38, 38], [-16, 48], [14, 50], [38, 36]]) { k.solid(`M${x + a - 8} ${y - 14} L${x + a - 6} ${y - h} Q${x + a} ${y - h - 7} ${x + a + 6} ${y - h + 1} L${x + a + 8} ${y - 14} Z`, '#8e97b8', 4); p.path(`M${x + a - 7} ${y - h + 3} Q${x + a} ${y - h - 9} ${x + a + 7} ${y - h + 4} Q${x + a} ${y - h + 1} ${x + a - 7} ${y - h + 3} Z`, SNOW, 1.6); }
                p.oval(x, y - 8, 46, 14, '#c9d6e4').oval(x, y - 8, 37, 9.5, '#4f7fc0', 2).path(`M${x + 5} ${y - 15} a8 6 0 1 0 5 10 a7 5 0 0 1 -5 -10`, '#fff3c9', 0);
            },
            homes: {
                ghost: { at: [80, 408, 1], w: 52, h: 122, draw(x, y) { // a well with something in it
                    k.halo(x, y - 62, 64, '190,235,255', .55); p.line([[x - 34, y - 24], [x - 34, y - 78]], 6).line([[x + 34, y - 24], [x + 34, y - 78]], 6); g.save(); g.globalAlpha = .93; drawPiece(g, 'Ghost', 'white', x, y - 24, 48, 50); g.restore();
                    k.solid(`M${x - 44} ${y - 34} Q${x - 46} ${y} ${x - 34} ${y} H${x + 34} Q${x + 46} ${y} ${x + 44} ${y - 34} Q${x} ${y - 20} ${x - 44} ${y - 34} Z`, '#8e97b8', 11); k.bricks([[x - 26, y - 18], [x + 2, y - 12], [x + 28, y - 20], [x - 10, y - 5], [x + 18, y - 4]], '#767fa3');
                    p.path(`M${x - 45} ${y - 34} Q${x - 30} ${y - 40} ${x - 14} ${y - 26} Q${x - 32} ${y - 22} ${x - 45} ${y - 34} Z`, SNOW, 1.8); snowRoof(x, y - 74, 100, 38); k.lantern(x + 34, y - 58, 4.6); drift(x + 30, y + 3, 24);
                } },
                pig: { at: [250, 438, 1], w: 60, h: 112, draw(x, y) { // the pig keeps its crown on
                    for (const s of [-1, 1]) k.solid(`M${x + s * 24} ${y - 76} Q${x + s * 54} ${y - 78} ${x + s * 62} ${y - 104} Q${x + s * 68} ${y - 66} ${x + s * 44} ${y - 50} Z`, '#f4f1ee', 6); k.crown(x, y - 82, 42, 28, PINK);
                    k.solid(`M${x - 54} ${y} Q${x - 62} ${y - 84} ${x} ${y - 88} Q${x + 62} ${y - 84} ${x + 54} ${y} Z`, '#f4f1ee', 13); k.eyes(x, y - 58, 12); for (const s of [-1, 1]) p.oval(x + s * 36, y - 34, 10, 9, PINK, 0);
                    p.oval(x, y - 32, 23, 15, PINK, 2.6).oval(x - 8, y - 33, 4, 6, DARK, 0).oval(x + 8, y - 33, 4, 6, DARK, 0); k.door(x, y, 20, 18, '#d8475c'); drift(x - 40, y + 3, 22); drift(x + 42, y + 3, 20);
                } },
                clown: { at: [716, 440, 1], w: 58, h: 124, draw(x, y) { // a tent wearing the joker's cap
                    for (const [s, a, b] of [[-1, -30, -122], [1, 42, -108]]) { k.solid(`M${x + (s < 0 ? -22 : 2)} ${y - 76} Q${x + a * .9} ${y - 104} ${x + a} ${y + b} Q${x + a * .1} ${y - 112} ${x + (s < 0 ? 8 : 24)} ${y - 76} Z`, '#f4f1ee', 6); p.oval(x + a, y + b, 6, 6, PINK, 2.2); }
                    k.solid(`M${x - 56} ${y - 40} Q${x - 26} ${y - 52} ${x - 20} ${y - 80} H${x + 20} Q${x + 26} ${y - 52} ${x + 56} ${y - 40} Z`, '#f4f1ee', 8); p.path(`M${x - 34} ${y - 47} Q${x - 14} ${y - 60} ${x - 12} ${y - 80} H${x - 3} Q${x - 4} ${y - 56} ${x - 12} ${y - 42} Z M${x + 34} ${y - 47} Q${x + 14} ${y - 60} ${x + 12} ${y - 80} H${x + 3} Q${x + 4} ${y - 56} ${x + 12} ${y - 42} Z`, PINK, 1.8);
                    k.box(x, y, 96, 40, '#f4f1ee', 9); for (const q of [-48, -24, 12, 36]) p.rect(x + q, y - 40, 12, 40, PINK, 1.8); p.rect(x - 48, y - 40, 96, 40, null, 2.8); k.ruffle(x, y - 42, 116, 9); p.path(`M${x - 13} ${y} Q${x - 8} ${y - 18} ${x} ${y - 30} Q${x + 8} ${y - 18} ${x + 13} ${y} Z`, DARK, 2.2).path(`M${x - 6} ${y} Q${x - 3} ${y - 9} ${x} ${y - 16} Q${x + 3} ${y - 9} ${x + 6} ${y} Z`, '#c9793a', 0);
                } },
                ricar: { at: [920, 348, 1], w: 48, h: 112, draw(x, y) { // a tomb under the crusader's helmet
                    p.path(`M${x} ${y - 98} Q${x + 4} ${y - 118} ${x + 26} ${y - 114} Q${x + 48} ${y - 108} ${x + 42} ${y - 84} Q${x + 30} ${y - 100} ${x} ${y - 98} Z`, PINK, 2.4); p.oval(x - 33, y - 68, 6, 11, '#f4f1ee', 2.4).oval(x + 33, y - 68, 6, 11, '#f4f1ee', 2.4);
                    k.solid(`M${x - 30} ${y - 40} Q${x - 38} ${y - 98} ${x} ${y - 100} Q${x + 38} ${y - 98} ${x + 30} ${y - 40} Z`, '#f4f1ee', 9); p.path(`M${x} ${y - 100} V${y - 44} M${x - 32} ${y - 72} H${x + 32}`, null, 3); k.eyes(x, y - 68, 8);
                    k.box(x, y, 84, 40, '#8e97b8', 10); p.round(x - 48, y - 46, 96, 9, 3, SNOW, 2.4); k.door(x, y, 20, 28, '#767fa3', '#1c2440'); for (const s of [-1, 1]) p.line([[x + s * 29, y - 28], [x + s * 29, y - 8]], 4).line([[x + s * 29 - 6, y - 22], [x + s * 29 + 6, y - 22]], 4); drift(x - 36, y + 3, 20);
                } },
                horse: { at: [866, 450, .86], w: 58, h: 114, draw(x, y) { // white trees bent into a gate under a horn
                    k.halo(x, y - 60, 78, '255,205,225', .7); k.solid(`M${x - 9} ${y - 92} L${x + 3} ${y - 136} L${x + 11} ${y - 92} Z`, '#f7e9b0', 4); p.path(`M${x - 6} ${y - 100} l15 -4 M${x - 3} ${y - 111} l11 -4 M${x} ${y - 121} l7 -3`, null, 1.8);
                    for (const s of [-1, 1]) { k.solid(`M${x + s * 56} ${y} Q${x + s * 40} ${y - 40} ${x + s * 46} ${y - 62} Q${x + s * 36} ${y - 92} ${x} ${y - 90} V${y - 78} Q${x + s * 26} ${y - 78} ${x + s * 32} ${y - 56} Q${x + s * 28} ${y - 30} ${x + s * 36} ${y} Z`, '#f4f1ee', 5); for (const [a, b] of [[46, 22], [38, 42], [42, 60]]) p.line([[x + s * a, y - b], [x + s * (a - 6), y - b - 1]], 2.4); }
                    for (const [a, b, r] of [[-52, 72, 17], [-30, 92, 15], [30, 92, 15], [52, 72, 17], [0, 90, 11]]) p.oval(x + a, y - b, r, r * .82, a % 4 ? '#ff9aaa' : PINK, 2.2); drawPiece(g, 'Horse', 'white', x, y, 44, 56);
                    for (const [a, b] of [[-22, 3], [24, 2], [-44, 5]]) p.oval(x + a, y + b - 3, 3.4, 3.4, PINK, 1.4);
                } },
            },
            map() { k.at(100, 157, .67, (x, y) => T.hall(x, y, 4)); k.at(35, 157, .48, T.homes.pig.draw); k.at(168, 157, .5, T.homes.clown.draw); },
        };
        return T;
    }

    // ==== Promoters: a mercenary keep on a stormy heath, where a dragon sleeps ====
    function promoters(p, g, k) {
        const STONE = '#b4bacb', STONE2 = '#8f96ab', ROOF = '#46649a', ROOF2 = '#34496f', WOOD = '#8a5f3a', HEATH = '#8d6fa8', DRAGON = '#6fa06a';
        const crenel = (x, y, w, h, col) => { const n = Math.max(3, Math.round(w / 14) | 1), s = w / n; let d = `M${x - w / 2} ${y} V${y - h}`; for (let i = 0; i < n; i++) d += i % 2 ? ` v7 h${s} v-7` : ` h${s}`; k.solid(d + ` V${y} Z`, col, w * .12); };
        const stones = (x, y, w, h) => { for (let r = 0; r * 15 + 10 < h; r++) for (const q of r % 2 ? [-.3, .26] : [-.12, .38]) p.round(x + q * w - 5, y - 13 - r * 15, 11, 5, 2, STONE2, 0); };
        const spike = (x, y, w, h, col) => { k.gable(x, y, w, h, col || ROOF); for (const q of [.34, .62]) p.path(`M${x - w * .5 * (1 - q)} ${y - h * q} Q${x} ${y - h * q + 6} ${x + w * .5 * (1 - q)} ${y - h * q}`, null, 1.6); };
        // the plague doctor's hat and beak as a roof
        const doctor = (x, y, w) => {
            k.solid(`M${x - w * .3} ${y - 2} Q${x - w * .3} ${y - w * .46} ${x} ${y - w * .48} Q${x + w * .3} ${y - w * .46} ${x + w * .3} ${y - 2} Z`, PINK, w * .1); p.path(`M${x - w * .3} ${y - w * .1} H${x + w * .3}`, null, 4);
            k.solid(`M${x - w * .62} ${y + 3} Q${x} ${y - w * .22} ${x + w * .62} ${y + 3} Q${x} ${y + w * .16} ${x - w * .62} ${y + 3} Z`, PINK, w * .1);
        };
        const beak = (x, y, s) => { k.eyes(x, y - s * .3, s * .7); k.solid(`M${x - s * .5} ${y + s * .3} Q${x} ${y} ${x + s * .5} ${y + s * .3} Q${x + s * .2} ${y + s * 1.2} ${x - s * .35} ${y + s * 2.1} Q${x - s * .3} ${y + s} ${x - s * .5} ${y + s * .3} Z`, BONE, s * .2, 2.2); };
        const swords = (x, y, s) => { for (const q of [-1, 1]) { p.line([[x - q * s, y + s], [x + q * s, y - s]], 6).line([[x - q * s * .6, y + s * .6], [x + q * s * .94, y - s * .94]], 2.6, '#eef1f6'); p.line([[x - q * s * .84, y + s * .36], [x - q * s * .36, y + s * .84]], 4); } };
        const bush = (x, y, s) => { for (const [a, b, r] of [[-13, 0, 11], [12, 0, 12], [0, -7, 13]]) p.oval(x + a * s, y + b * s - 8 * s, r * s, r * .8 * s, b ? '#b08cc6' : HEATH, 2); for (const [a, b] of [[-14, 9], [-3, 18], [6, 12], [15, 8]]) k.disc(x + a * s, y - b * s, 2 * s, PINK); };
        const zzz = (x, y, s) => { for (const [a, b, q] of [[0, 0, 1], [10, -11, .8], [18, -21, .6]]) p.path(`M${x + a * s} ${y + b * s} h${9 * q * s} l${-9 * q * s} ${9 * q * s} h${9 * q * s}`, null, 2.4); };
        const T = {
            land() {
                k.sky('#454a78', '#8d7bab', '#f0bfc6');
                for (const [x, y, s] of [[60, 44, 1.7], [260, 30, 1.4], [470, 48, 1.8], [690, 28, 1.5], [860, 52, 1.8]]) k.cloud(x, y, s, 'rgba(56,52,94,.55)');
                p.path('M742 62 L716 108 L734 106 L712 152 L758 96 L739 98 L760 62 Z', '#fff1b8', 0); k.halo(738, 104, 80, '255,241,184', .4);
                for (let i = 0; i < 30; i++) { const x = (i * 139) % 1000, y = 60 + (i * 53) % 130; g.strokeStyle = 'rgba(230,232,255,.3)'; p.path(`M${x} ${y} l-5 16`, null, 1.4); } g.strokeStyle = INK;
                // the far ridge is an old dragon lying down
                p.path('M0 240 Q40 214 92 216 L112 194 L126 208 L150 180 L166 198 L196 166 L214 186 L246 158 L262 182 L296 160 L308 188 Q372 196 420 222 Q600 236 690 214 Q760 184 792 156 Q786 132 800 120 L806 138 Q842 128 868 150 Q906 160 928 176 Q920 192 880 188 Q868 210 1000 214 V460 H0 Z', '#77709f', 0).path('M846 158 q9 6 18 0', null, 2.4);
                p.path('M0 250 Q200 206 420 238 T1000 228 V460 H0 Z', '#8b7c9c', 2.5).path('M0 330 Q260 290 520 322 T1000 306 V460 H0 Z', '#a596b0', 2.5);
                for (const [x, y, r] of [[200, 302, 34], [700, 292, 30], [940, 330, 36], [360, 440, 30], [40, 330, 30], [610, 434, 20]]) p.oval(x, y, r * 1.8, r * .32, 'rgba(176,140,198,.6)', 0);
                k.path('#c6b2a0', '#a8937f'); for (const [x, y, s] of [[28, 300, .9], [214, 302, .8], [964, 300, .9], [380, 372, .7]]) bush(x, y, s);
                for (const [x, y, h] of [[398, 402, 30], [414, 404, 22]]) k.solid(`M${x - 9} ${y} L${x - 6} ${y - h} Q${x} ${y - h - 7} ${x + 6} ${y - h + 2} L${x + 9} ${y} Z`, STONE2, 4);
            },
            front() { for (const [x, s] of [[12, 1.1], [376, .8], [622, .8], [990, 1.1]]) bush(x, 464, s); k.tufts([[440, .5]], '#7d6b8e', '#9a86aa'); },
            wall(wl, hh, y) {
                crenel(500, y, 768, hh + 6, STONE2); for (let x = 146; x < 870; x += 46) for (let r = 0; r < wl; r++) p.round(x + r % 2 * 20, y - 14 - r * 15, 15, 6, 2, '#7b829a', 0);
                for (let x = 190; x < 860; x += 124) if (wl > 1 && Math.abs(x - 500) > 30) k.banner(x, y - hh + 6, 20, 30, PINK);
                for (const x of towersAt(wl)) { k.box(x, y + 5, 42, hh + 24, STONE); stones(x, y + 5, 40, hh * .6); k.arch(x, y - hh * .5, 11, 19); spike(x, y - hh - 17, 58, 36 + wl * 5); }
            },
            hall(x, y, hl, flag) {
                const w = 96 + hl * 10, h = 48 + hl * 9; p.shadow(x, y, w / 2 + 34, 9);
                // the Northern King's tower, then the Plague Doctor's
                if (hl > 1) { const q = x + w / 2 + 15, t = h + 54; k.box(q, y, 40, t, STONE); stones(q, y, 38, t * .5); k.crown(q, y - t + 3, 56, 30, PINK); p.path(`M${q - 27} ${y - t + 3} q5 10 11 2 q5 10 11 2 q5 10 11 0 q6 10 11 -2 q5 8 10 -4 V${y - t - 5} H${q - 27} Z`, '#3a3138', 2); k.eyes(q, y - t + 24, 9); }
                if (hl > 2) { const q = x - w / 2 - 13, t = h + 60; k.box(q, y, 38, t, '#5a5368'); beak(q, y - t + 20, 13); doctor(q, y - t + 2, 56); }
                k.box(x, y, w, h, STONE); stones(x - 8, y, w * .8, h * .72); k.solid(`M${x - w / 2 - 8} ${y - h + 2} L${x - w / 2 + 12} ${y - h - 34} H${x + w / 2 - 12} L${x + w / 2 + 8} ${y - h + 2} Z`, ROOF, 12);
                for (const q of [12, 23]) p.path(`M${x - w / 2 + 1 + q * .4} ${y - h + 2 - q} H${x + w / 2 - 1 - q * .4}`, null, 1.6);
                p.rect(x - 17, y - h - 60, 34, 34, STONE); k.arch(x, y - h - 34, 11, 18); spike(x, y - h - 58, 48, 34); flagAt(p, x, y - h - 88, flag);
                if (hl > 3) { drawPiece(g, 'SleepingDragon', 'white', x + 41, y - h + 1, 50, 46); }
                k.door(x, y, 30, 38, STONE2); for (const q of [-9, 0, 9]) p.line([[x + q, y - 24], [x + q, y - 13]], 1.8); for (const q of [-1, 1]) { k.arch(x + q * 31, y - 14, 11, 20); if (hl > 1) k.banner(x + q * 31, y - h + 6, 12, 12, PINK); }
                return [w + (hl > 1 ? 84 : 16), h + 116];
            },
            mage(x, y, lv) { // potion flasks stacked on a stone foot
                const cols = ['#7fd0a0', '#c79ae0', '#7fb8ff'], top = 40 + lv * 40; p.shadow(x, y, 34, 6); k.halo(x, y - top, 80, '190,255,215', .5); crenel(x, y, 52, 34, STONE2); k.door(x, y, 15, 23, '#6d738a');
                for (let i = 0; i < lv; i++) {
                    const b = y - 36 - i * 40, r = 27 - i * 3; p.round(x - 9, b - 46, 18, 16, 3, '#eef6f4', 2.4); p.oval(x, b - 19, r, 21, '#eef6f4');
                    p.path(`M${x - r + 2} ${b - 21} q${r * .5} -6 ${r - 2} 0 t${r - 2} 0 Q${x + r - 3} ${b} ${x} ${b} Q${x - r + 3} ${b} ${x - r + 2} ${b - 21} Z`, cols[i], 2); for (const [a, c] of [[-8, 12], [5, 8], [9, 15]]) k.disc(x + a, b - c, 2.4, 'rgba(255,255,255,.75)'); p.path(`M${x - r * .6} ${b - 29} q3 -6 9 -7`, null, 1.8);
                }
                p.round(x - 8, y - top - 14, 16, 14, 3, WOOD); for (const [a, b] of [[-8, 24], [6, 32], [-2, 43]]) p.oval(x + a, y - top - b, 4.5 - b * .04, 4.5 - b * .04, cols[lv - 1], 1.6); return top + 46;
            },
            tavern(x, y) { // a longhouse with dragon heads on its gables
                p.shadow(x, y, 50, 6); k.box(x, y, 82, 34, WOOD); for (const q of [-26, -4, 18]) p.line([[x + q, y], [x + q, y - 32]], 1.6);
                k.solid(`M${x - 52} ${y - 28} Q${x - 40} ${y - 58} ${x - 36} ${y - 72} Q${x} ${y - 62} ${x + 36} ${y - 72} Q${x + 40} ${y - 58} ${x + 52} ${y - 28} Q${x} ${y - 34} ${x - 52} ${y - 28} Z`, ROOF, 11); p.path(`M${x - 45} ${y - 43} Q${x} ${y - 50} ${x + 45} ${y - 43} M${x - 40} ${y - 57} Q${x} ${y - 57} ${x + 40} ${y - 57}`, null, 1.6);
                for (const s of [-1, 1]) p.path(`M${x + s * 30} ${y - 70} Q${x + s * 42} ${y - 78} ${x + s * 38} ${y - 92} L${x + s * 54} ${y - 88} L${x + s * 47} ${y - 82} Q${x + s * 48} ${y - 72} ${x + s * 38} ${y - 66} Z`, DRAGON, 2.2);
                k.door(x - 18, y, 16, 25, '#6d4a2f'); p.win(x + 14, y - 16, 5.5); k.mug(x + 42, y - 32);
            },
            market(x, y) {
                p.shadow(x, y, 42, 5).line([[x - 30, y], [x - 30, y - 46]], 4).line([[x + 30, y], [x + 30, y - 46]], 4); p.round(x - 36, y - 21, 72, 21, 3, WOOD); k.solid(`M${x - 46} ${y - 39} Q${x - 14} ${y - 50} ${x} ${y - 74} Q${x + 14} ${y - 50} ${x + 46} ${y - 39} q-7.6 9 -15.3 0 q-7.6 9 -15.3 0 q-7.7 9 -15.4 0 q-7.6 9 -15.3 0 q-7.7 9 -15.4 0 q-7.6 9 -15.3 0 Z`, PINK, 8);
                p.path(`M${x - 15} ${y - 39} Q${x - 4} ${y - 54} ${x} ${y - 74} Q${x + 4} ${y - 54} ${x + 15} ${y - 39}`, '#fff', 2); p.oval(x, y - 76, 4, 4, GOLD, 2); k.goods(x, y - 24, [GOLD, '#7fd0a0', '#c79ae0', GOLD, '#7fb8ff']);
            },
            silo(x, y) { // a powder store
                p.shadow(x, y, 44, 6); k.box(x - 8, y, 52, 44, STONE); stones(x - 8, y, 50, 24); k.solid(`M${x - 40} ${y - 40} Q${x - 36} ${y - 74} ${x - 8} ${y - 76} Q${x + 20} ${y - 74} ${x + 24} ${y - 40} Z`, ROOF, 9); p.oval(x - 8, y - 21, 16, 16, '#eef1f6', 2);
                for (const [a, b] of [[30, 0], [30, 20]]) { p.round(x + a - 11, y - b - 20, 22, 20, 5, WOOD).line([[x + a - 11, y - b - 14], [x + a + 11, y - b - 14]], 2).line([[x + a - 11, y - b - 6], [x + a + 11, y - b - 6]], 2); }
            },
            special(x, y) { // the relic shop
                p.shadow(x, y, 46, 6).rect(x - 38, y - 48, 5, 48, WOOD, 2).rect(x + 33, y - 48, 5, 48, WOOD, 2); p.round(x - 42, y - 20, 84, 20, 3, '#7f6bb0'); k.banner(x, y - 18, 20, 15, GOLD);
                for (let i = 0; i < 5; i++) p.poly([[x - 47 + i * 18.8, y - 42], [x - 36 + i * 14.4, y - 62], [x - 21.6 + i * 14.4, y - 62], [x - 28.2 + i * 18.8, y - 42]], i % 2 ? BONE : '#7f6bb0', 2);
                p.oval(x - 25, y - 27, 7, 7, GOLD, 2).oval(x - 25, y - 27, 3, 3, INK, 0); k.crystal(x, y - 20, 13, 20); p.path(`M${x + 17} ${y - 34} h16 q0 11 -6 11 v3 h-4 v-3 q-6 0 -6 -11 Z`, GOLD, 2);
            },
            homes: {
                swordsman: { at: [64, 394, .82], w: 54, h: 122, draw(x, y) { // a hall under a pink helmet
                    k.box(x, y, 88, 44, STONE); stones(x - 22, y, 40, 30); k.solid(`M${x - 50} ${y - 38} Q${x - 54} ${y - 96} ${x} ${y - 98} Q${x + 54} ${y - 96} ${x + 50} ${y - 38} L${x + 28} ${y - 46} H${x - 28} Z`, PINK, 12); p.path(`M${x - 7} ${y - 97} L${x - 5} ${y - 34} H${x + 5} L${x + 7} ${y - 97} Z`, '#f4f1ee', 2.4); k.eyes(x, y - 60, 13);
                    k.door(x, y, 24, 28, STONE2); p.line([[x + 40, y + 2], [x + 40, y - 26]], 5, WOOD); swords(x - 36, y - 15, 14);
                } },
                pikeman: { at: [180, 438, .82], w: 54, h: 128, draw(x, y) { // pikes in a row, under the pikeman's feather hat
                    for (const q of [-52, -40, 40, 52]) { p.line([[x + q, y], [x + q, y - 100]], 5.4).line([[x + q, y - 1], [x + q, y - 98]], 2.2, '#c98f5a'); p.poly([[x + q - 6, y - 98], [x + q, y - 120], [x + q + 6, y - 98]], '#eef1f6', 2.2); }
                    k.box(x, y, 66, 52, BONE); p.path(`M${x + 16} ${y - 80} Q${x + 24} ${y - 118} ${x + 58} ${y - 112} Q${x + 50} ${y - 86} ${x + 20} ${y - 72} Z`, PINK, 2.4); k.solid(`M${x - 28} ${y - 56} Q${x - 28} ${y - 88} ${x} ${y - 88} Q${x + 28} ${y - 88} ${x + 28} ${y - 56} Z`, ROOF, 7); k.solid(`M${x - 48} ${y - 48} Q${x} ${y - 72} ${x + 48} ${y - 48} Q${x} ${y - 40} ${x - 48} ${y - 48} Z`, ROOF, 9);
                    k.door(x, y, 20, 26, WOOD); p.path(`M${x} ${y - 32} Q${x - 10} ${y - 40} ${x - 24} ${y - 31} Q${x - 12} ${y - 27} ${x} ${y - 30} Q${x + 12} ${y - 27} ${x + 24} ${y - 31} Q${x + 10} ${y - 40} ${x} ${y - 32} Z`, INK, 0);
                } },
                shield: { at: [304, 446, .82], w: 52, h: 108, draw(x, y) { // the front is one great shield
                    k.box(x, y, 92, 50, STONE); for (const s of [-1, 1]) spike(x + s * 38, y - 48, 32, 34); k.solid(`M${x - 36} ${y - 92} Q${x} ${y - 106} ${x + 36} ${y - 92} V${y - 48} Q${x + 34} ${y - 14} ${x} ${y} Q${x - 34} ${y - 14} ${x - 36} ${y - 48} Z`, PINK, 10);
                    p.path(`M${x - 27} ${y - 84} Q${x} ${y - 95} ${x + 27} ${y - 84} V${y - 48} Q${x + 24} ${y - 22} ${x} ${y - 10} Q${x - 24} ${y - 22} ${x - 27} ${y - 48} Z`, '#f4f1ee', 2.2); p.path(`M${x} ${y - 90} V${y - 40} M${x - 27} ${y - 62} H${x + 27}`, null, 3.6); p.oval(x, y - 62, 10, 10, GOLD, 2.4); k.door(x, y, 20, 28, STONE2); for (const s of [-1, 1]) k.arch(x + s * 40, y - 14, 8, 15);
                } },
                fencer: { at: [692, 442, .84], w: 52, h: 116, draw(x, y) { // a dome like the fencer's mask
                    k.box(x, y, 96, 26, STONE2); const d = `M${x - 42} ${y - 22} Q${x - 48} ${y - 96} ${x} ${y - 98} Q${x + 48} ${y - 96} ${x + 42} ${y - 22} Z`; k.solid(d, '#f4f1ee', 11);
                    g.save(); g.clip(new Path2D(`M${x - 28} ${y - 30} Q${x - 34} ${y - 84} ${x} ${y - 86} Q${x + 34} ${y - 84} ${x + 28} ${y - 30} Z`)); g.fillStyle = '#5b6076'; g.fillRect(x - 40, y - 90, 80, 64); for (let q = -90; q < 90; q += 9) p.line([[x + q, y - 90], [x + q + 60, y - 30]], 1.5, '#cfd5e4').line([[x + q, y - 90], [x + q - 60, y - 30]], 1.5, '#cfd5e4'); g.restore();
                    p.path(`M${x - 28} ${y - 30} Q${x - 34} ${y - 84} ${x} ${y - 86} Q${x + 34} ${y - 84} ${x + 28} ${y - 30} Z`, null, 2.6); k.eyes(x, y - 60, 11); k.ruffle(x, y - 26, 92, 9); k.door(x, y, 20, 24, STONE); p.line([[x, y - 98], [x, y - 118]], 2.6).oval(x, y - 103, 6, 3, GOLD, 1.8);
                } },
                gargoyle: { at: [812, 442, .82], w: 54, h: 140, draw(x, y) { // a spire with bat wings
                    for (const s of [-1, 1]) p.path(`M${x + s * 18} ${y - 62} Q${x + s * 34} ${y - 104} ${x + s * 62} ${y - 106} Q${x + s * 56} ${y - 84} ${x + s * 62} ${y - 58} Q${x + s * 52} ${y - 66} ${x + s * 44} ${y - 50} Q${x + s * 34} ${y - 58} ${x + s * 18} ${y - 42} Z`, '#6b6480').path(`M${x + s * 18} ${y - 60} Q${x + s * 40} ${y - 84} ${x + s * 60} ${y - 104} M${x + s * 22} ${y - 58} Q${x + s * 38} ${y - 66} ${x + s * 44} ${y - 52}`, null, 1.8);
                    k.solid(`M${x - 36} ${y} L${x - 24} ${y - 88} H${x + 24} L${x + 36} ${y} Z`, STONE2, 9); stones(x - 2, y - 2, 40, 44); for (const s of [-1, 1]) p.path(`M${x + s * 8} ${y - 86} L${x + s * 26} ${y - 112} L${x + s * 26} ${y - 84} Z`, STONE2, 2.4); crenel(x, y - 84, 60, 12, STONE); k.eyes(x, y - 66, 11, '#ff5a5a'); p.path(`M${x - 11} ${y - 47} l5 6 l5 -5 l5 5 l5 -6`, null, 2.4); k.door(x, y, 20, 28, '#6d738a'); drawPiece(g, 'Gargoyle', 'white', x, y - 93, 34, 34);
                } },
                sleeper: { at: [910, 362, .92], w: 60, h: 118, draw(x, y) { // a cave with treasure, and its owner asleep
                    k.solid(`M${x - 64} ${y} Q${x - 66} ${y - 44} ${x - 44} ${y - 62} L${x - 38} ${y - 92} L${x - 18} ${y - 78} L${x + 4} ${y - 108} L${x + 22} ${y - 80} L${x + 42} ${y - 86} Q${x + 46} ${y - 58} ${x + 62} ${y - 42} Q${x + 68} ${y - 20} ${x + 64} ${y} Z`, '#807a96', 14); p.path(`M${x - 34} ${y - 72} l9 12 M${x + 8} ${y - 92} l8 16 M${x + 44} ${y - 56} l-6 12`, null, 1.8);
                    p.path(`M${x - 42} ${y} Q${x - 46} ${y - 56} ${x} ${y - 60} Q${x + 46} ${y - 56} ${x + 42} ${y} Z`, '#2c2438'); for (const q of [-24, -8, 8, 24]) p.poly([[x + q - 5, y - 56 + Math.abs(q) * .22], [x + q, y - 43 + Math.abs(q) * .22], [x + q + 5, y - 56 + Math.abs(q) * .22]], BONE, 1.8);
                    p.path(`M${x - 40} ${y} Q${x - 22} ${y - 13} ${x} ${y - 10} Q${x + 24} ${y - 14} ${x + 40} ${y} Z`, GOLD, 2); drawPiece(g, 'SleepingDragon', 'white', x, y - 4, 58, 38); zzz(x + 30, y - 98, 1);
                } },
            },
            map() { for (const q of [25, 175]) { k.box(q, 156, 32, 44, STONE); stones(q, 156, 30, 28); k.arch(q, 134, 9, 15); spike(q, 114, 44, 34); } k.at(100, 157, .76, (x, y) => T.hall(x, y, 4)); },
        };
        return T;
    }

    // ==== Cyborgs: a works of riveted plate, run by one great crystal ====
    function cyborgs(p, g, k) {
        const PLATE = '#a3a9b6', PLATE2 = '#777d8c', DARKP = '#4a4e5b', RUST = '#d9764a', RUST2 = '#a9543a', WHITE = '#f0eef0', COIL = '#c9ccd3', ZAP = '#9fe8ff';
        const plate = (x, y, w, h, col) => { k.box(x, y, w, h, col || PLATE); const b = []; for (const s of [-1, 1]) for (let q = 7; q < h; q += 16) b.push([x + s * (w / 2 - 5), y - q]); k.bolts(b); };
        const stack = (x, y, w, h, s) => { if (s) k.smoke(x, y - h - 8, s, 'rgba(240,226,216,.7)'); k.solid(`M${x - w * .5} ${y} L${x - w * .36} ${y - h} H${x + w * .36} L${x + w * .5} ${y} Z`, RUST, w * .16); p.rect(x - w * .46, y - h - 5, w * .92, 8, DARKP, 2.2).rect(x - w * .42, y - h * .62, w * .84, 6, WHITE, 1.8); };
        const spark = (x, y, a, b) => { const d = `M${x} ${y} L${x + a * .4} ${y + b * .15} L${x + a * .32} ${y + b * .55} L${x + a * .78} ${y + b * .5} L${x + a} ${y + b}`; p.path(d, null, 5); g.strokeStyle = ZAP; p.path(d, null, 2.4); g.strokeStyle = INK; };
        const tesla = (x, y, w, h) => { for (let q = 0; q < h; q += 8) p.round(x - w / 2 + q * .1, y - q - 7, w - q * .2, 7, 3, q % 16 ? RUST : COIL, 1.8); k.halo(x, y - h - 9, w * 1.7, '159,232,255', .7); p.oval(x, y - h - 8, w * .62, w * .48, COIL); p.path(`M${x - w * .36} ${y - h - 11} q${w * .1} ${-w * .2} ${w * .3} ${-w * .2}`, null, 1.8); };
        const glass = (x, y, w, h) => { p.path(`M${x - w * .32} ${y - h * .5} Q${x - w * .3} ${y - h * .84} ${x - w * .06} ${y - h * .88}`, null, 0); g.strokeStyle = 'rgba(255,255,255,.85)'; p.path(`M${x - w * .34} ${y - h * .46} Q${x - w * .32} ${y - h * .78} ${x - w * .1} ${y - h * .86}`, null, 3.4); g.strokeStyle = INK; };
        const panel = (x, y, w, h, on) => { p.rect(x - w / 2, y - h, w, h, on || GLOW, 2).line([[x, y], [x, y - h]], 1.6); };
        const T = {
            land() {
                k.sky('#5b3b4c', '#b8604e', '#ffc07a').disc(200, 120, 58, 'rgba(255,226,160,.28)').disc(200, 120, 38, '#ffe2a0'); for (const [x, y, s] of [[80, 60, 1.6], [350, 40, 1.5], [600, 72, 1.8], [850, 44, 1.6]]) k.cloud(x, y, s, 'rgba(70,40,54,.4)');
                // other works on the horizon
                for (const [x, w, h] of [[20, 90, 70], [130, 70, 46], [300, 110, 64], [620, 120, 56], [770, 70, 84], [880, 130, 62]]) { p.rect(x, 250 - h, w, h, '#8c4a4c', 0); p.path(`M${x} ${250 - h} l0 -16 l${w / 3} 16 l0 -16 l${w / 3} 16 l0 -16 l${w / 3} 16 Z`, '#8c4a4c', 0); for (let q = 12; q < w - 8; q += 18) p.rect(x + q, 262 - h, 7, 7, '#ffc07a', 0); }
                for (const [x, h] of [[110, 140], [270, 170], [440, 120], [740, 178], [860, 130], [984, 150]]) { p.path(`M${x - 11} 250 L${x - 7} ${250 - h} H${x + 7} L${x + 11} 250 Z`, '#7a4048', 0); k.smoke(x + 4, 244 - h, 1.5, 'rgba(122,64,72,.55)'); }
                p.path('M0 250 Q200 206 420 238 T1000 228 V460 H0 Z', '#74625f', 2.5).path('M0 330 Q260 290 520 322 T1000 306 V460 H0 Z', '#8e7f78', 2.5);
                for (const [x, y, r] of [[196, 302, 32], [700, 292, 28], [940, 332, 34], [360, 440, 30], [30, 442, 28]]) p.oval(x, y, r * 1.8, r * .3, 'rgba(110,93,88,.6)', 0);
                k.path('#a9a4a6', '#8b868a'); for (const [x, y] of [[492, 340], [546, 340], [474, 390], [568, 390], [456, 440], [606, 440]]) k.disc(x, y, 2.4, INK);
                p.oval(388, 394, 60, 16, DARKP, 2.5).oval(388, 394, 50, 11, PINK, 0).oval(372, 391, 12, 3.4, '#ff9aaa', 0).oval(408, 397, 8, 2.4, '#ff9aaa', 0); p.path('M322 372 H346 Q356 372 356 382 V390', null, 12); g.strokeStyle = COIL; p.path('M322 372 H346 Q356 372 356 382 V389', null, 7); g.strokeStyle = INK;
            },
            front() {
                for (const [a, b] of [[-10, 330], [632, 1010]]) { p.rect(a, 449, b - a, 8, DARKP, 0); p.path(`M${a} 446 H${b}`, null, 9); g.strokeStyle = COIL; p.path(`M${a} 446 H${b}`, null, 4.6); g.strokeStyle = INK; for (let x = a + 24; x < b; x += 62) p.round(x, 439, 9, 15, 2, RUST, 2); }
                for (const [x, y] of [[40, 300], [286, 292], [596, 402], [806, 300], [456, 366], [944, 402], [180, 330]]) { k.disc(x, y, 6, 'rgba(255,150,90,.28)'); k.disc(x, y, 2, '#ffd9a0'); }
            },
            wall(wl, hh, y) {
                for (let x = 116; x < 880; x += 48) { p.rect(x, y - hh, 48, hh, (x - 116) / 48 % 2 ? PLATE2 : '#868c9b', 2.4); k.bolts([[x + 7, y - hh + 20], [x + 41, y - hh + 20], [x + 7, y - 7], [x + 41, y - 7]]); } k.hazard(116, y - hh - 4, 768, 13);
                const tw = towersAt(wl); for (const x of tw) { plate(x, y + 5, 42, hh + 14); panel(x, y - hh * .35, 18, 13); k.hazard(x - 21, y - hh - 9, 42, 8); tesla(x, y - hh - 9, 26, 16 + wl * 6); }
                if (wl > 1) for (const x of tw) if (x < 860) spark(x + 16, y - hh - 32 - wl * 6, 34, 16);
            },
            hall(x, y, hl, flag) {
                const w = 104 + hl * 12, h = 46 + hl * 7, c = 74 + hl * 10; p.shadow(x, y, w / 2 + 28, 9);
                if (hl > 1) stack(x - w / 2 + 4, y, 26, h + 48 + hl * 4, .8); if (hl > 2) stack(x + w / 2 - 4, y, 26, h + 60, .9); if (hl > 3) for (const s of [-1, 1]) stack(x + s * (w / 2 + 16), y, 22, h + 22, .6);
                k.halo(x, y - h - c * .5, 70 + hl * 10, '255,120,140', .75); flagAt(p, x, y - h + 14 - c, flag); k.crystal(x, y - h + 12, 44 + hl * 4, c, hl > 2); for (const s of [-1, 1]) p.path(`M${x + s * 38} ${y - h + 2} Q${x + s * 40} ${y - h - 26} ${x + s * (20 + hl)} ${y - h - 28} l${-s * 3} 9 Q${x + s * 28} ${y - h - 18} ${x + s * 24} ${y - h + 2} Z`, DARKP, 2.4);
                plate(x, y, w, h); k.hazard(x - w / 2, y - h, w, 9);
                for (const s of hl > 1 ? [-1, 1] : [1]) k.gear(x + s * (w / 2 - 20), y - h * .5, 15 + hl, s < 0 ? RUST : COIL, 8, hl > 3 ? PINK : null);
                // the furnace door
                k.halo(x, y - 16, 46, '255,160,80', .6); p.path(`M${x - 20} ${y} V${y - 22} a20 18 0 0 1 40 0 V${y} Z`, DARKP); p.path(`M${x - 13} ${y} V${y - 19} a13 13 0 0 1 26 0 V${y} Z`, '#ff8a3a', 2).path(`M${x - 8} ${y} Q${x - 9} ${y - 12} ${x - 2} ${y - 20} Q${x} ${y - 12} ${x + 4} ${y - 16} Q${x + 9} ${y - 8} ${x + 7} ${y} Z`, GLOW, 0);
                return [w + (hl > 3 ? 56 : 14), h + c + 16];
            },
            mage(x, y, lv) { // a coil with another ring for every level
                const h = 50 + lv * 34; p.shadow(x, y, 36, 6); plate(x, y, 58, 34, PLATE2); k.door(x, y, 16, 23, DARKP); for (let q = 0; q < h - 34; q += 8) p.round(x - 12, y - 41 - q, 24, 7, 3, q % 16 ? RUST : '#e39a5a', 1.8);
                for (let i = 0; i < lv; i++) { p.oval(x, y - 54 - i * 34, 36 - i * 5, 9, COIL); p.oval(x, y - 56 - i * 34, 24 - i * 4, 4, ['#9fe8ff', '#c79ae0', PINK][i], 1.8); }
                k.halo(x, y - h - 14, 76, '159,232,255', .8); p.oval(x, y - h - 14, 20, 18, '#d9f6ff'); p.path(`M${x - 11} ${y - h - 18} q3 -8 11 -8`, null, 2); spark(x + 18, y - h - 16, 22, 24); spark(x - 18, y - h - 14, -22, 28); return h + 36;
            },
            tavern(x, y) { // an oil drum on its side
                p.shadow(x, y, 50, 6); stack(x - 24, y - 50, 14, 28, .5); for (const s of [-1, 1]) p.poly([[x + s * 30 - 8, y], [x + s * 30 + 8, y], [x + s * 26, y - 16]], DARKP); k.solid(`M${x - 40} ${y - 6} Q${x - 50} ${y - 34} ${x - 40} ${y - 62} H${x + 34} Q${x + 46} ${y - 34} ${x + 34} ${y - 6} Z`, PINK, 9);
                for (const q of [-22, 18]) p.path(`M${x + q} ${y - 6} Q${x + q - 8} ${y - 34} ${x + q} ${y - 62}`, null, 5); k.door(x - 2, y, 18, 30, DARKP); p.oval(x + 29, y - 36, 6, 7.5, GLOW, 2).oval(x - 34, y - 36, 5, 7.5, GLOW, 2); k.mug(x + 40, y - 48);
            },
            market(x, y) { // a crane over a moving belt
                p.shadow(x, y, 44, 5); p.line([[x - 34, y - 10], [x - 34, y - 70], [x + 26, y - 70]], 8).line([[x - 34, y - 12], [x - 34, y - 70], [x + 26, y - 70]], 4, GOLD).line([[x - 34, y - 52], [x - 16, y - 70]], 3).line([[x + 18, y - 70], [x + 18, y - 54]], 2); p.path(`M${x + 11} ${y - 47} q0 -8 7 -8 q7 0 7 8`, null, 3); k.box(x + 18, y - 34, 18, 14, '#c98f5a');
                p.round(x - 44, y - 18, 88, 16, 8, DARKP); for (const q of [-34, -12, 11, 33]) p.oval(x + q, y - 10, 5, 5, COIL, 2); k.box(x - 20, y - 18, 18, 15, '#c98f5a'); k.gear(x + 1, y - 26, 8, COIL, 7); k.crystal(x + 34, y - 18, 11, 18);
            },
            silo(x, y) { // tanks of mercury
                p.shadow(x, y, 46, 6); p.path(`M${x - 12} ${y - 50} H${x + 26} V${y - 30}`, null, 9); g.strokeStyle = COIL; p.path(`M${x - 12} ${y - 50} H${x + 26} V${y - 30}`, null, 4.5); g.strokeStyle = INK;
                for (const [a, w, h] of [[-18, 42, 64], [26, 34, 44]]) { k.solid(`M${x + a - w / 2} ${y} V${y - h + 10} Q${x + a} ${y - h - 12} ${x + a + w / 2} ${y - h + 10} V${y} Z`, PLATE, w * .16); k.hazard(x + a - w / 2, y - 9, w, 8); } p.oval(x - 18, y - 32, 15, 15, WHITE, 2); p.rect(x + 21, y - 33, 10, 19, DARKP, 2).rect(x + 21, y - 25, 10, 11, '#dfe6ee', 0);
            },
            special(x, y) { // the assembly line, with a boot under the press
                p.shadow(x, y, 48, 6); p.rect(x - 30, y - 62, 8, 46, PLATE2).rect(x + 22, y - 62, 8, 46, PLATE2).rect(x - 36, y - 70, 72, 14, RUST); k.hazard(x - 36, y - 60, 72, 7); p.rect(x - 5, y - 54, 10, 12, COIL, 2).round(x - 17, y - 44, 34, 9, 2, DARKP);
                p.round(x - 48, y - 17, 96, 17, 8, DARKP); for (const q of [-38, -19, 0, 19, 38]) p.oval(x + q, y - 8, 5, 5, COIL, 2); drawPiece(g, 'Bootvessel', 'white', x, y - 17, 24, 19); drawPiece(g, 'Cyborg', 'white', x - 40, y - 17, 18, 22); drawPiece(g, 'Cyborg', 'white', x + 40, y - 17, 18, 22);
            },
            homes: {
                cyborg: { at: [84, 408, 1], w: 60, h: 118, draw(x, y) { // a brain in a jar, and spares
                    for (const s of [-1, 1]) { k.solid(`M${x + s * 46 - 14} ${y} V${y - 40} a14 14 0 0 1 28 0 V${y} Z`, '#cfeef2', 4); p.oval(x + s * 46, y - 28, 9, 8, PINK, 2); k.hazard(x + s * 46 - 14, y - 11, 28, 11); }
                    k.halo(x, y - 74, 66, '255,150,170', .55); k.solid(`M${x - 36} ${y - 38} V${y - 72} Q${x - 36} ${y - 112} ${x} ${y - 112} Q${x + 36} ${y - 112} ${x + 36} ${y - 72} V${y - 38} Z`, '#cfeef2', 8);
                    p.path(`M${x - 24} ${y - 54} Q${x - 32} ${y - 72} ${x - 20} ${y - 80} Q${x - 14} ${y - 94} ${x} ${y - 88} Q${x + 14} ${y - 94} ${x + 20} ${y - 80} Q${x + 32} ${y - 72} ${x + 24} ${y - 54} Q${x + 12} ${y - 46} ${x} ${y - 52} Q${x - 12} ${y - 46} ${x - 24} ${y - 54} Z`, PINK, 2.8).path(`M${x} ${y - 88} V${y - 53} M${x - 20} ${y - 66} q7 -8 13 0 M${x - 13} ${y - 79} q6 0 7 6 M${x + 20} ${y - 66} q-7 -8 -13 0 M${x + 13} ${y - 79} q-6 0 -7 6`, null, 2.2); glass(x, y - 16, 72, 100);
                    plate(x, y, 78, 40); k.door(x, y, 22, 28, DARKP); for (const s of [-1, 1]) p.oval(x + s * 25, y - 22, 5, 5, s < 0 ? GLOW : '#7fd0a0', 2);
                } },
                bootvessel: { at: [252, 438, 1], w: 62, h: 116, draw(x, y) { // a works shaped like a boot
                    stack(x - 36, y - 82, 15, 22, .55); k.solid(`M${x - 50} ${y - 10} V${y - 92} H${x + 6} V${y - 56} Q${x + 10} ${y - 46} ${x + 34} ${y - 44} Q${x + 60} ${y - 40} ${x + 60} ${y - 10} Z`, WHITE, 11); p.round(x - 55, y - 100, 66, 15, 5, PINK); p.round(x - 54, y - 14, 118, 14, 4, DARKP); for (let q = -46; q < 58; q += 14) p.rect(x + q, y - 5, 7, 5, COIL, 1.4);
                    for (const q of [48, 60, 72]) p.line([[x - 6, y - q], [x + 10, y - q - 3]], 3); k.door(x - 28, y - 13, 20, 28, DARKP); panel(x - 26, y - 58, 24, 14); p.oval(x + 34, y - 28, 6, 6, GLOW, 2); k.bolts([[x - 44, y - 78], [x, y - 78], [x + 52, y - 22]]);
                } },
                executor: { at: [738, 442, 1], w: 62, h: 128, draw(x, y) { // a landing dock under a propeller
                    p.line([[x, y - 74], [x, y - 108]], 6); for (const s of [-1, 1]) p.path(`M${x} ${y - 108} Q${x + s * 26} ${y - 122} ${x + s * 58} ${y - 112} Q${x + s * 28} ${y - 100} ${x} ${y - 108} Z`, COIL, 2.6); p.oval(x, y - 109, 6, 6, PINK, 2.4);
                    for (const s of [-1, 1]) { p.line([[x + s * 24, y - 50], [x + s * 48, y - 50]], 7); k.solid(`M${x + s * 48 - 12} ${y} V${y - 62} a12 14 0 0 1 24 0 V${y} Z`, WHITE, 4); p.rect(x + s * 48 - 12, y - 34, 24, 8, PINK, 2); k.hazard(x + s * 48 - 12, y - 10, 24, 10); }
                    k.solid(`M${x - 32} ${y} V${y - 50} Q${x - 30} ${y - 84} ${x} ${y - 84} Q${x + 30} ${y - 84} ${x + 32} ${y - 50} V${y} Z`, WHITE, 9); p.path(`M${x - 23} ${y - 50} Q${x - 22} ${y - 73} ${x} ${y - 73} Q${x + 22} ${y - 73} ${x + 23} ${y - 50} Z`, PINK, 2.6); k.eyes(x, y - 59, 8); p.rect(x - 32, y - 42, 64, 6, DARKP, 2); k.door(x, y, 24, 32, DARKP); k.bolts([[x - 26, y - 28], [x + 26, y - 28], [x - 26, y - 8], [x + 26, y - 8]]);
                } },
                juggernaut: { at: [898, 372, 1], w: 60, h: 124, draw(x, y) { // a hangar that looks ready to walk off
                    for (const s of [-1, 1]) k.solid(`M${x + s * 34 - 24} ${y + 2} Q${x + s * 34 - 24} ${y - 20} ${x + s * 34} ${y - 20} Q${x + s * 34 + 24} ${y - 20} ${x + s * 34 + 24} ${y + 2} Z`, PINK, 6);
                    k.solid(`M${x - 54} ${y - 12} V${y - 62} Q${x - 52} ${y - 114} ${x} ${y - 114} Q${x + 52} ${y - 114} ${x + 54} ${y - 62} V${y - 12} H${x + 24} V${y - 30} H${x - 24} V${y - 12} Z`, WHITE, 13); p.round(x - 38, y - 88, 76, 24, 11, DARKP).round(x - 32, y - 83, 64, 14, 7, PINK, 2); k.halo(x, y - 76, 40, '255,120,140', .5);
                    p.rect(x - 24, y - 48, 48, 46, DARKP); k.hazard(x - 24, y - 56, 48, 9); p.rect(x - 16, y - 40, 32, 38, '#ff8a3a', 2); for (const q of [32, 23]) p.line([[x - 16, y - q], [x + 16, y - q]], 2.2); k.bolts([[x - 46, y - 58], [x + 46, y - 58], [x - 46, y - 24], [x + 46, y - 24], [x, y - 104]]); stack(x + 36, y - 100, 12, 16, .4);
                } },
            },
            map() { for (const q of [24, 176]) { plate(q, 156, 36, 40); panel(q, 140, 17, 12); k.hazard(q - 18, 112, 36, 7); tesla(q, 112, 22, 22); } k.at(100, 157, .76, (x, y) => T.hall(x, y, 4)); },
        };
        return T;
    }

    const MAKE = { classic, bugs, medieval, cyborgs, promoters };

    // Draws a town, W by H, and returns the areas of its buildings that can be clicked.
    function townView(g, W, H, t, C, opts) {
        const f = D.FACTIONS[t.faction], p = pen(g), T = MAKE[t.faction](p, g, toolkit(p, g)), spots = [], has = id => C.hasBuilding(t, id);
        const spot = (id, x, y, w, h) => spots.push({ id, x: x * W / 1000, y: y * H / 460, w: w * W / 1000, h: h * H / 460 });
        g.save(); g.scale(W / 1000, H / 460); g.lineJoin = g.lineCap = 'round'; g.strokeStyle = INK; g.lineWidth = 3;
        T.land();
        const wl = C.wallLevel(t), hh = [0, 32, 44, 56][wl];
        if (wl) { T.wall(wl, hh, 264); spot(['', 'fort', 'citadel', 'castle'][wl], 100, 210 - hh, 800, hh + 58); }
        const hl = has('hall4') ? 4 : has('hall3') ? 3 : has('hall2') ? 2 : 1, [w, h] = T.hall(512, 296, hl, opts.flag);
        spot('hall' + hl, 512 - w / 2, 298 - h, w, h);
        if (has('mage1')) { const lv = C.mageLevel(t), m = T.mage(672, 300, lv); spot('mage' + lv, 630, 302 - m, 84, m); }
        if (has('tavern')) { T.tavern(334, 306); spot('tavern', 288, 206, 114, 102); }
        if (has('market')) { T.market(432, 338); spot('market', 382, 266, 104, 74); }
        if (has('silo')) { T.silo(768, 306); g.drawImage(resource(f.rare).c, ...T.jar || [753, 274, 30, 30]); spot('silo', 726, 228, 84, 80); }
        if (has('special')) { T.special(618, 366); spot('special', 570, 298, 96, 70); }
        // homes of the creatures, each with one of them outside, the farthest first
        f.tiers.map((c, i) => ({ c, id: 'dwell' + (i + 1), ...T.homes[c] })).filter(q => has(q.id)).sort((a, b) => a.at[1] - b.at[1]).forEach(({ c, id, at: [x, y, s], w, h, draw }) => {
            p.shadow(x, y, w * s + 8, 8); g.save(); g.translate(x, y); g.scale(s, s); draw(0, 0); g.restore();
            drawPiece(g, D.CREATURES[c].icon, 'white', x + w * s + 10, y + 8, 44, 48); spot(id, x - w * s, y - h * s, w * s * 2 + 30, (h + 8) * s);
        });
        if (T.extra) T.extra(has);
        T.front();
        g.restore();
        return spots;
    }
    // The castle on the map: 200 by 168, standing on y = 156. No glows, since the edge would cut them off.
    function townSprite(faction, p, g) { p.shadow(100, 156, 88, 11); MAKE[faction](p, g, Object.assign(toolkit(p, g), { halo() {} })).map(); }

    return { townView, townSprite };
    };
})(self);
