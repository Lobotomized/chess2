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
    const creatureImg = (cid, color) => pieceImg(D.CREATURES[cid].icon, color || 'white', D.CREATURES[cid].name);
    const heroImg = (h, color) => pieceImg(A.portrait(h), color || 'white', h.name);
    const resImg = k => spriteImg('res-' + k, A.resource(k), k);
    const artImg = id => spriteImg('art-' + id, A.artifact(id), D.ARTIFACTS[id].name);
    const spellImg = id => spriteImg('spell-' + id, A.spell(id), '');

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
                ? `<button class="slot ${o.dark ? 'dark' : ''}" ${data} data-cid="${a.cid}" title="${esc(D.CREATURES[a.cid].name)}">${creatureImg(a.cid, o.dark ? 'black' : 'white')}<em class="num">${a.n}</em></button>`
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
    function creatureCard(cid, n) {
        const c = D.CREATURES[cid];
        return ask(n ? `${c.plural} (${n})` : c.name, `<div class="armyline"><div class="face" style="background:#6d8a4f">${creatureImg(cid)}</div><div><p>${esc(c.text)}</p><p class="dim">Worth ${c.value}. Costs ${costHtml(c.cost)}</p></div></div>`);
    }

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

    root.HeroesCommon = { $, esc, wait, spriteImg, pieceImg, creatureImg, heroImg, resImg, artImg, spellImg, costHtml, slotsHtml, dialog, dialogOpen, ask, toast, creatureCard, sound, toggleMute, isMuted: () => muted };
})(self);
