// Game library checks (src/library.js and the plan items it feeds in src/profile.js) — run with:
//   node chess/tests/library.test.js
const R = require("../src/rules.js"), V = require("../src/review.js"), M = require("../src/motifs.js"), F = require("../src/profile.js");
const L = require("../src/library.js");
global.self = global; require("../src/openings-data.js");
const book = require("../src/openings.js").create(R, global.CHESS_OPENINGS_DATA);
let pass = 0, fail = 0;
function check(name, cond, detail) { if (cond) pass++; else fail++; console.log((cond ? "ok   " : "FAIL ") + name + (detail !== undefined ? "  → " + detail : "")); }
const DAY = 86400000, NOW = Date.UTC(2026, 11, 16, 12);

// ---------------------------------------------------------------- reading PGN
const LICHESS = `[Event "rated rapid game"]
[Site "https://lichess.org/game/k4lEA1N1"]
[Date "2026.12.16"]
[White "RoadeRor"]
[Black "Thibault"]
[Result "1-0"]
[UTCDate "2026.12.16"]
[WhiteElo "1827"]
[BlackElo "1815"]
[Variant "Standard"]
[TimeControl "600+0"]
[ECO "B30"]
[Opening "Sicilian Defense: Old Sicilian"]

1. e4 { [%clk 0:10:00] } 1... c5 { [%clk 0:10:00] } 2. Nf3 { [%clk 0:09:57] } 2... Nc6 { [%clk 0:09:57] } 3. c3 { [%clk 0:09:55] } 3... d6 { [%clk 0:09:54] } 1-0
`;
const CHESSCOM = `[Event "Live Chess"]
[Site "Chess.com"]
[Date "2024.01.31"]
[White "Snowflake"]
[Black "Hikaru"]
[Result "0-1"]
[TimeControl "180"]
[Link "https://www.chess.com/game/live/19843163"]

1. e4 {[%clk 0:03:00]} 1... g6 {[%clk 0:03:00]} 2. d4 {[%clk 0:02:58.8]} 2... Bg7 {[%clk 0:02:59.5]} 0-1
`;
const VARIATIONS = `[Event "Annotated"]
[White "A"]
[Black "B"]
[Result "1/2-1/2"]

1. e4 e5 (1... c5 2. Nf3 {Open Sicilian} (2. c3)) 2. Nf3 $1 Nc6 3. Bb5 a6 {Morphy} 4. Ba4 Nf6 5. O-O Be7 1/2-1/2
`;
const VARIANT = `[Event "Fun"]
[White "A"]
[Black "B"]
[Variant "Atomic"]
[Result "*"]

1. e4 e5 *
`;
const ILLEGAL = `[Event "Broken"]
[White "A"]
[Black "B"]
[Result "*"]

1. e4 e5 2. Ke2 Ke7 3. Qh8 *
`;
const file = [LICHESS, CHESSCOM, VARIATIONS, VARIANT, ILLEGAL].join("\n\n");

check("splitPGN finds five games", L.splitPGN(file).length === 5, L.splitPGN(file).length);
check("splitPGN: one game without tags", L.splitPGN("1. e4 e5 2. Nf3 *").length === 1);
const read = L.readGames(R, file, "file", ["thibault", "HIKARU"], NOW);
check("readGames: three games, two errors", read.games.length === 3 && read.errors.length === 2, read.games.length + "/" + read.errors.length);
check("a variant game is refused by name", /Atomic/.test(read.errors[0].error), read.errors[0].error);
check("an illegal move is reported with its number", /^move 3\. Qh8/.test(read.errors[1].error) && read.errors[1].n === 5, read.errors[1].error);
const [li, cc, an] = read.games;
check("tags are read (names, ratings, date, time control)", li.white === "RoadeRor" && li.welo === 1827 && li.belo === 1815 && li.date === "2026.12.16" && li.tc === "600+0");
check("names match without case: Thibault is Black", li.side === "b");
check("Chess.com: Hikaru is Black, the game's own link is the site", cc.side === "b" && /chess\.com\/game\/live/.test(cc.site));
check("moves are stored as UCI", li.moves === "e2e4 c7c5 g1f3 b8c6 c2c3 d7d6", li.moves);
check("clocks per ply, decimals kept", JSON.stringify(li.clocks) === "[600,600,597,597,595,594]" && cc.clocks[2] === 178.8, JSON.stringify(cc.clocks));
check("variations, comments and NAGs leave the main line", an.moves.split(" ").length === 10 && !an.clocks && an.side === null);
check("the same game gets the same id", L.readGames(R, LICHESS, "lichess", [], NOW).games[0].id === li.id);
check("a different game gets a different id", li.id !== cc.id && cc.id !== an.id);
check("clocks of a game with variations count main-line moves only",
  JSON.stringify(L.readClocks("1. e4 {[%clk 0:01:00]} (1. d4 {[%clk 0:00:01]}) 1... e5 {[%clk 0:00:59]} *")) === "[60,59]");
// the fast SAN reader agrees with the rules' own parser
let same = true;
["1. Nf3 Nf6 2. Nc3 Nc6 3. Nd5 Nd4 4. Nxf6+ gxf6 5. Nxd4 *", "1. e4 d5 2. exd5 c6 3. dxc6 Qb6 4. cxb7 Bd7 5. bxa8=Q *",
 "1. d4 e5 2. d5 c5 3. dxc6 *", "[FEN \"4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1\"]\n\n1. O-O-O Kf7 2. Rh7+ Kg6 *",
 "[FEN \"1k6/8/8/8/8/8/K7/R6R w - - 0 1\"]\n\n1. Rad1 Kc7 2. Rh2 *", "[FEN \"1k6/8/8/R7/8/8/8/R3K3 w - - 0 1\"]\n\n1. R1a3 Kc7 2. R5a4 *"].forEach(t => {
  const a = R.parsePGN(t), b = L.parseGame(R, t);
  if (a.error || b.error || a.moves.map(R.toUCI).join(" ") !== b.ucis.join(" ")) same = false;
});
check("fast SAN reader = rules.parsePGN (disambiguation, promotion, en passant, castling)", same);
check("PGN out and in again keeps the moves", L.readGames(R, L.toPGN(R, li), "file", [], NOW).games[0].moves === li.moves);

// ---------------------------------------------------------------- helpers
check("speed: 600+0 rapid, 180 blitz, 60+1 bullet, 1800+20 classical, 1/86400 correspondence",
  L.speed("600+0") === "rapid" && L.speed("180") === "blitz" && L.speed("60+1") === "bullet" && L.speed("1800+20") === "classical" && L.speed("1/86400") === "correspondence");
check("score from your side", L.score({ side: "w", result: "1-0" }) === 1 && L.score({ side: "b", result: "1-0" }) === 0 && L.score({ side: "b", result: "1/2-1/2" }) === 0.5 && L.score({ side: null, result: "1-0" }) === null);
check("parseNames splits on commas and new lines", L.parseNames(" a, b\nc;; ").join("|") === "a|b|c");
check("evaluations pack and unpack (mate in 3 for Black, mated)", L.unpackEval(L.packEval(V.fromEngine({ mate: 3 }, "b"))).mate === -3 && L.unpackEval(-100000).over && L.unpackEval(35).cp === 35);
check("phase: start is opening, kings and rooks an endgame",
  L.phase(R.fromFEN(R.START_FEN), 0) === "o" && L.phase(R.fromFEN(R.START_FEN), 30) === "m" && L.phase(R.fromFEN("4k3/r7/8/8/8/8/R7/4K3 w - - 0 1"), 3) === "e");
const named = L.nameOpening(R, book, { startFen: R.START_FEN, moves: "e2e4 c7c5 g1f3 d7d6 d2d4 c5d4 f3d4 g8f6 b1c3 a7a6" });
check("openings are named from the catalogue", /^Sicilian Defense: Najdorf/.test(named.opening), named.opening);

// ---------------------------------------------------------------- analysis of a game
// 1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6?? 4. Qxf7# with made-up evaluations
const scholar = { startFen: R.START_FEN, moves: "e2e4 e7e5 d1h5 b8c6 f1c4 g8f6 h5f7", side: "b", src: "file", date: "2026.12.10", result: "1-0" };
const rp = L.replay(R, scholar);
const evs = [30, 30, 0, 0, 0, 0, 99999, 100000].map(c => L.unpackEval(c));
const bests = ["e2e4", "e7e5", "d1h5", "b8c6", "f1c4", "g7g6", "h5f7", null];
scholar.an = L.buildAnalysis({ R, V, M, F, book }, scholar, rp.positions, rp.ucis, evs, bests, 12, NOW);
check("analysis: Nf6 is Black's blunder", scholar.an.kinds[5] === "blunder", scholar.an.kinds.join(","));
check("analysis: the blunder allowed mate in one", scholar.an.mis.length === 1 && scholar.an.mis[0].ply === 5 && scholar.an.mis[0].allowed.indexOf("mateIn1") >= 0, JSON.stringify(scholar.an.mis));
check("analysis: phases stored per ply", scholar.an.ph === "ooooooo");
check("analysis: the blunder becomes a review puzzle", (() => { const pz = L.mistakePuzzles(R, F, scholar, 2, 1500); return pz.length === 1 && pz[0][2] === "f1c4 g7g6" && pz[0][4].indexOf("yourGame") >= 0; })());
const white = Object.assign({}, scholar, { side: "w", an: JSON.parse(JSON.stringify(scholar.an)) });
L.refreshMistakes({ R, M, F }, white);
check("refreshMistakes: as White there's no mistake of yours", white.an.mis.length === 0);

// ---------------------------------------------------------------- insights over a made-up library
// make an analysed record: moves from a line, evaluations given per ply (White's view, centipawns)
function rec(o) {
  const r = Object.assign({ startFen: R.START_FEN, src: "lichess", added: NOW, tc: "600+0", white: "me", black: "you", clocks: null }, o);
  const n = r.moves.split(" ").length, ev = o.ev || new Array(n + 1).fill(20);
  r.an = { d: 12, ev: ev, best: new Array(n + 1).fill(null), kinds: o.kinds || new Array(n).fill("good"), acc: { w: 80, b: 80 },
    ph: o.ph || new Array(n).fill("m").map((x, i) => i < 20 ? "o" : x).join(""), mis: o.mis || [], t: NOW };
  r.id = "t" + Math.random().toString(36).slice(2);
  L.nameOpening(R, book, r);
  return r;
}
const LONG = "e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 c2c3 g8f6 d2d3 d7d6 e1g1 e8g8 f1e1 a7a6 b2b4 c5a7 a2a4 h7h6 b1d2 c8e6 c4e6 f7e6 d2f1 d8e8";
const SIC = "e2e4 c7c5 g1f3 d7d6 d2d4 c5d4 f3d4 g8f6 b1c3 a7a6 c1g5 e7e6 f2f4 f8e7 d1f3 d8c7 e1c1 b8d7 g2g4 b7b5 g5f6 d7f6 g4g5 f6d7";
const lib = [];
// as White, Italian: 6 games, scoring well
for (let i = 0; i < 6; i++) lib.push(rec({ moves: LONG, side: "w", result: i < 5 ? "1-0" : "1/2-1/2", date: "2026.12.0" + (i + 1) }));
// as Black, Sicilian: 5 games, losing, worse after 12 moves, early mistakes allowing forks
for (let i = 0; i < 5; i++) {
  const ev = new Array(25).fill(150);
  lib.push(rec({ moves: SIC, side: "b", white: "you", black: "me", result: "1-0", date: "2026.12.1" + i, ev: ev,
    kinds: new Array(24).fill("good").map((k, j) => j === 9 ? "mistake" : k), mis: [{ ply: 9, kind: "mistake", allowed: ["fork"], missed: [] }] }));
}
// two games where Black (you) was winning and didn't win
for (let i = 0; i < 2; i++) {
  const ev = new Array(25).fill(-50); for (let j = 13; j < 25; j++) ev[j] = -600;
  lib.push(rec({ moves: SIC, side: "b", white: "you", black: "me", result: "1/2-1/2", date: "2026.11.2" + i, ev: ev }));
}
// endgame trouble in the Italian games: mistakes in the endgame plies
lib.slice(0, 6).forEach(r => {
  r.an.ph = r.an.ph.slice(0, 8) + "e".repeat(16);
  r.an.kinds = r.an.kinds.map((k, j) => j === 20 || j === 22 ? "mistake" : k);
});
// time trouble: clocks in the Sicilian games, the mistake at 20 seconds
lib.slice(6, 11).forEach(r => { r.clocks = new Array(24).fill(400); r.clocks[9] = 20; });
// not yours
lib.push(rec({ moves: LONG, side: null, result: "0-1", white: "x", black: "y" }));
// played here: left out of the tactics
lib.push(rec({ moves: LONG, side: "w", src: "played", result: "1-0", mis: [{ ply: 20, kind: "blunder", allowed: ["skewer"], missed: [] }] }));

const ins = L.insights({ R, V }, lib, { now: NOW });
check("insights: counts", ins.games === 15 && ins.mine === 14 && ins.analysed === 14, ins.games + "/" + ins.mine + "/" + ins.analysed);
check("insights: results by colour", ins.colours.w.n === 7 && ins.colours.b.n === 7 && ins.colours.b.l === 5 && ins.colours.b.d === 2);
const sic = ins.openings.find(o => o.side === "b" && o.name === "Sicilian Defense"), ita = ins.openings.find(o => o.side === "w" && o.name === "Italian Game");
check("insights: openings named and grouped by family", !!sic && !!ita, ins.openings.map(o => o.side + " " + o.name + " " + o.n).join("; "));
check("insights: the Sicilian costs you, the Italian doesn't", sic && sic.weak && ita && !ita.weak, sic && sic.pain.toFixed(2));
check("insights: the usual line of an opening", sic && sic.line === SIC.split(" ").slice(0, 8).join(" "));
check("insights: endgame is the weakest phase", ins.phases.e.errPer100 > ins.phases.o.errPer100 && ins.phases.e.errPer100 > ins.phases.m.errPer100);
check("insights: two missed wins found, at your move", ins.convert.chances === 2 && ins.convert.missed.length === 2 && ins.convert.missed[0].ply === 13 && /\sb\s/.test(ins.convert.missed[0].fen), JSON.stringify(ins.convert.missed[0]));
check("insights: time trouble share", ins.time && ins.time.inTrouble === 5 && ins.time.errors === 5, JSON.stringify(ins.time));
check("insights: tactics weigh imported games only", ins.themes.fork && !ins.themes.skewer && ins.W > 5 && ins.W < 12, ins.W);
const kinds = ins.focus.map(f => f.kind);
check("focus: has tactic, opening, phase, convert and time", ["theme", "opening", "phase", "convert", "time"].every(k => kinds.includes(k)), kinds.join(","));
check("focus: sorted by weight", ins.focus.every((f, i) => !i || ins.focus[i - 1].weight >= f.weight));
const older = L.insights({ R, V }, lib, { now: NOW + 120 * DAY });
check("tactics fade: four months later the games weigh a quarter", Math.abs(older.W / ins.W - 0.25) < 0.02, (older.W / ins.W).toFixed(3));
const sum = L.summary(ins, NOW);
check("summary: compact and JSON-safe", JSON.stringify(sum).length < 4000 && sum.focus.find(f => f.kind === "convert").positions[0].fen);

// ---------------------------------------------------------------- the weekly plan from the library
let prof = F.fresh(); prof.library = sum;
const st = F.themeStats(prof, { themes: {} }, NOW), fork = st.find(e => e.theme === "fork");
check("themeStats: forks from your games count as a weakness", fork && fork.libRate > 0.3 && fork.score >= 0.12, fork && fork.score.toFixed(2));
const lessons = []; global.self.CHESS_COURSE || require("../course/course.js");
global.CHESS_COURSE.levels.forEach(lv => lv.lessons.forEach(l => lessons.push(l.id)));
const plan = F.makePlan(prof, { themes: {} }, lessons, {}, NOW);
const pk = plan.items.map(i => i.kind);
check("plan: puzzles on forks, the Sicilian, winning positions", plan.items.some(i => i.kind === "puzzles" && i.theme === "fork") && pk.includes("opening") && pk.includes("convert"), pk.join(","));
const op = plan.items.find(i => i.kind === "opening"), lesson = plan.items.find(i => i.kind === "lesson");
check("plan: the opening item is the Sicilian as Black, with its course lesson", op.side === "b" && op.name === "Sicilian Defense" && lesson.lesson === "sicilian", lesson && lesson.lesson);
const doneSic = F.makePlan(prof, { themes: {} }, lessons, { sicilian: true }, NOW).items.find(i => i.kind === "lesson");
check("plan: with the Sicilian lesson done, an endgame lesson", F.PHASE_LESSONS.e.includes(doneSic.lesson), doneSic.lesson);
// progress: a game in the line as Black, and one from a winning position
const conv = plan.items.find(i => i.kind === "convert");
prof.games.push({ t: NOW, side: "b", moves: SIC, startFen: R.START_FEN, result: "0-1", opening: "Sicilian Defense: Najdorf Variation" });
prof.games.push({ t: NOW, side: "b", moves: "", startFen: conv.positions[0].fen, result: "0-1" });
prof.games.push({ t: NOW - 10 * DAY, side: "b", moves: SIC, startFen: R.START_FEN, result: "0-1" });
const prog = F.planProgress(prof, plan, {}, NOW);
check("planProgress: this week's Sicilian and winning-position games count", prog[plan.items.indexOf(op)] === 1 && prog[plan.items.indexOf(conv)] === 1, prog.join(","));
check("plan without a library is unchanged", !F.makePlan(F.fresh(), { themes: {} }, lessons, {}, NOW).items.some(i => i.kind === "opening" || i.kind === "convert"));

console.log(pass + "/" + (pass + fail) + " checks passed");
process.exit(fail ? 1 : 0);
