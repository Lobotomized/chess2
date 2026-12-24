// Arena tool tests (tools/ai/arena.js).
const { playGame, sprtStats, buildSetups, resolveBot } = require('../tools/ai/arena');

describe('SPRT statistics (pentanomial, H0 = 0 Elo, H1 = +50 Elo)', () => {
    test('A winning every pair accepts H1', () => {
        expect(sprtStats(new Array(30).fill(2), 0, 50, 0.05, 0.05).verdict).toMatch(/H1/);
    });
    test('equal bots (every pair split) accept H0', () => {
        expect(sprtStats(new Array(60).fill(1), 0, 50, 0.05, 0.05).verdict).toMatch(/H0/);
    });
    test('no verdict before the minimum number of pairs', () => {
        expect(sprtStats(new Array(10).fill(2), 0, 50, 0.05, 0.05).verdict).toBe('undecided');
    });
    test('Elo estimate and bounds', () => {
        const s = sprtStats([2, 1, 1.5, 0.5, 1, 2, 1, 1.5], 0, 50, 0.05, 0.05);
        expect(s.mean).toBeCloseTo(10.5 / 16, 9);
        expect(s.eloLow).toBeLessThan(s.elo);
        expect(s.eloHigh).toBeGreaterThan(s.elo);
        expect(s.lower).toBeCloseTo(-2.944, 3);
        expect(s.upper).toBeCloseTo(2.944, 3);
    });
});

describe('setups', () => {
    test('both kinds appear even in a short run, deterministically', () => {
        const a = buildSetups('both', 7, 10), b = buildSetups('both', 7, 10);
        expect(a).toEqual(b);
        expect(a.some(s => s.kind === 'race')).toBe(true);
        expect(a.some(s => s.kind === 'army')).toBe(true);
    });
});

describe('games', () => {
    const base = { maxPlies: 40, adj: { margin: 10, plies: 10 }, verifyAdj: false };
    test('same seed, same deterministic bots -> identical game', async () => {
        const t = { ...base, setup: { kind: 'race', white: 'cat', black: 'medieval', label: 'x' }, white: resolveBot('L0'), black: resolveBot('L1'), seed: 42 };
        const g1 = await playGame(t), g2 = await playGame(t);
        const strip = (g) => ({ ...g, ms: 0, thinkMs: 0 });
        expect(strip(g1)).toEqual(strip(g2));
    });
    test('a mirrored army game from the whole pool runs without failures', async () => {
        const t = { ...base, setup: { kind: 'army', armySeed: 123, label: 'army' }, white: resolveBot('L0'), black: resolveBot('L0'), seed: 9 };
        const g = await playGame(t);
        expect(g.failures).toEqual([]);
        expect(g.army.length).toBe(16);
        expect(['white', 'black', 'tie']).toContain(g.result);
    });
    test('the challenger plays a game through level 201', async () => {
        const c = { name: 'C201', AIPower: 201, challengerOptions: { depth: 2, maxNodes: 300 } };
        const t = { ...base, maxPlies: 12, setup: { kind: 'race', white: 'bug', black: 'classic', label: 'x' }, white: c, black: resolveBot('L0'), seed: 5 };
        const g = await playGame(t);
        expect(g.failures).toEqual([]);
        expect(g.plies).toBeGreaterThan(0);
    });
});
