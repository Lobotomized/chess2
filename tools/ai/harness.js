// Headless harness: runs the REAL browser worker scripts (src/webworker.js,
// evolutionWorker.js) unmodified inside a Node vm context, with seeded
// Math.random and a deterministic crypto.randomUUID.
// Tool code only: it never changes how any bot behaves.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

// AI_ENGINE_ROOT lets tools load the engine/AI from another checkout (e.g. the
// pinned baseline commit used to record the golden master).
const ROOT = process.env.AI_ENGINE_ROOT ? path.resolve(process.env.AI_ENGINE_ROOT) : path.join(__dirname, '..', '..');
const scriptCache = new Map();

function compiled(rel) {
    if (!scriptCache.has(rel)) {
        const file = path.join(ROOT, rel.replace(/^\//, ''));
        scriptCache.set(rel, new vm.Script(fs.readFileSync(file, 'utf8'), { filename: file }));
    }
    return scriptCache.get(rel);
}

// mulberry32: small, fast, seedable PRNG
function makeRng(seed) {
    let a = seed >>> 0;
    const rng = function () {
        rng.calls++;
        a |= 0; a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    rng.calls = 0;
    return rng;
}

// Parse the importScripts() list of a worker file so the harness always loads
// exactly what the browser worker loads, in the same order.
function importsOf(workerRel) {
    const src = fs.readFileSync(path.join(ROOT, workerRel), 'utf8');
    const out = [];
    for (const line of src.split(/\r?\n/)) {
        const m = line.match(/^\s*importScripts\(\s*['"]([^'"]+)['"]\s*\)/);
        if (m) out.push(m[1]);
    }
    return out;
}

/**
 * Create a sandbox that behaves like a dedicated web worker.
 * opts.worker: 'src/webworker.js' | 'evolutionWorker.js' | null (engine only)
 * opts.extra:  extra scripts loaded after the worker's imports (e.g. boardGeneration.js)
 * opts.seed:   Math.random seed
 */
function createContext(opts = {}) {
    const worker = opts.worker === undefined ? 'src/webworker.js' : opts.worker;
    const rng = makeRng(opts.seed == null ? 12345 : opts.seed);
    let uuid = 0;
    const listeners = [];
    const posted = [];
    const sandbox = {
        console: opts.verbose ? console : { log() {}, warn() {}, error() {}, time() {}, timeEnd() {}, info() {} },
        crypto: { randomUUID: () => 'u' + (++uuid) },
        importScripts: () => {},
        setTimeout, clearTimeout,
        postMessage: (m) => posted.push(m),
    };
    // A plain (not "contextified") global: in a contextified sandbox every
    // global lookup (Math.imul, lightBoardFE, ...) goes through a V8
    // interceptor and runs ~100x slower than in a browser worker, which skews
    // every time-limited measurement. DONT_CONTEXTIFY (Node >= 22) gives an
    // ordinary global object, like a worker's. AI_HARNESS_CONTEXTIFY=1 restores
    // the old mode (for comparison).
    const plain = vm.constants && vm.constants.DONT_CONTEXTIFY !== undefined && !process.env.AI_HARNESS_CONTEXTIFY;
    let ctx;
    if (plain) {
        ctx = vm.createContext(vm.constants.DONT_CONTEXTIFY);
        Object.assign(ctx, sandbox);
    } else {
        ctx = vm.createContext(sandbox);
    }
    ctx.self = ctx;
    ctx.addEventListener = (type, fn) => listeners.push({ type, fn });
    // Seed the context's own Math (not the host's)
    vm.runInContext('Math', ctx).random = rng;

    let files;
    if (worker) {
        files = importsOf(worker);
    } else {
        files = importsOf('src/webworker.js');
    }
    for (const extra of (opts.extra || [])) if (!files.includes(extra)) files.push(extra);
    for (const f of files) compiled(f).runInContext(ctx);
    if (worker) compiled(worker).runInContext(ctx);

    return {
        ctx, rng, posted,
        run(code) { return vm.runInContext(code, ctx); },
        get(name) { return vm.runInContext(name, ctx); },
        // Deliver a message exactly like worker.postMessage(str) would.
        // The worker's handler is async: a throw inside it becomes a rejected
        // promise (in the browser: an uncaught error, and no reply is posted).
        async message(str) {
            posted.length = 0;
            let error;
            for (const l of listeners) {
                if (l.type !== 'message') continue;
                try { await l.fn({ data: str }); } catch (e) { error = e; }
            }
            return { posted: posted.slice(), error };
        },
        reseed(seed) {
            const r = makeRng(seed);
            vm.runInContext('Math', ctx).random = r;
            this.rng = r;
            return r;
        },
    };
}

module.exports = { createContext, makeRng, importsOf, ROOT };
