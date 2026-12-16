# My games

Your chess games in one place, and the training they call for. Part of the [Chess](../) app.
Live: https://kathuman.github.io/claude-projects/chess/games/ · version 1.0.0

## What it does

- **Saves your games.** Every game you finish on the play page is saved by itself, with its review once Stockfish
  has been through it. *Save to My games* keeps an unfinished one. Open any stored game on the play page to replay,
  review or analyse it (`../?lib=<id>`); a game analysed before opens with its review at once.
- **Imports other games:**
  - PGN files, by choosing or dropping them (one game or thousands per file);
  - pasted PGN;
  - from Lichess by username (the last 50 to 1,000 games, at the speeds you pick);
  - from Chess.com by username (this month, or the last 3, 6 or 12 months).

  Only standard chess is kept, and a game imported twice is stored once. Clock times (`[%clk]`) are kept.
- **Knows which games are yours** from your names on Lichess, Chess.com and in your PGN files. Games played on the
  site are always yours, and any game can be marked by hand ("I was White / Black / not me"). Only your games shape
  your training.
- **Analyses your games** with Stockfish on your device, at depth 10, 12 or 14, newest first (25 games at depth 10
  take about 15 seconds on a laptop). Each move is graded as in the play page's review, and each mistake is labelled
  with the tactic it allowed and the tactic it missed. The two worst mistakes of each imported game become review
  puzzles, up to forty at a time.
- **Says what to train**, most useful first:
  - tactics that turn up in your mistakes: how often per game, with recent games counting more (half as much
    after 60 days);
  - openings that cost you points: you score below your usual with that colour, stand worse after twelve moves,
    or make early mistakes. You get your usual line, a link to play it against Stockfish, and the course lesson if
    there is one;
  - the phase where you make the most mistakes per 100 moves (the first ten moves are the opening; six or fewer
    queens, rooks, bishops and knights left make an endgame);
  - winning positions you didn't win (winning chances +50%, about three pawns up), to play out against Stockfish;
  - mistakes made in time trouble (under a tenth of your starting time, or 30 seconds).
- **Feeds your weekly plan.** The page writes a summary into the training profile, and [My training](../train/)
  builds the plan from it.
- **Backup:** download all games as one PGN file, or delete them all.

## How it works

- `../src/library.js` does the work: it reads PGN, stores records and analyses, and computes the insights. It runs
  in the browser and in Node.
- `../src/gamestore.js` keeps the records in IndexedDB (database `chess-games`).
- `app.js` is the page: imports, the analysis queue (one Stockfish worker, one position at a time), rendering.
- Lichess and Chess.com are asked from your browser through their public APIs. Nothing else leaves the device.

Tests: `node chess/tests/library.test.js` (46 checks).
