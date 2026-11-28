// Stored positions must not freeze piece hook code. In the browser the page
// builds pieces from the CURRENT pieces/*.js and sends their functions to the
// worker as source text (JSONfn). So positions are stored with a __factory tag
// per piece, and before each use every piece is rebuilt from its factory in the
// engine under test, keeping only the stored data (position, icon, moves,
// value, flags...). Functions always come from the current code.
'use strict';
const fs = require('fs');
const path = require('path');
const { createContext, ROOT } = require('./harness');

function factoryNames() {
    const names = [];
    for (const f of ['classic', 'bugs', 'animals', 'cats', 'medieval', 'machines', 'rpg', 'misc']) {
        const src = fs.readFileSync(path.join(ROOT, 'pieces', f + '.js'), 'utf8');
        const m = src.match(/module\.exports\s*=\s*\{([\s\S]*?)\}/);
        if (!m) continue;
        for (const n of m[1].split(',').map(s => s.trim().split(':')[0].trim()).filter(Boolean)) names.push({ name: n, file: f });
    }
    return names;
}

// Wrap every factory so pieces it creates carry __factory (used while generating positions).
function tagFactoriesJs() {
    const names = factoryNames().map(f => f.name);
    return `(function(){ for (const name of ${JSON.stringify(names)}) {
        const f = globalThis[name]; if (typeof f !== 'function') continue;
        globalThis[name] = function(){ const p = f.apply(this, arguments); if (p && typeof p === 'object') p.__factory = name; return p; };
    } })();`;
}

const REBUILD_JS = `
function __rebuildPiece(p){
    const name = p.__factory;
    if (!name || typeof globalThis[name] !== 'function') { delete p.__factory; return p; }
    const fresh = globalThis[name](p.color, p.x, p.y);
    for (const k of Object.keys(p)) {
        if (k === '__factory') continue;
        if (typeof p[k] !== 'function') fresh[k] = p[k];
        else if (!(k in fresh)) fresh[k] = p[k];
    }
    delete fresh.__factory;
    return fresh;
}
function __rebuildState(stateStr){
    const st = JSONfn.parse(stateStr);
    st.pieces = st.pieces.map(__rebuildPiece);
    return JSONfn.stringify(st);
}`;

let mainCtx = null;
const cache = new Map();
// Returns the state string a browser page running the engine under test would send.
function liveState(position) {
    if (cache.has(position.id + '\u0000' + position.state.length)) return cache.get(position.id + '\u0000' + position.state.length);
    if (!mainCtx) {
        mainCtx = createContext({ worker: null, extra: ['/boardGeneration.js'], seed: 4242 });
        mainCtx.run('var buildPieceModal = function(){}; var aiPowers = {}; var buildModal = function(){};');
        mainCtx.run(REBUILD_JS);
    }
    const s = mainCtx.run(`__rebuildState(${JSON.stringify(position.state)})`);
    cache.set(position.id + '\u0000' + position.state.length, s);
    return s;
}

module.exports = { factoryNames, tagFactoriesJs, liveState, REBUILD_JS };
