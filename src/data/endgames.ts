// Endgame drills: the student plays against Stockfish from a set position.
// Every position is checked by `npm run verify-content`.
// Positions come from Lichess Practice studies and Wikipedia endgame articles (see `source`).
// Keep the array ordered by category, then difficulty: DrillPage's "Next drill" follows this order.
import type { IconName } from "../components/Icon";

export type DrillGoal =
  | { type: "mate" }
  | { type: "promote" }
  /** Survive this many of your own moves without the position becoming lost. */
  | { type: "hold"; moves: number }
  /** Take everything the opponent has, so only their king is left (or mate them). */
  | { type: "convert" };

export type EndgameCategory = "Basic mates" | "Pawn endgames" | "Rook endgames" | "Minor-piece endgames" | "Queen endgames";

export const ENDGAME_CATEGORIES: EndgameCategory[] = [
  "Basic mates",
  "Pawn endgames",
  "Rook endgames",
  "Minor-piece endgames",
  "Queen endgames",
];

export interface EndgameDrill {
  id: string;
  title: string;
  icon: IconName;
  category: EndgameCategory;
  difficulty: 1 | 2 | 3;
  fen: string;
  userColor: "white" | "black";
  expect: "win" | "draw";
  goal: DrillGoal;
  goalText: string;
  intro: string;
  keyIdeas: string[];
  /** Where the position comes from. */
  source?: { name: string; url: string };
}

const LICHESS_MATES_1 = "Lichess Practice: Piece Checkmates I";
const LICHESS_MATES_2 = "Lichess Practice: Piece Checkmates II";

export const ENDGAME_DRILLS: EndgameDrill[] = [
  // ------------------------------------------------------------------ Basic mates
  {
    id: "queen-mate",
    title: "Queen checkmate",
    icon: "queen",
    category: "Basic mates",
    difficulty: 1,
    fen: "8/8/3k4/8/8/4K3/8/4Q3 w - - 0 1",
    userColor: "white",
    expect: "win",
    goal: { type: "mate" },
    goalText: "Checkmate the lone king without giving stalemate.",
    intro:
      "The most important basic mate. Use the queen to shrink the king's box, then bring your own king up to help. The queen can't mate on her own.",
    keyIdeas: [
      "Make a 'knight's move' distance between queen and enemy king to shrink its box.",
      "Once the king is on the edge, stop moving the queen and walk your king over.",
      "Before every move, make sure the enemy king still has a legal move. If it has none and isn't in check, that's stalemate.",
    ],
    source: { name: LICHESS_MATES_1, url: "https://lichess.org/study/BJy6fEDf/U3r4wkFn" },
  },
  {
    id: "queen-rook-mate",
    title: "Queen and rook mate",
    icon: "queen",
    category: "Basic mates",
    difficulty: 1,
    fen: "8/8/3k4/8/8/4K3/8/Q6R w - - 0 1",
    userColor: "white",
    expect: "win",
    goal: { type: "mate" },
    goalText: "Checkmate with queen and rook. Your king can stay home.",
    intro:
      "With this much power you don't need your king at all. The queen and rook take turns cutting off rows, like the two-rook ladder, only faster.",
    keyIdeas: [
      "One piece fences off a row, the other checks on the next row.",
      "Keep both pieces away from the enemy king so it can't attack them.",
      "Watch for stalemate when the king is stuck in a corner.",
    ],
    source: { name: LICHESS_MATES_1, url: "https://lichess.org/study/BJy6fEDf/dW7KIuoY" },
  },
  {
    id: "ladder-mate",
    title: "Two-rook ladder",
    icon: "rook",
    category: "Basic mates",
    difficulty: 1,
    fen: "8/8/3k4/8/8/4K3/8/R6R w - - 0 1",
    userColor: "white",
    expect: "win",
    goal: { type: "mate" },
    goalText: "Checkmate with the two rooks working like a ladder. Your king isn't needed.",
    intro:
      "The rooks take turns checking, each one pushing the king back a row, until it's trapped on the edge. If the king gets close to a rook, swing it to the other side of the board.",
    keyIdeas: [
      "One rook guards a row, the other gives check on the next row.",
      "Keep the rooks far from the enemy king so it can't attack them.",
      "Finish on the edge: one rook on the 7th, the other mates on the 8th.",
    ],
    source: { name: LICHESS_MATES_1, url: "https://lichess.org/study/BJy6fEDf/8K8FdT6P" },
  },
  {
    id: "rook-mate",
    title: "Rook checkmate",
    icon: "rook",
    category: "Basic mates",
    difficulty: 1,
    fen: "8/8/3k4/8/8/4K3/8/4R3 w - - 0 1",
    userColor: "white",
    expect: "win",
    goal: { type: "mate" },
    goalText: "Checkmate with king and rook.",
    intro:
      "Harder than the queen mate: the rook cuts the king off along a rank or file, and your king takes the opposition to push it back, one row at a time.",
    keyIdeas: [
      "Use the rook to build a 'fence' the enemy king can't cross.",
      "Bring your king in front of the enemy king (opposition), then check with the rook to push it back.",
      "If the enemy king attacks your rook, move the rook far away along the same line.",
      "Use a 'waiting' rook move when you need the enemy king to step into opposition.",
    ],
    source: { name: LICHESS_MATES_1, url: "https://lichess.org/study/BJy6fEDf/VeKiltmx" },
  },
  {
    id: "two-bishops-mate",
    title: "Two bishops mate",
    icon: "bishop",
    category: "Basic mates",
    difficulty: 2,
    fen: "8/8/3k4/8/8/2BBK3/8/8 w - - 0 1",
    userColor: "white",
    expect: "win",
    goal: { type: "mate" },
    goalText: "Checkmate with two bishops and your king.",
    intro:
      "Side by side, the two bishops make a wall the king can't cross. Your king walks up behind the wall, and together they push the enemy king into a corner. Any corner works.",
    keyIdeas: [
      "Put the bishops next to each other: they cover two diagonals in a row.",
      "Your king does the pushing. The bishops just keep the wall in place.",
      "In the corner, keep a spare bishop move ready so you don't give stalemate.",
    ],
    source: { name: LICHESS_MATES_2, url: "https://lichess.org/study/Rg2cMBZ6/17sHdtD6" },
  },
  {
    id: "queen-vs-knight",
    title: "Queen against knight",
    icon: "queen",
    category: "Basic mates",
    difficulty: 2,
    fen: "8/8/3kn3/8/8/3KQ3/8/8 w - - 0 1",
    userColor: "white",
    expect: "win",
    goal: { type: "mate" },
    goalText: "Win the knight or mate straight away. Either way, finish with checkmate.",
    intro:
      "A queen beats a knight easily, but the knight loves forks. Bring your king close, keep the queen off squares the knight can hit, and the knight soon gets separated from its king.",
    keyIdeas: [
      "Before every move, check where the knight can jump. Don't allow a fork of king and queen.",
      "Push the enemy king and knight apart. Once they're split up, the knight falls.",
      "After the knight is gone, finish with the normal queen mate.",
    ],
    source: { name: LICHESS_MATES_2, url: "https://lichess.org/study/Rg2cMBZ6/duxBgZ8t" },
  },
  {
    id: "queen-vs-bishop",
    title: "Queen against bishop",
    icon: "queen",
    category: "Basic mates",
    difficulty: 2,
    fen: "8/8/3kb3/8/8/3KQ3/8/8 w - - 0 1",
    userColor: "white",
    expect: "win",
    goal: { type: "mate" },
    goalText: "Hunt down the bishop (or mate straight away) and finish with checkmate.",
    intro:
      "The bishop can't do much against a queen. Use queen checks and forks to win it, or drive the king to the edge and mate it with the bishop still on the board.",
    keyIdeas: [
      "Look for checks that also attack the bishop. That's a fork, and the bishop drops.",
      "Bring your king up. The queen alone can't do the whole job.",
      "Don't get greedy: a mate is just as good as winning the bishop.",
    ],
    source: { name: LICHESS_MATES_2, url: "https://lichess.org/study/Rg2cMBZ6/qooQw3mQ" },
  },
  {
    id: "bishop-knight-finish",
    title: "Bishop and knight: the last steps",
    icon: "knight",
    category: "Basic mates",
    difficulty: 2,
    fen: "8/8/1k1K4/8/2BN4/8/8/8 w - - 0 1",
    userColor: "white",
    expect: "win",
    goal: { type: "mate" },
    goalText: "Mate with bishop and knight in the corner your bishop controls.",
    intro:
      "Bishop and knight can only mate in a corner the bishop covers. Your bishop is light-squared, so aim for a8 or h1. The enemy king is already near a8: keep it there and finish the job.",
    keyIdeas: [
      "Mate only works in a corner of your bishop's colour (a8 here).",
      "King, bishop and knight work as a team. The knight covers the squares the bishop can't.",
      "Watch for stalemate when the king is boxed in the corner.",
    ],
    source: { name: LICHESS_MATES_2, url: "https://lichess.org/study/Rg2cMBZ6/9CYWkR3I" },
  },
  {
    id: "bishop-knight-mate",
    title: "Bishop and knight mate",
    icon: "knight",
    category: "Basic mates",
    difficulty: 3,
    fen: "8/8/3k4/3B4/3K4/8/3N4/8 w - - 0 1",
    userColor: "white",
    expect: "win",
    goal: { type: "mate" },
    goalText: "The hardest basic mate. Drive the king to a8 or h1 and mate it within 50 moves.",
    intro:
      "This one takes patience. First push the king to the edge, then walk it towards a light corner (a8 or h1), because that's where your light-squared bishop can help mate. You have 50 moves before it's a draw.",
    keyIdeas: [
      "Step one: drive the king to the edge with your king and pieces together.",
      "If it runs to a dark corner, chase it along the edge to a light corner (the 'W' manoeuvre with the knight).",
      "Bishop and knight on opposite colours cover each other's holes. Keep them close to your king.",
    ],
    source: { name: LICHESS_MATES_2, url: "https://lichess.org/study/Rg2cMBZ6/dkyqC39B" },
  },
  {
    id: "queen-vs-rook",
    title: "Queen against rook",
    icon: "queen",
    category: "Basic mates",
    difficulty: 3,
    fen: "8/3kr3/8/3KQ3/8/8/8/8 w - - 0 1",
    userColor: "white",
    expect: "win",
    goal: { type: "mate" },
    goalText: "Win the rook with a fork, then mate. Stockfish defends well.",
    intro:
      "Queen beats rook, but only with good technique. Push the king to the edge with the rook next to it, then use queen moves that put Black in zugzwang. When the rook has to step away from its king, a queen fork wins it.",
    keyIdeas: [
      "Get the enemy king to the edge first, with your king close by.",
      "The rook wants to stay next to its king. Make waiting moves until it has to leave.",
      "Once the rook steps away, look for a queen check that also hits the rook.",
      "Careful: the rook will try for stalemate tricks and skewers.",
    ],
    source: { name: LICHESS_MATES_2, url: "https://lichess.org/study/Rg2cMBZ6/807Ghffh" },
  },

  // ------------------------------------------------------------------ Pawn endgames
  {
    id: "kp-key-squares",
    title: "Key squares: king in front",
    icon: "pawn",
    category: "Pawn endgames",
    difficulty: 1,
    fen: "8/8/8/1k6/8/4K3/2P5/8 w - - 0 1",
    userColor: "white",
    expect: "win",
    goal: { type: "promote" },
    goalText: "Get your king in front of the pawn and promote it.",
    intro:
      "A pawn on the 2nd rank wins if your king reaches a key square two rows in front of it (b4, c4 or d4 here). Don't push the pawn yet. Race your king up first.",
    keyIdeas: [
      "Key squares for a pawn on c2: b4, c4 and d4.",
      "King first, pawn later. An early pawn push lets Black's king block it.",
      "Once your king stands on a key square, the win is just technique.",
    ],
    source: { name: "Lichess Practice: Key Squares", url: "https://lichess.org/study/xebrDvFe/o3Hq4RZ0" },
  },
  {
    id: "kp-opposition",
    title: "Opposition: step past the king",
    icon: "pawn",
    category: "Pawn endgames",
    difficulty: 1,
    fen: "8/2k5/8/8/2PK4/8/8/8 w - - 0 1",
    userColor: "white",
    expect: "win",
    goal: { type: "promote" },
    goalText: "Use your king to reach a key square, then promote the pawn.",
    intro:
      "Your king is next to the pawn and Black's king is waiting in front. One king move wins, most others only draw. Find the square that takes the opposition and gets you closer to b6, c6 or d6.",
    keyIdeas: [
      "The kings face each other with one square between them: that's the opposition.",
      "The side that does NOT have to move holds the opposition.",
      "Head for the key squares in front of the pawn, not for the pawn itself.",
    ],
    source: { name: "Lichess Practice: Opposition", url: "https://lichess.org/study/A4ujYOer/eNlmabX1" },
  },
  {
    id: "rook-pawn-draw",
    title: "Rook pawn: run to the corner",
    icon: "shield",
    category: "Pawn endgames",
    difficulty: 1,
    fen: "8/8/8/8/pk6/8/3K4/8 w - - 0 1",
    userColor: "white",
    expect: "draw",
    goal: { type: "hold", moves: 12 },
    goalText: "You're White. Get your king to the corner and hold the draw for 12 moves.",
    intro:
      "A rook pawn (a- or h-pawn) is the weakest pawn there is. If your king gets into the corner in front of it, Black can never push you out, and the best they get is stalemate.",
    keyIdeas: [
      "Head for c1, b1 and a1. Those squares are all you need.",
      "Once you're in the corner, just shuffle. Black can't drive you out.",
      "Don't wander off: if Black's king takes b2 or c2 first, the pawn runs.",
    ],
    source: { name: "Lichess Practice: Key Squares", url: "https://lichess.org/study/xebrDvFe/AVrhWm1m" },
  },
  {
    id: "kp-win",
    title: "King and pawn: escort the pawn",
    icon: "pawn",
    category: "Pawn endgames",
    difficulty: 2,
    fen: "4k3/8/8/4K3/8/8/4P3/8 w - - 0 1",
    userColor: "white",
    expect: "win",
    goal: { type: "promote" },
    goalText: "Promote your pawn safely (the new queen must not be captured).",
    intro:
      "Your king is in front of the pawn, and that's what wins. The king clears the way and controls the queening square while the pawn follows. Push the pawn too early and you can throw the win away.",
    keyIdeas: [
      "King first, pawn second: the king should lead the way.",
      "Your king is already well in front of the pawn, so the win is there. Keep it ahead and don't let Black's king block the way.",
      "Use pawn moves as 'spare tempi' to gain the opposition.",
    ],
    source: { name: "Wikipedia: King and pawn versus king endgame", url: "https://en.wikipedia.org/wiki/King_and_pawn_versus_king_endgame" },
  },
  {
    id: "kp-defend",
    title: "Opposition: hold the draw",
    icon: "shield",
    category: "Pawn endgames",
    difficulty: 2,
    fen: "8/4k3/8/8/4PK2/8/8/8 b - - 0 1",
    userColor: "black",
    expect: "draw",
    goal: { type: "hold", moves: 15 },
    goalText: "You're Black. Stop the pawn: hold the draw for 15 moves.",
    intro:
      "The defending king must stay in front of the pawn and use the opposition: when the kings face each other with one square between them, the side that does NOT have to move holds the position.",
    keyIdeas: [
      "Block the pawn's path with your king.",
      "When White's king steps forward, take the opposition directly in front of it.",
      "On the back rank, if the pawn reaches the 7th with check, step to the square in front of it. Stalemate saves you.",
    ],
    source: { name: "Wikipedia: Opposition (chess)", url: "https://en.wikipedia.org/wiki/Opposition_(chess)" },
  },
  {
    id: "kp-any-route",
    title: "Key squares: the long way round",
    icon: "target",
    category: "Pawn endgames",
    difficulty: 2,
    fen: "5k2/8/8/8/8/2P5/8/3K4 w - - 0 1",
    userColor: "white",
    expect: "win",
    goal: { type: "promote" },
    goalText: "Reach a key square by any route, then promote.",
    intro:
      "A study by Jan Drtina (1908). Black's king is far away, but it's coming. The key squares for the c3-pawn are b5, c5 and d5. Only one first move gets your king there in time.",
    keyIdeas: [
      "Count moves: which key square can your king reach before Black's king gets close?",
      "The direct route (d2, d3, c4) fails: Black takes the opposition. Swing round through c2, b3 and b4 instead.",
      "Leave the pawn alone until your king is on a key square.",
    ],
    source: { name: "Lichess Practice: Key Squares", url: "https://lichess.org/study/xebrDvFe/S8rbDQmn" },
  },
  {
    id: "distant-opposition-draw",
    title: "Distant opposition: hold the draw",
    icon: "shield",
    category: "Pawn endgames",
    difficulty: 2,
    fen: "8/8/8/5kp1/8/8/8/6K1 w - - 0 1",
    userColor: "white",
    expect: "draw",
    goal: { type: "hold", moves: 12 },
    goalText: "You're White. Keep Black's king out and hold the draw for 12 moves.",
    intro:
      "The kings are far apart, but the opposition still matters. Stand on the same file as Black's king with an odd number of squares between you, and it can't get past.",
    keyIdeas: [
      "Distant opposition: same file, 3 or 5 squares apart, and it's the other side's move.",
      "Only one first move keeps it. Count the squares between the kings.",
      "As Black's king comes closer, keep facing it. Distant opposition turns into normal opposition.",
    ],
    source: { name: "Lichess Practice: Opposition", url: "https://lichess.org/study/A4ujYOer/l8qK4ptd" },
  },
  {
    id: "distant-opposition-win",
    title: "Capablanca's distant opposition",
    icon: "crown",
    category: "Pawn endgames",
    difficulty: 3,
    fen: "4k3/8/8/1p5p/1P5P/8/8/4K3 w - - 0 1",
    userColor: "white",
    expect: "win",
    goal: { type: "promote" },
    goalText: "Take the distant opposition, win a pawn and promote.",
    intro:
      "From Capablanca. All the pawns are stuck, so the king that gets in first wins a pawn. One quiet king move takes the distant opposition, and from then on Black always has to give way.",
    keyIdeas: [
      "Take the opposition from far away: your king on the same file, an odd number of squares apart.",
      "When Black steps aside, you step forward to the other side.",
      "Once your king gets next to the b5- or h5-pawn, it falls and the rest is easy.",
    ],
    source: { name: "Wikipedia: Opposition (chess)", url: "https://en.wikipedia.org/wiki/Opposition_(chess)" },
  },
  {
    id: "reti-study",
    title: "Réti study: chase two hares",
    icon: "sparkles",
    category: "Pawn endgames",
    difficulty: 3,
    fen: "7K/8/k1P5/7p/8/8/8/8 w - - 0 1",
    userColor: "white",
    expect: "draw",
    goal: { type: "hold", moves: 12 },
    goalText: "You're White. It looks hopeless, but you can draw. Hold for 12 moves.",
    intro:
      "Réti's famous study from 1921. Your king can't catch the h-pawn, and your c-pawn looks lost. But a king moving on the diagonal does two jobs at once: it chases the h-pawn and heads to help the c-pawn.",
    keyIdeas: [
      "Walk the king down the long diagonal. It gets closer to both pawns at the same time.",
      "If Black chases the h-pawn, your c-pawn promotes too.",
      "If Black takes your c-pawn, your king is back inside the square of the h-pawn.",
    ],
    source: { name: "Wikipedia: Réti endgame study", url: "https://en.wikipedia.org/wiki/R%C3%A9ti_endgame_study" },
  },
  {
    id: "square-race",
    title: "Rule of the square: one move to save it",
    icon: "target",
    category: "Pawn endgames",
    difficulty: 3,
    fen: "8/8/8/8/pK6/8/5P2/1k6 b - - 0 1",
    userColor: "black",
    expect: "draw",
    goal: { type: "hold", moves: 10 },
    goalText: "You're Black. Only one move draws. Find it and hold for 10 moves.",
    intro:
      "From Yates vs. Marshall, 1929. Your a-pawn is about to drop, and White's f-pawn wants to run. Draw an imaginary square from the f-pawn to the 8th rank: if your king can step inside it, the pawn can't escape. The obvious king move towards the f-pawn loses. Find the one that makes White waste a move on your a-pawn first.",
    keyIdeas: [
      "The rule of the square: if your king can enter the pawn's square, it catches the pawn.",
      "A pawn on its starting square can jump two, so count its square from one rank higher.",
      "Kc2 looks natural, but after f4 your king is too slow. Back up your a-pawn instead, so White has to stop and take it.",
    ],
    source: { name: "Wikipedia: Réti endgame study", url: "https://en.wikipedia.org/wiki/R%C3%A9ti_endgame_study" },
  },
  {
    id: "triangulation",
    title: "Triangulation: lose a move",
    icon: "pawn",
    category: "Pawn endgames",
    difficulty: 3,
    fen: "8/1p1k4/1P6/2PK4/8/8/8/8 w - - 0 1",
    userColor: "white",
    expect: "win",
    goal: { type: "promote" },
    goalText: "Get the same position with Black to move, then break through and promote.",
    intro:
      "Black holds the opposition, so White's king can't get in. If it were Black's move, Black would have to give way. Your king can walk a little triangle (d5, e5, d4) and come back, while Black's king has no triangle of its own.",
    keyIdeas: [
      "Triangulation: three king moves that land you back on the same square, with the other side to move.",
      "Black's king must stay on d7 when yours is on d5. Use that against it.",
      "Don't push c6 too early. It only draws.",
    ],
    source: { name: "Wikipedia: Triangulation (chess)", url: "https://en.wikipedia.org/wiki/Triangulation_(chess)" },
  },
  {
    id: "outside-passed-pawn",
    title: "Outside passed pawn",
    icon: "pawn",
    category: "Pawn endgames",
    difficulty: 3,
    fen: "8/4kp2/6p1/7p/P7/2K3P1/7P/8 w - - 0 1",
    userColor: "white",
    expect: "win",
    goal: { type: "promote" },
    goalText: "Use your far-away a-pawn as a decoy, win Black's pawns and promote.",
    intro:
      "From Fischer vs. Larsen, 1971. Your a-pawn is far from the other pawns. Black's king will have to run over to stop it, and while it's busy, your king walks into the kingside and eats the pawns there.",
    keyIdeas: [
      "An outside passed pawn drags the enemy king away from the action.",
      "Push it just far enough that Black's king has to go and stop it.",
      "Then march your king to the other side. Black's pawns can't defend themselves.",
    ],
    source: { name: "Wikipedia: Passed pawn", url: "https://en.wikipedia.org/wiki/Passed_pawn" },
  },
  {
    id: "breakthrough",
    title: "Pawn breakthrough",
    icon: "zap",
    category: "Pawn endgames",
    difficulty: 3,
    fen: "8/5ppp/8/5PPP/8/6k1/8/6K1 w - - 0 1",
    userColor: "white",
    expect: "win",
    goal: { type: "promote" },
    goalText: "Three pawns against three. Find the breakthrough and make a queen.",
    intro:
      "Three pawns facing three pawns looks blocked, and Black's king is close to your pawns. But it's White's move, and a famous trick creates a passed pawn by force. Calculate before you push.",
    keyIdeas: [
      "Sacrifice a pawn to deflect the enemy pawns.",
      "Start with the middle pawn: g6!",
      "After ...hxg6, play f6!; after ...fxg6, play h6!",
    ],
    source: { name: "Wikipedia: Passed pawn", url: "https://en.wikipedia.org/wiki/Passed_pawn" },
  },

  // ------------------------------------------------------------------ Rook endgames
  {
    id: "rook-vs-pawn-win",
    title: "Rook against pawn: cut the king off",
    icon: "rook",
    category: "Rook endgames",
    difficulty: 2,
    fen: "6K1/6R1/2k5/1p6/8/8/8/8 w - - 0 1",
    userColor: "white",
    expect: "win",
    goal: { type: "convert" },
    goalText: "Stop the pawn and win it, so only Black's king is left.",
    intro:
      "Your king is far away, so the rook has to buy time. Use it to cut Black's king off from the pawn along a rank. Then your king can walk over and the pawn drops.",
    keyIdeas: [
      "A rook on the 5th rank keeps Black's king away from the pawn's path.",
      "Bring your king towards the pawn every move you can.",
      "If the pawn runs alone, the rook catches it from behind.",
    ],
    source: { name: "Lichess Practice: Basic Rook Endgames", url: "https://lichess.org/study/pqUSUw8Y/KOuAwcZ9" },
  },
  {
    id: "rook-vs-pawn-draw",
    title: "Rook against pawn: save the draw",
    icon: "shield",
    category: "Rook endgames",
    difficulty: 2,
    fen: "8/1R6/8/8/8/p2K4/1k6/8 b - - 0 1",
    userColor: "black",
    expect: "draw",
    goal: { type: "hold", moves: 12 },
    goalText: "You're Black. One king move draws, the others get mated. Hold for 12 moves.",
    intro:
      "Your pawn is close to queening and White's king is close too. Pick the wrong square and you walk into a mating net. Keep your king next to the pawn but out of the corner trap.",
    keyIdeas: [
      "Never let your king get stuck in front of your own pawn in the corner.",
      "Stay next to the pawn so the rook can't simply take it.",
      "If White's king comes too close, the pawn queens with check or forces the rook to give itself up.",
    ],
    source: { name: "Lichess Practice: Basic Rook Endgames", url: "https://lichess.org/study/pqUSUw8Y/DhXGZctw" },
  },
  {
    id: "rook-cut-off",
    title: "King cut off: reach the Lucena",
    icon: "rook",
    category: "Rook endgames",
    difficulty: 3,
    fen: "8/4k3/8/6P1/6K1/8/7r/5R2 w - - 0 1",
    userColor: "white",
    expect: "win",
    goal: { type: "promote" },
    goalText: "Your rook on the f-file keeps Black's king away. Walk the pawn home and promote.",
    intro:
      "Your rook on f1 keeps Black's king away from the kingside. Push the pawn with your king next to it, hide from the checks, and you reach the winning Lucena position.",
    keyIdeas: [
      "Keep the rook on the f-file. That fence is the whole point.",
      "King and pawn move up together. Hide from side checks behind the pawn.",
      "If checks get annoying, bring the rook back to block them.",
    ],
    source: { name: "Lichess Practice: Basic Rook Endgames", url: "https://lichess.org/study/pqUSUw8Y/x7ABY4Aj" },
  },
  {
    id: "lucena",
    title: "Lucena position: build a bridge",
    icon: "rook",
    category: "Rook endgames",
    difficulty: 3,
    fen: "1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1",
    userColor: "white",
    expect: "win",
    goal: { type: "promote" },
    goalText: "Win the most important rook endgame: get your king out and promote.",
    intro:
      "Your pawn is on the 7th but your king is stuck in front of it. The winning method is called 'building a bridge': use your rook to shield your king from the checks.",
    keyIdeas: [
      "First, push the enemy king further away with a rook check (Rd1+).",
      "Bring your rook to the 4th rank (Rd4 or Rc4). That's your bridge.",
      "Walk your king out; when the checks come, block with the rook.",
    ],
    source: { name: "Wikipedia: Lucena position", url: "https://en.wikipedia.org/wiki/Lucena_position" },
  },
  {
    id: "philidor",
    title: "Philidor position: the 3rd-rank defense",
    icon: "shield",
    category: "Rook endgames",
    difficulty: 3,
    fen: "4k3/R7/8/3KP3/8/8/8/1r6 b - - 0 1",
    userColor: "black",
    expect: "draw",
    goal: { type: "hold", moves: 20 },
    goalText: "You're Black. Use Philidor's defense to hold the draw for 20 moves.",
    intro:
      "The most important defensive technique in rook endgames. Keep your rook on your 3rd rank (the 6th rank) so White's king can't come forward. When the pawn advances, swing the rook behind and check from far away.",
    keyIdeas: [
      "Put your rook on the 6th rank (…Rb6) to keep White's king from reaching it.",
      "Stay there until the pawn moves to the 6th.",
      "Then the White king has no shelter: go to the 1st rank and check from behind.",
    ],
    source: { name: "Wikipedia: Philidor position", url: "https://en.wikipedia.org/wiki/Philidor_position" },
  },
  {
    id: "vancura",
    title: "Vancura position: attack from the side",
    icon: "shield",
    category: "Rook endgames",
    difficulty: 3,
    fen: "R7/6k1/P4r2/3K4/8/8/8/8 b - - 0 1",
    userColor: "black",
    expect: "draw",
    goal: { type: "hold", moves: 15 },
    goalText: "You're Black. Keep your rook on the 6th rank and hold for 15 moves.",
    intro:
      "White's rook is stuck in front of the a-pawn. Your rook attacks the pawn from the side, so White's rook can't leave and White's king can't come to help without being checked away.",
    keyIdeas: [
      "Keep the rook on the 6th rank, hitting the a6-pawn from the side.",
      "If White's king walks over to help the pawn, give it checks from the side until it goes back.",
      "Your king stays on g7 or h7, out of the way of rook checks.",
    ],
    source: { name: "Lichess Practice: Intermediate Rook Endings", url: "https://lichess.org/study/heQDnvq7/YAqTqI8s" },
  },
  {
    id: "long-side-defence",
    title: "Long-side defense",
    icon: "shield",
    category: "Rook endgames",
    difficulty: 3,
    fen: "r7/3RK1k1/4P3/8/8/8/8/8 b - - 0 1",
    userColor: "black",
    expect: "draw",
    goal: { type: "hold", moves: 15 },
    goalText: "You're Black. Check from the long side and hold for 15 moves.",
    intro:
      "Your king went to the short side of the pawn (the g-file), and that's the right side. Your rook sits on the long side, far from White's king, where it has room to check again and again.",
    keyIdeas: [
      "King on the short side, rook on the long side.",
      "Check from far away. At least three files between rook and king.",
      "If White's king hides in front of the pawn, check it from behind or from the side again.",
    ],
    source: { name: "Lichess Practice: Intermediate Rook Endings", url: "https://lichess.org/study/heQDnvq7/eaeeHN6d" },
  },

  // ------------------------------------------------------------------ Minor-piece endgames
  {
    id: "wrong-bishop",
    title: "Wrong bishop: hide in the corner",
    icon: "bishop",
    category: "Minor-piece endgames",
    difficulty: 1,
    fen: "1k6/8/K7/P1B5/8/8/8/8 b - - 0 1",
    userColor: "black",
    expect: "draw",
    goal: { type: "hold", moves: 10 },
    goalText: "You're Black. Get to the corner and hold the draw for 10 moves.",
    intro:
      "White has a bishop and a rook pawn, but the bishop is the wrong colour: it can't cover a8, the queening square. If your king reaches that corner, White can never get you out.",
    keyIdeas: [
      "Wrong bishop: the bishop doesn't control the promotion square.",
      "Get your king to a8 and stay in the corner.",
      "Stalemate is fine. It's a draw.",
    ],
    source: { name: "Wikipedia: Wrong bishop", url: "https://en.wikipedia.org/wiki/Wrong_bishop" },
  },
  {
    id: "opposite-bishops",
    title: "Opposite-coloured bishops",
    icon: "bishop",
    category: "Minor-piece endgames",
    difficulty: 2,
    fen: "8/2b1k3/8/1B1PP3/3K4/8/8/8 w - - 0 1",
    userColor: "black",
    expect: "draw",
    goal: { type: "hold", moves: 15 },
    goalText: "You're Black and two pawns down. Build a fortress and hold for 15 moves.",
    intro:
      "Bishops of opposite colours are the great drawing weapon. Your king and bishop both watch d6, the square the d-pawn needs. Your bishop also keeps an eye on the e5-pawn, so White's king can't leave it to help the other pawn.",
    keyIdeas: [
      "King and bishop stay two ranks in front of the pawns, both guarding d6.",
      "Keep your king on a dark square, where White's light-squared bishop can never check it.",
      "If White pushes the other pawn, give up your bishop for both pawns. That's a draw.",
    ],
    source: { name: "Wikipedia: Opposite-colored bishops endgame", url: "https://en.wikipedia.org/wiki/Opposite-colored_bishops_endgame" },
  },
  {
    id: "knight-pawn-vs-bishop",
    title: "Knight and pawn against bishop",
    icon: "knight",
    category: "Minor-piece endgames",
    difficulty: 2,
    fen: "8/2KP4/8/8/3N3b/8/8/5k2 w - - 0 1",
    userColor: "white",
    expect: "win",
    goal: { type: "promote" },
    goalText: "Cut the bishop off from d8 with king and knight, then promote the pawn.",
    intro:
      "Black's king is far away, so the bishop is all that stops your pawn. It can watch d8 from two diagonals (h4 to d8, and a5 to d8). Use your knight and king to block them, one at a time, until the pawn can walk in.",
    keyIdeas: [
      "Before each move, check which diagonal the bishop is using to watch d8.",
      "A knight standing on that diagonal cuts it. Your king can shield the other one.",
      "Keep Black's king far away. If it gets close, the win gets much harder.",
    ],
    source: { name: "Wikipedia: Chess endgame", url: "https://en.wikipedia.org/wiki/Chess_endgame" },
  },
  {
    id: "bishop-pawn-vs-knight",
    title: "Bishop and pawn against knight",
    icon: "bishop",
    category: "Minor-piece endgames",
    difficulty: 3,
    fen: "2k5/8/3P4/3K3n/8/8/7B/8 w - - 0 1",
    userColor: "white",
    expect: "win",
    goal: { type: "promote" },
    goalText: "Keep the knight away from your pawn and promote it.",
    intro:
      "The knight wants to jump to f6 or g7 and then to e8 or d7, where it can stop your pawn. One bishop move takes those squares away. Find it, then walk your king up with the pawn.",
    keyIdeas: [
      "Ask yourself which squares the knight needs to stop the pawn.",
      "A bishop can control squares from far away. Use it to block the knight's path.",
      "Your king helps the pawn forward while the bishop holds the knight off.",
    ],
    source: { name: "Wikipedia: Chess endgame", url: "https://en.wikipedia.org/wiki/Chess_endgame" },
  },

  // ------------------------------------------------------------------ Queen endgames
  {
    id: "queen-vs-pawn",
    title: "Queen against a pawn on the 7th",
    icon: "queen",
    category: "Queen endgames",
    difficulty: 2,
    fen: "7K/8/1Q6/8/8/8/3kp3/8 w - - 0 1",
    userColor: "white",
    expect: "win",
    goal: { type: "convert" },
    goalText: "Stop the e-pawn and win it, so only Black's king is left.",
    intro:
      "Your king is miles away, but a queen beats a centre pawn on the 7th. Check and pin until Black's king has to stand in front of its own pawn. That gives your king one free move to come closer. Repeat.",
    keyIdeas: [
      "Use checks and pins to get the queen to e1 or in front of the pawn.",
      "When Black's king blocks its own pawn, use the spare move to bring your king closer.",
      "This only works against centre and knight pawns. Bishop and rook pawns have a stalemate trick.",
    ],
    source: { name: "Lichess Practice: Queen vs 7th-Rank Pawn", url: "https://lichess.org/study/pt20yRkT/YaWQ1zCY" },
  },
  {
    id: "queen-vs-bishop-pawn",
    title: "Bishop pawn: the stalemate trick",
    icon: "shield",
    category: "Queen endgames",
    difficulty: 2,
    fen: "8/6KQ/8/8/8/2p5/8/k7 b - - 0 1",
    userColor: "black",
    expect: "draw",
    goal: { type: "hold", moves: 15 },
    goalText: "You're Black with only a pawn against a queen. Hold the draw for 15 moves.",
    intro:
      "From Horowitz, 1957. White's king is far away, and that's your chance. Get the pawn to c2 with your king next to it. When the queen gets in front, hide in the a1 corner: if White takes the pawn, it's stalemate.",
    keyIdeas: [
      "Get the pawn to c2 with your king beside it on b1 or b2.",
      "When the queen checks or blocks, go to a1. Taking the pawn then gives stalemate.",
      "Stay close to the corner. If you wander off, White gets time to bring the king over.",
    ],
    source: { name: "Wikipedia: Queen versus pawn endgame", url: "https://en.wikipedia.org/wiki/Queen_versus_pawn_endgame" },
  },
  {
    id: "queen-vs-rook-pawn",
    title: "Rook pawn on the 7th: king to the rescue",
    icon: "queen",
    category: "Queen endgames",
    difficulty: 3,
    fen: "8/8/8/K7/2Q5/8/p7/1k6 w - - 0 1",
    userColor: "white",
    expect: "win",
    goal: { type: "convert" },
    goalText: "Your king is close enough to win. Take the pawn or mate.",
    intro:
      "Normally a rook pawn on the 7th draws against a queen because of stalemate. Here your king is near enough to help. Let Black stalemate-hunt in the corner while your king walks up for mate.",
    keyIdeas: [
      "Keep the queen guarding a1 or b1 so the pawn can't promote safely.",
      "Give Black's king a square to move to every time, or it's stalemate.",
      "Bring your king close. Sometimes you can even let the pawn queen and mate straight after.",
    ],
    source: { name: "Lichess Practice: Queen vs 7th-Rank Pawn", url: "https://lichess.org/study/pt20yRkT/cIJ8kuxD" },
  },
];
