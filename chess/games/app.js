/*
 * app.js — "My games": the game library (src/library.js records in IndexedDB via src/gamestore.js),
 * imports (PGN files, pasted PGN, Lichess and Chess.com by username), batch analysis with Stockfish in a
 * Web Worker, and the insights that become training: the focus list here, and through the profile's
 * "library" summary, the weekly plan in My training.
 */
(function () {
  "use strict";
  // 1.0.0 launch: library, imports, batch analysis, insights, focus list feeding the weekly plan
  // 1.0.1 games against Stockfish saved with the wrong side (play page 1.10.0, a reopened game saved again) are
  //       repaired from the training profile; your side can be corrected on games played here too
  var VERSION = "1.0.1";
  var R = window.ChessRules, V = window.ChessReview, M = window.ChessMotifs, F = window.ChessProfile, L = window.ChessLibrary, S = window.ChessGameStore;
  var EN = (window.CHESS_I18N || {}).en || {};
  var ENGINE_URL = "../engine/stockfish-18-lite-single.js", NAMES_KEY = "chess-games-names", LIB_CARDS = 40, PAGE = 30;
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  $("ver").textContent = "v" + VERSION; $("verFoot").textContent = "v" + VERSION;
  try { var th = localStorage.getItem("chess-theme"); document.documentElement.setAttribute("data-theme", th === "light" ? "light" : "dark"); } catch (e) { document.documentElement.setAttribute("data-theme", "dark"); }
  $("themeToggle").addEventListener("click", function () {
    var root = document.documentElement, next = root.getAttribute("data-theme") === "dark" ? "light" : "dark";
    root.setAttribute("data-theme", next);
    try { localStorage.setItem("chess-theme", next); } catch (e) {}
  });

  var book = null;
  function getBook() {
    if (!book && window.ChessOpenings && window.CHESS_OPENINGS_DATA) book = window.ChessOpenings.create(R, window.CHESS_OPENINGS_DATA);
    return book;
  }
  var deps = { R: R, V: V, M: M, F: F, book: null };
  var games = [], ins = null, shown = PAGE;
  var names = L.parseNames(localStorage.getItem(NAMES_KEY) || "");
  $("names").value = names.join(", ");

  var THEMES = {
    fork: "Forks", pin: "Pins", skewer: "Skewers", discoveredAttack: "Discovered attacks", discoveredCheck: "Discovered checks",
    doubleCheck: "Double checks", deflection: "Deflection", attraction: "Attraction", capturingDefender: "Capturing the defender",
    hangingPiece: "Loose pieces", trappedPiece: "Trapped pieces", xRayAttack: "X-ray attacks", intermezzo: "In-between moves",
    backRankMate: "Back-rank mates", smotheredMate: "Smothered mates", mateIn1: "Mate in 1", mateIn2: "Mate in 2", mateIn3: "Mate in 3",
    mateIn4: "Mate in 4", mateIn5: "Long mates", promotion: "Promotion", exposedKing: "Exposed king"
  };
  var PHASES = { o: "Opening", m: "Middlegame", e: "Endgame" }, PHASE_THEME = { o: "opening", m: "middlegame", e: "endgame" };
  function themeName(t) { return THEMES[t] || t.replace(/([A-Z])/g, " $1").replace(/^./, function (c) { return c.toUpperCase(); }); }
  function lessonName(id) { return EN["lesson." + id] || id; }
  function readJSON(k, d) { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } }
  function lineSAN(line, max) {
    var pos = R.fromFEN(R.START_FEN), out = [];
    line.split(" ").filter(Boolean).slice(0, max || 99).forEach(function (u, i) {
      var m = R.fromUCI(pos, u);
      out.push((i % 2 === 0 ? (i / 2 + 1) + ". " : "") + R.toSAN(pos, m));
      pos = R.play(pos, m);
    });
    return out.join(" ");
  }
  function playLink(params) {
    var q = new URLSearchParams(params);
    return "../?" + q.toString();
  }
  function fmtEval(cp) { var e = L.unpackEval(cp); return V.format(e); }

  // ================================================================ loading and saving
  function load() {
    return S.all().then(function (all) { games = all; return repair(); }).then(refresh, function (e) {
      $("focusSub").textContent = "Games can't be stored in this browser: " + (e && e.message || e);
    });
  }
  // Play page 1.10.0 could save a reopened game against Stockfish with the sides swapped (the side to move at
  // the end taken for "you"), so a win showed as a loss. The training profile logged the game when it was
  // reviewed, with the right side: use it to put such records right.
  function repair() {
    var logged = {}, fixed = [];
    F.load(localStorage).games.forEach(function (g) { if (g.key && g.side) logged[g.key] = g.side; });
    games.forEach(function (g) {
      var side = g.src === "played" && logged[g.startFen + "|" + g.moves];
      if (side && side !== g.side) { setSide(g, side); fixed.push(g); }
    });
    if (fixed.length) anMsg("Put right " + fixed.length + (fixed.length === 1 ? " game" : " games") + " against Stockfish that had been stored with the sides swapped.", "good");
    return fixed.length ? S.putMany(fixed, true) : Promise.resolve();
  }
  // your side in a game; in a game played here the names "You" and Stockfish follow it
  function setSide(g, side) {
    if (g.src === "played" && g.side && side && side !== g.side && (g.white === "You" || g.black === "You")) { var w = g.white; g.white = g.black; g.black = w; }
    g.side = side || null;
    g.sideBy = g.src === "played" ? "played" : "manual";
    L.refreshMistakes(deps, g);
  }
  function refresh() {
    ins = L.insights(deps, games, { now: Date.now() });
    writeSummary();
    renderStats(); renderFocus(); renderOpenings(); renderPhases(); renderResults(); renderList(); suggestNames();
  }
  // the profile keeps a summary, which the weekly plan reads; when the focus changes, next week's plan is
  // made afresh on the next visit to My training
  function writeSummary() {
    var prof = F.load(localStorage), sum = L.summary(ins, Date.now());
    var sig = function (s) { return s ? s.focus.map(function (f) { return f.kind + (f.theme || f.name || f.phase || ""); }).join(",") : ""; };
    var changed = sig(prof.library) !== sig(sum);
    prof.library = sum;
    if (changed && prof.plan) prof.plan = null;
    F.save(localStorage, prof);
  }

  // ================================================================ names: which games are yours
  function setNames(list) {
    names = list.filter(function (n, i) { return list.map(function (x) { return x.toLowerCase(); }).indexOf(n.toLowerCase()) === i; });
    $("names").value = names.join(", ");
    try { localStorage.setItem(NAMES_KEY, names.join(", ")); } catch (e) {}
    var changed = [];
    games.forEach(function (g) {
      if (g.src === "played" || g.sideBy === "manual") return;
      var s = L.sideOf(g, names);
      if (s !== g.side) { g.side = s; L.refreshMistakes(deps, g); changed.push(g); }
    });
    (changed.length ? S.putMany(changed, true) : Promise.resolve()).then(refresh);
  }
  $("names").addEventListener("change", function () { setNames(L.parseNames(this.value)); });
  // no names yet? offer the player who is in most of the games
  function suggestNames() {
    var box = $("suggest"), count = {}, n = 0;
    games.forEach(function (g) { if (g.src === "played") return; n++; [g.white, g.black].forEach(function (p) { if (p) count[p] = (count[p] || 0) + 1; }); });
    var top = Object.keys(count).sort(function (a, b) { return count[b] - count[a]; })[0];
    var lower = names.map(function (x) { return x.toLowerCase(); });
    if (!top || n < 3 || count[top] < 0.6 * n || lower.indexOf(top.toLowerCase()) >= 0) { box.hidden = true; return; }
    box.hidden = false;
    box.innerHTML = "<b>" + esc(top) + "</b> plays in " + count[top] + " of your " + n + " imported games. " +
      '<button class="btn mini" type="button" id="takeName">That’s me</button>';
    $("takeName").addEventListener("click", function () { setNames(names.concat([top])); });
  }

  // ================================================================ importing
  document.querySelectorAll(".tabs button").forEach(function (b) {
    b.addEventListener("click", function () {
      document.querySelectorAll(".tabs button").forEach(function (x) { x.setAttribute("aria-selected", x === b ? "true" : "false"); });
      document.querySelectorAll("[data-pane]").forEach(function (p) { p.hidden = p.getAttribute("data-pane") !== b.getAttribute("data-tab"); });
    });
  });
  var importing = false;
  function impMsg(text, kind) { var m = $("impMsg"); m.hidden = !text; m.textContent = text || ""; m.className = "msg" + (kind ? " " + kind : ""); }
  function impBar(frac) { $("impBar").hidden = frac == null; if (frac != null) $("impBar").firstElementChild.style.width = Math.round(100 * frac) + "%"; }
  // read the games in chunks so the page stays responsive, then store the new ones
  function importText(text, src) {
    var parts = L.splitPGN(text), recs = [], errors = [], i = 0, now = Date.now(), b = getBook();
    if (!parts.length) { impMsg("No games found in that text.", "bad"); return Promise.resolve(0); }
    return new Promise(function (resolve) {
      (function chunk() {
        var end = Math.min(parts.length, i + 40);
        for (; i < end; i++) {
          var r = L.fromPGN(R, parts[i], src, names, now);
          if (r.error) errors.push("game " + (i + 1) + ": " + r.error);
          else { L.nameOpening(R, b, r); if (r.side) r.sideBy = "name"; recs.push(r); }
        }
        impBar(i / parts.length);
        impMsg("Reading games… " + i + " of " + parts.length);
        if (i < parts.length) { setTimeout(chunk, 0); return; }
        S.putMany(recs).then(function (added) {
          impBar(null);
          var dup = recs.length - added, mine = recs.filter(function (r) { return r.side; }).length;
          impMsg("Added " + added + (added === 1 ? " game" : " games") + (dup ? " (" + dup + " already stored)" : "") +
            (recs.length ? ", " + mine + " of them yours" : "") + "." +
            (errors.length ? " " + errors.length + " couldn't be read — " + errors.slice(0, 2).join("; ") + (errors.length > 2 ? "…" : "") : "") +
            (added && !mine && !names.length ? " Add your name above to mark which games are yours." : ""), errors.length && !added ? "bad" : "good");
          return load().then(function () { resolve(added); });
        }, function (e) { impBar(null); impMsg("Couldn't store the games: " + (e && e.message || e), "bad"); resolve(0); });
      })();
    });
  }
  function guarded(fn) {
    return function () {
      if (importing) return;
      importing = true;
      document.querySelectorAll("#liGo,#ccGo,#pasteGo").forEach(function (b) { b.disabled = true; });
      Promise.resolve().then(fn).catch(function (e) { impBar(null); impMsg(String(e && e.message || e), "bad"); }).then(function () {
        importing = false;
        document.querySelectorAll("#liGo,#ccGo,#pasteGo").forEach(function (b) { b.disabled = false; });
      });
    };
  }
  function claim(user) { if ($("theseMine").checked && user && names.map(function (n) { return n.toLowerCase(); }).indexOf(user.toLowerCase()) < 0) setNames(names.concat([user])); }
  function readFiles(files) {
    var list = Array.prototype.slice.call(files || []);
    if (!list.length) return;
    guarded(function () {
      return Promise.all(list.map(function (f) { return f.text(); })).then(function (texts) { return importText(texts.join("\n\n"), "file"); });
    })();
  }
  $("file").addEventListener("change", function () { readFiles(this.files); this.value = ""; });
  var drop = $("drop");
  ["dragenter", "dragover"].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add("over"); }); });
  ["dragleave", "drop"].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove("over"); }); });
  drop.addEventListener("drop", function (e) { readFiles(e.dataTransfer && e.dataTransfer.files); });
  $("pasteGo").addEventListener("click", guarded(function () {
    var t = $("pasteText").value;
    if (!t.trim()) { impMsg("Paste a game first.", "bad"); return; }
    return importText(t, "paste").then(function (n) { if (n) $("pasteText").value = ""; });
  }));
  $("liGo").addEventListener("click", guarded(function () {
    var user = $("liUser").value.trim();
    if (!/^[\w-]{2,30}$/.test(user)) { impMsg("Enter a Lichess username.", "bad"); return; }
    impMsg("Asking Lichess for " + user + "’s games… (Lichess sends about 20 games a second)"); impBar(0);
    var url = "https://lichess.org/api/games/user/" + encodeURIComponent(user) + "?max=" + $("liMax").value +
      "&perfType=" + $("liPerf").value + "&clocks=true&opening=true&moves=true&tags=true&evals=false";
    return fetch(url, { headers: { Accept: "application/x-chess-pgn" } }).then(function (res) {
      if (res.status === 404) throw new Error("Lichess doesn't know the user " + user + ".");
      if (res.status === 429) throw new Error("Lichess asks us to slow down — try again in a minute.");
      if (!res.ok) throw new Error("Lichess answered " + res.status + ".");
      return res.text();
    }).then(function (text) {
      if (!/\[Event /.test(text)) { impBar(null); impMsg("No games found for " + user + " at those speeds.", "bad"); return; }
      claim(user);
      return importText(text, "lichess");
    });
  }));
  $("ccGo").addEventListener("click", guarded(function () {
    var user = $("ccUser").value.trim().toLowerCase(), months = +$("ccMonths").value;
    if (!/^[\w-]{2,30}$/.test(user)) { impMsg("Enter a Chess.com username.", "bad"); return; }
    impMsg("Asking Chess.com for " + user + "’s games…"); impBar(0);
    return fetch("https://api.chess.com/pub/player/" + encodeURIComponent(user) + "/games/archives").then(function (res) {
      if (res.status === 404) throw new Error("Chess.com doesn't know the user " + user + ".");
      if (!res.ok) throw new Error("Chess.com answered " + res.status + ".");
      return res.json();
    }).then(function (j) {
      var urls = (j.archives || []).slice(-months), texts = [], k = 0;
      if (!urls.length) throw new Error("No games found for " + user + ".");
      function next() {
        if (k >= urls.length) return Promise.resolve();
        impMsg("Downloading month " + (k + 1) + " of " + urls.length + "…"); impBar(k / urls.length);
        return fetch(urls[k] + "/pgn").then(function (r) { return r.ok ? r.text() : ""; }).then(function (t) { texts.push(t); k++; return next(); });
      }
      return next().then(function () {
        // Chess.com spells the name as the player chose it: claim the spelling used in the games
        var m = new RegExp('\\[(?:White|Black) "(' + user.replace(/[-]/g, "\\-") + ')"\\]', "i").exec(texts.join("\n"));
        claim(m ? m[1] : user);
        return importText(texts.join("\n\n"), "chesscom");
      });
    });
  }));

  // ================================================================ batch analysis
  var engine = { worker: null, ready: null, pending: null };
  function startEngine() {
    if (engine.ready) return engine.ready;
    engine.ready = new Promise(function (resolve, reject) {
      var w;
      try { w = new Worker(ENGINE_URL); } catch (e) { reject(e); return; }
      engine.worker = w;
      w.onerror = function () { var p = engine.pending; engine.pending = null; engine.ready = null; engine.worker = null; reject(new Error("Stockfish couldn't start")); if (p) p.fail(new Error("Stockfish stopped")); };
      w.onmessage = function (e) {
        var line = String(e.data);
        if (line === "uciok") w.postMessage("isready");
        else if (line === "readyok") resolve();
        else if (line.indexOf("info") === 0 && engine.pending && / score /.test(line) && !/bound/.test(line) && / pv /.test(line)) {
          var m = / score (cp|mate) (-?\d+)/.exec(line);
          if (m) engine.pending.score = m[1] === "cp" ? { cp: +m[2], mate: null } : { mate: +m[2] };
        } else if (line.indexOf("bestmove") === 0) {
          var p = engine.pending; engine.pending = null;
          if (p) p.done({ score: p.score || { cp: 0, mate: null }, best: line.split(/\s+/)[1] });
        }
      };
      w.postMessage("uci");
    });
    return engine.ready;
  }
  function evalFen(fen, depth) {
    return new Promise(function (done, fail) {
      engine.pending = { done: done, fail: fail, score: null };
      engine.worker.postMessage("position fen " + fen);
      engine.worker.postMessage("go depth " + depth);
    });
  }
  var run = { on: false, stop: false };
  function anMsg(text, kind) { var m = $("anMsg"); m.hidden = !text; m.textContent = text || ""; m.className = "msg" + (kind ? " " + kind : ""); }
  function queue() {
    var mine = games.filter(function (g) { return g.side && !g.an; }).sort(function (a, b) { return L.gameTime(b) - L.gameTime(a) || b.added - a.added; });
    var how = $("anHow").value;
    return how === "all" ? mine : mine.slice(0, +how);
  }
  function analyseGame(rec, depth, onPos) {
    var r = L.replay(R, rec), n = r.ucis.length, evals = [], best = [], i = 0;
    var finalDraw = rec.result === "1/2-1/2";
    function step() {
      if (run.stop) return Promise.reject("stopped");
      while (i <= n) {
        var pos = r.positions[i], st = R.status(pos);
        if (st.mate) evals[i] = V.fromEngine({ mate: 0 }, pos.turn);
        else if (st.stalemate || R.insufficientMaterial(pos) || (i === n && finalDraw && /repetition|50|fifty|agree/i.test(rec.termination || ""))) evals[i] = { cp: 0, mate: null };
        else break;
        best[i] = null; i++;
      }
      if (i > n) return Promise.resolve();
      var at = i, p = r.positions[at];
      return evalFen(R.toFEN(p), depth).then(function (res) {
        evals[at] = V.fromEngine(res.score, p.turn); best[at] = res.best; i = at + 1; onPos(i, n + 1); return step();
      });
    }
    engine.worker.postMessage("ucinewgame");
    return step().then(function () {
      rec.an = L.buildAnalysis(deps, rec, r.positions, r.ucis, evals, best, depth, Date.now());
      return rec;
    });
  }
  // your two worst mistakes of the game come back as review puzzles (at most LIB_CARDS from imported games)
  function addCards(rec) {
    if (rec.src === "played") return 0;   // the play page already made cards for its own reviews
    var prof = F.load(localStorage), now = Date.now(), added = 0;
    var have = Object.keys(prof.srs).filter(function (k) { return prof.srs[k].lib; }).length;
    var rating = (readJSON("chess-puzzles-v1", {}).rating || {}).r || 1500;
    L.mistakePuzzles(R, F, rec, 2, rating).forEach(function (pz) {
      if (have >= LIB_CARDS || prof.srs[pz[0]]) return;
      F.srsAdd(prof, pz, now, true); prof.srs[pz[0]].lib = rec.id; have++; added++;
    });
    if (added) F.save(localStorage, prof);
    return added;
  }
  $("anGo").addEventListener("click", function () {
    if (run.on) return;
    var q = queue(), depth = +$("anDepth").value, done = 0, cards = 0, t0 = Date.now(), plies = 0, totalPlies = 0;
    if (!q.length) { anMsg(games.some(function (g) { return g.side; }) ? "All your games are analysed." : "None of the stored games is yours yet — add your name above.", games.length ? "" : "bad"); return; }
    deps.book = getBook();
    q.forEach(function (g) { totalPlies += g.moves.split(" ").length + 1; });
    run.on = true; run.stop = false;
    $("anGo").disabled = true; $("anStop").hidden = false; $("anBar").hidden = false;
    anMsg("Loading Stockfish…");
    startEngine().then(function () {
      function next(k) {
        if (k >= q.length || run.stop) return Promise.resolve();
        var rec = q[k];
        return analyseGame(rec, depth, function (i, n) {
          var all = plies + i, rate = (Date.now() - t0) / Math.max(1, all), left = Math.round(rate * (totalPlies - all) / 1000);
          $("anBar").firstElementChild.style.width = Math.round(100 * all / totalPlies) + "%";
          anMsg("Game " + (k + 1) + " of " + q.length + " — move " + Math.ceil(i / 2) + " of " + Math.ceil(n / 2) + (all > 40 ? " · about " + (left > 90 ? Math.round(left / 60) + " min" : left + " s") + " left" : ""));
        }).then(function () {
          plies += rec.moves.split(" ").length + 1;
          return S.put(rec);
        }).then(function () {
          done++; cards += addCards(rec);
          if (done % 5 === 0 || k === q.length - 1) refresh();
          return next(k + 1);
        });
      }
      return next(0);
    }).then(function () {
      anMsg((run.stop ? "Paused after " : "Done: ") + done + (done === 1 ? " game" : " games") + " analysed" +
        (cards ? ", " + cards + " of your mistakes added to your review puzzles" : "") + ".", "good");
    }, function (e) {
      if (e !== "stopped") anMsg("The analysis stopped: " + (e && e.message || e) + ". " + (location.protocol === "file:" ? "Stockfish needs the page to be served over http(s)." : ""), "bad");
      else anMsg("Paused after " + done + (done === 1 ? " game." : " games."), "good");
    }).then(function () {
      run.on = false; $("anGo").disabled = false; $("anStop").hidden = true; $("anBar").hidden = true;
      refresh();
    });
  });
  // pause: the running search finishes (Stockfish must answer before it can be asked again), then it stops
  $("anStop").addEventListener("click", function () { run.stop = true; anMsg("Pausing after this position…"); });

  // ================================================================ rendering
  function renderStats() {
    $("sGames").textContent = ins.games; $("sMine").textContent = ins.mine; $("sAn").textContent = ins.analysed;
    $("anGo").textContent = ins.analysed ? "Analyse more of my games" : "Analyse my games";
  }
  function focusItem(f) {
    var what = "", why = "", acts = [];
    if (f.kind === "theme") {
      var per = f.rate >= 0.5 ? "about every other game" : "about 1 in " + Math.round(1 / f.rate) + " games";
      what = themeName(f.theme);
      why = "Behind your mistakes in " + per + (f.allowed >= f.missed ? " — mostly ones you allowed your opponent." : " — mostly ones you missed yourself.");
      acts.push('<a class="btn mini primary" href="../puzzles/?theme=' + encodeURIComponent(f.theme) + '">Puzzles on ' + esc(themeName(f.theme).toLowerCase()) + "</a>");
      var l = F.LESSON_FOR[f.theme]; if (l) acts.push('<a class="btn mini" href="../course/?lesson=' + l + '">Lesson: ' + esc(lessonName(l)) + "</a>");
      acts.push('<a class="btn mini" href="../puzzles/?mode=review">Your own mistakes</a>');
    } else if (f.kind === "opening") {
      var col = f.side === "w" ? "White" : "Black", usual = ins.colours[f.side];
      what = f.name + " as " + col;
      why = f.n + " games" + (f.score != null ? ", " + Math.round(100 * f.score) + "% of the points" + (usual && usual.n ? " (you score " + Math.round(100 * usual.pts / usual.n) + "% with " + col + ")" : "") : "") +
        (f.win12 != null ? "; after twelve moves your winning chances average " + Math.round(50 + 50 * f.win12) + "%" : "") +
        (f.early ? "; " + f.early + " early " + (f.early === 1 ? "mistake" : "mistakes") : "") + ".";
      if (f.line) why += " Your usual line: " + lineSAN(f.line) + ".";
      if (f.line) acts.push('<a class="btn mini primary" href="' + playLink({ moves: f.line, opponent: "engine", side: f.side }) + '">Play it against Stockfish</a>');
      var lo = F.lessonForOpening(f.name); if (lo) acts.push('<a class="btn mini" href="../course/?lesson=' + lo + '">Lesson: ' + esc(lessonName(lo)) + "</a>");
      acts.push('<button class="btn mini" type="button" data-show-opening="' + esc(f.side + "|" + f.name) + '">Show the games</button>');
    } else if (f.kind === "phase") {
      what = "The " + PHASES[f.phase].toLowerCase();
      why = "You make " + f.errPer100.toFixed(1) + " mistakes per 100 moves here, against " + f.others.toFixed(1) + " in the rest of the game.";
      var done = readJSON("chess-course-progress", {}), pick = (F.PHASE_LESSONS[f.phase] || []).filter(function (x) { return !done[x]; })[0];
      acts.push('<a class="btn mini primary" href="../puzzles/?theme=' + PHASE_THEME[f.phase] + '">' + PHASES[f.phase] + " puzzles</a>");
      if (pick) acts.push('<a class="btn mini" href="../course/?lesson=' + pick + '">Lesson: ' + esc(lessonName(pick)) + "</a>");
    } else if (f.kind === "convert") {
      what = "Winning positions you didn't win";
      why = "You were clearly winning in " + ins.convert.chances + " games and won " + ins.convert.won + " (" + Math.round(100 * f.rate) + "%). Play these positions out against Stockfish until the point is yours:";
      why += '<ul class="plist">' + f.positions.map(function (p) {
        var g = games.filter(function (x) { return x.id === p.id; })[0], d = g ? (g.date || "") : "";
        return "<li>" + esc((p.opp ? "vs " + p.opp : "") + (d ? " · " + d : "")) + ' <span class="muted">you ' + fmtEval(p.side === "b" ? -p.ev : p.ev) + " at move " + Math.ceil((p.ply + 1) / 2) + "</span> " +
          '<a class="btn mini" href="' + playLink({ fen: p.fen, opponent: "engine", side: p.side }) + '">Play it out</a> <a class="linkbtn" href="../?lib=' + encodeURIComponent(p.id) + '">the game</a></li>';
      }).join("") + "</ul>";
      return '<li><div class="what">' + esc(what) + '</div><div class="why">' + why + "</div></li>";
    } else if (f.kind === "time") {
      what = "Time trouble";
      why = Math.round(100 * f.share) + "% of your mistakes came with less than a tenth of your time left (or under 30 seconds), though only " +
        Math.round(100 * f.movesShare) + "% of your moves were played that low. Spend less time early on: play the opening quickly, and save long thinks for the critical moments.";
    }
    return '<li><div class="what">' + esc(what) + '</div><div class="why">' + esc(why) + "</div>" + (acts.length ? '<div class="row">' + acts.join("") + "</div>" : "") + "</li>";
  }
  function renderFocus() {
    var sub = $("focusSub"), list = $("focus");
    $("planRow").hidden = !ins.focus.length;
    if (!games.length) { sub.textContent = "Import your games, or play some: this page finds the patterns in them and turns them into training."; list.innerHTML = ""; return; }
    if (!ins.mine) { sub.textContent = "None of these " + ins.games + " games is marked as yours yet. Add your name under Add games."; list.innerHTML = ""; return; }
    if (ins.analysed < 5) { sub.textContent = ins.analysed + " of your " + ins.mine + " games analysed — analyse at least five (ten or more is better) to see what to work on."; list.innerHTML = ""; return; }
    sub.textContent = "From " + ins.analysed + " analysed " + (ins.analysed === 1 ? "game" : "games") + " of yours, most useful first.";
    list.innerHTML = ins.focus.length ? ins.focus.slice(0, 6).map(focusItem).join("") : '<li><div class="what">Nothing stands out</div><div class="why">No tactic, opening or phase is clearly costing you points. Keep the puzzles and your weekly plan going, and analyse more games as you play them.</div></li>';
    list.querySelectorAll("[data-show-opening]").forEach(function (b) {
      b.addEventListener("click", function () {
        var p = b.getAttribute("data-show-opening").split("|");
        $("fWho").value = "mine"; $("fCol").value = p[0]; $("fText").value = p[1]; $("fRes").value = ""; $("fAn").value = ""; shown = PAGE; renderList();
        $("listH").scrollIntoView({ behavior: "smooth" });
      });
    });
  }
  function scoreCell(pts, n) { return n ? '<span class="meter"><i style="width:' + Math.round(100 * pts / n) + '%"></i></span>' + Math.round(100 * pts / n) + "%" : "—"; }
  function renderOpenings() {
    var ops = ins.openings.filter(function (o) { return o.n >= 2; });
    $("opPanel").hidden = !ops.length;
    if (!ops.length) return;
    $("openings").innerHTML = ["w", "b"].map(function (side) {
      var list = ops.filter(function (o) { return o.side === side; }).slice(0, 8);
      if (!list.length) return "";
      return '<table class="th" style="margin-bottom:10px"><thead><tr><th>As ' + (side === "w" ? "White" : "Black") + '</th><th class="num">Games</th><th>Score</th><th class="num" title="Your winning chances after twelve moves, on average (analysed games)">After 12</th><th></th></tr></thead><tbody>' +
        list.map(function (o) {
          return "<tr><td>" + esc(o.name) + '</td><td class="num">' + o.n + "</td><td>" + (o.scored ? scoreCell(o.score * o.scored, o.scored) : "—") + '</td><td class="num">' +
            (o.win12 != null ? Math.round(50 + 50 * o.win12) + "%" : "—") + "</td><td>" + (o.weak ? '<span class="verdict weak">Costs you</span>' : o.scored >= 4 && o.score >= 0.6 ? '<span class="verdict strong">Strong</span>' : "") + "</td></tr>";
        }).join("") + "</tbody></table>";
    }).join("");
  }
  function renderPhases() {
    var ph = ins.phases, has = ["o", "m", "e"].some(function (k) { return ph[k].moves; });
    $("phPanel").hidden = !has;
    if (!has) return;
    var worst = (ins.focus.filter(function (f) { return f.kind === "phase"; })[0] || {}).phase;
    $("phases").innerHTML = ["o", "m", "e"].map(function (k) {
      var p = ph[k];
      return '<div class="phase' + (k === worst ? " worst" : "") + '"><div class="nm">' + PHASES[k] + "</div>" +
        (p.moves ? "<b>" + Math.round(p.accuracy) + '%</b><span class="muted small">accuracy · ' + p.errPer100.toFixed(1) + " mistakes per 100 moves · " + p.moves + " moves</span>" : '<span class="muted small">no moves yet</span>') + "</div>";
    }).join("");
    var t = ins.time;
    $("phNote").textContent = t ? "Clock times in " + t.games + " games: " + t.inTrouble + " of your " + t.errors + " mistakes came in time trouble (" + Math.round(100 * t.share) + "%), while " + Math.round(100 * t.movesShare) + "% of your moves were played in it." : "";
  }
  function renderResults() {
    var c = ins.colours, sp = ins.speeds, keys = ["bullet", "blitz", "rapid", "classical", "correspondence", "unknown"].filter(function (k) { return sp[k]; });
    $("resPanel").hidden = !(c.w || c.b);
    if (!(c.w || c.b)) return;
    function row(label, e) { return "<tr><td>" + label + '</td><td class="num">' + e.n + '</td><td class="num">' + e.w + " / " + e.d + " / " + e.l + "</td><td>" + scoreCell(e.pts, e.n) + "</td></tr>"; }
    $("results").innerHTML = '<table class="th"><thead><tr><th></th><th class="num">Games</th><th class="num">W / D / L</th><th>Score</th></tr></thead><tbody>' +
      (c.w ? row("As White", c.w) : "") + (c.b ? row("As Black", c.b) : "") +
      (keys.length > 1 ? keys.map(function (k) { return row(k.charAt(0).toUpperCase() + k.slice(1), sp[k]); }).join("") : "") + "</tbody></table>" +
      (ins.convert.chances ? '<p class="muted small" style="margin:8px 0 0">Winning positions converted: ' + ins.convert.won + " of " + ins.convert.chances + ".</p>" : "");
  }

  // ---- the list
  ["fWho", "fRes", "fCol", "fAn"].forEach(function (id) { $(id).addEventListener("change", function () { shown = PAGE; renderList(); }); });
  $("fText").addEventListener("input", function () { shown = PAGE; renderList(); });
  $("more").addEventListener("click", function () { shown += PAGE; renderList(); });
  function outcome(g) { var s = L.score(g); return s == null ? (g.result === "*" ? "*" : g.result) : s === 1 ? "win" : s === 0 ? "loss" : "draw"; }
  function filtered() {
    var who = $("fWho").value, res = $("fRes").value, col = $("fCol").value, an = $("fAn").value, text = $("fText").value.trim().toLowerCase();
    return games.filter(function (g) {
      if (who === "mine" && !g.side) return false;
      if (who === "other" && g.side) return false;
      if (res && outcome(g) !== res) return false;
      if (col && g.side !== col) return false;
      if (an === "yes" && !g.an) return false;
      if (an === "no" && g.an) return false;
      if (text && [g.white, g.black, g.opening, g.event, g.eco, g.date].join(" ").toLowerCase().indexOf(text) < 0) return false;
      return true;
    }).sort(function (a, b) { return L.gameTime(b) - L.gameTime(a) || b.added - a.added; });
  }
  var SRC = { played: "played here", lichess: "Lichess", chesscom: "Chess.com", file: "file", paste: "pasted" };
  function renderList() {
    var list = filtered(), part = list.slice(0, shown), ul = $("glist");
    if (!games.length) $("fWho").value = "mine";
    $("listCount").textContent = games.length ? list.length + " of " + games.length + " games" : "";
    $("more").hidden = list.length <= shown;
    if (!list.length) { ul.innerHTML = '<li style="display:block" class="empty">' + (games.length ? "No games match." : 'No games yet. <a href="../">Play one</a> or import yours.') + "</li>"; return; }
    ul.innerHTML = part.map(function (g) {
      var o = outcome(g), n = Math.ceil(g.moves.split(" ").length / 2), acc = g.an && g.side ? g.an.acc[g.side] : null;
      var res = o === "win" || o === "loss" || o === "draw" ? o : g.result === "1/2-1/2" ? "½–½" : g.result;
      var players = esc(g.white || "?") + (g.welo ? ' <span class="muted">' + g.welo + "</span>" : "") + " – " + esc(g.black || "?") + (g.belo ? ' <span class="muted">' + g.belo + "</span>" : "");
      var meta = [g.date, g.opening || (g.startFen !== R.START_FEN ? "set position" : ""), n + " moves", L.speed(g.tc) !== "unknown" ? L.speed(g.tc) : "",
        acc != null ? Math.round(acc) + "% accuracy" : "", g.an && g.side ? g.an.mis.length + (g.an.mis.length === 1 ? " mistake" : " mistakes") : ""].filter(Boolean).join(" · ");
      var sideSel = '<select class="in" data-side="' + esc(g.id) + '" aria-label="Which side were you?" title="Which side were you?"><option value=""' + (g.side ? "" : " selected") + '>not me</option><option value="w"' + (g.side === "w" ? " selected" : "") + '>I was White</option><option value="b"' + (g.side === "b" ? " selected" : "") + ">I was Black</option></select>";
      return '<li><span class="res ' + (o === "win" || o === "loss" ? o : "") + '">' + esc(res) + "</span>" +
        '<div style="min-width:0"><div class="pl">' + players + '<span class="tag">' + esc(SRC[g.src] || g.src) + '</span></div><div class="meta" title="' + esc(meta) + '">' + esc(meta) + "</div></div>" +
        '<div class="acts"><a class="btn mini" href="../?lib=' + encodeURIComponent(g.id) + '">Open</a>' + sideSel + '<button class="x" type="button" data-del="' + esc(g.id) + '" title="Delete this game" aria-label="Delete this game">×</button></div></li>';
    }).join("");
    ul.querySelectorAll("[data-side]").forEach(function (sel) {
      sel.addEventListener("change", function () {
        var g = games.filter(function (x) { return x.id === sel.getAttribute("data-side"); })[0];
        if (!g) return;
        setSide(g, sel.value || null);
        S.put(g).then(refresh);
      });
    });
    ul.querySelectorAll("[data-del]").forEach(function (b) {
      b.addEventListener("click", function () {
        var id = b.getAttribute("data-del");
        S.remove(id).then(function () { games = games.filter(function (g) { return g.id !== id; }); refresh(); });
      });
    });
  }

  // ---- backup
  $("exportAll").addEventListener("click", function () {
    if (!games.length) return;
    var text = games.slice().sort(function (a, b) { return L.gameTime(a) - L.gameTime(b); }).map(function (g) { return L.toPGN(R, g); }).join("\n");
    var a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "application/x-chess-pgn" }));
    a.download = "my-chess-games-" + new Date().toISOString().slice(0, 10) + ".pgn";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  });
  $("clearAll").addEventListener("click", function () {
    if (!games.length || !confirm("Delete all " + games.length + " stored games from this browser? Download them first if you want a copy.")) return;
    S.clear().then(function () {
      var prof = F.load(localStorage);
      Object.keys(prof.srs).forEach(function (k) { if (prof.srs[k].lib) delete prof.srs[k]; });
      delete prof.library; prof.plan = null; F.save(localStorage, prof);
      games = []; refresh();
    });
  });

  load();
  window.chessGames = { version: VERSION, games: function () { return games; }, insights: function () { return ins; }, importText: importText, reload: load };
})();
