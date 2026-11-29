# PeakChess icon style

Reference: a bold black-outline "lineal" illustration — a hand flicking a pawn into a king, with little impact marks. Icons are **small chess scenes**, not generic UI symbols (no brain, robot head, chip, target, flask, mortarboard…).

## Rules

- Built with `makeIcon(name, body)` from `src/components/icons/makeIcon.tsx`: 48×48 grid, `stroke="currentColor"`, `fill="none"`, round caps/joins, stroke 3.5 (set by the factory — don't hard-code stroke widths except to make an element *thinner* for a detail, e.g. `strokeWidth={2.5}`).
- Keep ≥3px margin to the edge of the 48 grid. Content should fill the grid (optical size similar across icons).
- **Outlines only.** Solid `fill="currentColor"` (with `stroke="none"`) only for tiny accents (an eye, a dot, a check mark's head).
- Chess pieces are drawn with the shared shapes in `src/components/icons/pieces.tsx` (same silhouettes everywhere: round-headed pawn with a collar, knight with a mane notch, rook with three merlons, bishop with a mitre slit, queen with a pointed crown, king with a cross).
- **Action marks** (the signature detail): 2–3 short dashes radiating from a point of contact or a moving object; small arcs for motion. Use them where the icon tells a story (a move being played, a capture, an alarm).
- One idea per icon, readable at **18px**: big shapes, at most ~6 elements. Check with `npx tsx scripts/render-icons.tsx out.png name1,name2`.
- No text glyphs inside icons except chess annotation marks (`!`, `?`) drawn as strokes.

## Set

| name | scene |
|---|---|
| king, queen, rook, bishop, knight, pawn | the shared piece silhouettes |
| home | a rook-tower house (door in the base) |
| openings | a hand pushing a pawn forward, motion marks behind |
| middlegame | knight and bishop facing off with impact marks between them |
| endgames | a pawn arriving on the last rank, crown appearing above it |
| practice | a hand holding a piece above two board squares, dashed landing mark |
| play | a two-faced chess clock with buttons |
| review | a magnifying glass over a "?!" annotation |
| analysis | a board corner with a curved move arrow |
| coach | a knight with a speech bubble |
| engine | a fish (Stockfish) |
| bot | a knight head with an antenna and a round "screen" eye |
| people | two pawns side by side |
| hint | a lightbulb whose bulb is a pawn head |
| hand | an open hand (the "your move" hand) |
| scale, swords, shield, zap, flag, trophy, crown, target | concept icons drawn in the same style (balance with pawns, two crossed pieces, rook-fortress shield, exploding pawn, white resignation flag on a king, trophy cup, crown, board square with a target dot) |

Utility controls (arrows, chevrons, close, copy, send, undo, eye, sound, menu) stay Lucide — they're interface glyphs, not illustrations.
