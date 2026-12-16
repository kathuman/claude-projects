/*
 * library.js — your games: reading PGN files (one game or thousands), the stored game record, the
 * analysis kept with it, and what a collection of analysed games says about how you play. Browser + Node.
 * The records live in IndexedDB (src/gamestore.js); this file has no storage of its own.
 *
 *   record   { id, white, black, welo, belo, date, event, site, result, tc, termination, eco, opening,
 *              startFen, moves (UCI, space-separated), clocks (seconds left after each ply, or null),
 *              src: "played" | "lichess" | "chesscom" | "file" | "paste", added, side ("w" | "b" | null), an }
 *   an       the analysis { d (depth), ev (White's view in centipawns, mates packed as in review.js),
 *              best (engine move per position), kinds (grade per move), acc { w, b }, ph (phase per ply:
 *              o, m, e), mis (mistakes of the side you played, with the tactic they allowed or missed), t }
 *
 * The insights are only about the games where you are one of the players (side set): your results by
 * colour and speed, your openings, your accuracy in each phase, winning positions you didn't win, time
 * trouble and the tactics behind your mistakes. They end in a ranked list of what to train ("focus").
 */
(function (root, factory) {
  if (typeof module !== "undefined" && module.exports) module.exports = factory();
  else root.ChessLibrary = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  var DAY = 86400000, MATE_CP = 100000;

  // ---------------------------------------------------------------- reading PGN
  // A file with many games: a new game starts at a tag line after movetext (or at the first tag line).
  function splitPGN(text) {
    var lines = String(text).replace(/^﻿/, "").replace(/\r\n?/g, "\n").split("\n"), out = [], cur = [], inMoves = false;
    lines.forEach(function (line) {
      var isTag = /^\s*\[\w+\s+".*"\]\s*$/.test(line);
      if (isTag && inMoves) { out.push(cur.join("\n")); cur = []; inMoves = false; }
      if (!isTag && line.trim()) inMoves = true;
      cur.push(line);
    });
    if (cur.join("").trim()) out.push(cur.join("\n"));
    return out.filter(function (g) { return /\S/.test(g.replace(/^\s*\[.*\]\s*$/gm, "")) || /\[FEN /.test(g); });
  }
  function hms(s) {
    var p = s.split(":").map(Number);
    return p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p.length === 2 ? p[0] * 60 + p[1] : p[0];
  }
  // [%clk h:mm:ss] after each main-line move: the mover's time left. Returns an array per ply, or null.
  function readClocks(text) {
    var body = String(text).replace(/\r/g, "").replace(/^\s*\[.*\]\s*$/gm, " ");
    var tokens = body.match(/\{[^}]*\}|\(|\)|[^\s{}()]+/g) || [], depth = 0, n = -1, clocks = [], any = false;
    tokens.forEach(function (t) {
      if (t === "(") { depth++; return; }
      if (t === ")") { depth = Math.max(0, depth - 1); return; }
      if (depth) return;
      if (t[0] === "{") {
        var m = /\[%clk\s+([\d:.]+)\]/.exec(t);
        if (m && n >= 0) { clocks[n] = Math.round(hms(m[1]) * 10) / 10; any = true; }
        return;
      }
      if (t[0] === ";" || t[0] === "$" || /^(1-0|0-1|1\/2-1\/2|\*)$/.test(t)) return;
      t = t.replace(/^\d+\.+/, "");
      if (t && !/^\.+$/.test(t)) n++;
    });
    if (!any) return null;
    for (var i = 0; i <= n; i++) if (clocks[i] == null) clocks[i] = null;
    return clocks.slice(0, n + 1);
  }

  function hash(s, seed) {
    var h = seed >>> 0;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return h.toString(36);
  }
  function gameId(rec) {
    var s = [rec.site || "", rec.white, rec.black, rec.date, rec.startFen, rec.moves].join("|");
    return "g" + hash(s, 2166136261) + hash(s, 374761393);
  }
  function clean(v) { return v == null || v === "?" || v === "????.??.??" || v === "-" ? "" : String(v); }

  // A SAN move matched against the legal moves once (R.parseMove writes every legal move out as SAN, which
  // is slow over thousands of games); anything unusual falls back to R.parseMove.
  var SAN = /^([NBRQK])?([a-h])?([1-8])?x?([a-h][1-8])(?:=?([NBRQ]))?$/;
  function sanMove(R, pos, token) {
    var t = token.replace(/[+#!?]+$/, "").replace(/0/g, "O"), legal = R.legalMoves(pos), hit = null, n = 0;
    if (t === "O-O" || t === "O-O-O") { legal.forEach(function (m) { if (m[4] === t) { hit = m; n++; } }); return n === 1 ? hit : R.parseMove(pos, token); }
    var x = SAN.exec(t);
    if (!x) return R.parseMove(pos, token);
    var piece = x[1] || "P", fc = x[2] ? R.FILES.indexOf(x[2]) : -1, fr = x[3] ? 8 - +x[3] : -1, to = R.parseSquare(x[4]), promo = x[5] || null;
    legal.forEach(function (m) {
      if (m[2] !== to[0] || m[3] !== to[1] || pos.board[m[0]][m[1]].toUpperCase() !== piece) return;
      if ((fc >= 0 && m[1] !== fc) || (fr >= 0 && m[0] !== fr)) return;
      if ((m[4] === "promo") !== !!promo || (promo && m[5] !== promo)) return;
      hit = m; n++;
    });
    return n === 1 ? hit : R.parseMove(pos, token);
  }
  // the main line of one game, like R.parsePGN but without writing SAN back: { tags, startFen, ucis, result } or { error }
  function parseGame(R, text) {
    var tags = {}, body = String(text).replace(/\r/g, "");
    body = body.replace(/^\s*\[(\w+)\s+"((?:[^"\\]|\\.)*)"\]\s*$/gm, function (_, k, v) { tags[k] = v.replace(/\\(.)/g, "$1"); return ""; });
    body = body.replace(/\{[^}]*\}/g, " ").replace(/;[^\n]*/g, " ");
    var prev;
    do { prev = body; body = body.replace(/\([^()]*\)/g, " "); } while (body !== prev);
    body = body.replace(/\$\d+/g, " ");
    var startFen = tags.FEN || R.START_FEN, loaded = R.loadFEN(startFen);
    if (loaded.error) return { tags: tags, error: "the starting position (FEN tag): " + loaded.error };
    var pos = loaded.pos, ucis = [], result = tags.Result || "*", tokens = body.split(/\s+/).filter(Boolean);
    for (var i = 0; i < tokens.length; i++) {
      var t = tokens[i];
      if (/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t)) { result = t; continue; }
      t = t.replace(/^\d+\.+/, "");
      if (!t || /^\.+$/.test(t)) continue;
      var m = sanMove(R, pos, t);
      if (!m) return { tags: tags, error: "move " + pos.fullmove + (pos.turn === "w" ? ". " : "... ") + t + " is not legal here" };
      ucis.push(R.toUCI(m));
      pos = R.play(pos, m);
    }
    return { tags: tags, startFen: startFen, ucis: ucis, result: result };
  }

  // One game's text -> a record, or { error }. src says where it came from; names are your user names.
  function fromPGN(R, text, src, names, now) {
    var g = parseGame(R, text), t = g.tags || {};
    if (t.Variant && !/^(standard|from position)$/i.test(t.Variant)) return { error: "a " + t.Variant + " game (only standard chess is supported)" };
    if (g.error) return { error: g.error };
    if (!g.ucis.length) return { error: "a game without moves" };
    var ucis = g.ucis;
    var clocks = readClocks(text);
    if (clocks && clocks.length !== ucis.length) clocks = null;
    var rec = {
      white: clean(t.White), black: clean(t.Black), welo: parseInt(t.WhiteElo, 10) || null, belo: parseInt(t.BlackElo, 10) || null,
      date: clean(t.UTCDate || t.Date).replace(/\.\?\?/g, ""), event: clean(t.Event), site: clean(t.Site), result: g.result || "*",
      tc: clean(t.TimeControl), termination: clean(t.Termination), eco: clean(t.ECO), opening: clean(t.Opening),
      startFen: g.startFen, moves: ucis.join(" "), clocks: clocks, src: src || "file", added: now || Date.now(), side: null, an: null
    };
    if (/chess\.com/i.test(rec.site) && t.Link) rec.site = t.Link;
    rec.side = sideOf(rec, names);
    rec.id = gameId(rec);
    return rec;
  }
  // every game in a text: { games, errors: [{ n, error, title }] }
  function readGames(R, text, src, names, now) {
    var games = [], errors = [];
    splitPGN(text).forEach(function (g, i) {
      var r = fromPGN(R, g, src, names, now);
      if (r.error) {
        var w = /\[White\s+"([^"]*)"/.exec(g), b = /\[Black\s+"([^"]*)"/.exec(g);
        errors.push({ n: i + 1, error: r.error, title: w || b ? (w ? w[1] : "?") + " – " + (b ? b[1] : "?") : "" });
      } else games.push(r);
    });
    return { games: games, errors: errors };
  }
  // the record as PGN again (for export), with its clock comments dropped
  function toPGN(R, rec) {
    var pos = R.fromFEN(rec.startFen), sans = [];
    rec.moves.split(" ").filter(Boolean).forEach(function (u) { var m = R.fromUCI(pos, u); sans.push(R.toSAN(pos, m)); pos = R.play(pos, m); });
    var tags = { Event: rec.event || "?", Site: rec.site || "?", Date: rec.date || "????.??.??", White: rec.white || "?", Black: rec.black || "?" };
    if (rec.welo) tags.WhiteElo = String(rec.welo);
    if (rec.belo) tags.BlackElo = String(rec.belo);
    if (rec.tc) tags.TimeControl = rec.tc;
    if (rec.eco) tags.ECO = rec.eco;
    if (rec.opening) tags.Opening = rec.opening;
    if (rec.termination) tags.Termination = rec.termination;
    return R.toPGN({ tags: tags, startFen: rec.startFen, sans: sans, result: rec.result });
  }

  // ---------------------------------------------------------------- who you are, how fast, how it went
  function norm(s) { return String(s || "").trim().toLowerCase(); }
  function sideOf(rec, names) {
    var list = (names || []).map(norm).filter(Boolean);
    if (!list.length) return null;
    var w = list.indexOf(norm(rec.white)) >= 0, b = list.indexOf(norm(rec.black)) >= 0;
    return w && !b ? "w" : b && !w ? "b" : null;
  }
  function parseNames(text) {
    return String(text || "").split(/[,;\n]/).map(function (s) { return s.trim(); }).filter(Boolean);
  }
  // Lichess's estimate: base + 40 × increment, in seconds
  function speed(tc) {
    if (!tc) return "unknown";
    if (/^-$|\//.test(tc)) return "correspondence";
    var m = /^(\d+)(?:\+(\d+))?$/.exec(tc);
    if (!m) return "unknown";
    var est = +m[1] + 40 * (+m[2] || 0);
    return est < 180 ? "bullet" : est < 480 ? "blitz" : est < 1500 ? "rapid" : "classical";
  }
  function baseSeconds(tc) { var m = /^(\d+)/.exec(tc || ""); return m && !/\//.test(tc) ? +m[1] : null; }
  // your score in the game: 1, 0.5, 0, or null (unfinished, or not your game)
  function score(rec) {
    if (!rec.side || rec.result === "*") return null;
    if (rec.result === "1/2-1/2") return 0.5;
    return (rec.result === "1-0") === (rec.side === "w") ? 1 : 0;
  }
  function gameTime(rec) {
    var m = /^(\d{4})\.(\d\d)\.(\d\d)/.exec(rec.date || "");
    return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : rec.added || 0;
  }
  function opponentName(rec) { return rec.side === "w" ? rec.black : rec.side === "b" ? rec.white : ""; }

  // ---------------------------------------------------------------- positions, phases, analysis
  function replay(R, rec) {
    var pos = R.fromFEN(rec.startFen), positions = [R.clonePos(pos)], ucis = rec.moves.split(" ").filter(Boolean);
    ucis.forEach(function (u) { pos = R.play(pos, R.fromUCI(pos, u)); positions.push(R.clonePos(pos)); });
    return { positions: positions, ucis: ucis };
  }
  // the phase of a position: the first ten moves are the opening (unless it's already an endgame);
  // six or fewer queens, rooks, bishops and knights left in all is an endgame
  function phase(pos, ply) {
    var pieces = 0;
    pos.board.forEach(function (row) { row.forEach(function (p) { if (p && /[qrbnQRBN]/.test(p)) pieces++; }); });
    return pieces <= 6 ? "e" : ply < 20 ? "o" : "m";
  }
  function packEval(ev) { return Math.round(ev.cp); }
  function unpackEval(cp) {
    var a = Math.abs(cp);
    if (a >= MATE_CP / 2) { var n = MATE_CP - a; return n === 0 ? { cp: cp, mate: null, over: true } : { cp: cp, mate: (cp > 0 ? 1 : -1) * n }; }
    return { cp: cp, mate: null };
  }
  // deps: { R, V (review.js), M (motifs.js), F (profile.js), book (openings, optional) }
  // evals: n + 1 evaluations ({ cp, mate } White's view), best: the engine move in each position
  function buildAnalysis(deps, rec, positions, ucis, evals, best, depth, now) {
    var R = deps.R, V = deps.V, inBook = !!deps.book && rec.startFen === R.START_FEN;
    var moves = ucis.map(function (u, i) {
      inBook = inBook && deps.book.inBook(positions[i], u);
      return { uci: u, best: best[i], mover: positions[i].turn, book: inBook };
    });
    var rv = V.review(evals, moves), kinds = rv.moves.map(function (g) { return g.kind; });
    var data = { positions: positions, evals: evals, best: best, kinds: kinds }, mis = [];
    (rec.side ? [rec.side] : ["w", "b"]).forEach(function (s) { mis = mis.concat(deps.F.gameMistakes(R, deps.M, data, ucis, s)); });
    mis.sort(function (a, b) { return a.ply - b.ply; });
    var ph = positions.slice(0, ucis.length).map(function (p, i) { return phase(p, i); }).join("");
    if (!rec.opening && deps.book && rec.startFen === R.START_FEN) { var o = deps.book.opening(positions); if (o) { rec.opening = o.name; rec.eco = rec.eco || o.eco; } }
    return { d: depth, ev: evals.map(packEval), best: best.slice(0, ucis.length + 1), kinds: kinds,
      acc: { w: rv.w.accuracy, b: rv.b.accuracy }, ph: ph, mis: mis, t: now || Date.now() };
  }
  // a stored analysis in the shape profile.js expects
  function reviewData(R, rec) {
    var r = replay(R, rec);
    return { positions: r.positions, ucis: r.ucis, evals: rec.an.ev.map(unpackEval), best: rec.an.best, kinds: rec.an.kinds };
  }
  // after the side changes (you named yourself, or picked a colour): the mistakes again, from the stored
  // evaluations — no engine needed
  function refreshMistakes(deps, rec) {
    if (!rec.an) return rec;
    var d = reviewData(deps.R, rec), mis = [];
    (rec.side ? [rec.side] : ["w", "b"]).forEach(function (s) { mis = mis.concat(deps.F.gameMistakes(deps.R, deps.M, d, d.ucis, s)); });
    rec.an.mis = mis.sort(function (a, b) { return a.ply - b.ply; });
    return rec;
  }
  // the opening's name from the catalogue (the first twenty moves are enough)
  function nameOpening(R, book, rec) {
    if (!book || rec.startFen !== R.START_FEN) return rec;
    var pos = R.fromFEN(rec.startFen), positions = [pos], ucis = rec.moves.split(" ");
    for (var i = 0; i < ucis.length && i < 40; i++) { pos = R.play(pos, R.fromUCI(pos, ucis[i])); positions.push(pos); }
    var o = book.opening(positions);
    if (o) { rec.opening = o.name; rec.eco = o.eco; }
    return rec;
  }
  // your mistakes in an analysed game as review puzzles (blunders first, at most max)
  function mistakePuzzles(R, F, rec, max, rating) {
    if (!rec.an || !rec.side) return [];
    var d = reviewData(R, rec);
    return rec.an.mis.filter(function (m) { return d.positions[m.ply].turn === rec.side; })
      .sort(function (a, b) { return (b.kind === "blunder") - (a.kind === "blunder") || a.ply - b.ply; })
      .slice(0, max).map(function (m) { return F.mistakePuzzle(R, d, d.ucis, m, rating); }).filter(Boolean);
  }

  // ---------------------------------------------------------------- insights
  function family(name) { return String(name || "").split(":")[0].trim(); }
  function pct(x) { return Math.round(100 * x); }
  // deps: { R, V }; records: the whole library; opts: { now }
  function insights(deps, records, opts) {
    var R = deps.R, V = deps.V, now = (opts && opts.now) || Date.now();
    var mine = records.filter(function (r) { return r.side; }), an = mine.filter(function (r) { return r.an; });
    var out = { games: records.length, mine: mine.length, analysed: an.length, results: {}, colours: {}, speeds: {},
      openings: [], phases: {}, convert: { chances: 0, won: 0, missed: [] }, time: null, themes: {}, W: 0, focus: [] };

    // results by colour and by speed
    function tally(map, k, s) { var e = map[k] || (map[k] = { n: 0, pts: 0, w: 0, d: 0, l: 0 }); e.n++; e.pts += s; e[s === 1 ? "w" : s === 0 ? "l" : "d"]++; }
    mine.forEach(function (r) {
      var s = score(r); if (s == null) return;
      tally(out.colours, r.side, s); tally(out.speeds, speed(r.tc), s); tally(out.results, "all", s);
    });
    var overall = {};
    ["w", "b"].forEach(function (c) { var e = out.colours[c]; overall[c] = e && e.n ? e.pts / e.n : 0.5; });

    // openings: by your colour and the opening's family
    var ops = {};
    mine.forEach(function (r) {
      var name = family(r.opening) || (r.startFen === R.START_FEN ? "Unnamed opening" : "From a set position");
      var k = r.side + "|" + name, e = ops[k] || (ops[k] = { side: r.side, name: name, n: 0, scored: 0, pts: 0, an: 0, win12: 0, early: 0, lines: {}, ids: [] });
      var s = score(r);
      e.n++; e.ids.push(r.id);
      if (s != null) { e.scored++; e.pts += s; }
      if (r.startFen === R.START_FEN) { var line = r.moves.split(" ").slice(0, 8).join(" "); e.lines[line] = (e.lines[line] || 0) + 1; }
      if (r.an) {
        var at = Math.min(24, r.an.ev.length - 1), sign = r.side === "w" ? 1 : -1;
        e.an++; e.win12 += sign * V.winChance(unpackEval(r.an.ev[at]));
        e.early += r.an.mis.filter(function (m) { return m.ply < 20 && (m.ply % 2 === 0) === (R.fromFEN(r.startFen).turn === r.side); }).length;
      }
    });
    out.openings = Object.keys(ops).map(function (k) {
      var e = ops[k], line = Object.keys(e.lines).sort(function (a, b) { return e.lines[b] - e.lines[a]; })[0] || "";
      e.score = e.scored ? e.pts / e.scored : null;
      e.win12 = e.an ? e.win12 / e.an : null;
      e.earlyRate = e.an ? e.early / e.an : null;
      e.line = line;
      // how much this opening costs you: points below your usual score with that colour, a worse position
      // after twelve moves, and early mistakes
      e.pain = (e.scored ? e.scored * Math.max(0, overall[e.side] - e.score) : 0) + (e.an ? e.an * Math.max(0, -e.win12) * 0.5 + 0.3 * e.early : 0);
      e.weak = e.n >= 3 && e.pain >= 0.75;
      delete e.lines; delete e.pts;
      return e;
    }).sort(function (a, b) { return b.n - a.n; });

    // phases, conversion, time trouble, tactics
    var ph = { o: { moves: 0, acc: 0, err: 0 }, m: { moves: 0, acc: 0, err: 0 }, e: { moves: 0, acc: 0, err: 0 } };
    var tt = { errors: 0, inTrouble: 0, moves: 0, troubleMoves: 0, games: 0 };
    an.forEach(function (r) {
      var a = r.an, first = R.fromFEN(r.startFen).turn, sign = r.side === "w" ? 1 : -1, base = baseSeconds(r.tc);
      var low = base ? Math.max(30, 0.1 * base) : null, clocks = r.clocks && low ? r.clocks : null;
      if (clocks) tt.games++;
      for (var i = 0; i < a.kinds.length; i++) {
        var mover = (i % 2 === 0) === (first === "w") ? "w" : "b";
        if (mover !== r.side) continue;
        var p = ph[a.ph[i]] || ph.m, k = a.kinds[i], err = k === "mistake" || k === "blunder";
        p.moves++; p.acc += V.moveAccuracy(unpackEval(a.ev[i]), unpackEval(a.ev[i + 1]), mover);
        if (err) p.err++;
        if (clocks && clocks[i] != null) {
          var trouble = clocks[i] < low;
          tt.moves++; if (trouble) tt.troubleMoves++;
          if (err) { tt.errors++; if (trouble) tt.inTrouble++; }
        }
      }
      // conversion: the first time you were clearly winning (winning chances +0.5, about three pawns up)
      var s = score(r);
      if (s == null) return;
      for (var j = 0; j < a.ev.length; j++) {
        if (sign * V.winChance(unpackEval(a.ev[j])) >= 0.5) {
          out.convert.chances++;
          if (s === 1) out.convert.won++;
          else {
            var pj = j; while (pj < a.kinds.length && ((pj % 2 === 0) === (first === "w") ? "w" : "b") !== r.side) pj++;
            if (pj < a.kinds.length) out.convert.missed.push({ id: r.id, ply: pj, fen: convertFen(R, r, pj), side: r.side, result: r.result,
              ev: a.ev[pj], t: gameTime(r), opp: opponentName(r) });
          }
          break;
        }
      }
    });
    out.convert.missed.sort(function (a, b) { return b.t - a.t; });
    Object.keys(ph).forEach(function (k) {
      var p = ph[k];
      out.phases[k] = { moves: p.moves, accuracy: p.moves ? p.acc / p.moves : null, errPer100: p.moves ? 100 * p.err / p.moves : null };
    });
    if (tt.errors >= 3 && tt.moves) {
      out.time = { games: tt.games, errors: tt.errors, inTrouble: tt.inTrouble, share: tt.inTrouble / tt.errors, movesShare: tt.troubleMoves / tt.moves,
        rateTrouble: tt.troubleMoves ? tt.inTrouble / tt.troubleMoves : null, rateCalm: tt.moves - tt.troubleMoves ? (tt.errors - tt.inTrouble) / (tt.moves - tt.troubleMoves) : null };
    }

    // tactics behind your mistakes, recent games weigh more (half weight after 60 days). Games played on
    // this site are left out: they already count through the training profile.
    an.forEach(function (r) {
      if (r.src === "played") return;
      var w = Math.pow(0.5, Math.max(0, now - gameTime(r)) / (60 * DAY));
      out.W += w;
      r.an.mis.forEach(function (m) {
        var mover = (m.ply % 2 === 0) === (R.fromFEN(r.startFen).turn === "w") ? "w" : "b";
        if (mover !== r.side) return;
        m.allowed.forEach(function (t) { (out.themes[t] || (out.themes[t] = [0, 0]))[0] += w; });
        m.missed.forEach(function (t) { (out.themes[t] || (out.themes[t] = [0, 0]))[1] += w; });
      });
    });

    out.focus = focus(out);
    return out;
  }

  // ---------------------------------------------------------------- what to train, most useful first
  var TACTIC = /^(fork|pin|skewer|discoveredAttack|discoveredCheck|doubleCheck|deflection|attraction|capturingDefender|hangingPiece|trappedPiece|xRayAttack|intermezzo|backRankMate|smotheredMate|mateIn[1-5]|promotion|exposedKing)$/;
  function focus(ins) {
    var f = [];
    // tactics: how often per game a theme turns up in your mistakes
    if (ins.W >= 3) {
      Object.keys(ins.themes).filter(function (t) { return TACTIC.test(t); }).forEach(function (t) {
        var v = ins.themes[t], rate = (v[0] + v[1]) / ins.W;
        if (rate >= 0.08) f.push({ kind: "theme", theme: t, weight: Math.min(3, rate * 10), rate: rate, allowed: v[0] / ins.W, missed: v[1] / ins.W });
      });
    }
    // openings that cost you
    ins.openings.filter(function (o) { return o.weak; }).sort(function (a, b) { return b.pain - a.pain; }).slice(0, 2).forEach(function (o) {
      f.push({ kind: "opening", side: o.side, name: o.name, line: o.line, n: o.n, score: o.score, win12: o.win12, early: o.early, weight: Math.min(3, o.pain) });
    });
    // the weakest phase, if it is clearly worse than the others
    var ks = ["o", "m", "e"].filter(function (k) { return ins.phases[k] && ins.phases[k].moves >= 40; });
    if (ks.length >= 2) {
      ks.sort(function (a, b) { return ins.phases[b].errPer100 - ins.phases[a].errPer100; });
      var worst = ins.phases[ks[0]], rest = ks.slice(1).reduce(function (s, k) { return s + ins.phases[k].errPer100; }, 0) / (ks.length - 1);
      if (worst.errPer100 >= 1.5 * rest + 1) f.push({ kind: "phase", phase: ks[0], errPer100: worst.errPer100, others: rest, weight: Math.min(3, (worst.errPer100 - rest) / 3) });
    }
    // winning positions you didn't win
    var c = ins.convert;
    if (c.missed.length >= 2 && c.chances && c.won / c.chances < 0.85) f.push({ kind: "convert", positions: c.missed.slice(0, 5), rate: c.won / c.chances, weight: Math.min(3, c.missed.length / 2) });
    // time trouble
    if (ins.time && ins.time.errors >= 5 && ins.time.share >= 0.35 && ins.time.share >= 2 * ins.time.movesShare) f.push({ kind: "time", share: ins.time.share, movesShare: ins.time.movesShare, weight: 1 + 2 * ins.time.share });
    return f.sort(function (a, b) { return b.weight - a.weight; });
  }

  // what the training profile keeps of the insights (profile.js reads it to build the weekly plan)
  function summary(ins, now) {
    var themes = {};
    Object.keys(ins.themes).forEach(function (t) { themes[t] = [Math.round(ins.themes[t][0] * 100) / 100, Math.round(ins.themes[t][1] * 100) / 100]; });
    return {
      t: now || Date.now(), games: ins.games, mine: ins.mine, analysed: ins.analysed, W: Math.round(ins.W * 100) / 100, themes: themes,
      focus: ins.focus.map(function (x) {
        var o = { kind: x.kind };
        if (x.kind === "theme") o.theme = x.theme;
        if (x.kind === "opening") { o.side = x.side; o.name = x.name; o.line = x.line; o.n = x.n; o.score = x.score; }
        if (x.kind === "phase") { o.phase = x.phase; o.errPer100 = Math.round(x.errPer100 * 10) / 10; o.others = Math.round(x.others * 10) / 10; }
        if (x.kind === "convert") { o.positions = x.positions.map(function (p) { return { fen: p.fen, side: p.side, id: p.id }; }); o.rate = x.rate; }
        if (x.kind === "time") o.share = x.share;
        return o;
      })
    };
  }
  // the position to play out for a missed win (needs the record's moves)
  function convertFen(R, rec, ply) { return R.toFEN(replay(R, rec).positions[ply]); }

  return { splitPGN: splitPGN, readClocks: readClocks, parseGame: parseGame, sanMove: sanMove, fromPGN: fromPGN, readGames: readGames, toPGN: toPGN, gameId: gameId,
    sideOf: sideOf, parseNames: parseNames, speed: speed, baseSeconds: baseSeconds, score: score, gameTime: gameTime, opponentName: opponentName,
    replay: replay, phase: phase, packEval: packEval, unpackEval: unpackEval, buildAnalysis: buildAnalysis, reviewData: reviewData,
    mistakePuzzles: mistakePuzzles, refreshMistakes: refreshMistakes, nameOpening: nameOpening, insights: insights, focus: focus, summary: summary, convertFen: convertFen, family: family, pct: pct };
});
