# PeakChess UI guide

Goal: **simple, friendly, fits on one screen, works on phones.** A beginner should always know what they can do next.

PeakChess is **puzzle first**: ranked 1v1 puzzle and position matches (the Arena), solo Runs, a leaderboard and profiles. The learning sections sit one level down, under Learn. The contract for the Arena, accounts and routes is [ARENA.md](ARENA.md).

This file covers **UX and layout rules**. For everything visual (palette, fonts, type scale, radius, component looks, motion, focus, the "never do" list) see **[VISUAL.md](VISUAL.md)**, the "Scoresheet" visual system. It is the source of truth for looks; this file wins on behaviour.

## Information architecture

| Where | Route | What it is for |
|---|---|---|
| **Home** | `/` | One screen at 1280x650, no scrolling. Arena hero (your PLO, Puzzles / Positions switch, the green **Play ranked**, which goes straight into the queue), the two Run cards with your bests, the top 5 players, a compact Learn strip. On phones it is one column and may scroll; the hero and runs come first. |
| **Arena** | `/arena`, `/arena/match` | Lobby (pick a type, Play, searching state with Cancel), then the match board and the result. |
| **Runs** | `/runs`, `/runs/puzzle`, `/runs/position` | The chooser shows both runs with a preview and your best; each run is a play screen. |
| **Leaderboard** | `/leaderboard` | Top 100 registered players. Your row is highlighted (green wash and bar, "You" tag) and the head says "You are #N". Guests see a "Sign in to get on the leaderboard" card. Loading, empty and offline states each have one line and one button. |
| **Profile** | `/profile`, `/profile/:uid` | Initials avatar, name (editable on your own), PLO with the "?" note, W/L/D, run bests, last 10 matches (result, opponent, mode, score, PLO change). Own profile: Sign in for guests, Sign out for accounts. Desktop: two columns (you on the left, matches on the right, only the list scrolls). |
| **Sign in** | `/signin` | Google, then email with Sign in / Create account tabs and "Forgot password?". "Keep playing as guest" under the card. Errors are one plain sentence in a red note. |
| **Learn** | `/learn` | Courses (Openings, Middlegame, Endgames) and tools (Play a bot, Free practice, Review, Analysis). XP and the level live here only. |

**App shell** (`src/App.tsx`, styles in `core.css`):
- Desktop top bar: logo, then **Arena, Runs, Leaderboard, Learn**, then on the right the `PloChip` and the `UserMenu` button (initials avatar, plus the name from 1100px up). The learning pages light up Learn; profiles light up Leaderboard.
- Phone bottom bar: **Home, Arena, Runs, Ranks, Learn**. The header keeps the logo, the PLO chip and the avatar.
- The user menu holds Profile, Sign in or Sign out, and the sound switch. There is no XP chip in the header.
- Bots in the Arena look exactly like guests. Never show anything that tells them apart (no profile links for opponents, no "bot" label).

## Rules

1. **No emoji anywhere**: not in JSX, not in data, not in coach greetings or labels. Use `<Icon name="…"/>` or `<IconBadge name="…"/>` from `src/components/Icon.tsx` (the custom bold-outline chess icon set; see VISUAL.md for how icons sit in light-square holders). Chess annotation glyphs (`!`, `?!`, `?`, `??`) are fine.
2. **The page never scrolls on a "board" page.** Use `<Workspace>`; the board is sized by CSS (`var(--board)`). Only `.panel-body` may scroll. Must fit at 1280×720, 1440×900 and a 390×844 phone.
3. **One clear next step.** Each state shows a short status line ("Your move", "Find the best move for White") first in the panel body, and at most **3 buttons** in the panel footer. At most one `btn primary` is visible, and only for the real next step (Next move, Next mistake, Practise this line, Try again). While the board itself is the action (it's your move), no button is green. The coach and hints are always grey. Board utilities (flip, arrows, eval) go in the control row as icon buttons with `title`/`aria-label`; text actions go in the footer.
4. **Every mode explains itself** in one short sentence (`ModeSwitch` hint, at most ~45 characters so it fits one phone line). Labels are plain verbs: "Show best move", "Take back", "Try again", "Coach". An unanswered exercise offers "Skip" (grey), not a green "Next".
5. **No tab soup.** Don't put Engine / Club moves / Coach tabs side by side. Show the one thing that matters for the current mode; the coach opens as a sheet (`CoachSheet`) from a `CoachButton` or a "Why?" button.
6. **Mobile**: board on top (full width), panel below; tap targets ≥ 38px; no hover-only UI; bottom bar navigation is provided by the app shell.
7. Page-specific CSS goes in `src/styles/pages/<page>.css`, imported at the top of the page file. Use only the tokens listed in VISUAL.md section 2 (`--hall`, `--table`, `--chalk`, `--pencil`, `--rule`, `--rule-strong`, `--book-green`, `--flag-red`, `--sheet`, …); the old names (`--green`, `--panel`, `--line`, `--muted`, …) remain as aliases but should not be used in new code. Never add a colour, font, radius or shadow that VISUAL.md doesn't list. Core styles load before page styles, so a page rule only needs equal specificity to extend a core class.

## Building blocks

| Component | File | Use |
|---|---|---|
| `Workspace` | components/Workspace.tsx | `top?`, `evalBar?`, `board`, `controls` (one row under the board), `panel`, `coach?` |
| `Panel` | components/Workspace.tsx | `head` (fixed), children (scrolls), `foot` (fixed, ≤3 buttons) |
| `PanelHead` | components/Workspace.tsx | THE panel header on every board page: `kicker` (back link), `meta` (right of row 1), `icon`, `title`, `right`, `sub`, children (e.g. a `ModeSwitch`) |
| `TurnStatus` | components/Workspace.tsx | "Your move" / "Opponent is thinking…" status note |
| `Kicker` | components/Workspace.tsx | "← Openings" back link above a panel title (`to` or `onClick`) |
| `ModeSwitch` | components/Workspace.tsx | segmented modes with icon + one-line hint |
| `Note` | components/Workspace.tsx | status/feedback box, tone `good`, `bad`, `win`, `info` or `neutral` (shown as the `!` `?` `!!` `Δ` margin glyph), optional `icon`, `title` |
| `CoachSheet` / `CoachButton` | components/Workspace.tsx | AI coach sliding over the panel (on phones it covers the panel only, the board stays visible); `CoachButton` is secondary, label "Coach" |
| `CoachChat` `autoAsk` | components/CoachChat.tsx | `{ id: Date.now(), text, context? }`; `context` overrides the position for that question; queued if busy |
| `Board`, `ARROW` | components/Board.tsx | the chess.com-style board |
| `EvalBar` | components/EvalBar.tsx | thin evaluation bar (pass as `evalBar`; leave it out and `Workspace` keeps an empty `.eval-slot` so the board does not move) |
| `MoveList`, `NavButtons`, `ClassBadge` | components/MoveList.tsx | the scoresheet (ruled No. / White / Black grid); ⏮ ◀ ▶ ⏭ icon buttons |
| `EngineMini` | components/Panels.tsx | one-line engine verdict: eval box, description, best move |
| `EnginePanel` | components/Panels.tsx | full top lines (only where really needed) |
| `MovesPanel` | components/Panels.tsx | ONE list of "what players play here" (book + Lichess) |
| `BreakdownPanel` | components/Panels.tsx | material / king / activity / pawns / center (has `compact`) |
| `Markdown`, `Tabs` | components/Panels.tsx | |
| `MiniBoard` | components/MiniBoard.tsx | non-interactive thumbnail |
| `Icon`, `IconBadge` | components/Icon.tsx | see `ICONS` for names (pieces: king queen rook bishop knight pawn) |

Core CSS classes: `.page > .page-inner` (browse pages), `.page-head`, `.card`, `.tile-grid`, `.tile`, `.meta-row`, `.meta`, `.side-pill.white|black` (read-only label), `.side-switch` + `.side-dot` (the colour button), `.hub-progress`, `.disclosure` / `.disclosure-head`, `.done-check`, `.section-label`, `.btn` (`primary`, `ghost`, `danger`, `small`, `big`, `icon-only`, `block`), `.chip`, `.segmented`, `.input`, `.select`, `.toggle`, `.row` (`wrap`, `between`, `end`), `.grow`, `.muted`, `.small`, `.tiny`, `.center-page`, `.result-card`.

## Fluid (2026-11-29)

The hub pages (Home, Runs, Learn, Arena, Leaderboard) use a calmer, more playful layer inspired by
modern chess apps; visual ideas only, all code is our own. Styles: `src/styles/fluid.css`, pieces:
`src/components/Fluid.tsx`, sidebar: `src/components/Sidebar.tsx`.

- **Shell.** Desktop: a left sidebar (236px, an icon rail at 76px under 1240px wide) with a highlight
  that slides between items and a green "Play ranked" row; no top bar. Phones (900px and under): the
  top bar and bottom tabs. Size boards from `--vw` (the width left beside the sidebar), never `100vw`.
- **Surfaces.** Page `#161513`, flat cards `#23211e` (radius 16-22px, no borders), a lighter fill under
  the pointer. At most one deep-green card (`.fcard.brand`, the thing to play) and one cream card
  (`.fcard.cream`, the board's light square) per screen.
- **Type.** Bricolage Grotesque (`--display`) for headings and big numbers; the system font for reading.
- **Art.** Real positions as tilted boards (`<ArtBoard>`), bigger than their card and cut off by its edge,
  never behind text. Their arrows draw themselves when the card is pointed at. Two boards fan out.
- **Mascot.** The coach, the knight in sunglasses (`<Mascot>`), floats gently beside the greeting and hub
  titles and on the Coach tile; its lenses catch the light on hover.
- **Motion.** Pages rise in (`.rise`, staggered), anything pressable gives way (`scale(.96)`), numbers count
  up, rings sweep in, icons tilt on hover. Springy for things that move, quick for colour. Everything
  stops under `prefers-reduced-motion`.
- Board screens keep their layout (one board, one panel, fits the screen) and pick up the new colours.
