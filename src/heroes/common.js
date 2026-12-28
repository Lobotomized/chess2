// Chess Lords: small pieces shared by the map screens and the battle screen
// (dialogs, pictures as HTML, sounds).
(function (root) {
    'use strict';
    const D = root.HeroesData, C = root.HeroesCore, A = root.HeroesArt;
    const $ = (s, el) => (el || document).querySelector(s);
    const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const wait = ms => new Promise(r => setTimeout(r, ms));

    // ---- Pictures as <img> ----
    const urls = new Map();
    function toUrl(key, canvas) {
        if (!canvas) return '';
        if (!urls.has(key)) urls.set(key, canvas.toDataURL());
        return urls.get(key);
    }
    const spriteImg = (key, s, alt) => `<img src="${toUrl(key, s.c)}" alt="${esc(alt || '')}">`;
    const pieceImg = (icon, color, alt) => `<img src="${toUrl('p' + color + icon, A.piece(icon, color))}" alt="${esc(alt || '')}">`;
    // data-unit makes the hover note below appear
    const creatureImg = (cid, color) => pieceImg(D.CREATURES[cid].icon, color || 'white', D.CREATURES[cid].name).replace('<img', `<img data-unit="${cid}"`);
    const leaderImg = (leader, color, alt) => `<img src="${toUrl('l' + color + leader, A.leaderPic(leader, color))}" alt="${esc(alt || '')}">`;
    const heroImg = (h, color) => leaderImg(h.leader, color || 'white', h.name);
    const points = n => `${n} Leadership ${n === 1 ? 'point' : 'points'}`;
    const resImg = k => spriteImg('res-' + k, A.resource(k), k);
    const artImg = id => spriteImg('art-' + id, A.artifact(id), D.ARTIFACTS[id].name);
    const spellImg = id => spriteImg('spell-' + id, A.spell(id), '');

    // One spell as a card: picture, name, a line of facts and what it does when hero `h` casts it.
    // attrs makes it a button; without it the card is only there to be read.
    function spellCard(id, h, facts, attrs) {
        const s = D.SPELLS[id], tag = attrs === undefined ? 'div' : 'button';
        return `<${tag} class="pick spellcard" ${attrs || ''}>${spellImg(id)}<span><b>${s.name}</b><span class="facts">${facts}</span><span class="what">${C.spellText(h, id)}</span></span></${tag}>`;
    }

    function costHtml(cost, purse) {
        return `<span class="cost">${Object.keys(cost).map(k => `<span class="res ${purse && purse[k] < cost[k] ? 'short' : ''}">${resImg(k)}<span class="num">${cost[k]}</span></span>`).join('') || 'Free'}</span>`;
    }
    function slotsHtml(army, opts) {
        const o = opts || {};
        let out = '';
        for (let i = 0; i < C.MAX_STACKS; i++) {
            const a = army[i];
            const data = o.side ? `data-side="${o.side}" data-i="${i}"` : '';
            out += a
                ? `<button class="slot ${o.dark ? 'dark' : ''}" ${data} data-unit="${a.cid}" data-n="${a.n}" data-pts="${C.ptsFor(a.cid, o.hero)}">${creatureImg(a.cid, o.dark ? 'black' : 'white')}<em class="num">${a.n}</em></button>`
                : o.side ? `<button class="slot empty live" ${data} aria-label="Empty slot"></button>` : '<span class="slot empty"></span>';
        }
        return `<div class="army">${out}</div>`;
    }

    // ---- Dialogs. Returns {el, close, done: Promise} ----
    const open = [];
    function dialog(html, opts) {
        const o = opts || {};
        $('#toasts').textContent = ''; // old notes would cover the dialog
        const veil = document.createElement('div');
        veil.className = 'veil';
        veil.innerHTML = `<div class="dlg ${o.cls || ''}" role="dialog" aria-modal="true" tabindex="-1">${html}</div>`;
        $('#dialogs').append(veil);
        let finish;
        const d = { el: veil.firstChild, fixed: !!o.fixed, done: new Promise(r => { finish = r; }) };
        d.close = v => { if (!veil.isConnected) return; veil.remove(); open.splice(open.indexOf(d), 1); if (o.onClose) o.onClose(v); finish(v); };
        d.dismiss = () => { if (!d.fixed) d.close(null); };
        open.push(d);
        veil.addEventListener('click', e => {
            if (e.target === veil) { d.dismiss(); return; }
            const b = e.target.closest('[data-close]');
            if (b && !b.disabled) d.close(b.dataset.close);
        });
        d.el.focus({ preventScroll: true });
        return d;
    }
    addEventListener('keydown', e => { if (e.key === 'Escape' && open.length) { open[open.length - 1].dismiss(); e.stopPropagation(); } }, true);
    const dialogOpen = () => open.length > 0;
    // Title, text and buttons: [[value, label, class]]. Resolves with the value.
    function ask(title, body, buttons, opts) {
        const b = buttons || [['ok', 'OK']];
        return dialog(`<h2>${esc(title)}</h2>${body}<div class="row end">${b.map(([v, l, c]) => `<button class="btn ${c || ''}" data-close="${v}">${esc(l)}</button>`).join('')}</div>`, opts).done;
    }
    function toast(html, ms) {
        const t = document.createElement('div');
        t.className = 'toast'; t.innerHTML = html;
        const box = $('#toasts');
        box.append(t);
        while (box.children.length > 4) box.firstChild.remove();
        setTimeout(() => t.remove(), ms || 2600);
    }
    const onlyLed = cid => (D.CREATURES[cid].only ? 'Only a hero with Shrooms can lead it.' : '');
    // `pts` is what it takes for the hero it follows, if that hero leads it for less
    const eachPoints = (cid, pts) => (pts && pts !== D.CREATURES[cid].pts ? `${points(pts)} each instead of ${D.CREATURES[cid].pts}` : `${points(D.CREATURES[cid].pts)} each`);
    function creatureCard(cid, n, pts) {
        const c = D.CREATURES[cid];
        return ask(n ? `${c.plural} (${n})` : c.name, `<div class="armyline"><div class="face" style="background:#6d8a4f">${creatureImg(cid)}</div><div><p>${esc(c.text)} ${onlyLed(cid)}</p><p class="dim">${eachPoints(cid, pts)}. ${c.front ? 'Frontline, may start in front.' : 'Starts behind the frontline.'} Costs ${costHtml(c.cost)}</p></div></div>`);
    }

    // ---- Hovering a creature anywhere shows what it is and the Leadership it takes ----
    function unitNote(cid, n, pts) {
        const c = D.CREATURES[cid], own = pts || c.pts;
        return `<b>${esc(c.name)}</b><span class="pts">${own !== c.pts ? eachPoints(cid, own) : `${points(c.pts)}${n > 1 ? ' each' : ''}`}${n > 1 ? `, ${Math.round(own * n * 1000) / 1000} for all ${n}` : ''}</span><span class="pts">${c.front ? 'Frontline, may start in front' : 'Starts behind the frontline'}</span><span>${esc(c.text)} ${onlyLed(cid)}</span>`;
    }
    const note = document.createElement('div');
    note.id = 'unitNote'; note.hidden = true;
    document.body.append(note);
    let noted = null;
    function hideNote() { noted = null; note.hidden = true; }
    document.addEventListener('pointermove', e => {
        const t = e.pointerType !== 'touch' && !e.buttons && e.target.closest && e.target.closest('[data-unit]');
        if (!t) { if (noted) hideNote(); return; }
        if (noted !== t) { const box = t.closest('[data-n]') || t; note.innerHTML = unitNote(t.dataset.unit, +box.dataset.n || 1, +(t.closest('[data-pts]') || t).dataset.pts || 0); note.hidden = false; noted = t; }
        const w = note.offsetWidth, h = note.offsetHeight;
        note.style.left = Math.max(6, Math.min(innerWidth - w - 6, e.clientX + 16)) + 'px';
        note.style.top = (e.clientY + 18 + h > innerHeight - 6 ? Math.max(6, e.clientY - h - 12) : e.clientY + 18) + 'px';
    });
    document.addEventListener('pointerdown', hideNote, true);
    document.addEventListener('wheel', hideNote, { passive: true, capture: true });

    // ---- Sounds: a few short synthesised notes ----
    let audio = null, muted = false;
    try { muted = localStorage.getItem('chesslords-muted') === '1'; } catch (e) { /* storage blocked */ }
    const TUNES = {
        step: [[180, .03, .05]], gain: [[660, .07, .12], [880, .1, .12]], build: [[196, .08, .2], [294, .12, .2]], day: [[392, .12, .15], [523, .2, .15]],
        move: [[240, .04, .14]], take: [[150, .09, .3], [95, .12, .3]], spell: [[520, .06, .14], [780, .06, .14], [1040, .12, .14]], wall: [[90, .2, .4]],
        win: [[392, .12, .2], [494, .12, .2], [587, .12, .2], [784, .3, .2]], lose: [[330, .18, .2], [277, .18, .2], [220, .4, .2]], level: [[523, .09, .18], [659, .09, .18], [784, .22, .18]],
    };
    function sound(name) {
        if (muted) return;
        try {
            audio = audio || new (root.AudioContext || root.webkitAudioContext)();
            let t = audio.currentTime;
            for (const [f, len, vol] of TUNES[name]) {
                const o = audio.createOscillator(), g = audio.createGain();
                o.type = 'triangle'; o.frequency.value = f;
                g.gain.setValueAtTime(vol * .5, t); g.gain.exponentialRampToValueAtTime(.001, t + len + .08);
                o.connect(g).connect(audio.destination); o.start(t); o.stop(t + len + .1); t += len;
            }
        } catch (e) { /* no sound, no problem */ }
    }
    function toggleMute() { muted = !muted; try { localStorage.setItem('chesslords-muted', muted ? '1' : '0'); } catch (e) { /* storage blocked */ } return muted; }

    root.HeroesCommon = { $, esc, wait, spriteImg, pieceImg, creatureImg, leaderImg, heroImg, points, resImg, artImg, spellImg, spellCard, costHtml, slotsHtml, dialog, dialogOpen, ask, toast, creatureCard, sound, toggleMute, isMuted: () => muted };
})(self);
