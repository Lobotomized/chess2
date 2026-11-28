// Usage: node tools/ai/profile-summary.js <file.cpuprofile> [top]
// Prints self time and inclusive time per function.
'use strict';
const fs = require('fs');
const prof = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const top = +(process.argv[3] || 30);
const byId = new Map(prof.nodes.map(n => [n.id, n]));
const self = new Map();
const dt = prof.timeDeltas; let total = 0;
const hits = new Map();
for (let i = 0; i < prof.samples.length; i++) { hits.set(prof.samples[i], (hits.get(prof.samples[i]) || 0) + (dt[i] || 0)); total += dt[i] || 0; }
const parent = new Map();
for (const n of prof.nodes) for (const c of (n.children || [])) parent.set(c, n.id);
const key = n => `${n.callFrame.functionName || '(anon)'} ${n.callFrame.url.split(/[\/]/).pop()}:${n.callFrame.lineNumber + 1}`;
const incl = new Map();
for (const [id, t] of hits) {
    const n = byId.get(id); const k = key(n);
    self.set(k, (self.get(k) || 0) + t);
    const seen = new Set(); let cur = id;
    while (cur !== undefined) { const kk = key(byId.get(cur)); if (!seen.has(kk)) { seen.add(kk); incl.set(kk, (incl.get(kk) || 0) + t); } cur = parent.get(cur); }
}
const pr = (m, title) => { console.log(`\n== ${title} (total ${(total / 1e3).toFixed(0)} ms)`);
  [...m].sort((a, b) => b[1] - a[1]).slice(0, top).forEach(([k, t]) => console.log(((t / total) * 100).toFixed(1).padStart(5) + '%', k)); };
pr(self, 'SELF time'); pr(incl, 'INCLUSIVE time');
// Caller breakdown (time attributed via the immediate caller) for the top inclusive non-framework functions
const edges = new Map();
for (const [id, t] of hits) {
    let cur = id; const seenE = new Set();
    while (parent.get(cur) !== undefined) {
        const e = key(byId.get(parent.get(cur))) + '  ->  ' + key(byId.get(cur));
        if (!seenE.has(e)) { seenE.add(e); edges.set(e, (edges.get(e) || 0) + t); }
        cur = parent.get(cur);
    }
}
console.log('\n== CALL EDGES (inclusive time of callee under that caller)');
[...edges].filter(([e]) => !/loader|run_main|diagnostics|profile-run|cases\.js|harness\.js|\(root\)/.test(e))
  .sort((a, b) => b[1] - a[1]).slice(0, top).forEach(([e, t]) => console.log(((t / total) * 100).toFixed(1).padStart(5) + '%', e));
