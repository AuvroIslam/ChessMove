<p align="center">
  <img src="docs/readme/banner.png" alt="PeakChess: ranked chess puzzles, battles and lessons" width="100%">
</p>

# PeakChess

A chess puzzle site. Race other players in ranked 1v1 puzzle battles, climb the leaderboard, and practise on your own in solo runs. The learning sections (openings, middlegame, endgames, bots, game review, analysis) are still here, under **Learn**.

Live at [peakchess.tech](https://peakchess.tech). There's also an [Android app](https://github.com/AuvroIslam/PeakChessMobile) on the same accounts.

## Features

<img src="docs/readme/arena.png" alt="Arena: ranked puzzle battles, three minutes against a player near your rating" width="100%">

<img src="docs/readme/openings.png" alt="Openings: learn an opening by playing it; the coach explains mistakes and plays lines on the board" width="100%">

<img src="docs/readme/explorer.png" alt="What if?: see and practise the moves real players choose at your level" width="100%">

<img src="docs/readme/middlegame.png" alt="Middlegame: which of two positions is better" width="100%">

<img src="docs/readme/review.png" alt="Game review: import Chess.com or Lichess games, Stockfish reviews every move" width="100%">

## What's on the site

| Area | What you get |
|---|---|
| **Home** (`/`) | The Arena first: your PLO, a Puzzles / Positions switch and one green "Play ranked" button. Below it your two runs with your bests, the top 5 players and a small Learn strip. |
| **Arena** (`/arena`) | Ranked 1v1 matches against a player near your rating. Both of you get the same items for 3 minutes; whoever solves more wins. Two types: **Puzzles** (find the move or the winning line, from the Lichess puzzle database) and **Positions** (which of two positions is better). If nobody near your rating is searching, you still get a game within seconds. |
| **PLO** | Your rating, one number for both match types (Glicko-2). It shows a "?" while it is still settling. |
| **Runs** (`/runs`) | Solo practice: 3 lives, starts easy and gets harder with every solve. Not rated. Your best Puzzle Run and Position Run are on your profile. |
| **Leaderboard** (`/leaderboard`) | Top 100 signed-in players by PLO, your own row highlighted. |
| **Profile** (`/profile`, `/profile/:uid`) | PLO, wins, losses and draws, best runs and the last 10 matches. Change your name, sign in or sign out here. |
| **Accounts** (`/signin`) | Play straight away as a guest. Sign in with Google or email later and your PLO and history come with you. |
| **Your games** (`/review`) | Type a Chess.com or Lichess username (or link it once in Settings) and pick one of your recent games. Stockfish reviews every move, marks inaccuracies, mistakes and blunders, and the coach explains them. You can also paste a PGN. |
| **Settings** (`/settings`) | Name, linked Chess.com / Lichess accounts, board colours, coordinates, move dots, animation and sound. Signed-in players get the same settings and linked accounts on every device. |
| **Learn** (`/learn`) | Openings, middlegame lessons and the "which position is better" quiz, endgame drills, bots from about 400 to full strength, game review, analysis and free practice, with Stockfish and an AI coach. XP and levels live here. |

Navigation: the top bar has **Arena, Runs, Leaderboard, Learn**, then your PLO and your account button on the right. On phones a bottom bar has **Home, Arena, Runs, Ranks, Learn**. Old learning URLs (`/openings`, `/middlegame`, `/endgames`, `/play`, `/review`, `/analysis`, `/practice`) still work.

The full spec (data, rating, matchmaking, messages, routes) is [docs/ARENA.md](docs/ARENA.md). The UI follows [docs/DESIGN.md](docs/DESIGN.md) and [docs/VISUAL.md](docs/VISUAL.md): one icon set, every play screen fits on one screen (desktop and phone), one clear next step per state.

## Run it

You need Node 20+ and Java 11+ (the Firebase emulators run on Java).

```bash
npm install          # also copies the Stockfish WASM engine into public/engine
cp .env.example .env # optional, see below
npm run dev
```

`npm run dev` starts three things together:

| Name | What | Where |
|---|---|---|
| `fb` | Firebase emulators (Auth + Firestore) for the project `demo-chessmove` | Emulator UI http://127.0.0.1:4000, Auth :9099, Firestore :8080 |
| `web` | Vite dev server | http://localhost:5173 |
| `api` | API server (coach, explorer, arena WebSocket `/ws`), restarts when server files change | http://localhost:8787 |

No Firebase project or login is needed in development. Accounts, ratings and matches are saved in `.firebase-data/` when the
emulators stop, so they survive restarts. The emulator UI shows every user and document. Google sign-in in the emulator opens a
fake account picker where you can add any test account.

If Firebase can't be reached the site still works: Runs and Learn stay available and the account parts say they are offline.

Tests: `npm run test:glicko` (rating maths) and `npm run test:arena` (matchmaking and matches against throwaway emulators).

Production: `npm run build && npm start` (serves the built site and the API on port 8787).

### Plugging in a real Firebase project

Nothing in the code changes, only `.env`:

1. Create a Firebase project. In **Authentication**, turn on **Google**, **Email/Password** and **Anonymous**. Add your site's domain under *Authorized domains*.
2. Create a **Firestore** database, then deploy the rules and the leaderboard index from this repo:
   `npx firebase deploy --only firestore:rules,firestore:indexes --project <your-project-id>`.
3. Add a web app in the project settings and copy its config into `.env`:
   ```
   VITE_FIREBASE_API_KEY=...
   VITE_FIREBASE_AUTH_DOMAIN=<project>.firebaseapp.com
   VITE_FIREBASE_PROJECT_ID=<project>
   VITE_FIREBASE_APP_ID=...
   VITE_USE_EMULATORS=false
   ```
4. For the API server (it writes ratings and matches with the Admin SDK), create a service account key and set:
   ```
   FIREBASE_PROJECT_ID=<project>
   GOOGLE_APPLICATION_CREDENTIALS=path/to/service-account.json
   ```
   Leave `FIREBASE_AUTH_EMULATOR_HOST` and `FIRESTORE_EMULATOR_HOST` unset.
5. Run `npm run build && npm start`. `npm run dev` always starts the emulators, so use `npx vite` and `npx tsx watch server/index.ts` if you want to develop against the real project.

### Optional keys (`.env`)

- `ANTHROPIC_API_KEY`: enables the **AI coach** (Claude, streamed). The model is `claude-haiku-5-5` unless `COACH_MODEL` says otherwise (for example `claude-opus-5-5`). Without a key the coach answers from the engine and the positional checker.
- `LICHESS_TOKEN`: a free personal token from <https://lichess.org/account/oauth/token> (no scopes needed). Enables live **"what club players play"** statistics from the Lichess opening explorer, filtered by rating band. Without it the built-in opening book is used. (The explorer requires authentication.)

## How it works

- **Accounts:** Firebase Auth. With no user the app signs in anonymously, so everyone has a uid. Signing in from a guest links the guest account, so the PLO and history stay. Profiles live in `users/{uid}`; only the server changes ratings and results (see `firestore.rules`).
- **Arena:** server-authoritative matches over one WebSocket (`/ws`). The server keeps the solutions and the clock, rates both players with Glicko-2 and writes `matches/{id}`. When nobody near your rating is searching, a bot steps in after 8 seconds (`server/arena/`).
- **Puzzles:** two separate pools from the Lichess puzzle database (CC0): a ranked pool that never leaves the server (`server/data/puzzles.json`) and a practice pool for runs (`public/data/puzzles-practice.json`).
- **Engine:** Stockfish 19 "lite single-threaded" WASM in a Web Worker (`src/lib/engine.ts`). It runs in the browser, so no special server headers are needed.
- **Board:** `react-chessboard` with chess.com-style green squares, click-or-drag moves, legal-move dots and arrows; rules via `chess.js`.
- **Coach:** the browser builds a `[POSITION DATA]` block (FEN, diagram, Stockfish lines, club stats, positional breakdown, and engine checks of any move the student mentions, e.g. "what if Nf6?"). The server (`server/index.ts`) streams Claude's answer back over SSE. Engine data is treated as ground truth so the coach doesn't invent variations.
- **Game import:** the browser calls Chess.com's [published-data API](https://www.chess.com/news/view/published-data-api) and Lichess's [game export](https://lichess.org/api#tag/Games/operation/apiGamesUser) directly (`src/lib/gameImport.ts`), so no server is involved. Lichess answers "not found" to clients it treats as scripts, so a 404 on the game list is only reported as "no such player" when the profile is missing too. The Android app sends an identifying User-Agent for the same reason.
- **Content:** `src/data/*.ts`. Run `npm run verify-content` to check every opening move is legal, every lesson answer is approved by Stockfish, quiz answers match the engine, and endgame drills are winning or drawn as claimed.

## Project layout

```
server/index.ts            API: /api/coach (Claude, SSE), /api/explorer (Lichess proxy + cache), /api/health, /ws
server/arena/              Glicko-2, puzzle banks, matchmaker, matches, bots, Firebase Admin, WebSocket
server/data/               ranked puzzle and position pools (server only)
src/lib/                   firebase, auth, profiles, arena client, banks, engine wrapper, chess helpers, coach client
src/data/                  openings, middlegame lessons + quiz, endgame drills
src/components/            Board, PuzzleBoard, PositionPick, PloChip, UserMenu, EvalBar, MoveList, CoachChat, panels
src/pages/                 one file per page
firestore.rules            who may write what
scripts/                   content builders, verifiers and tests
```

## Android app

[PeakChessMobile](https://github.com/AuvroIslam/PeakChessMobile) is the React Native (Expo) app: the Arena, runs, leaderboard, opening trainer and settings, on the same Firebase accounts and the same API server. The APK is on its [releases page](https://github.com/AuvroIslam/PeakChessMobile/releases).

## Credits

Stockfish (GPLv3) via the `stockfish` npm package. Puzzles from the Lichess puzzle database (CC0). Lichess opening explorer. Piece set from `react-chessboard`.

## Deploy (Vercel + Render)

The website is static and runs on **Vercel**. The API server (ranked matches over WebSocket, the AI
coach, the Lichess explorer proxy) needs a long-running Node process, which Vercel can't host, so it
runs on **Render** (free tier) from the same repo.

1. **Firestore**: deploy the rules and indexes once: `npx firebase login`, then
   `npx firebase deploy --only firestore:rules,firestore:indexes --project <your-project-id>`.
2. **API on Render**: New > Blueprint > pick this repo and set the Blueprint path to `deploy/render.yaml` (it is not at the repo root, because Vercel would treat it as a second service). Fill in the secret values:
   `FIREBASE_SERVICE_ACCOUNT` (the whole service account JSON), `ANTHROPIC_API_KEY`, `LICHESS_TOKEN`,
   and `ALLOWED_ORIGINS` (your Vercel URL, e.g. `https://chessmove.vercel.app`). Note the service URL,
   e.g. `https://chessmove-api.onrender.com`.
3. **Website on Vercel**: Add New Project > import this repo (settings come from `vercel.json`). Add the
   environment variables `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`,
   `VITE_FIREBASE_APP_ID`, `VITE_USE_EMULATORS=false` and `VITE_API_URL=<your Render URL>`, then deploy.
4. **Firebase Auth**: Authentication > Settings > Authorized domains > add your Vercel domain.

Render's free tier sleeps after 15 minutes without traffic; the first visit after that takes about a
minute to wake the API (matches in progress are lost on a restart).
