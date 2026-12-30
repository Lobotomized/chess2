// Chess Lords: the battle screen. fight() shows one battle and resolves with
// its result; the rules are all in battle.js.
(function (root) {
    'use strict';
    const D = root.HeroesData, C = root.HeroesCore, R = root.HeroesBattle, A = root.HeroesArt, U = root.HeroesCommon;
    const { $, esc, wait, ask, sound } = U;
    const LEVELS = { easy: [202, 202], normal: [202, 203], hard: [203, 201], veryhard: [203, 201] }; // [neutral creatures, heroes]
    const FELT = [['#f0dfc6', '#8d7256'], ['#dcd7bd', '#78795a'], ['#f0f3f5', '#8ba3b0'], ['#ddd2cc', '#7d6b66'], ['#f7e7c6', '#b58d57'], ['#e6deea', '#85799a']];
    const ME = 'white', FOE = 'black';

    function sides(G, ctx) {
        const att = G.heroes[ctx.att], def = ctx.def && G.heroes[ctx.def], owner = C.defenderOwner(G, ctx);
        return [
            { name: att.name, army: att.army, hero: att, led: true, human: G.players[att.owner].human },
            { name: C.defenderName(G, ctx), army: C.defenderArmy(G, ctx), hero: def || null, led: !!(ctx.def || ctx.town), leader: ctx.town && D.FACTIONS[G.towns[ctx.town].faction].captain, human: owner !== null && G.players[owner].human },
        ];
    }

    function fight(G, ctx) {
        const [att, def] = sides(G, ctx);
        const B = R.create(att, def, { walls: ctx.walls || 0, terrain: ctx.terrain, first: C.playsFirst(G, ctx) });
        const level = LEVELS[G.difficulty][ctx.kind === 'monster' || ctx.kind === 'vault' ? 0 : 1];
        const box = $('#battle');
        const worker = new Worker(root.HEROES_WORKER_URL || '/src/webworker.js');
        let sel = null, spell = null, blinkFrom = null, spare = null, hover = null, busy = false, sq = 60, frame = 0, closed = false;
        const pos = new Map(), fx = [];
        const meSide = B.sides[ME], foeSide = B.sides[FOE];

        box.hidden = false;
        box.innerHTML = `<section class="bside" id="mySide"></section>
            <div id="boardWrap"><canvas id="board"></canvas></div>
            <section class="bside" id="foeSide"></section>`;
        const canvas = $('#board'), g = canvas.getContext('2d');

        return new Promise(resolve => {
            // ---- Panels ----
            const myTurn = () => B.state.turn === ME && B.phase === 'fight' && !busy;
            const mySpells = () => { const h = meSide.hero; return h ? C.knownSpells(h).filter(id => D.SPELLS[id].where === 'battle').sort((a, b) => !!C.wisdomFor(h, a) - !!C.wisdomFor(h, b)) : []; };
            const face = (s, color) => {
                if (s.hero) return U.heroImg(s.hero, color);
                if (s.led) return U.leaderImg(s.leader, color, 'Captain');
                return U.creatureImg(s.army[0].cid, color);
            };
            const tally = list => Object.entries(list.reduce((o, c) => { o[c] = (o[c] || 0) + 1; return o; }, {}));
            function who(s, color) {
                const h = s.hero;
                const line = h ? `Level ${h.level}<span class="brk"><br></span>Power ${C.stat(h, 'pow')}, Mana ${h.mana}` : s.led ? 'A captain leads them.' : 'No hero. They run when two thirds are lost.';
                return `<div class="who"><div class="face">${face(s, color)}</div><div><h3>${esc(s.name)}</h3><span class="dim num">${line}</span></div></div>`;
            }
            const fallen = (s, color) => (s.fallen.length ? `<div class="fallen"><span class="dim">Fallen</span><div class="minis">${tally(s.fallen).map(([c, n]) => `<span class="mini gone ${color === 'black' ? 'dark' : ''}">${U.creatureImg(c, color)}${n > 1 ? `<em>${n}</em>` : ''}</span>`).join('')}</div></div>` : '');
            function panels() {
                const deploying = B.phase === 'deploy', h = meSide.hero, mine = myTurn();
                const spells = mySpells();
                const res = tally(meSide.waiting);
                $('#mySide').classList.toggle('turn', mine || deploying);
                $('#foeSide').classList.toggle('turn', B.state.turn === FOE && B.phase === 'fight');
                $('#mySide').innerHTML = who(meSide, 'white') + `<div id="bhint">${hint()}</div>` +
                    (deploying ? `<button class="btn big" data-b="start">Start battle</button>` : '') +
                    (!deploying && spells.length && C.resistOf(B.sides[FOE].hero) ? `<p class="dim resist">Magic Resistance: your spells cost ${C.resistOf(B.sides[FOE].hero)}% more.</p>` : '') +
                    (!deploying && spells.length && R.isSilenced(B, ME) ? '<p class="dim resist">Silenced: you cannot cast a spell this turn.</p>' : '') +
                    (!deploying && spells.length ? `<div class="spells ${spells.length > 5 ? 'many' : ''}">${spells.map(id => { const no = R.canCast(B, ME, id); return `<button class="spellbtn ${spell === id ? 'on' : ''}" data-spell="${id}" ${no || !mine ? 'disabled' : ''} title="${esc(C.spellText(h, id) + (no ? ' (' + no + ')' : ''))}">${U.spellImg(id)}<span>${D.SPELLS[id].name}${R.worthText(h, id) ? `<small class="num">${spells.length > 5 ? R.worthText(h, id).replace(/points?$/, 'pts') : R.worthText(h, id)}</small>` : ''}</span><i class="num">${C.wisdomFor(h, id) ? '🔒' : R.costOf(B, ME, id)}</i></button>`; }).join('')}</div>` : '') +
                    // phones have no room for the list, so there the spells open as a book
                    (!deploying && spells.length ? `<button class="btn bookbtn ${spell ? 'alt' : ''}" data-b="${spell ? 'cancel' : 'book'}" ${mine ? '' : 'disabled'}>${spell ? 'Cancel spell' : 'Spells'}</button>` : '') +
                    (res.length ? `<div><span class="dim">No room on the board, so they sit this battle out${deploying ? '. Click one, then a piece, to swap them' : ''}</span><div class="minis">${res.map(([c, n]) => `<button class="mini ${spare === c ? 'on' : ''}" data-spare="${c}" data-n="${n}" ${deploying ? '' : 'disabled'}>${U.creatureImg(c)}<em>${n}</em></button>`).join('')}</div></div>` : '') +
                    fallen(meSide, 'white') +
                    `<div class="row push"><button class="btn small alt" data-b="quick">Quick finish</button>` +
                    `<button class="btn small alt" data-b="flee">Retreat</button>` + (foeSide.hero ? `<button class="btn small alt" data-b="pay">Surrender</button>` : '') + '</div>';
                $('#foeSide').innerHTML = who(foeSide, 'black') + (foeSide.waiting.length ? `<span class="dim">${foeSide.waiting.length} more found no room on the board and will not fight.</span>` : '') + fallen(foeSide, 'black') +
                    `<div id="blog">${B.log.slice(-9).reverse().map(l => `<span>${esc(l.text)}</span>`).join('')}</div>`;
            }
            function hint() {
                if (hover) {
                    const p = R.at(B, hover.x, hover.y);
                    if (p) {
                        const kind = p.cid !== 'hero' && (p.cid || p.stolen), promoted = kind && !p.icon.includes(D.CREATURES[kind].icon);
                        const c = p.cid !== 'hero' && D.CREATURES[p.cid || p.stolen] || null;
                        const state = (p.stolen ? ` <span class="${p.color === ME ? 'good' : 'bad'}">Under Mind Control until the battle ends.</span>` : '') + (R.isWarded(B, p) ? ' <span class="good">Cannot be captured right now.</span>' : '') + (R.hasteLeft(B, p) ? ` <span class="good">Hasted: also moves like a queen, without capturing, for ${R.hasteLeft(B, p)} more ${R.hasteLeft(B, p) === 1 ? 'turn' : 'turns'}.</span>` : '') + (R.frozenLeft(B, p) ? ` <span class="bad">Frozen for ${R.frozenLeft(B, p)} more ${R.frozenLeft(B, p) === 1 ? 'turn' : 'turns'}.</span>` : '') + (R.isMartyr(B, p) ? ' <span class="good">Martyr: a piece that captures it falls too, but not a hero.</span>' : '') + (R.isResting(B, p) ? ' It can move from the next turn on.' : '');
                        const m = R.morphOf(B, p);
                        if (m) return `<b>${c ? c.name : 'Summoned piece'}</b> <span class="pts">${U.points(R.pieceValue(p))}</span>: turned into a Knight by Polymorph for ${m.turns} more ${m.turns === 1 ? 'turn' : 'turns'}.${state}`;
                        if (p.cid === 'hero') return `<b>${esc(B.sides[p.color].name)}</b>: ${esc(D.LEADERS[B.sides[p.color].leader].text)}${state}`;
                        return `<b>${c ? c.name : p.icon.includes('QueenBug') ? 'Summoned Queen Bug' : p.icon.includes('Ant') ? 'Summoned Ant' : /Queen\./.test(p.icon) ? 'Summoned Queen' : 'Summoned piece'}</b>${promoted ? ' (promoted)' : ''} <span class="pts">${U.points(R.pieceValue(p))}${c && c.front && !promoted ? ', frontline' : ''}</span>: ${c ? esc(c.text) : 'lasts until the battle ends.'}${state}`;
                    }
                }
                const stone = hover && R.stoneAt(B, hover.x, hover.y);
                if (stone) return `<b>Stone Wall</b>: nothing can enter for ${stone.turns} more ${stone.turns === 1 ? 'turn' : 'turns'}. Pieces that jump can pass over it.`;
                if (B.phase === 'deploy') return spare ? 'Click the piece that should stay out instead.' : 'Arrange your army: click a piece, then a green square. Only frontline pieces may stand in the front rows.';
                if (spell) return `<b>${D.SPELLS[spell].name}</b>${R.worthText(meSide.hero, spell) ? ` <span class="pts">(${R.worthText(meSide.hero, spell).toLowerCase()})</span>` : ''}: ${blinkFrom ? (D.SPELLS[spell].target === 'two-allies' ? 'now pick the piece to trade places with.' : 'now pick one of the marked squares.') : D.SPELLS[spell].target === 'area' ? 'pick where it strikes' : D.SPELLS[spell].target === 'empty' ? 'pick an empty square' : D.SPELLS[spell].target === 'two-allies' ? 'pick the first of your two pieces' : 'pick a target'}${blinkFrom ? '' : '<span class="again">, or click the spell again to cancel</span>.'}`;
                if (B.state.turn === FOE) return `${esc(foeSide.name)} ${foeSide.led ? 'is' : 'are'} thinking.`;
                if (B.quiet) return `Extra move: ${B.quiet} left. No captures.`;
                return R.heroInDanger(B, ME) ? '<b class="bad">Your hero is under attack.</b> ' + (lastStand() ? 'Move, block or capture, or you lose the battle.' : 'You can lose one of the two, but not both.') : 'Your move.';
            }

            // Would losing one more hero piece end it?
            const lastStand = () => meSide.leader === 'hats' || R.heroPieces(B, ME).length < 2;

            // What is being placed right now; any frontline piece will do when nothing is.
            const picked = () => spare || (sel && (R.at(B, sel.x, sel.y) || {}).cid) || 'pawn';

            // ---- Drawing ----
            function size() {
                const w = $('#boardWrap').getBoundingClientRect(), dpr = Math.min(2, root.devicePixelRatio || 1);
                sq = Math.max(34, Math.floor((Math.min(w.width, w.height) - 26) / R.SIZE));
                const s = sq * R.SIZE + 24;
                canvas.style.width = canvas.style.height = s + 'px';
                canvas.width = canvas.height = s * dpr;
                g.setTransform(dpr, 0, 0, dpr, 0, 0);
                draw();
            }
            function draw() {
                cancelAnimationFrame(frame);
                frame = requestAnimationFrame(paint);
            }
            function paint() {
                if (closed) return;
                const [lightC, darkC] = FELT[B.terrain] || FELT[0], S = R.SIZE;
                let moving = false;
                g.save();
                g.fillStyle = A.INK; g.fillRect(0, 0, sq * S + 24, sq * S + 24);
                g.fillStyle = '#e3b864'; g.fillRect(3, 3, sq * S + 18, sq * S + 18);
                g.fillStyle = '#5a382f'; g.fillRect(6, 6, sq * S + 12, sq * S + 12);
                g.translate(12, 12);
                for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { g.fillStyle = (x + y) % 2 ? darkC : lightC; g.fillRect(x * sq, y * sq, sq + .5, sq + .5); }
                const tint = (x, y, c) => { g.fillStyle = c; g.fillRect(x * sq, y * sq, sq, sq); };
                const dot = (x, y, c, ring) => { g.beginPath(); g.arc((x + .5) * sq, (y + .5) * sq, ring ? sq * .43 : sq * .15, 0, 7); if (ring) { g.strokeStyle = c; g.lineWidth = sq * .08; g.stroke(); } else { g.fillStyle = c; g.fill(); } };
                const om = B.state.oldMove;
                if (om) { tint(om.oldX, om.oldY, 'rgba(213,145,72,.5)'); tint(om.currentX, om.currentY, 'rgba(213,145,72,.5)'); }
                if (B.phase === 'deploy') for (const y of R.homeRows(B, ME)) for (let x = 0; x < S; x++) if (R.square(B, x, y) && R.mayStand(B, ME, picked(), y)) tint(x, y, 'rgba(120,170,80,.38)');
                for (const w of B.walls) wall(w.x, w.y);
                for (const w of B.stones) { wall(w.x, w.y); tint(w.x, w.y, 'rgba(95,160,224,.3)'); }
                if (sel) tint(sel.x, sel.y, 'rgba(244,88,109,.55)');
                for (const k of R.heroesInDanger(B, ME)) tint(k.x, k.y, 'rgba(230,40,50,.7)');

                for (const p of B.state.pieces.slice().sort((a, b) => a.y - b.y)) {
                    let q = pos.get(p.uid);
                    if (!q) pos.set(p.uid, q = { x: p.x, y: p.y });
                    const dx = p.x - q.x, dy = p.y - q.y;
                    if (Math.abs(dx) + Math.abs(dy) > .02) { q.x += dx * .24; q.y += dy * .24; moving = true; } else { q.x = p.x; q.y = p.y; }
                    piece(p, q.x, q.y);
                }
                // what can be done from here
                if (spell && hover && D.SPELLS[spell].target === 'area') for (const t of R.areaOf(spell, hover.x, hover.y)) tint(t.x, t.y, 'rgba(240,112,58,.4)');
                if (spell) for (const t of R.targets(B, ME, spell, blinkFrom)) dot(t.x, t.y, 'rgba(60,140,230,.9)', !!R.at(B, t.x, t.y));
                else if (sel && B.phase === 'fight') { const p = R.at(B, sel.x, sel.y); if (p) for (const t of R.movesOf(B, p)) dot(t.x, t.y, 'rgba(50,120,40,.85)', !!R.at(B, t.x, t.y)); }
                else if (hover && B.phase !== 'over') { const p = R.at(B, hover.x, hover.y); if (p) for (const t of R.reach(B, p)) dot(t.x, t.y, p.color === ME ? 'rgba(50,120,40,.55)' : 'rgba(215,50,60,.75)', !!R.at(B, t.x, t.y)); }
                const now = performance.now();
                for (let i = fx.length - 1; i >= 0; i--) {
                    const f = fx[i], k = (now - f.t) / f.len;
                    if (k >= 1) { fx.splice(i, 1); continue; }
                    moving = true;
                    if (k < 0) continue;
                    g.globalAlpha = 1 - k; g.strokeStyle = f.color; g.lineWidth = sq * .12 * (1 - k) + 1;
                    g.beginPath(); g.arc((f.x + .5) * sq, (f.y + .5) * sq, sq * (.15 + .5 * k), 0, 7); g.stroke();
                    for (let a = 0; a < 6; a++) { g.beginPath(); g.moveTo((f.x + .5) * sq + Math.cos(a * 1.05) * sq * .3 * k, (f.y + .5) * sq + Math.sin(a * 1.05) * sq * .3 * k); g.lineTo((f.x + .5) * sq + Math.cos(a * 1.05) * sq * .65 * k, (f.y + .5) * sq + Math.sin(a * 1.05) * sq * .65 * k); g.stroke(); }
                    g.globalAlpha = 1;
                }
                g.restore();
                if (moving) draw();
            }
            function wall(x, y) {
                const X = x * sq, Y = y * sq, p = A.pen(g);
                g.save(); g.lineJoin = 'round'; g.lineWidth = 2; g.strokeStyle = A.INK;
                p.rect(X + 1, Y + sq * .2, sq - 2, sq * .78, '#b9b3a3');
                for (let i = 0; i < 3; i++) p.rect(X + 1 + i * (sq - 2) * .375, Y + sq * .06, (sq - 2) * .25, sq * .2, '#cfc8b6');
                g.lineWidth = 1.4;
                for (let r = 0; r < 3; r++) { const yy = Y + sq * (.42 + r * .19); p.line([[X + 1, yy], [X + sq - 1, yy]]); for (let i = 0; i < 2; i++) { const xx = X + sq * (.3 + i * .4 + (r % 2 ? .18 : 0)); if (xx < X + sq - 2) p.line([[xx, yy], [xx, yy - sq * .18]]); } }
                g.restore();
            }
            function piece(p, x, y) {
                const X = (x + .5) * sq, Y = (y + .94) * sq;
                g.fillStyle = 'rgba(20,10,5,.25)'; g.beginPath(); g.ellipse(X, Y - sq * .04, sq * .3, sq * .07, 0, 0, 7); g.fill();
                if (p.cid === 'hero') {
                    A.drawPiece(g, p.icon.replace(/^(white|black)/, '').replace('.png', ''), p.color, X, Y, sq * .84, sq * .76);
                    // a crown marks the pieces that must not fall
                    const c = sq * .17, cy = y * sq + sq * .17, q = A.pen(g);
                    g.lineWidth = 1.6; g.strokeStyle = A.INK; g.lineJoin = 'round';
                    q.poly([[X - c, cy], [X - c * 1.1, cy - c], [X - c * .45, cy - c * .5], [X, cy - c * 1.2], [X + c * .45, cy - c * .5], [X + c * 1.1, cy - c], [X + c, cy]], '#f7c948');
                } else {
                    const icon = p.icon.replace(/^(white|black)/, '').replace('.png', '');
                    // bugs that march backwards are drawn upside down, so their direction shows
                    if (icon === 'Ant' && p.direction && p.direction !== p.color) { g.save(); g.translate(X, (y + .5) * sq); g.rotate(Math.PI); A.drawPiece(g, icon, p.color, 0, sq * .42, sq * .84, sq * .84); g.restore(); } else A.drawPiece(g, icon, p.color, X, Y, sq * .88, sq * .86);
                }
                if (R.isWarded(B, p)) { g.strokeStyle = '#5fa0e0'; g.lineWidth = 3; g.beginPath(); g.arc(X, (y + .5) * sq, sq * .46, 0, 7); g.stroke(); }
                if (R.frozenLeft(B, p)) { g.fillStyle = 'rgba(150,215,245,.55)'; g.fillRect(x * sq + 2, y * sq + 2, sq - 4, sq - 4); }
                if (R.isMartyr(B, p)) { g.strokeStyle = '#d8432f'; g.lineWidth = 3; g.beginPath(); g.arc(X, (y + .5) * sq, sq * .46, 0, 7); g.stroke(); }
                if (R.morphOf(B, p)) { g.strokeStyle = '#b79ad6'; g.lineWidth = 3; g.beginPath(); g.arc(X, (y + .5) * sq, sq * .46, 0, 7); g.stroke(); }
                if (R.hasteLeft(B, p)) { g.strokeStyle = '#f4a340'; g.lineWidth = 3; g.setLineDash([sq * .16, sq * .1]); g.beginPath(); g.arc(X, (y + .5) * sq, sq * .46, 0, 7); g.stroke(); g.setLineDash([]); }
            }
            const burst = (cells, color, delay) => { for (const c of cells) fx.push({ x: c.x, y: c.y, color, t: performance.now() + (delay || 0), len: 520 }); draw(); };

            // ---- Playing ----
            const refresh = () => { panels(); draw(); };
            const clear = () => { sel = spell = blinkFrom = spare = null; };
            async function shown(r) { // after any move
                if (!r) return;
                clear();
                if (r.captured && r.captured.length) { burst(r.captured.map(c => (c.q.x === undefined ? r.to : c)), '#f4586d', 120); sound('take'); } else sound('move');
                if (r.martyr) U.toast(esc(r.martyr), 3500);
                if (!B.result && r.captured && r.captured.some(c => c.cid === 'hero')) U.toast(esc(B.log[B.log.length - 1].text), 4500);
                refresh();
                await wait(260);
                if (r.breach) { burst([r.breach], '#fff'); sound('wall'); U.toast('The catapult breaks through a wall.'); refresh(); await wait(350); }
            }
            const think = () => new Promise(done => {
                const timer = setTimeout(() => done(null), 14000);
                const end = v => { clearTimeout(timer); done(v); };
                worker.onmessage = e => { try { end(root.JSONfn.parse(e.data)); } catch (err) { end(null); } };
                worker.onerror = e => { if (e.preventDefault) e.preventDefault(); end(null); };
                worker.postMessage(R.aiRequest(B, FOE, level));
            });
            // Runs until it is the player's turn again or the battle is over.
            async function run() {
                if (busy) return;
                busy = true;
                while (!B.result && !closed) {
                    if (B.state.turn === ME) {
                        if (R.allMoves(B, ME).length) break;
                        U.toast('You have no legal move, so the turn passes.');
                        R.pass(B); refresh(); await wait(500);
                        continue;
                    }
                    refresh();
                    const c = R.aiCast(B, FOE);
                    if (c) { sound('spell'); burst(c.hits, '#7fb8ff'); U.toast(esc(c.text)); refresh(); await wait(800); if (B.result) break; }
                    const t0 = performance.now();
                    const answer = R.allMoves(B, FOE).length ? await think() : null;
                    if (closed || B.result) return;
                    await wait(Math.max(0, 420 - (performance.now() - t0)));
                    await shown(R.aiPlay(B, FOE, answer, Math.random));
                }
                busy = false;
                refresh();
                if (B.result) over();
            }
            async function over() {
                if (closed) return;
                busy = true;
                clear(); refresh();
                await wait(500);
                closed = true;
                worker.terminate();
                removeEventListener('resize', size);
                removeEventListener('keydown', key);
                box.hidden = true; box.innerHTML = '';
                resolve(B.result);
            }

            const cell = e => {
                const r = canvas.getBoundingClientRect();
                const x = Math.floor((e.clientX - r.left - 12) / sq), y = Math.floor((e.clientY - r.top - 12) / sq);
                return x >= 0 && y >= 0 && x < R.SIZE && y < R.SIZE ? { x, y } : null;
            };
            canvas.addEventListener('pointermove', e => {
                if (e.pointerType === 'touch') return;
                const c = cell(e);
                if ((c && c.x) === (hover && hover.x) && (c && c.y) === (hover && hover.y)) return;
                hover = c;
                const h = $('#bhint'); if (h) h.innerHTML = hint();
                draw();
            });
            canvas.addEventListener('pointerleave', () => { hover = null; const h = $('#bhint'); if (h) h.innerHTML = hint(); draw(); });
            canvas.addEventListener('pointerdown', async e => {
                const c = cell(e);
                if (!c || B.result) return;
                if (e.pointerType === 'touch') hover = c;
                const p = R.at(B, c.x, c.y);
                if (B.phase === 'deploy') {
                    if (spare) { if (R.deployWaiting(B, ME, spare, c)) sound('move'); else refuse(spare, c); spare = null; } else if (sel) { if (R.deployMove(B, ME, sel, c)) sound('move'); else refuse((R.at(B, sel.x, sel.y) || {}).cid, c, true); sel = null; } else if (p && p.color === ME) sel = c;
                    refresh();
                    return;
                }
                if (busy || B.state.turn !== ME) { refresh(); return; }
                if (spell) {
                    if (['piece-then-empty', 'two-allies'].includes(D.SPELLS[spell].target) && !blinkFrom) { if (R.targets(B, ME, spell).some(t => t.x === c.x && t.y === c.y)) blinkFrom = c; else clear(); refresh(); return; }
                    castNow(blinkFrom || c, blinkFrom ? c : undefined);
                    return;
                }
                if (sel) {
                    const r = R.move(B, sel, c);
                    if (r) { busy = true; hover = null; await shown(r); busy = false; run(); return; }
                }
                sel = p && p.color === ME && !(sel && sel.x === c.x && sel.y === c.y) ? c : null;
                refresh();
            });
            function refuse(cid, to, swap) {
                if (!R.inHome(B, ME, to.x, to.y)) return;
                const other = swap && R.at(B, to.x, to.y);
                if (!R.mayStand(B, ME, cid, to.y) || (other && !R.mayStand(B, ME, other.cid, sel.y))) U.toast('Only frontline pieces may start in the front rows.');
            }
            function castNow(target, second) {
                const r = R.cast(B, ME, spell, target, second);
                clear();
                if (r) { sound('spell'); burst(r.hits, '#7fb8ff'); U.toast(esc(r.text)); }
                refresh();
                if (B.result) over(); else if (r) run();
            }
            async function spellBook() {
                const h = meSide.hero, pow = C.stat(h, 'pow'), resist = C.resistOf(foeSide.hero);
                const id = await U.dialog(`<h2>Spells</h2><p class="dim">${h.mana} mana, Power ${pow}. One spell per turn.${resist ? ` Magic Resistance: your spells cost ${resist}% more.` : ''}</p>
                    ${mySpells().map(s => { const no = R.canCast(B, ME, s); return U.spellCard(s, meSide.hero, `<i class="num">${R.costOf(B, ME, s)} mana</i>${R.worthText(h, s) ? ` <span class="pts num">${R.worthText(h, s)}</span>` : ''}${no ? ` <span class="bad">${esc(no)}</span>` : ''}`, `data-close="${s}" ${no ? 'disabled' : ''}`); }).join('')}
                    <div class="row end"><button class="btn" data-close="">Close</button></div>`, { cls: 'book' }).done;
                if (id && !closed && myTurn()) pickSpell(id);
            }
            function pickSpell(id) {
                clear();
                spell = id; hover = null;
                if (D.SPELLS[id].target === 'none') castNow(); else refresh();
            }
            box.onclick = async e => {
                const b = e.target.closest('button');
                if (!b || b.disabled || B.result) return;
                if (b.dataset.spare) { const r = b.dataset.spare, on = spare === r; clear(); if (!on && B.phase === 'deploy') spare = r; refresh(); return; }
                if (b.dataset.spell) {
                    if (spell === b.dataset.spell) { clear(); refresh(); } else pickSpell(b.dataset.spell);
                    return;
                }
                if (b.dataset.b === 'book') { spellBook(); return; }
                if (b.dataset.b === 'cancel') { clear(); refresh(); return; }
                if (b.dataset.b === 'start') { clear(); R.start(B); sound('day'); run(); return; }
                const act = b.dataset.b;
                if (busy && act) { U.toast('Wait for the enemy to move.'); return; }
                if (act === 'quick' && await ask('Quick finish', '<p>The rest of the battle is decided by the strength of the two armies as they stand now. You will usually lose more than by playing it out.</p>', [['no', 'Keep playing', 'alt'], ['yes', 'Finish it']]) === 'yes') { if (!B.result) { R.quickFinish(B, () => C.rnd(G)); over(); } }
                if (act === 'flee' && await ask('Retreat?', '<p>You lose the whole army. Your hero escapes with all artifacts and can be hired again in a tavern.</p>', [['no', 'Stay', 'alt'], ['yes', 'Retreat']]) === 'yes') { if (!B.result) { R.retreat(B, ME); over(); } }
                if (act === 'pay') {
                    const cost = C.surrenderCost(G, meSide.hero || { army: meSide.army, skills: {} }), p = G.players.find(q => q.human);
                    if (!meSide.hero) { U.toast('Only a hero can surrender.'); return; }
                    if (p.res.gold < cost) { U.toast(`Surrender costs ${cost} gold, which you do not have.`); return; }
                    if (await ask('Surrender?', `<p>For <b>${cost} gold</b> your hero leaves with the surviving army and waits in a tavern.</p>`, [['no', 'Stay', 'alt'], ['yes', 'Pay']]) === 'yes' && !B.result) {
                        p.res.gold -= cost;
                        const foe = foeSide.hero; if (foe && foe.owner !== null) G.players[foe.owner].res.gold += cost;
                        R.surrender(B, ME); over();
                    }
                }
            };
            const key = e => { if (e.key === 'Escape' && !U.dialogOpen()) { clear(); refresh(); } if (e.key === 'Enter' && B.phase === 'deploy' && !U.dialogOpen() && e.target === document.body) { clear(); R.start(B); run(); } };
            addEventListener('keydown', key);
            addEventListener('resize', size);
            root.HEROES_BATTLE = B; // for testing in the console
            panels(); size();
        });
    }

    root.HeroesBattleUI = { fight };
})(self);
