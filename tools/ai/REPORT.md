# Chess 2 AI: speed + challenger bot — report

Branch `claude/chess2-ai-speed-strength-a3cb3e`. Old bots never change behaviour
(golden master, perft and evolution-game checks prove it); everything new lives
in the challenger bot (`src/AI/challenger/`, levels 201 / 202 / 203).

## How things were measured

* **Arena** (`tools/ai/arena.js`): colour-swapped game pairs on race setups and
  mirrored random armies from the whole piece pool, through the real worker.
  Pentanomial SPRT. All A/B runs below play from a snapshot of the engine.
* **Important:** before commit `d5c8c9f` the test harness ran the engine in a
  "contextified" Node sandbox where every global lookup was ~130x slower than
  in a browser worker. Time-limited results before that commit (the step-2
  "challenger vs old bots" batch) understated the challenger. All results
  below marked *real speed* are after the fix.

## Challenger build steps

| step | what | result (500 ms/move unless noted) | default |
|---|---|---|---|
| 1 | never lose for free (fallback move, time cap) | — | on |
| 2 | core search (alpha-beta, ID, TT, ordering, aspiration, mate distance) | +532 vs v0 | on |
| 3 | quiescence search + static exchange check (hook captures always searched) | +299 [205, 454] vs step 2 | on |
| 4 | null move, late-move reductions, futility | +10 [-20, 41]; 1.5 s: +37 [6, 68] | on for level 201 only |
| 5 | threat extension (royal piece attacked) | -44 [-90, 1] | off |
| 6 | per-game repetition memory + contempt | +2 [-26, 30] (neutral; guards against endless shuffling) | on |
| 7 | time management: soft 3 s / hard 8 s, more time when the best move is unstable | (real game setting) | on |
| 8 | lazy evaluation in quiescence | +56 [14, 101] | on |
| 8 | evaluation cache | exact but 0.36x-0.98x speed | off |
| 9 | the four approved bug fixes (Phase 3) | — | on |
| 10 | shared-memory parallel search | not built: needs COOP/COEP headers (your decision) | — |
| 11 | pondering | groundwork only: `persistentTT` (tables kept between turns): +3 [-17, 22] | off |
| 12 | difficulty levels 202 (easy) / 203 (medium), in the hotseat and custom-maps menus | see puzzles | on |
| 13 | evolution tunes the challenger | not started: your rule says ask first | — |
| — | mates / Shroom module (`endgame.js`): lone-royal squeeze, Shroom siege | squeeze: mates 49/100 vs 39/100 without | off (your go-live decision) |

### Final settings checks (real speed)

* Step 4 at **1.5 s/move: +37 Elo [6, 68]** (218 games; SPRT 0/30 undecided, but
  the interval excludes zero). At 500 ms it was +10 [-20, 41]: the pruning pays
  off with more time. **Now on for level 201 only** (the in-game hard level,
  3 s soft / 8 s hard); arena/test calls with explicit options and levels
  202/203 keep it off.
* Persistent tables between turns (`persistentTT`): **+3 [-17, 22]**, H0
  accepted (259 games). Stays off.

### Challenger (C201, 500 ms/move) vs the old bots

Same seed and cap as the step-2 batch (150 pairs max, SPRT 0/50 stops early).
"Before" = step-2 challenger, measured under the slow harness (so it
understated the challenger); "now" = final challenger at real speed.

| opponent | before (step 2) | now | 95% CI | games | SPRT |
|---|---|---|---|---|---|
| L5 | -357 | **+115** | [43, 199] | 109 | stronger |
| L101 | -139 | **+173** | [82, 294] | 75 | stronger |
| L4 | -95 | **+208** | [118, 334] | 56 | stronger |
| L-3 | -60 | **+200** | [100, 343] | 55 | stronger |
| evo PVS d2 | -58 | **+272** | [154, 502] | 58 | stronger |
| evo minimaxQuiescence d2 | -22 | **+252** | [133, 473] | 59 | stronger |
| evo minimaxAlphaBeta d2 | +137 | **+280** | [156, 537] | 54 | stronger |

The challenger now beats every old bot at only 500 ms per move; in the real
game it thinks 3-8 s. Note: 8 L5 games hit the arena's whole-game time cap
(L5 is slow), and 41-67% of games end by adjudication (material lead at the
move limit; spot-checks played out agree in most cases).

## Challenger vs the RPG enemy bots (stored evolved bots)

`node tools/ai/export-bots.js --env <path to .env>` exports the bots the RPG
uses (read only; the connection string comes only from `.env` and is never
printed or stored) to `tools/ai/out/db-bots.json` (gitignored). The database
holds 7 RPG-small, 2 RPG-medium and 8 Hall of Fame bots; no strong/boss RPG
bots, so the RPG falls back to Hall of Fame bots for those fights.

Arena: `--b db:<mode>:<index> --setups rpg-small|rpg-medium|rpg-strong|rpg-boss`
uses the RPG's own army generator and its extra win rule (a king left alone
loses). Both sides play the stored bot's race (the race it was evolved for);
each pair swaps colours. Challenger at 500 ms/move; RPG bots on their RPG size,
Hall of Fame bots on strong armies. SPRT 0/50, max 60 pairs.

| bot | race | search | Elo (challenger) | games |
|---|---|---|---|---|
| Medieval Natural (small) | medieval | minimaxQuiescence d2 | +73 [29, 118] | 103 |
| RPG Medieval napraih (small) | medieval | minimaxQuiescence d2 | +130 [88, 176] | 56 |
| RPG Promoter (small) | promoters | minimaxAlphaBeta d2 | +108 [58, 162] | 60 |
| Classic RPG (small) | classic | minimaxQuiescence d2 | +392 [306, 537] | 59 |
| Classic BUG (small) | bug | minimaxQuiescence d2 | +191 [116, 287] | 58 |
| Promoter RPG (small) | promoters | minimaxQuiescence d2 | +35 [-13, 84] | 120 |
| Cyborg RPG (small) | cyborgs | minimaxQuiescence d2 | +375 [289, 522] | 58 |
| Natural Classic (medium) | classic | minimaxQuiescence d2 | +276 [205, 374] | 57 |
| **Promoters Natural (medium)** | promoters | minimaxAlphaBeta d4 | **-283** [-374, -216] | 58 |
| Best bot till now (HoF) | cyborgs | minimaxDeep d3 | +76 [18, 139] | 120 |
| winningKiborg (HoF) | cyborgs | minimaxDeep d3 | +58 [6, 114] | 103 |
| Cyborgs true master (HoF) | cyborgs | minimaxAlphaBeta d3 | +80 [25, 139] | 107 |
| **Threat Generating Promoter (HoF)** | promoters | minimaxAlphaBetaBudget d2 | **-226** [-358, -135] | 56 |
| Bot-VLP93H (HoF) | classic | minimaxAlphaBeta d3 | +492 [355, 2400] | 54 |
| **promo (HoF)** | promoters | minimaxAlphaBeta d3 | **-439** [-1053, -307] | 55 |
| only Bug (HoF) | bug | principalVariationSearch d3 | +250 [175, 353] | 60 |
| **Napraih medieval da staa (HoF)** | medieval | minimaxQuiescence d3 | **-69** [-138, -5] | 56 |

**The challenger beats 13 of 17 and loses to 4.** Checked, not a test artefact:
separate worker per side still -260; 4x the time (2 s/move) still -191 against
Threat Generating Promoter (which uses only ~44 ms/move). Recorded games show
the cause: the enemy Dragons (rook + knight, value 8, up to three in a
Promoters army) close in on the challenger's king in its corner, and the
challenger only sees the mate once it is forced. The winning bots use
king-tropism / threat-generation evaluation terms; **the challenger's
evaluation has no king-safety term.** That is the next thing to fix.

## Phase 6 tools

* `node tools/ai/hook-audit.js --md tools/ai/data/hook-audit.md` — per piece:
  leaked globals, data fields the search copy drops, board/RNG/setTimeout use,
  royal-by-value rule. Found: classic Pawn leaks the global `direction`
  (old-bot behaviour, unchanged); the challenger's position copy dropped the
  Northern King / Plague Doctor death ranks (fixed: the copy now keeps every
  data field). The "value >= 100 is royal" rule holds for all 57 pieces.
* `node tools/ai/puzzles.js check --bot <bot>` — 54 puzzles (39 tactics, 15
  forced wins) over 18 race pairs, built with `puzzles.js build`. The oracle is
  the challenger's own exact search at depth 3, so the suite is biased towards
  the challenger's evaluation: compare bots with care.
* `node tools/ai/blunders.js --bot <bot>` — blunder rate against the oracle,
  worst positions, moving pieces.
* `node tools/ai/mate-cert.js` — K + X vs K for every piece, with and without
  the squeeze. "Certified by play" (4 random starts each, all mated):
  Rook, Queen, King-like, Goliath Bug, Spider, Brain Bug, Horse, Dragon, Cute
  Cat, Fat Cat, Scary Cat. This is a sample, not a tablebase proof.

## Decisions waiting for you

1. Mates go-live: turn on `mateSqueeze` (endgame only) for level 201?
2. Shroom siege term (`siege`): measured neutral in the unit positions; turn on?
3. Step 10 (COOP/COEP headers) and step 13 (evolution tunes the challenger).
4. Draw rules (the game has no repetition draw; the challenger only avoids
   repeating), Kolba / Blind Cat lose conditions.
5. Merge / push: nothing is pushed; `llm-test-branch` is the old snapshot.

## Known limits

* Quiescence has no check handling; the exchange check asks "is the square
  attacked", not "can it legally recapture".
* Custom `afterEnemyPlayerMove` hooks are only simulated when a side has no
  legal move.
* No legal move: the worker sends no reply (same as the old levels).
