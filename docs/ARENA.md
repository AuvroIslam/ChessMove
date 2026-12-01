# PeakChess Arena: spec (puzzle-first redesign)

PeakChess's main focus is now **puzzles**: ranked 1v1 puzzle battles with a rating (PLO), solo practice runs,
a leaderboard and player profiles. The learning sections (openings, middlegame, endgames, bots, review,
analysis) stay but become secondary under **Learn**.

This file is the contract between the parts. Builders implement against it; change it only together
with every side that depends on the change.

---

## 1. Words

| Term | Meaning |
|---|---|
| **PLO** | The player's rating. One number for both match types. Glicko-2 under the hood, shown rounded. |
| **Arena** | Ranked 1v1 matches. Two types: **Puzzle match** (find the move/sequence) and **Position match** (which position is better). |
| **Run** | Solo practice: 3 lives, puzzles get harder, see how far you get. Two types: **Puzzle Run**, **Position Run**. Not rated. Best result per type is saved on the profile. |
| **Guest** | A Firebase *anonymous* user. Can play everything, including ranked. Display name `Guest` + 4 digits (from the uid). Not shown on the leaderboard. Signing in later keeps the progress (account linking). |

## 2. Accounts (Firebase)

- Firebase **Auth**: Google, Email + password (with password reset), and Anonymous (guests).
- On first load with no user, the app signs in anonymously, so everyone always has a uid.
- "Sign in" for a guest **links** the anonymous account (`linkWithPopup` / `linkWithCredential`) so PLO
  and history carry over. If the Google/email account already exists, sign into it instead (the guest
  progress is dropped; tell the user).
- Display name: Google name, or asked at email sign-up (3-20 chars, letters/digits/_ and spaces).
- **Dev uses the Firebase Emulator Suite** (project id `demo-chessmove`, Auth on 9099, Firestore on 8080,
  UI on 4000). A real project is plugged in later through env vars only, with no code changes.

Env vars (`.env`, documented in `.env.example`):

```
# client (Vite)
VITE_FIREBASE_API_KEY=demo-key
VITE_FIREBASE_AUTH_DOMAIN=demo-chessmove.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=demo-chessmove
VITE_FIREBASE_APP_ID=demo-app
VITE_USE_EMULATORS=true
# server
FIREBASE_PROJECT_ID=demo-chessmove
FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099      # dev only
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080          # dev only
# GOOGLE_APPLICATION_CREDENTIALS=path/to/service-account.json   # production only
```

`npm run dev` starts: Firebase emulators (auth + firestore, data imported/exported to `.firebase-data/`
so accounts survive restarts), Vite, and the API server (which waits for the emulators).

## 3. Firestore data

```
users/{uid}
  name: string            # display name ("Guest1234" for guests)
  guest: boolean
  plo: number             # rounded Glicko-2 rating (display + leaderboard sort)
  rd: number              # Glicko-2 rating deviation
  vol: number             # Glicko-2 volatility
  provisional: boolean    # rd > 110
  games, wins, losses, draws: number
  bestRun: { puzzle: number, position: number }   # most puzzles solved in a solo run
  createdAt, updatedAt: timestamp
  lastMatchAt: timestamp | null

matches/{matchId}          # public
  mode: "puzzle" | "position"
  uids: [uidA, uidB]      # a bot gets a random 28-character uid like a real one (no user doc)
  names: [nameA, nameB]
  score: [solvedA, solvedB]
  mistakes: [mA, mB]
  winner: 0 | 1 | null    # index into uids, null = draw
  ploBefore: [a, b], ploAfter: [a, b]
  createdAt: timestamp

matchMeta/{matchId}        # server only (clients can't read it), see section 10
  mode, uids, createdAt
  bot: boolean            # true if one side was a bot
  botSide: 0 | 1 | null, botRating: number | null, botTraits: { strength, pace } | null
  previousMeetings: number   # rated matches between the same two humans in the 24 h before
  ratingFactor: 1 | 0.5 | 0  # share of the normal rating change that was applied
  reason: "time" | "complete" | "resign" | "disconnect"
  timing: [{ answers, medianMs, fastestMs }, { ... }]   # per side, for cheat review
```

- Only the **server** (Admin SDK) writes `plo/rd/vol/provisional/games/wins/losses/draws/lastMatchAt`,
  `matches/*` and `matchMeta/*`.
- Clients may create their own `users/{uid}` doc with default values (best runs 0, timestamps = server
  time), update their own `name`, raise (never lower) their own `bestRun.puzzle` / `bestRun.position` up
  to **500**, and flip their own `guest` from true to false once their token is no longer anonymous
  (after linking Google or email). `updatedAt` must be the server time. Enforced in `firestore.rules`.
- Everyone can open any `users/{uid}` by uid, and read `matches/*`. **Queries** on `users` must include
  `guest == false` (the leaderboard and rank queries do), so nobody can list or search guests.
- Leaderboard query: `users where guest == false orderBy plo desc limit 100` (composite index in
  `firestore.indexes.json`). Players with `provisional == true` are shown with a "?" after the PLO.
- Whether a match was against a bot is kept in `matchMeta` only, which clients can't read.

## 4. Rating (Glicko-2)

- New players and guests: **PLO 100**, RD 350, volatility 0.06, tau 0.5. PLO = round(rating). A rating never
  goes below **100** (the floor), so a new player who loses stays at 100. Glicko-2 only uses rating
  differences, so the math is the same as on the classic 1500 scale.
- PLO and item ratings are on different scales: a player of PLO p plays like an item rating of p + 500
  (`PLO_TO_PUZZLE`). Used for the ranked difficulty and the bot's strength.
- Every finished match is one rating period for both players: win 1, draw 0.5, loss 0.
- Provisional while RD > 110. RD also grows slowly with inactivity (apply the Glicko-2 "no games" step
  for each full day since `lastMatchAt`, capped at 350) before computing the new rating.
- Bots have a hidden Glicko rating near the player's (see 6). Results against bots count for the human
  (the bot's rating isn't stored).
- Implementation: `server/arena/glicko2.ts`, pure functions, with tests in `scripts/test-glicko.ts`
  (including the worked example from Glickman's paper: 1500/200 vs 1400/30 win, 1550/100 loss,
  1700/300 loss gives about 1464.06 / 151.52).

## 5. Puzzle and position banks

### Puzzles (Lichess puzzle database, CC0: https://database.lichess.org/#puzzles)
CSV columns: `PuzzleId,FEN,Moves,Rating,RatingDeviation,Popularity,NbPlays,Themes,GameUrl,OpeningTags`.
The CSV FEN is the position *before* the opponent's move; `Moves[0]` is that opponent move and the rest
is the solution (solver, reply, solver, ...).

Selection: Popularity >= 85, NbPlays >= 300, RatingDeviation <= 90, solution of 1-4 solver moves
(2-8 plies after the setup move), ratings 600 to 2800 spread evenly (100-point buckets), varied themes.

```ts
interface Puzzle {
  id: string;          // Lichess PuzzleId
  fen: string;         // CSV FEN (before the setup move)
  setup: string;       // UCI of the opponent's setup move (Moves[0]); the UI animates it first
  solution: string[];  // UCI moves after setup: solver, reply, solver, ...
  rating: number;
  themes: string[];
  gameUrl: string;
}
```

Two **disjoint** pools:
- **Ranked** pool: `server/data/puzzles.json`, at least **2400** puzzles. Server-only (never served to
  the browser), so solutions can't be looked up during a match.
- **Practice** pool: `public/data/puzzles-practice.json`, at least **1200** puzzles, for Puzzle Runs.

### Positions ("which position is better")
Built from real Lichess games with server analysis (see `scripts/build-quiz.ts`, which made the first
~520 in `public/data/better-quiz.json`).

```ts
interface PositionItem {
  id: string;
  title: string;
  forSide: "white" | "black";
  a: string; b: string;          // FENs
  answer: "a" | "b";
  concept: string;
  explanation: string;           // refers to "A" and "B" only
  difficulty: 1 | 2 | 3;
  rating: number;                // difficulty on the PLO scale, from the eval gap:
                                 // gap >= 3 -> ~900, 2-3 -> ~1200, 1.5-2 -> ~1500, 1-1.5 -> ~1800 (+ jitter)
  gameUrl?: string;
}
```

- **Ranked** pool: `server/data/positions.json`, at least **2000** items (new games, no FEN shared with
  the practice file).
- **Practice** pool: `public/data/better-quiz.json` (the existing file; add `rating` to every item).

## 6. Matchmaking and matches (server)

WebSocket endpoint **`/ws`** on the API server (`ws` package). Vite proxies `/ws` with `ws: true`.
All match logic is **server-authoritative**: the server holds solutions, the clock and the score.

### Queue
- Two queues: `puzzle` and `position`.
- A player's search range starts at PLO ± 75 and widens by 25 per second, up to ± 400.
- Two players match when each is inside the other's range.
- **Bot fallback**: if no human is matched after **8 seconds plus a random 0 to 3 seconds** (so the
  moment of the match doesn't give the bot away), the server creates a bot opponent.
  - Bot name and uid: a random 28-character uid in the Firebase alphabet, and the name made from it the
    same way as a guest's (`Guest` + 4 digits). The client can't tell it apart, even later from
    `matches/*`.
  - Bot rating: the player's rating + normal(0, 60), clamped to ±150. Each next bot in a row is
    tougher: the 2nd is centred 75 above the player and can be up to +225, the 3rd and later centred
    150 above and up to +300 (never more than 150 below). A match against a person, or 30 minutes
    without a bot match, starts the count again (kept in server memory, so a restart resets it too).
  - Per puzzle, the bot "thinks" for a log-normal time (median 7s for easy puzzles up to 20s for hard,
    relative to its rating) and solves with probability `1 / (1 + 10^((puzzleRating - botRating) / 400))`;
    otherwise it makes a mistake (counted like a human mistake) and moves on. Its progress is sent to the
    player exactly like a human opponent's.

### Match flow
- 3-second countdown, then **180 seconds**. Both players get the **same sequence** of 100 items
  (`rankedTarget`): the first **3 are warm-ups**, then it jumps to a little below the weaker player's
  level and climbs **exponentially** (`+60 * (e^(0.12 * (i - 3)) - 1)`), never slower than a minimum step.
  - **Puzzles** (`PUZZLE_LADDER`): warm-ups at 800, 850, 900; then from min PLO + 500 - 120, at least
    +25 per puzzle (a new player reaches about 1200 by the 15th). After the warm-ups there are no
    `hangingPiece` or `oneMove` puzzles, and no main motif (mate, fork, pin, skewer, discovered attack,
    deflection, sacrifice, ...: `motifOf`) repeats within 3 puzzles while nearby puzzles allow it.
  - **Positions** (`POSITION_LADDER`): warm-ups from the bank's easiest end (+40 each); then from
    min PLO + 500 - 250, at least +10 per item. The same concept (material, king safety, active
    pieces, ...) never comes twice in a row and the same opening (or "Endgame") not within 3 items,
    while nearby items allow it (`patternsOf`). Patterns still recur in a match, just not back to back.
  Solo runs keep their own gentle curve (`src/lib/curve.ts`).
- Puzzle items: the client gets `fen` + `setup` (never the solution). The client sends each of its moves;
  the server answers correct/incorrect and, if the puzzle continues, the opponent's reply. Any correct
  solver move that gives **checkmate** also counts as correct (puzzles can have alternative mates).
  A wrong move: the puzzle counts as a mistake and the next one comes (the solution is sent so the UI can
  show it briefly).
- Position items: the server randomly swaps A/B per item and sends `left`/`right` FENs and `forSide`;
  the client sends `left`/`right`.
- Score = puzzles solved. Winner = more solved; tie-break 1: fewer mistakes; tie-break 2: lower total
  time to the last solve; still equal = draw.
- If a player disconnects for more than 15 s during a match, they lose (the opponent wins with their
  current score). Leaving the queue is free.
- At the end the server updates both ratings (Glicko-2), writes `matches/{id}` and the user docs, and sends
  the result with the PLO change.

### Messages (JSON)

Client -> server
```ts
{ t: "hello", token: string }                       // Firebase ID token (anonymous tokens are fine)
{ t: "queue", mode: "puzzle" | "position" }
{ t: "cancel" }                                     // leave the queue
{ t: "move", matchId: string, idx: number, uci: string }      // puzzle item
{ t: "pick", matchId: string, idx: number, side: "left" | "right" }  // position item
{ t: "resign", matchId: string }
```

Server -> client
```ts
{ t: "welcome", me: { uid, name, plo, provisional, guest } }
{ t: "queued", mode, range: number, waitedMs: number }        // sent every second while searching
{ t: "matched", matchId, mode, startsAt: number, durationMs: 180000,
  me: { name, plo, provisional }, opponent: { name, plo, provisional, guest: boolean } }
{ t: "item", matchId, idx, kind: "puzzle", fen, setup, rating }
{ t: "item", matchId, idx, kind: "position", left, right, forSide, rating }
{ t: "verdict", matchId, idx, correct: boolean, reply?: string, done: boolean, solution?: string[] }
   // puzzle: reply = opponent's next move when the puzzle continues; done = item finished
   // position: done is always true; solution = ["left"|"right"] when wrong
{ t: "score", matchId, me: { solved, mistakes }, opponent: { solved, mistakes } }
{ t: "end", matchId, result: "win" | "loss" | "draw",
  me: { solved, mistakes, plo, ploDelta }, opponent: { name, solved, mistakes, plo } }
{ t: "error", message: string }
```
Server time is the reference: the client shows the clock from `startsAt` and `durationMs` using
`Date.now()` corrected by the offset measured at `matched`.

## 7. Screens and routes

Puzzles first. The learning content moves under **Learn**; old URLs keep working.

| Route | Page | Notes |
|---|---|---|
| `/` | Home | Arena first: your PLO, big "Play ranked" with a Puzzles / Positions switch, the two Run cards with your bests, top-5 leaderboard, then a small Learn strip. |
| `/arena` | Arena lobby | Pick type, see your PLO, press Play. Searching state shows the widening range and a cancel button. |
| `/arena/match` | Match | Board (puzzle) or two boards (position), both scores, the clock, the opponent's name and PLO. End screen: win/loss/draw, PLO change, Play again, Back to Arena. |
| `/runs/puzzle` | Puzzle Run | 3 lives, starts easy (about 800) and gets harder each solve; shows the best. |
| `/runs/position` | Position Run | Same with positions. |
| `/leaderboard` | Leaderboard | Top 100 registered players by PLO, your own rank highlighted (or "Sign in to appear here" for guests). |
| `/profile/:uid`, `/profile` | Profile | Name, PLO (with "?" if provisional), W/L/D, best Puzzle Run and Position Run, last 10 matches. Own profile: edit name, sign in/out, link account. |
| `/signin` | Sign in | Google, email + password (sign up / sign in / reset), "Keep playing as guest". |
| `/learn` | Learn hub | Tiles for Openings, Middlegame, Endgames, Play a bot, Review, Analysis, Free practice. |

Top nav (desktop): **Arena, Runs, Leaderboard, Learn** + on the right the PLO chip and the user menu
(avatar initials: Profile, Sign in / Sign out). Phone bottom bar: **Home, Arena, Runs, Ranks, Learn**.
The old XP "Lv 1 Pawn" chip goes away (XP stays only inside Learn pages).

## 8. Shared client modules (names are part of the contract)

| File | Exports |
|---|---|
| `src/lib/firebase.ts` | `app`, `auth`, `db` (emulators connected when `VITE_USE_EMULATORS=true`) |
| `src/lib/auth.tsx` | `AuthProvider`, `useAuth(): { user, profile, loading, isGuest, signInGoogle(), signInEmail(email, pw), signUpEmail(name, email, pw), resetPassword(email), signOut(), setName(name), getIdToken() }` |
| `src/lib/profiles.ts` | `getProfile(uid)`, `watchProfile(uid, cb)`, `getLeaderboard(limit)`, `getRecentMatches(uid, limit)`, `saveRunBest(type, solved)` |
| `src/lib/arena.tsx` | `ArenaProvider`, `useArena()` giving `{ status: "idle"|"connecting"|"queued"|"countdown"|"playing"|"ended", mode, range, waitedMs, match, item, verdict, score, end, queue(mode), cancel(), sendMove(uci), sendPick(side), resign(), clockMs }` |
| `src/lib/banks.ts` | `loadPracticePuzzles()`, `loadPracticePositions()` (fetch + cache the public JSON) |
| `src/components/PuzzleBoard.tsx` | `<PuzzleBoard fen setup onMove(uci) => Promise<{correct, reply?, done, solution?}> />`: animates the setup move, lets the solver move, plays replies, shows right/wrong |
| `src/components/PositionPick.tsx` | `<PositionPick left right forSide onPick(side) verdict? />` (two mini boards, reusing the quiz look) |
| `src/components/PloChip.tsx` | `<PloChip plo provisional />` |
| `src/components/UserMenu.tsx` | Header user button + menu |
| Pages | `src/pages/ArenaPage.tsx`, `MatchPage.tsx`, `PuzzleRunPage.tsx`, `PositionRunPage.tsx`, `LeaderboardPage.tsx`, `ProfilePage.tsx`, `SignInPage.tsx`, `LearnPage.tsx` (each a named export of the same name) |

Server: `server/arena/glicko2.ts`, `server/arena/banks.ts`, `server/arena/matchmaker.ts`,
`server/arena/match.ts`, `server/arena/bot.ts`, `server/arena/firebase.ts` (Admin SDK), `server/arena/ws.ts`
(attaches to the HTTP server created in `server/index.ts`).

## 9. Style

Same rules as everything else (docs/DESIGN.md, docs/VISUAL.md section 0): no emoji, icons from
`src/components/Icon.tsx`, one green primary per view, fits a 1280x650 window and a 390x844 phone without
page scrolling on play screens, plain friendly writing with no em dashes.

## 10. Security and fairness notes

What a cheater can and can't do, and the rule that stops each thing. The checks live in
`scripts/test-arena.ts` (section 6 there, plus the rules checks in section 2).

### Ratings and profiles (`firestore.rules`)
- A client can never write `plo`, `rd`, `vol`, `provisional`, `games`, `wins`, `losses`, `draws`,
  `lastMatchAt`, `matches/*` or `matchMeta/*`, through the SDK or the REST API. Only the Admin SDK can.
- A new doc must hold the defaults exactly (1500 / 350 / 0.06, zero games, best runs 0, server
  timestamps). Deleting your doc to start over is not allowed.
- Nobody can touch another player's doc (name, best runs, anything).
- `bestRun` only goes up, is a whole number and is capped at **500** per type. Both practice pools hold
  more than 500 items, so a real run never repeats an item before the cap. Best runs are reported by the
  browser, so they are a personal record, not a ranked number; the cap only keeps them sane.
  `saveRunBest` clamps to the same cap.
- `guest` can only go from true to false, and only with a non-anonymous token (after linking).
- Queries on `users` must include `guest == false`: you can't list guests or look one up by name.

### Tokens (`server/arena/firebase.ts` `verifyToken`)
- The token is checked by the Admin SDK (signature in production, expiry, project). Then the server
  reads the account itself: guest status comes from the account's sign-in providers, the name from its
  display name. A disabled account, a revoked session or an unknown uid is refused.
- Why: the Auth **emulator** mints unsigned tokens, so in development anyone can edit the claims (for
  example turn an anonymous token into a "password" one). The account lookup makes that useless. In
  production the signature protects the claims, so if the lookup times out there the claims are used.
- Never run production with `FIREBASE_AUTH_EMULATOR_HOST` set, and never use a `demo-` project id.

### The WebSocket (`server/arena/ws.ts`, `match.ts`)
- Ranked items never carry the answer: a puzzle item has `fen`, `setup` and `rating`, a position item
  `left`, `right`, `forSide` and `rating` (A/B swapped at random per item). The solution of an item is
  only sent after that item is over for that player.
- Moves and picks only count for the sender's own live match, its current item index and the right
  item kind. Anything else (another match id, an old or future index, a replay, a stranger's message)
  is ignored. One live match and one search per player; a newer tab takes over.
- Limits per socket: past 40 messages in a second they are dropped, past 120 the socket is closed;
  6 hellos a minute; 8 queue requests in 10 seconds; 6 open sockets per player; a socket that hasn't
  signed in within 30 seconds is closed; 5000 sockets in all. Messages are at most 16 KB.
- Leaving mid-match doesn't dodge a loss: after 15 s away you lose, and if time runs out first the
  score decides as usual. Resigning is a loss. Only leaving the queue is free.

### Files
- `server/data/*` (the ranked banks with solutions) is never served. Production serves only `dist/`;
  the Vite dev server refuses `server/`, `scripts/`, `.firebase-data/`, `.claude/`, logs and `.env`
  (`server.fs.deny` in `vite.config.ts`). Nothing under `src/` may import from `server/data`.
- The ranked pools share no puzzle or position with the public practice files.

### Bot disguise
- Over the wire a bot is a guest: same name pattern (from its uid, like a guest), `guest: true`, a
  rounded PLO near yours, provisional when its deviation is high, its progress sent as `score`
  messages exactly like a person's, never faster than 2.2 s per item. It is found after 8 to 11 s.
- In Firestore the public `matches` doc has a normal-looking uid and no bot flag. `matchMeta` (server
  only) records `bot: true`, the side, its hidden rating and traits.
- Known, accepted tells (none gives an edge during a match): a bot uid has no `users` doc and only ever
  one match, so someone digging through Firestore afterwards can guess.

### Rating farming
- Glicko-2 checked by hand against `glicko2.ts` (1500/350 beats 1620/120: 1740.29 / 260.94 and
  1587.39 / 117.48, identical to 1e-4).
- **Repeat-opponent rule** (`repeatFactor` in `firebase.ts`): for two humans, the rated matches they
  already played against each other in the last 24 hours decide how much the next one counts. 1st and
  2nd: in full. 3rd and 4th: half the rating, deviation and volatility change. 5th and later: no change
  (still saved as a game, win or loss). `ploDelta` in `end` shows the change that was applied. Bots
  never repeat, so the rule only touches people.
- Item variety: each item of a match is drawn from up to 40 unused items within 60 points of its
  target, so two matches at the same level share very few items and a saved answer list helps little.

### Left open (can't be stopped by the server alone)
- Engine help: a player can paste the FEN into an engine. `matchMeta.timing` keeps each side's median
  and fastest answer time so suspicious accounts can be reviewed later; there is no automatic action.
- The ranked puzzles come from the public Lichess database, so a determined cheater could look a FEN up.
- New anonymous accounts are free, so someone could make many and lose to themselves. Each new pair
  falls under the repeat rule, wins against brand-new accounts (deviation 350) are worth little, and both
  sides must land in the queue at the same moment, but it is not blocked.
- A guest can pick any valid name, and names are not unique.

## 11. Play with a friend (friendly matches)

- **Invite:** `{ t: "friend-create", mode }` makes a 6-character code (no 0/O/1/I/L), valid for 15 minutes;
  the server answers `{ t: "friend-room", code, mode, expiresAt }`, or `{ t: "friend-expired", code }` when
  it runs out. One open invite per player; joining the ranked queue closes it. `{ t: "friend-cancel" }`
  closes it.
- **Join:** `{ t: "friend-join", code }`. The match starts at once for both (same 3-minute sprint, same
  item sequence). Errors: unknown/expired code, your own code, host not online, host already in a match.
- **Links:** `/arena?join=CODE` joins; `/arena?invite=1&mode=puzzle|position` makes an invite (Home's
  "Play a friend").
- **Unrated:** `matched` carries `rated: false`. The result is saved as a `matches` doc with
  `friendly: true` (ploBefore == ploAfter), user docs are not touched (no PLO, games, wins or losses), and
  friendly matches don't count toward the repeat-opponent rule.
