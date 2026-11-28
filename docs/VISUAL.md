# ChessMove visual system: "Scoresheet"

This file is the single source of truth for how ChessMove **looks**. `docs/DESIGN.md` covers how it **behaves** (layout, fit-to-screen, ≤3 buttons, mobile). If the two disagree on a visual point, this file wins. If this file disagrees with DESIGN.md on a UX rule, DESIGN.md wins.

Four people will implement this in parallel. Use the exact tokens and values below. Do not "improve" a value locally. If something is missing, add it here first and then implement it.

---

## 0. Current rules (latest pass; these win over anything below that disagrees)

The sections further down describe the first "Scoresheet" pass. The app has since moved to chess.com-like solid surfaces. Where the text below says otherwise (cream scoresheet, condensed Archivo type, outlined chips, light-square icon holders, "no circles"), follow this list.

- **Type.** System font stack (`--font`), bold headings and buttons. Use the size tokens in `:root`: `--fs-meta` 13px (labels, hints, meta), `--fs-body` 14px (panel prose, note bodies), `--fs-strong` 15px (note titles, disclosure heads, buttons), `--fs-h3` 17px (card titles), `--fs-h2` 20px (panel titles, 18px on phones, 17px on short phones), `--fs-h1` 30px (hub titles). No rem fractions.
- **Buttons.** Solid `--raised` keys with a 3px bottom edge (`--edge`). `primary` is book green and means "the one next step on this screen". Never more than one green button visible. **The coach button is always secondary** (`CoachButton`, label "Coach"). Hints are never green. `:disabled` is a flat grey key (`--raised` background, `#6f6a61` text, no edge) for every variant, never a faded colour.
- **Panel head.** Always `PanelHead` (Workspace.tsx): row 1 = back link left, `meta` right (side switch, step count, side label); row 2 = 28px icon badge + 20px/800 title, optional `right` control; optional 13px `sub` line (a drill's goal, a page's one-line purpose). On phones the back link is hidden and `meta` floats beside the title.
- **Icon badge.** A line icon in `--chalk-2` on a dark `--raised` tile, radius `--r-ctl`. No cream tiles, no alternating colours. Cream (`--sheet`) means a board square only (logo, eval number chip).
- **Colour side.** A read-only side is a flat label: a 10px dot plus Pencil text (`.side-pill`, no background). The only control that changes it is a real button (`.btn.small.side-switch` with `.side-dot`), placed in the panel head.
- **Control row under the board** (`.ws-controls`). Left: move navigation as solid 44px icon keys (only where there is history to browse). Right: board utilities as ghost icon keys, in this order: flip, arrows/eye, then Resign on the play page. Text actions (Hint, Retry, Take back, Coach, Next mistake) go in the panel footer, never here. The row never scrolls or hides anything off-screen.
- **Eval bar.** One decimal in the label ("0.3", "M3"); on phones the label is hidden (12px bar). When a page or mode has no bar, `Workspace` renders an `.eval-slot` of the same width so the board never moves between modes.
- **Status.** "What to do now" is a `Note tone="good" icon="hand" title="Your move"` (see `TurnStatus`), or `tone="neutral" icon="bot"` while the opponent thinks. It always comes first in the panel body; look-back information (last move verdict, engine comparison) follows it.
- **Disclosures.** Every collapsible section uses `.disclosure` (on `<details>`) or `.disclosure-head` (on a toggle button with `aria-expanded`): `--hall` fill, no border, 40px min height, 15px/700 Chalk, Pencil icon left, CSS chevron right.
- **Chips** (coach suggestions): solid `--raised` with the edge, no outline. On phones they are one swipeable row.
- **Move list.** Dark inset grid. Badges only for book, inaccuracy, mistake and blunder; inaccuracy/mistake/blunder cells are also tinted (`.mv.cls-*`). Best/excellent/good stay plain.
- **Markers.** Step markers and colour keys are round dots or coloured text, never small squares (they read as checkboxes). Lesson steps: 8px dot (reading), 11px Pencil dot (exercise), green (solved), 22x10 Chalk pill (current).
- **Arrows.** Engine/book "move to play" = `ARROW.best` (green) everywhere. `ARROW.info` is a neutral grey-white used only for the coach's line preview and secondary engine lines. No blue anywhere.
- **Hubs.** Every hub uses `.page > .page-inner > .page-head` with a 30px h1, a Pencil lead line, and progress on the right as `.hub-progress` ("**3/5** lessons done", green number). No header icon tiles.

---

## 1. Concept

ChessMove should look like an over-the-board tournament, not an app kit. Picture the warm dark hall around the boards, the table you sit at, the **scoresheet** you write your moves on, the **clock** you press after you move, and the **annotation marks** (`!` `?` `!!` `Δ`) from chess books.

Most of the UI stays quiet. It uses warm dark fills, no drop shadows, small square-ish corners, and one condensed signage typeface with tabular numbers, so evals, ratings, percentages and move numbers line up like a crosstable.

There is one bold surface: **the scoresheet.** Wherever moves are recorded, they sit on paper that is exactly the board's light-square colour (`#ebecd0`), in a ruled `No. | White | Black` grid. The current move is filled with the board's own last-move tint. The board and the record then read as one object.

**Colour carries meaning and is never used as decoration.**
- Book green means "your move / correct / do this next".
- Flag red means "mistake / trap / blunder / error".
- Chalk and black-side fills mean White and Black.
- Sheet (light square) means "this is a chess record or diagram".

Every other surface is neutral.

The chess.com board (`#739552` / `#ebecd0`) and its pieces are not touched.

---

## 2. Palette

Six named colours. Everything else is a derived tone listed under its parent and must not be invented locally.

| Name | Hex | Meaning and use |
|---|---|---|
| **Hall** | `#2b2926` | Page background (the playing hall). Also the fill of things that lie *on* a panel: secondary buttons, inputs, note slips, coach reply slips. |
| **Table** | `#211f1c` | Panel, top bar, bottom bar, tiles, coach sheet: the surface you sit at. It is also the **ink** colour, used for text on Sheet, on Chalk cells and on green buttons. |
| **Sheet** | `#ebecd0` | Same as the board's light square. Used only for the scoresheet (move list) and icon holders ("a light square with a piece on it"). Never a page, panel or card background. |
| **Chalk** | `#f1efe8` | Primary text on dark, the White side (eval box, eval bar, W segment), the active mode cell, the active-nav rule and the focus ring. |
| **Book green** | `#81b64c` | Means **your move / correct / next step**, and nothing else. Used for the primary button, the `!` and `!!` glyphs, the picked row in Top 3, done marks, the next-step bar on Home, the XP fill and main-line tags. Never used on the logo, nav, headings or decoration. |
| **Flag red** | `#ff5a47` | Means **mistake / trap / blunder / error** (the clock flag falling). Used for the `?` glyph, trap counts, Mistake and Trap tags, danger buttons and error states. |

### Derived tones (the only other colours allowed in CSS)

| Token | Hex | Parent | Use |
|---|---|---|---|
| `--pencil` | `#a8a293` | Chalk | Secondary text, hints, captions, counts (6.4:1 on Table, 5.9:1 on Hall) |
| `--chalk-2` | `#d9d5cb` | Chalk | Long prose on dark (lesson text, coach replies) where full Chalk is too bright |
| `--rule` | `#403d38` | Chalk | Hairlines between rows of data, and the panel head and foot dividers. **Never the only boundary of an interactive control.** |
| `--rule-strong` | `#7a7468` | Chalk | Borders of controls (buttons, inputs, chips, mode strip). 3.2:1, which meets WCAG 1.4.11. |
| `--hover` | `#36332f` | Hall | Hover fill on secondary buttons and rows sitting on Hall |
| `--tile-hover` | `#26241f` | Table | Hover fill on tiles |
| `--black-side` | `#161513` | Table | Black's eval box, the B segment of bars, the Black swatch |
| `--draw` | `#8a857a` | Pencil | The D segment of W/D/B bars |
| `--green-edge` | `#45753c` | Book green | Clock-plunger bottom edge |
| `--green-hover` | `#8fc25a` | Book green | Primary hover |
| `--green-wash` | `rgba(129,182,76,.12)` | Book green | Picked row in Top 3 (with the 3px bar; never alone) |
| `--sheet-rule` | `#cfd1b4` | Sheet | Ruling inside the scoresheet |
| `--sheet-num` | `#4e5a3c` | Sheet | Move numbers on the scoresheet (6.1:1) |
| `--sheet-hover` | `#dfe1bf` | Sheet | Hover cell on the scoresheet |
| `--sheet-current` | `#b2c544` | Sheet | Current move (the board's last-move tint) |
| `--board-dark` | `#739552` | board | Logo square, and alternate icon holders on Home (see 5.9) |

### Move-quality colours (kept exactly; data, not UI)

These live in `CLASS_META` in `src/lib/chessUtils.ts` and **do not change**. They appear only on move-quality badges (`.mv-badge`) and review summaries, never as UI accents.

| Class | Colour | Glyph |
|---|---|---|
| book | `#a88865` | icon |
| best | `#81b64c` | icon |
| excellent / good | `#96bc4b` | icon / `!` |
| inaccuracy | `#f7c631` | `?!` |
| mistake | `#ffa459` | `?` |
| blunder | `#fa412d` | `??` |

(Check the exact list in `CLASS_META`. Whatever it holds is kept as it is.)

### Contrast (checked)

| Pair | Ratio |
|---|---|
| Chalk on Table | 15+:1 |
| Pencil on Table / Hall | 6.4:1 / 5.9:1 |
| Ink on Sheet | 13.6:1 |
| Ink on Book green | 6.8:1 |
| Book green text on Table | 6.8:1 |
| Flag red on Table / Hall | 5.3:1 / 4.7:1 |
| Ink on `--sheet-current` | about 9:1 |

### `:root` block (Dev A pastes this; the legacy names are kept as aliases so pages don't break)

```css
:root {
  /* named palette */
  --hall: #2b2926;
  --table: #211f1c;
  --ink: #211f1c;
  --sheet: #ebecd0;
  --chalk: #f1efe8;
  --book-green: #81b64c;
  --flag-red: #ff5a47;
  /* derived */
  --pencil: #a8a293;
  --chalk-2: #d9d5cb;
  --rule: #403d38;
  --rule-strong: #7a7468;
  --hover: #36332f;
  --tile-hover: #26241f;
  --black-side: #161513;
  --draw: #8a857a;
  --green-edge: #45753c;
  --green-hover: #8fc25a;
  --green-wash: rgba(129, 182, 76, 0.12);
  --sheet-rule: #cfd1b4;
  --sheet-num: #4e5a3c;
  --sheet-hover: #dfe1bf;
  --sheet-current: #b2c544;
  --board-dark: #739552;
  /* radius scale: tied to object size */
  --r-plate: 6px;   /* board, panel, tiles, coach sheet */
  --r-ctl: 4px;     /* buttons, inputs, mode strip, slips, scoresheet, thumbnails */
  --r-mark: 2px;    /* eval boxes, badges, icon holders, swatches, bars */
  /* motion */
  --t-fast: 80ms;
  --font: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;

  /* legacy aliases (do not use these names in new code) */
  --bg: var(--hall);
  --bg-deep: var(--table);
  --panel: var(--table);
  --panel-2: var(--hall);
  --panel-3: var(--hover);
  --line: var(--rule);
  --text: var(--chalk);
  --text-2: var(--chalk-2);
  --muted: var(--pencil);
  --green: var(--book-green);
  --green-dark: var(--green-edge);
  --green-soft: var(--green-wash);
  --red: var(--flag-red);
  --red-soft: transparent;
  --gold: #f7c631;        /* move-quality data only */
  --gold-soft: transparent;
  --orange: #ffa459;      /* move-quality data only */
  --blue: var(--pencil);  /* retired: "info" is Pencil + the Δ glyph */
  --blue-soft: transparent;
  --radius: var(--r-plate);
  --radius-sm: var(--r-ctl);
  --shadow: none;
  /* layout tokens (--header-h, --ws-pad, --ctl-h, --board, ...) are UNCHANGED */
}
```

---

## 3. Type system

**One family: the system UI font, as on chess.com.** The user asked for chess.com's font. chess.com uses its own proprietary "Chess Sans" with the system stack as fallback; Chess Sans can't be used here, so ChessMove uses that same system stack (Segoe UI on Windows, San Francisco on macOS/iOS, Roboto on Android). Nothing is downloaded.

```css
--font: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
```

Set `font-family: var(--font)` on `html, body, #root`, and on `button, input, select, textarea` (`font: inherit`). Headings and buttons use bold weights (700–800) like chess.com. Don't add `font-stretch` (system fonts have no condensed width) and don't load web fonts. The "Width" column in the scale below is obsolete; every size uses the normal width.

### Scale

| Role | Selector(s) | Size / line-height | Weight | Width | Colour |
|---|---|---|---|---|---|
| Home headline | `.home-title` | `clamp(30px, 3.2vw, 42px)` / 1.05 | 800 | 75% | Chalk |
| Page h1 | `.page-head h1` | 30 / 1.1 (phone 24) | 800 | 75% | Chalk |
| Panel title | `.panel-head h2` | 24 / 1.1 (phone 20) | 800 | 75% | Chalk |
| Logo wordmark | `.logo` | 22 / 1 | 800 | 75% | Chalk (one colour) |
| Section h2 (opening groups, list sections) | `.page h2`, `.section-label` when used as a heading | 20 / 1.2 | 700 | 75% | Chalk |
| Tile title | `.tile h3` | 17 / 1.25 | 700 | 100% | Chalk |
| Body | `html` | 15 / 1.45 | 400 | 100% | Chalk / `--chalk-2` for long prose |
| Secondary | `.muted`, `.small` | 14 / 1.4 | 400 | 100% | Pencil |
| Labels | `.section-label`, `.mode-hint`, `.meta`, `.panel-kicker`, `.side-pill`, form labels | 13 / 1.35 | 600 | 100% | Pencil (kicker and side tag: see components) |
| Tiny / legends | `.tiny`, legends under tables | 12 / 1.35 | 400 | 100% | Pencil |
| Caption (diagram captions) | `.home-caption`, diagram captions | 13 / 1.4 | 400 italic | 100% | Pencil |
| Buttons | `.btn` | 15 / 1 (phone footers 14) | 700 (primary 800) | 100% | |
| Bottom-bar labels | `.bottombar` labels | 11 / 1 | 600 | 100% | |
| SAN (scoresheet, tables) | `.mv`, `.top-move .san`, `.move-row .san` | 15 | 700 (main line 800, see 5.10) | 100% | |
| Move numbers | `.mv-no` | 13 | 600 | 87.5% | `--sheet-num` |
| Annotation glyphs | `.note::before` | 20 / 1 | 800 | 75% | by tone |
| Eval boxes | `.score-chip`, `.edge`, `.eval-label` | 14 (eval-bar label 11) | 800 | 75% | |

**Numerals:** apply `font-variant-numeric: tabular-nums lining-nums` to `.move-strip`, `.score-chip`, `.edge`, `.eval-label`, `.pct`, `.top-move`, `.move-row`, `.xp-level`, `.home-done`, `.meta`, and any rating or count. Columns of numbers must align.

**Weights in use:** 400, 600, 700, 800. Never use 900.

**Banned:** `text-transform: uppercase`, any `letter-spacing` above `0` (headline may use `-0.01em`), serif fonts, monospace fonts.

---

## 4. Shape, depth and rules

- **Fills separate areas. Hairline rules separate only rows of data** (scoresheet, candidate moves, club moves), plus the panel head and foot dividers. Do not rule section labels and do not box things inside boxes.
- **No `box-shadow` for depth anywhere.** The only exceptions are the primary button's inset plunger edge and the 1px `box-shadow` used as a frame or an "active" inset bar, as specified below. Delete `--shadow` usages.
- **No gradients** (delete the home hero's radial and linear washes).
- **Radius scale:** `--r-plate` 6px for big plates, `--r-ctl` 4px for controls, `--r-mark` 2px for small marks, and 0 inside grids. **No `999px` and no `50%` radius anywhere.** Pills and circles are removed, and the typing dots become squares.

---

## 5. Components

### 5.1 Page and app shell

- `html, body, #root`: background Hall.
- `.page` (browse pages): background Hall. Content sits directly on Hall. Tiles are Table plates.

### 5.2 Top bar (`.topbar`, desktop)

- Background Table, `border-bottom: 1px solid var(--rule)`. Height stays `--header-h`.
- **Logo mark** `.logo-mark`: a 30×30 square, background `--board-dark`, radius `--r-mark`, with the knight icon in Sheet. No shadow and no edge.
- **Wordmark** `.logo`: "ChessMove" in one colour (Chalk), 22px, 800, 75%. Remove the green `.logo b` colour (`.logo b { color: inherit }`).
- **Nav links** `.nav-link`: Pencil, 600, 14px, no background and no hover pill; radius 0. Hover: Chalk text. Active: Chalk text and icon, plus `box-shadow: inset 0 -2px 0 var(--chalk)`. The link must run the full bar height so the rule sits flush on the bar's bottom edge, like a section sign. The active icon is **not** green.
- **XP** `.xp-pill` becomes a rating card: `border: 1px solid var(--rule-strong)`, radius `--r-ctl`, padding `3px 8px`, transparent.
  - `.xp-level`: "Lv 3", 14px, 800, 75%, tabular, Chalk, no fill.
  - `.xp-title`: 12px Pencil.
  - `.xp-bar`: 3px tall, radius 0, track `--rule`, fill Book green.
- **Streak:** Chalk, tabular, 13px. No orange.
- **More menu:** Table, `1px solid var(--rule-strong)`, radius `--r-ctl`, no shadow.

### 5.3 Bottom bar (`.bottombar`, phone)

- Background Table, `border-top: 1px solid var(--rule)`. Height stays 62px.
- Items: Pencil icon and label (11px, 600).
- Active item: Chalk icon and label, plus `box-shadow: inset 0 2px 0 var(--chalk)` across the top of its cell. No green and no pill.

### 5.4 Panel (`.panel`)

- Background Table, radius `--r-plate`, no border, no shadow.
- `.panel-head`: padding `14px 16px 10px`, `border-bottom: 1px solid var(--rule)`.
- `.panel-body`: unchanged scroll behaviour and 12px gap.
- `.panel-foot`: `border-top: 1px solid var(--rule)`, with at most 3 buttons as before.
- **Kicker** `.panel-kicker` ("‹ Openings"): Pencil, 13px, 600. Hover: Chalk with an underline. Hidden on phone as today.
- **Trainer head badge:** the `IconBadge` beside the panel title uses the icon holder (5.9).

### 5.5 Buttons (`.btn`)

Heights are unchanged (38 normal / 50 `.big` / 32 `.small`, `.icon-only` square).

| Variant | Spec |
|---|---|
| `.btn` (secondary) | background Hall, `1px solid var(--rule-strong)`, Chalk text, weight 700, radius `--r-ctl`, no shadow. Hover: background `--hover`, border Chalk. |
| `.btn.primary`, **the clock plunger** | background Book green, colour Ink, weight 800, `border: 0`, `box-shadow: inset 0 -3px 0 var(--green-edge)`. Hover: `--green-hover`. `:active`: `transform: translateY(1px); box-shadow: inset 0 -1px 0 var(--green-edge)`, over 60ms. **This is the only raised object in the UI.** Icons inside use Ink. |
| `.btn.ghost` | transparent, no border, Pencil text. Hover: Chalk text, no fill. |
| `.btn.danger` | transparent, `1px solid var(--flag-red)`, Flag red text. Hover: `background: rgba(255,90,71,.1)`. |
| `:disabled` | `opacity: .4`, `cursor: not-allowed`. The primary drops its edge (`box-shadow: none`), so it no longer looks pressable. |

Never put two primaries in one footer.

### 5.6 Control strip under the board (`.ws-controls`), the clock keys

- Icon-only nav buttons (`NavButtons` and the undo button) are fused into one strip, like the keys of a digital clock.
  - Each key is 40×40, background Table, `1px solid var(--rule-strong)`, radius 0.
  - Adjacent keys use `margin-left: -7px` (this cancels the row's 6px gap and overlaps the borders by 1px).
  - The first key of a run gets `4px 0 0 4px` corners, the last gets `0 4px 4px 0`.
  - Hover: background `--hover`. Disabled: icon at `.4` opacity.
- Text controls in that row ("Play as Black") are `.btn.ghost`.

### 5.7 Mode switch (`.segmented`) and `.tabs`

- One strip: `border: 1px solid var(--rule-strong)`, radius `--r-ctl`, `padding: 0`, `gap: 0`, transparent background. Height about 36px (unchanged).
- Cells: transparent, Pencil, 14px, 600, with a 16px icon. Cells after the first get `border-left: 1px solid var(--rule)`. Radius 0, with the outer cells inheriting the strip's corners via `overflow: hidden` on the strip.
- **Active cell** (`aria-selected="true"`): background Chalk, colour Ink, weight 800, icon in Ink. This is the "lit face" of an inverted cell.
- Hover on an inactive cell: Chalk text.
- `.mode-hint` below: 13px Pencil, one line with ellipsis on phone (as today).

### 5.8 Tiles and cards on browse pages (`.tile`, `.card`, home pillars, opening tiles)

- Background Table, radius `--r-plate`, `border: 0`, no shadow.
- Hover: background `--tile-hover`, and the title (`h3`) underlined (1px, offset 3px), over 80ms. No lift, scale or translate. On opening tiles the thumbnail frame also turns Chalk.
- `.tile.active`: `box-shadow: inset 0 0 0 1px var(--chalk)`.
- Remove the `→` chevrons (`.home-go` gets `display: none`; the whole tile is the link).
- **Thumbnails** (`.thumb-board`, MiniBoard): radius `--r-ctl`, framed by `box-shadow: 0 0 0 1px var(--rule)`.
- **Done mark** `.done-check`: a 16px Book-green square, radius `--r-mark`, with an Ink check. Not a circle.
- **Progress** `.home-done`: plain tabular text "3/9", Book green, 700, no background and no pill, like a crosstable score.
- **Next-step tile** (`.home-continue`): `box-shadow: inset 3px 0 0 var(--book-green)` ("your move").
- **Section headers** on list pages ("As White"): 20px, 700, 75%, Chalk, preceded by a 14px side swatch (5.11) and followed by a Pencil count. No rule underneath.

### 5.9 Icon holder (`.icon-badge`, replaces the soft-tinted circles)

The custom icons sit in ink on a light board square, like a piece in a diagram.

```css
.icon-badge { background: var(--sheet); color: var(--ink); border-radius: var(--r-mark); display: inline-grid; place-items: center; }
.icon-badge.tone-green, .icon-badge.tone-gold, .icon-badge.tone-blue,
.icon-badge.tone-red, .icon-badge.tone-neutral { background: var(--sheet); color: var(--ink); }
```

- Sizes stay as passed (32–44px).
- **The tone does not change the colour**, because the old tints encoded nothing.
- **Graft from "Annotated Edition": a rank of the board on Home.** In the four Home pillars, even tiles use a dark square, so the row reads light, dark, light, dark like a rank:
  `.home-pillars > :nth-child(even) .icon-badge { background: var(--board-dark); color: var(--sheet); }`
  Use this only there.
- The icons must draw with `currentColor`. If an icon from the icon team hard-codes white, report it to them and do not edit their files.

### 5.10 Tags and meta (replace the pills)

- **`.meta` / `.meta-row`:** no fill, no radius, no padding. Text only, 13px, 600, Pencil, tabular. Items are separated by `column-gap: 14px` and **never** by `·`. A trap meta is Flag red with its icon. A done meta is Book green.
- **`.tag`:** text only, 12px, 600. No fill, no border, no radius.
  - `.tag.main` (Main line): Book green.
  - `.tag.trap` and the mistake tag: Flag red.
  - Other tags: Pencil.
- **Graft from "Club Room": bold is the main line.** In move tables, a row with the main-line tag sets its SAN in 800 and other rows in 600, as chess books do:
  `.move-row .san { font-weight: 600 } .move-row:has(.tag.main) .san { font-weight: 800 }`
- **`.chip`** (coach suggestions and similar): radius `--r-ctl`, `1px solid var(--rule-strong)`, Chalk, 13px, 600, transparent. Hover: Chalk border.

### 5.11 Side tag (`.side-pill`, `.op-side-dot`), a pairing-list colour mark

- `.side-pill`: no pill and no fill. `inline-flex; gap: 6px; align-items: center`, 13px, 600, Chalk.
  - `::before` is a 12×12 square, radius `--r-mark`.
  - `.white::before`: background Chalk.
  - `.black::before`: background `--black-side` with `1px solid var(--rule-strong)`.
- `.op-side-dot`: the same swatch at 14px.

### 5.12 Notes and feedback (`.note`), the annotation margin

The tinted wash and the 4px coloured left bar are removed. The status icon is replaced by a chess-book glyph in a margin.

```css
.note { position: relative; background: var(--hall); border: 0; border-radius: var(--r-ctl); padding: 10px 12px 10px 38px; color: var(--chalk-2); }
.note::before { position: absolute; left: 10px; top: 8px; width: 20px; text-align: center;
  font: 800 20px/1 var(--font); font-stretch: 75%; }
.note.good::before { content: "!";  color: var(--book-green); }
.note.win::before  { content: "!!"; color: var(--book-green); }
.note.bad::before  { content: "?";  color: var(--flag-red); }
.note.info::before { content: "Δ";  color: var(--pencil); }
.note.neutral { padding-left: 12px; }
.note-title { color: var(--chalk); font-weight: 700; font-size: 15px; }
.note:not(.neutral) .note-title > .icon { display: none; } /* the glyph replaces it */
```

Meaning of the glyphs: `!` good or correct, `!!` win or solved, `?` mistake, `Δ` "with the idea" (tip or info). Neutral notes keep their icon and have no glyph.

### 5.13 Move list (`.move-strip`), THE SCORESHEET

This is the signature surface. Every move list in the app uses it: trainer, practice, play, review and analysis.

```css
.move-strip { display: grid; grid-template-columns: 36px 1fr 1fr; gap: 0; padding: 0;
  background: var(--sheet); color: var(--ink); border-radius: var(--r-ctl);
  overflow-y: auto; max-height: 168px; font-variant-numeric: tabular-nums lining-nums; }
.move-strip > * { height: 28px; border-bottom: 1px solid var(--sheet-rule); display: flex; align-items: center; }
.move-strip .mv-no { justify-content: flex-end; padding-right: 8px; border-right: 1px solid var(--sheet-rule);
  font-size: 13px; font-weight: 600; font-stretch: 87.5%; color: var(--sheet-num); }
.mv { background: transparent; border: 0; border-radius: 0; padding: 0 10px; justify-content: flex-start;
  font-size: 15px; font-weight: 700; color: var(--ink); gap: 6px; }
.mv:hover:not(:disabled) { background: var(--sheet-hover); }
.mv.active { background: var(--sheet-current); }
.mv:focus-visible { outline: 2px solid var(--ink); outline-offset: -2px; }
.mv-no.ellipsis + .mv { grid-column: 3; }       /* Black's first move sits in the Black column */
.move-strip .empty { grid-column: 1 / -1; padding: 0 10px; color: var(--sheet-num); font-size: 13px; }
@media (max-width: 900px) { .move-strip { grid-template-columns: 32px 1fr 1fr; } }
```

- **One JSX change (class only):** in `MoveList.tsx`, the `{no}...` span gets `className="mv-no ellipsis"`.
- `.mv-badge` (move quality) becomes a 15px square, radius `--r-mark`, with the inline `CLASS_META` background and an Ink or white glyph as today. `.mv-badge.big` is 26px.
- The 168px max height (6 rows) is inside `.panel-body`, so page fit is unaffected. Auto-scroll to the current move is unchanged.

### 5.14 Engine and Top-3 box (`.top-moves`), and the club moves table (`.moves-table`)

- **No box background.** Rows are ruled: `border-bottom: 1px solid var(--rule)`, radius 0, padding `7px 8px`. Hover: background Hall. `:focus-visible` uses an outline with offset −2px.
- **`.top-moves-head`:** title 13px, 600, Chalk, plus "White to move" on the right with the side swatch (5.11), Pencil.
- **`.top-move`:**
  - rank: 13px, 600, Pencil, tabular, right-aligned;
  - SAN: 15px, 800, Chalk;
  - continuation: 13px Pencil with ellipsis;
  - eval box on the right.
- **`.top-move.picked`** (your move): `background: var(--green-wash); box-shadow: inset 3px 0 0 var(--book-green)`. No rounded outline.
- **`.top-move.picked.outside`** (outside the top 3): `border-top: 1px dashed var(--rule-strong); margin-top: 4px; box-shadow: inset 3px 0 0 var(--pencil)`, with no green wash.
- **Legend:** 12px Pencil.
- **`.move-row`** (club moves): columns unchanged. The SAN follows the 5.10 bold rule. The avg rating is Pencil, tabular. The `%` is Pencil, tabular.
- **Eval boxes** `.score-chip`, `.edge`: radius `--r-mark`, `min-width: 54px`, padding `2px 6px`, 14px, 800, 75%, tabular, centred.
  - `.w`: Chalk fill, Ink text.
  - `.b`: `--black-side` fill, Chalk text, `1px solid var(--rule-strong)`.
  - Equal / neutral: Hall fill, Pencil text.
- **W/D/B bar** `.wdb` and `.factor-bar`: 6px tall, radius 1px, W Chalk / D `--draw` / B `--black-side`, `outline: 1px solid var(--rule-strong)`.
- **`EngineMini`:** eval box, then the sentence in Chalk, then "Best move: dxe5" in Pencil with the SAN in Chalk 700. No "ENGINE" caps label. If a label is needed, use 13px 600 Pencil sentence case.

### 5.15 Eval bar (`.eval-bar`)

- Radius `--r-mark`, `outline: 1px solid var(--rule-strong)`, background `--black-side`, `.eval-white` Chalk.
- `::after` draws a 1px `--rule-strong` tick at `top: 50%` marking 0.00.
- `.eval-label`: 11px, 800, 75%, tabular.
- The height transition is **the** motion moment (section 7).

### 5.16 Board, home diagram, MiniBoard

Change **only the style literals**: squares, pieces, highlights, arrows and sizing are untouched.
- `Board.tsx`: `boardStyle: { borderRadius: 6, boxShadow: "0 0 0 1px #403d38", overflow: "hidden" }`.
- `HomePage.tsx` hero board: the same literal (radius 6).
- `MiniBoard` / thumbnails: radius 4 and the same 1px frame.
- **Diagram caption** under the home board: 13px italic Pencil, starting with small square swatches in the arrow colours (12px, radius `--r-mark`). Not numbered.

### 5.17 Coach sheet (`.coach-sheet`)

- Sheet: background Table, `1px solid var(--rule-strong)`, radius `--r-plate` (phone: `8px 8px 0 0`). No large shadow. On phone, where it floats over the page, `box-shadow: 0 -1px 0 var(--rule-strong)` only.
- Head: `.coach-sheet-head` holds the coach icon in an icon holder (5.9), "Coach" as 20px, 800, 75%, Chalk, and a ghost close button. It is ruled underneath by `--rule`.
- **Coach reply:** plain `--chalk-2` prose on a Hall slip, radius `--r-ctl`, padding `10px 12px`. No bubble tail.
- **User message:** right-aligned, transparent, `1px solid var(--rule-strong)`, radius `--r-ctl`, Chalk.
- **Error:** `1px solid var(--flag-red)` with Chalk text.
- **Typing indicator:** three 6px **squares** (radius 0) in Pencil, blinking at 1s.
- **Input:** as in 5.18. Send is `.btn.primary`.

### 5.18 Inputs (`.input`, `.select`, `textarea`, `.toggle`)

- Background Hall, `1px solid var(--rule-strong)`, radius `--r-ctl`, Chalk text, placeholder Pencil.
- Focus: border Chalk (in addition to the focus ring).
- Labels: 13px, 600, Pencil, sentence case.
- Error text: Flag red, 13px.
- `.toggle`: the track becomes a 4px-radius rectangle; when on, it is Book green with an Ink knob that is a square with a 2px radius.

### 5.19 Home hero

The text is left-aligned beside the board diagram, with **no gradient card**: background Hall, no border.
- Headline: 42px, 800, 75%, Chalk, one colour.
- Lead: 15px Pencil, `max-width: 60ch`.
- Two buttons: "Start learning" as `.btn.primary.big` and "Free practice" as `.btn.big`.
- The board leads, and the caption sits under it (5.16).
- Footer credits: 12px Pencil, spaced by gaps rather than dots.

---

## 6. Signature elements (do not drop these when trimming scope)

1. **The scoresheet.** Every move list is a ruled `No. | White | Black` grid on paper in the board's own light-square colour. The current move has the board's last-move tint.
2. **The annotation-glyph margin.** Notes use `!` `!!` `?` `Δ` in a 38px margin instead of coloured bars and generic icons.
3. **The clock-plunger primary button.** It is the only raised object, with a 3px inset edge that presses 1px.
4. **Light-square icon holders.** Icons are in ink on Sheet, like a piece in a diagram. On Home they alternate light and dark like a rank.
5. **Crosstable numerals and pairing-list marks.** Bold tabular numerals for evals, ratings, `%` and `3/9`. Eval boxes are white or black result cells. "You play White" is a colour square, not a pill.
6. **Clock-face controls.** The navigation keys under the board are fused into one strip. The eval bar is square-cornered with a 0.00 tick.

---

## 7. Motion

**There is one orchestrated moment: the eval bar.** When the engine's verdict changes, `.eval-white` animates its height over **450ms** with `cubic-bezier(.25,.8,.25,1)`, and the label follows. It is the needle of the game and the only thing that moves by itself.

Everything else only reacts:
- the primary button press: 60ms transform and edge;
- hover and selection: colour or background over 80ms (`--t-fast`). **No lift, scale or translate on hover;**
- the coach sheet opens with a transform only, over 160ms. Desktop: `translateY(8px)` to `0`. Phone: `translateY(100%)` to `0`. **Remove the opacity fade.** Visibility still toggles as today;
- loading: three 6px squares blinking at 1s.

There are no entrance animations, staggered reveals or fade-ins on pages, tiles, notes or lists.

```css
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { transition-duration: 0s !important; animation-duration: 0s !important; animation-iteration-count: 1 !important; }
  .typing span { opacity: .6; }
}
```

---

## 8. Focus and accessibility

```css
:focus-visible { outline: 2px solid var(--chalk); outline-offset: 2px; }
.move-strip :focus-visible { outline-color: var(--ink); outline-offset: -2px; }
.top-move:focus-visible, .move-row:focus-visible, .segmented button:focus-visible { outline-offset: -2px; }
:focus:not(:focus-visible) { outline: none; }
```

- Tap targets stay at 38px or more on phone.
- Never use `--rule` (`#403d38`) as the only boundary of a control. Use `--rule-strong`.
- Meaning is never carried by colour alone: glyphs (`!` `?` `Δ`), words (Mistake, Main line) and position (the picked bar) carry it as well.

---

## 9. Never do

- No near-black with one acid accent. Do not use green on the logo, nav, headings, icons-for-decoration or borders "for colour".
- No `border-radius: 999px` or `50%`. No pills and no circles, including dots, badges, chips, toggles and the typing indicator.
- No `box-shadow` for depth or "elevation", and no `--shadow`. The only shadows allowed are the plunger edge and 1px frame or inset-bar shadows specified here.
- No gradients and no tinted washes as decoration. The `--green-wash` is allowed only on the picked Top-3 row together with its bar.
- No soft-tinted icon circles, and no tone-coloured icon holders.
- No coloured left-border callout boxes.
- No `text-transform: uppercase`, no letter-spacing tracking, no small caps.
- No `·` between meta items, no `→` appended to links or tiles, no `—` fragments in labels.
- No hover lift, scale or translate. No fade or slide entrances. No staggered reveals.
- No new colours outside section 2. No new font families. No serif, no monospace. No weight 900.
- No numbered "Step 1 / Diagram 1" labels unless the content is a real sequence (move numbers are a real sequence).
- No hairline rules on section headings or around every block. Rules belong only between rows of data.
- No card inside a card. Lists inside panels are ruled rows, not boxed rows.
- No single accented word in headlines or the wordmark.
- Do not change the board squares, pieces, highlights or arrows. Do not change layout tokens (`--header-h`, `--ctl-h`, `--board`, `--panel-w`, …). Do not change behaviour, routes or data. Do not edit `src/components/Icon.tsx` or `src/components/icons/*`.

---

## 10. Wireframes

```
HOME, desktop 1280x720 (left-aligned text, board as the lead object, no gradient card)
+--------------------------------------------------------------------------------------------------+
| [#N] ChessMove   (o)Openings (o)Middlegame (o)Endgames (o)Practice (o)Play (o)Review   [Lv 3 ▬▬▬ ] |
|                  ‾‾‾‾‾‾‾‾‾‾‾ 2px Chalk rule under the current section                               |
+--------------------------------------------------------------------------------------------------+
|                                                                                                  |
|  +---------------------------------+    Learn chess the way real games go.                       |
|  | r . b q k . . r                 |    (system font 800, 42px, Chalk, one colour)               |
|  | p p p p . p p p                 |                                                             |
|  | . . n . . n . .     board plate |    Drill the openings club players really meet, see why     |
|  | . . b . p . . .     radius 6,   |    one position beats another, and win the key endgames...  |
|  | . . B . P . . .     1px rule,   |    (15px Pencil, max 60ch)                                  |
|  | . . P . . N . .     no shadow,  |                                                             |
|  | P P . P . P P P     arrows kept |    [▄ Start learning ▄]   [ Free practice ]                 |
|  | R N B Q K . . R                 |     green plunger          outlined                         |
|  +---------------------------------+                                                             |
|  ■ Ng5 and ■ Bc4 both aim at f7, Black's weak spot.  (13px italic, square swatches = arrow colours) |
|                                                                                                  |
|  +----------------------+ +----------------------+ +----------------------+ +---------------------+ |
|  |[□] Openings      3/9 | |[■] Middlegame    0/6 | |[□] Endgames      1/8 | |[■] Free practice    | |
|  | 9 openings, 33 lines | | 6 lessons and a quiz | | 8 drills             | | Any position        | |
|  | Learn the lines club | | See why one position | | Win the key endgames | | Set up any position | |
|  +----------------------+ +----------------------+ +----------------------+ +---------------------+ |
|  [□] light square / [■] dark square holder (a rank of the board); 3/9 = tabular green score       |
|  +▌---------------------------------------------+ +-----------------------+ +--------------------+ |
|  |▌[□] Next opening                    4 done   | |[□] Play a bot         | |[□] Review a game   | |
|  |▌    Practise the Italian Game                | |    Full game, your lvl| |    Paste a PGN...  | |
|  +▌---------------------------------------------+ +-----------------------+ +--------------------+ |
|   ▌ = 3px Book green bar: "your move"                                                              |
|            Stockfish 19        Lichess opening explorer        Claude coach      (12px Pencil)    |
+--------------------------------------------------------------------------------------------------+

OPENING TRAINER, desktop 1280x650 (What if? mode; sizes unchanged, only the panel body scrolls)
+----------------------------------------------------------+  +-----------------------------------------+
| e| 8 r n b q k b n r                                     |  | ‹ Openings                              |
| v| 7 p p p . . p p p                                     |  | [□] Queen's Gambit     ■ You play White |
| a| 6 . . . . . . . .      chess.com green board          |  |     (24px system font 800)  (square swatch)|
| l| 5 . . . p p . . .      radius 6, 1px #403d38 frame,   |  | +-----------+-----------+-------------+ |
|  | 4 . . P P . . . .      no drop shadow                 |  | |  Learn    | Practice  |▓▓ What if? ▓▓| |  joined cells, active = Chalk
|--| <- 0.00 tick                                          |  | +-----------+-----------+-------------+ |
|  | 2 P P . . P P P P                                     |  | Try any move for either side and see    |
|  | 1 R N B Q K B N R                                     |  | how players and the engine answer.      |
+----------------------------------------------------------+  |-----------------------------------------|
| [|<|‹|›|>|][↶]                       ⇅ Play as Black     |  | e3     Avg 1711   [███▒▒░░]   13%      |  ruled rows,
|  fused clock-key strip              ghost button        |  |-----------------------------------------|  tabular numbers
+----------------------------------------------------------+  | cxd5   Avg 1721   [████▒░░]   13%      |
                                                              |-----------------------------------------|
                                                              | Nf3    Avg 1705   [███▒▒░░]    4%      |  main line SAN = 800
                                                              |-----------------------------------------|
                                                              | [+0.68] White is slightly better.       |
                                                              |         Best move: dxe5                 |
                                                              | +----+-------------+-------------+      |
                                                              | |  1 | d4          | d5          |      |  SCORESHEET on #ebecd0
                                                              | |  2 | c4          |▓e5▓▓▓▓▓▓▓▓▓▓|      |  current move = #b2c544
                                                              | +----+-------------+-------------+      |
                                                              |-----------------------------------------|
                                                              | [▄▄ Ask the coach ▄▄]  [ Back to start ] |
                                                              +-----------------------------------------+

PRACTICE-MODE BODY, same panel
| ! | Nf3 is the best move, but not our main line   |  <- '!' glyph margin, #2b2926 slip, radius 4
|   | The engine is happy with it. Club players...  |
| Δ | Opponent played Nf6                           |
|   | A popular club move here (28% of games).      |
| Engine's top 3                    ■ White to move |
|  1  Nf3   Nf6 c4 e6                     [+0.26]   |
|▌ 2  c4    dxc4 Nf3 Nf6                  [+0.24]   |  <- picked: 3px green inset bar + faint green row
|  3  e3    e6 c4 Nf6                     [+0.12]   |
| + means White is better, − means Black is better. |

OPENINGS LIST, desktop
+--------------------------------------------------------------------------------------------------+
|  Openings                                         (30px system font 800)                          |
|  Learn the lines club players really play, then drill them.   (15px Pencil)                      |
|                                                                                                  |
|  □ As White   5 openings          (14px Chalk swatch, 20px condensed h2, Pencil count)           |
|  +------------------------------------------+  +------------------------------------------+    |
|  | +--------+  Italian Game                 |  | +--------+  Queen's Gambit               |    |
|  | |diagram |  Aim at f7 and castle fast.   |  | |diagram |  Offer a pawn to take the     |    |
|  | | 104px  |                               |  | |        |  centre.                      |    |
|  | +--------+  Beginner    3 lines          |  | +--------+  Intermediate  4 lines  △ 1 trap |  <- trap in #ff5a47, text only
|  +------------------------------------------+  +------------------------------------------+    |
|  ■ As Black   4 openings                                                                         |
|  +------------------------------------------+  +------------------------------------------+    |
|  | +--------+  Ruy Lopez ...                 |  | ...                                      |    |
|  tiles: #211f1c plates, radius 6, no shadow; diagram 4px radius + 1px rule; hover = Chalk frame  |
+--------------------------------------------------------------------------------------------------+

OPENING TRAINER, 390x844 phone (no page scroll; only the panel body scrolls)
+--------------------------------------+
| [#N] ChessMove         [Lv 3]  [···] |  52px, #211f1c
+--------------------------------------+
|e| +--------------------------------+ |
|v| |                                | |
|a| |   board  ~ (844-52-62)*0.45     | |
|l| |   = ~328px square              | |
| | |                                | |
| | +--------------------------------+ |
| [|<|‹|›|>|]           ⇅ Play as Black | 42px
| +----------------------------------+ |
| | Queen's Gambit    ■ You play White | |  20px condensed title; kicker hidden
| | [ Learn |▓Practice▓| What if? ]   | |
| | You play your side; we tell you i…| |  13px, one line, ellipsis
| |----------------------------------| |
| | ! | Nf3 is the main line          | |  <- scrolls
| |   | Club players choose it in 56%…| |
| | +---+------------+------------+   | |
| | | 1 | d4         | d5         |   | |  scoresheet, 32px number column
| | | 2 | c4         |▓e6▓▓▓▓▓▓▓▓▓|   | |
| | +---+------------+------------+   | |
| |----------------------------------| |
| | [▄ Hint ▄] [Take back] [Restart]  | |  ≤3 buttons, 14px, 40px tall
| +----------------------------------+ |
+--------------------------------------+
|  (o)    (o)     (o)     (o)    (o)   |  62px; active = 2px Chalk top rule + Chalk label
| Open.  Middle  Endg.   Play  Review  |
+--------------------------------------+
```

---

## 11. Work split for parallel implementation

The tokens land first. Everyone else uses only token names from section 2.

| Dev | Owns | Files |
|---|---|---|
| A | Tokens, font, base type, focus, buttons, inputs, chips, tags and meta, top bar, bottom bar, reduced motion | `index.html`, `src/styles/core.css` (sections: tokens, base, buttons, shell, forms) |
| B | Workspace components: panel, kicker, mode switch, control strip, notes, scoresheet, top-3 and moves tables, eval boxes, eval bar, coach sheet; plus the `MoveList` class change | `src/styles/core.css` (workspace and components sections), `MoveList.tsx` (class only) |
| C | Home and openings: hero, pillars (with the rank alternation), tiles, thumbnails, done marks, hero board literal | `pages/home.css`, `pages/openings.css`, `HomePage.tsx` (style literal only), `MiniBoard.tsx` (style literal only) |
| D | Middlegame, endgames, practice, play and review page CSS; `Board.tsx` style literal | `pages/middlegame.css`, `pages/endgames.css`, `pages/practice.css`, `pages/play-review.css`, `Board.tsx` |

**Before merging, everyone checks:**
1. No page scroll at 1280×650, 1280×720 and 390×844 on every board page.
2. `grep` finds no `999px`, `uppercase`, `letter-spacing`, `Nunito`, `box-shadow: 0 [1-9]`, `gradient(` or `·` in the CSS or labels.
3. Keyboard tab-through shows a Chalk ring everywhere, and an Ink ring inside the scoresheet.
4. Reduced motion turns off the eval-bar ease and the coach sheet transform.

**Verify:**
- Segoe UI, San Francisco and Roboto all support `tnum` (tabular numerals).
- Panel titles still ellipsize at 340px panel width.
- The icon team's icons are visible on both Sheet and `#739552` holders.
