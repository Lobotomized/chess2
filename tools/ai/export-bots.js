// Read-only export of the evolved bots stored in MongoDB (the Hall of Fame and
// the RPG enemy pools), so the arena can play the challenger against them.
//
//   node tools/ai/export-bots.js [--env PATH] [--out FILE] [--limit N]
//
// The connection string comes ONLY from MONGODB_URI in a .env file (default:
// ./.env; --env points at another one). It is never printed or written out.
// Same queries as GET /api/bots/mode/:mode in chessMissions.js (top bots by
// score), one list per mode. Output (default tools/ai/out/db-bots.json, which
// is gitignored): {mode: [bot, ...]}. Nothing in the database is changed.
'use strict';
const fs = require('fs');
const path = require('path');

const MODES = ['normal', 'rpg_army_small', 'rpg_army_medium', 'rpg_army_strong', 'rpg_army_boss'];

function arg(args, name, def) { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : def; }

async function main() {
    const args = process.argv.slice(2);
    const envPath = path.resolve(arg(args, '--env', '.env'));
    const out = path.resolve(arg(args, '--out', path.join(__dirname, 'out', 'db-bots.json')));
    const limit = +arg(args, '--limit', 100);
    require('dotenv').config({ path: envPath, quiet: true });
    if (!process.env.MONGODB_URI) { console.error(`MONGODB_URI is not set in ${envPath}`); process.exit(1); }
    const mongoose = require('mongoose');
    const Bot = require('../../models/bot');
    await mongoose.connect(process.env.MONGODB_URI);
    const result = {};
    try {
        for (const mode of MODES) {
            const query = mode === 'normal' ? { $or: [{ mode: 'normal' }, { mode: { $exists: false } }] } : { mode };
            result[mode] = await Bot.find(query).sort({ score: -1 }).limit(limit).lean();
            const races = {};
            for (const b of result[mode]) races[b.race] = (races[b.race] || 0) + 1;
            console.log(`${mode.padEnd(16)} ${String(result[mode].length).padStart(3)} bots  races ${JSON.stringify(races)}`);
        }
    } finally {
        await mongoose.disconnect();
    }
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, JSON.stringify(result, null, 1));
    console.log(`-> ${out}`);
}

main().catch(e => { console.error('export failed:', e && e.message ? e.message.replace(/mongodb(\+srv)?:\/\/\S+/g, '<uri>') : e); process.exit(1); });
