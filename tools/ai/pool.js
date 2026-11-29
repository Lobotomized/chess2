// Generic worker-thread pool with a per-task time cap.
// workerFile must call require('./pool').serve(async task => result).
'use strict';
const { Worker, parentPort, isMainThread } = require('worker_threads');

// onResult(task, result) is called for every finished task; shouldStop() true
// stops handing out new tasks (running ones finish).
function runPool(workerFile, tasks, { jobs = 4, capMs = 20000, workerData, onProgress, onResult, shouldStop } = {}) {
    const results = new Map();
    let next = 0, done = 0;
    return new Promise((resolve) => {
        let live = 0;
        const finish = (task, result) => { results.set(task.key, result); done++; if (onResult) onResult(task, result); if (onProgress) onProgress(done, tasks.length); };
        const exhausted = () => next >= tasks.length || (shouldStop && shouldStop());
        const spawn = () => {
            if (exhausted()) { if (live === 0) resolve(results); return; }
            live++;
            const w = new Worker(workerFile, { workerData });
            let current = null, timer = null, dead = false;
            const feed = () => {
                if (exhausted()) { dead = true; w.terminate(); return; }
                current = tasks[next++];
                timer = setTimeout(() => { finish(current, { slow: true, capMs }); dead = true; w.terminate(); }, capMs);
                w.postMessage(current);
            };
            w.on('message', (m) => { clearTimeout(timer); if (dead) return; finish(current, m); feed(); });
            w.on('error', (e) => { clearTimeout(timer); if (!dead) finish(current, { harnessError: String(e && e.message || e) }); dead = true; });
            w.on('exit', () => { live--; if (!exhausted()) spawn(); else if (live === 0) resolve(results); });
            feed();
        };
        for (let i = 0; i < Math.min(jobs, tasks.length); i++) spawn();
        if (!tasks.length) resolve(results);
    });
}

function serve(handler) {
    if (isMainThread) return;
    parentPort.on('message', async (task) => {
        let result;
        try { result = await handler(task); } catch (e) { result = { harnessError: String(e && e.stack || e) }; }
        parentPort.postMessage(result);
    });
}

module.exports = { runPool, serve };
