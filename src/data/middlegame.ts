// Middlegame lessons. Every position and task solution here is checked by
// `npm run verify-content` against Stockfish.
import type { IconName } from "../components/Icon";
import { Chess } from "chess.js";
import { parseLine } from "./openings";

export type ArrowSpec = [from: string, to: string, color?: string];

export interface MoveTask {
  prompt: string;
  /** Accepted answers in SAN. */
  solutions: string[];
  success: string;
  hint: string;
}

export interface ChoiceTask {
  question: string;
  options: { text: string; correct?: boolean }[];
  explanation: string;
}

export interface LessonStep {
  title: string;
  fen: string;
  orientation?: "white" | "black";
  text: string;
  arrows?: ArrowSpec[];
  highlight?: string[];
  /** Show the positional breakdown panel for this position. */
  breakdown?: boolean;
  task?: MoveTask;
  choice?: ChoiceTask;
}

export interface Lesson {
  id: string;
  title: string;
  icon: IconName;
  level: "Beginner" | "Intermediate";
  summary: string;
  steps: LessonStep[];
}

function fenAfter(pgn: string): string {
  const g = new Chess();
  for (const m of parseLine(pgn)) g.move(m.san);
  return g.fen();
}

const ITALIAN = fenAfter("1.e4 e5 2.Nf3 Nc6 3.Bc4 Bc5 4.c3 Nf6 5.d3 d6 6.O-O O-O 7.Re1 a6 8.Bb3 Ba7 9.h3 h6 10.Nbd2");
const FRIED_LIVER = fenAfter("1.e4 e5 2.Nf3 Nc6 3.Bc4 Nf6 4.Ng5 d5 5.exd5 Nxd5 6.Nxf7 Kxf7 7.Qf3+ Ke6 8.Nc3");
const SICILIAN = fenAfter("1.e4 c5 2.Nf3 d6 3.d4 cxd4 4.Nxd4 Nf6 5.Nc3 Nc6 6.Be2 e5 7.Nb3 Be7 8.O-O O-O 9.Be3 Be6");
const IQP = fenAfter(
  "1.d4 d5 2.c4 e6 3.Nc3 Nf6 4.Nf3 c5 5.cxd5 Nxd5 6.e3 Nc6 7.Bd3 cxd4 8.exd4 Be7 9.O-O O-O 10.Re1 Nf6 11.a3 b6 12.Bc2 Bb7 13.Qd3 Rc8",
);

export const MIDDLEGAME_LESSONS: Lesson[] = [
  {
    id: "evaluate",
    title: "How to evaluate any position",
    icon: "scale",
    level: "Beginner",
    summary: "The five questions strong players ask: material, king safety, activity, pawns and the center.",
    steps: [
      {
        title: "The five questions",
        fen: ITALIAN,
        text: `When you don't know what to do, **evaluate first, then plan**. Ask five questions:

1. **Material:** who has more? Any imbalances, like the bishop pair or a minor piece for pawns?
2. **King safety:** whose king is easier to attack?
3. **Piece activity:** whose pieces have more good squares? Is any piece doing nothing?
4. **Pawn structure:** any weak pawns (isolated, doubled, backward)? Any passed pawns?
5. **Center and space:** who controls the middle of the board?

This quiet Italian position is balanced on all five. You can see that in the breakdown on the right. When nothing stands out, just improve your worst piece, one move at a time.`,
        breakdown: true,
      },
      {
        title: "Material isn't everything",
        fen: FRIED_LIVER,
        text: `This is the **Fried Liver Attack**. Black is up a whole knight for a pawn, but the engine still says White is better.

Look at king safety. Black's king is stuck on e6 in the middle of the board. The knight on d5 is pinned and attacked twice, with White's queen, bishop and knight all aiming at it.`,
        breakdown: true,
        arrows: [
          ["f3", "d5", "red"],
          ["c4", "d5", "red"],
          ["c3", "d5", "red"],
        ],
        choice: {
          question: "Black has an extra piece. Who is better here?",
          options: [{ text: "White, because Black's king is too exposed", correct: true }, { text: "Black, because material decides" }, { text: "It's equal" }],
          explanation:
            "White is better (about +1.2). When your opponent's king is stuck in the center and your pieces are swarming it, that's often worth more than a piece. Extra material only helps if you live long enough to use it.",
        },
      },
      {
        title: "In the endgame, the king is a fighter",
        fen: "8/pp3k2/2p3p1/8/4K3/2P3P1/PP6/8 w - - 0 1",
        text: `Material and pawn structure are identical: three pawns on the queenside, one on the kingside for each side.

The only difference is the **kings**. With so few pieces left there's no mating danger, so the king turns into a strong attacker. White's king on e4 is ready to march to e5 and d6 and eat pawns. Black's king on f7 is a step behind.`,
        highlight: ["e4", "f7"],
        arrows: [
          ["e4", "e5", "green"],
          ["e5", "d6", "green"],
        ],
        breakdown: true,
        choice: {
          question: "Who is better?",
          options: [{ text: "White, thanks to the more active king", correct: true }, { text: "Black" }, { text: "Equal, since the pawns are symmetrical" }],
          explanation:
            "White is winning (about +3.4). After Ke5! the king gets in on d6 or f6 and Black's pawns fall. In endgames, bring your king to the center early.",
        },
      },
      {
        title: "The outside passed pawn",
        fen: "8/5pkp/4p1p1/8/P7/6P1/5P1P/6K1 w - - 0 1",
        text: `Each side has four pawns. But White's a-pawn has **no enemy pawns in front of it or on the neighbouring files**, so it's a *passed pawn*. It's also far away from everything else.

Black's king will have to run to the a-file to stop it. Meanwhile White's king walks to the kingside and eats Black's pawns.`,
        highlight: ["a4"],
        arrows: [["a4", "a8", "green"]],
        choice: {
          question: "Why is White winning this pawn endgame?",
          options: [
            { text: "The far-away passed a-pawn will drag Black's king to the side", correct: true },
            { text: "White's king is safer" },
            { text: "White controls more central squares" },
          ],
          explanation:
            "Right. The outside passed pawn is a decoy. The engine gives White about +7, which is winning even though material is equal.",
        },
      },
    ],
  },
  {
    id: "outposts",
    title: "Outposts and strong knights",
    icon: "knight",
    level: "Beginner",
    summary: "Find holes in the enemy camp and plant a knight that can never be chased away.",
    steps: [
      {
        title: "What is a hole?",
        fen: SICILIAN,
        text: `In this Sicilian, Black played **...e5**. That grabbed space, but pawns can't move backwards: the **d5-square** can never again be covered by a Black pawn.

A square like that is called a **hole**, and a knight standing on it is on an **outpost**. That's why this Sicilian is a fight over d5. White wants a piece there. Black wants to cover it with ...Be6, ...Nf6 and ...Rc8, or play ...d5 himself.`,
        highlight: ["d5"],
        arrows: [
          ["c3", "d5", "green"],
          ["e6", "d5", "red"],
          ["f6", "d5", "red"],
        ],
        breakdown: true,
      },
      {
        title: "Your turn: occupy the outpost",
        fen: "2r3k1/pp2bppp/3p4/4p3/4P3/2N5/PPP2PPP/3R2K1 w - - 0 1",
        text: `Same pawn structure, simplified. Black's bishop on e7 is stuck behind its own pawns on d6 and e5, which makes it a **bad bishop**. There's a great square waiting for White's knight.`,
        highlight: ["d5"],
        task: {
          prompt: "White to move. Put the knight on its dream square.",
          solutions: ["Nd5"],
          success:
            "**Nd5!** No pawn can ever kick it out. It hits the bishop on e7 and eyes c7 and b6, and it's far stronger than Black's bishop. The engine rates this best (about +1).",
          hint: "Which square can no Black pawn ever attack?",
        },
      },
      {
        title: "Good knight vs bad bishop",
        fen: "4k3/8/3p4/2pPp3/2P1P3/3N4/8/4K1b1 w - - 0 1",
        text: `Black's pawns are on c5, d6 and e5, all on **dark squares**. Black's bishop is dark-squared too, so it bumps into its own pawns and can't attack White's pawns on light squares. That's a **bad bishop**.

White's knight on d3 attacks c5 and e5. Later it can hop to b5, or go to g4 via f2. Rule of thumb: **put your pawns on the opposite colour of your bishop.**`,
        highlight: ["c5", "d6", "e5", "g1"],
        choice: {
          question: "Which minor piece is better here?",
          options: [{ text: "White's knight", correct: true }, { text: "Black's bishop, since bishops are always better" }, { text: "They're equal" }],
          explanation:
            "The knight. With every Black pawn fixed on a dark square, the bishop is basically a big pawn. If the bishop were light-squared instead, the position would be equal.",
        },
      },
    ],
  },
  {
    id: "rooks",
    title: "Rooks: open files and the 7th rank",
    icon: "rook",
    level: "Beginner",
    summary: "Rooks need open lines. Take the open file first, then invade.",
    steps: [
      {
        title: "Find the open files",
        fen: "r4rk1/pp3ppp/2p1b3/8/8/2P1B3/PP3PPP/R4RK1 w - - 0 1",
        text: `A file with **no pawns at all** is an *open file*. Rooks belong there: they can travel all the way into the enemy camp.

Here the d-file and the e-file are both open, and neither side has claimed them yet. Whoever gets there first usually gets the initiative.`,
        highlight: ["d1", "d8", "e1", "e8"],
        task: {
          prompt: "White to move. Put a rook on an open file.",
          solutions: ["Rfd1", "Rad1", "Rfe1"],
          success:
            "Good. A rook on an open file controls it and prepares to invade on the 7th or 8th rank. Next you'd often **double rooks** on that file.",
          hint: "Which files have no pawns on them?",
        },
      },
      {
        title: "The pig on the 7th",
        fen: "1r4k1/p4ppp/4p3/8/8/4P1P1/P4P1P/3R2K1 w - - 0 1",
        text: `White owns the open d-file. The next step is to **invade**. A rook on the 7th rank attacks pawns from the side, where they can't defend each other. It also cuts the enemy king off on the back rank.

Players call it "the pig on the 7th" because it eats everything.`,
        task: {
          prompt: "White to move. Invade!",
          solutions: ["Rd7"],
          success:
            "**Rd7!** The rook attacks a7 and f7 at the same time, and Black has to defend passively. Active rook vs passive rook is often the whole story of a rook endgame.",
          hint: "Use the open file to reach the rank where Black's pawns live.",
        },
      },
    ],
  },
  {
    id: "attack",
    title: "Attacking the castled king",
    icon: "swords",
    level: "Intermediate",
    summary: "Count attackers and defenders, then strike with the Greek Gift sacrifice.",
    steps: [
      {
        title: "Count attackers and defenders",
        fen: "r1bq1rk1/ppp2ppp/2n1pn2/3p4/1b1PP2P/2NB1N2/PPP2PP1/R1BQK2R w KQ - 0 9",
        text: `White has pieces pointing at Black's king: the bishop on d3 aims at **h7**, the knight on f3 can jump to g5 and the queen can reach h5.

But Black's knight on **f6** is a great defender: it guards h7 and h5 and blocks the queen. Before attacking, always count: **how many of my pieces can join, and how many defenders are there?** Here, sacrificing on h7 would fail.`,
        highlight: ["f6", "h7"],
        arrows: [
          ["d3", "h7", "red"],
          ["f6", "h7", "green"],
        ],
      },
      {
        title: "The defender is gone…",
        fen: "r1bq1rk1/pppn1ppp/2n1p3/3pP3/1b1P3P/2NB1N2/PPP2PP1/R1BQK2R w KQ - 0 9",
        text: `Now White's pawn on **e5** has kicked the knight away from f6 to d7. h7 is defended only by the king.

This is the classic setup for the **Greek Gift**: bishop on d3, knight ready for g5, queen ready for h5, and the h4 pawn even supports Ng5. Black's dark-squared bishop is far away on b4 and can't help.`,
        highlight: ["h7", "e5"],
        task: {
          prompt: "White to move and attack.",
          solutions: ["Bxh7+"],
          success:
            "**Bxh7+!** The Greek Gift. After 1...Kxh7 2.Ng5+ the king has no good square: 2...Kg8 3.Qh5 threatens mate on h7, and 2...Kg6 3.h5+ or 2...Kh6 3.Nxf7+ wins. The engine gives White a decisive +7.",
          hint: "Which Black pawn is defended only by the king?",
        },
      },
    ],
  },
  {
    id: "iqp",
    title: "Pawn breaks and the isolated pawn",
    icon: "pawn",
    level: "Intermediate",
    summary: "An isolated d-pawn is a weakness in the endgame but a battering ram in the middlegame.",
    steps: [
      {
        title: "The isolated queen's pawn (IQP)",
        fen: IQP,
        text: `White's d4 pawn has no friendly pawns next to it on the c- or e-file, so it's **isolated**. In an endgame it would be a weak target.

In the middlegame, though, it gives White **space**, two great outposts on **e5 and c5**, and active pieces. With an IQP you attack. Line up queen and bishop against h7, put a rook on e1, and look for the **d4-d5 break** to open lines while your pieces are better placed.`,
        highlight: ["d4", "e5", "c5"],
        arrows: [
          ["d3", "h7", "red"],
          ["d4", "d5", "green"],
        ],
        breakdown: true,
      },
      {
        title: "Time for the break",
        fen: IQP,
        text: `Black just played ...Rc8. All of White's pieces are developed and aimed at the center and the kingside. That's the signal: **open the position now**, before Black consolidates and starts attacking the d4 pawn.`,
        task: {
          prompt: "White to move. Use the isolated pawn as a battering ram.",
          solutions: ["d5"],
          success:
            "**d5!** The thematic break. If 1...exd5, White's pieces flood in (Bg5, and the e-file opens for the rook); if 1...Na5, Bg5 increases the pressure. The engine rates this best at about +1.4. Once the pawn is traded for activity, its weakness is gone.",
          hint: "The isolated pawn wants to advance and trade itself off.",
        },
      },
    ],
  },
];

export interface QuizItem {
  id: string;
  title: string;
  forSide: "white" | "black";
  a: string;
  b: string;
  answer: "a" | "b";
  concept: string;
  explanation: string;
  /** 1 easy (big gap) to 3 hard (small gap). */
  difficulty?: 1 | 2 | 3;
  /** Stockfish evals of A and B in centipawns, White's view. */
  evals?: [number, number];
  /** True when the material balance is the same in A and B. */
  sameMaterial?: boolean;
  /** Lichess game links (with ply) where A and B came from. */
  sources?: [string, string];
  /** Average rating of the players in the games of A and B. */
  ratings?: [number, number];
}

/** "Which position is better?" — the pairs differ in exactly one important feature. */
export const BETTER_POSITION_QUIZ: QuizItem[] = [
  {
    id: "outside-passer",
    title: "Pawn endgame",
    forSide: "white",
    a: "8/5pkp/4p1p1/8/P7/6P1/5P1P/6K1 w - - 0 1",
    b: "8/5pkp/4p1p1/8/4P3/6P1/5P1P/6K1 w - - 0 1",
    answer: "a",
    concept: "Outside passed pawn",
    explanation:
      "In A, White's a-pawn is an outside passed pawn: Black's king must chase it, and White's king then eats the kingside pawns (engine: about +7). In B, the e-pawn is blocked by e6 and the position is a dead draw.",
  },
  {
    id: "bad-bishop",
    title: "Knight vs bishop",
    forSide: "white",
    a: "4k3/8/3p4/2pPp3/2P1P3/3N4/8/4K1b1 w - - 0 1",
    b: "4k3/8/3p4/2pPp3/2P1P3/3N3b/8/4K3 w - - 0 1",
    answer: "a",
    concept: "Good knight vs bad bishop",
    explanation:
      "In A, Black's bishop is dark-squared, the same colour as all of Black's pawns, so it can't attack anything (about +0.8 for White). In B, the light-squared bishop attacks White's pawns on c4 and e4 and the game is equal.",
  },
  {
    id: "greek-gift",
    title: "Kingside attack",
    forSide: "white",
    a: "r1bq1rk1/pppn1ppp/2n1p3/3pP3/1b1P3P/2NB1N2/PPP2PP1/R1BQK2R w KQ - 0 9",
    b: "r1bq1rk1/ppp2ppp/2n1pn2/3p4/1b1PP2P/2NB1N2/PPP2PP1/R1BQK2R w KQ - 0 9",
    answer: "a",
    concept: "Defenders of the king",
    explanation:
      "In A, the knight has been pushed away from f6, so nothing guards h7 and the Greek Gift Bxh7+ wins (about +7). In B, the f6-knight defends h7 and h5; White is only slightly better.",
  },
  {
    id: "active-king",
    title: "King activity",
    forSide: "white",
    a: "8/pp3k2/2p3p1/8/4K3/2P3P1/PP6/8 w - - 0 1",
    b: "8/pp6/2p1k1p1/8/8/2P3P1/PP6/7K w - - 0 1",
    answer: "a",
    concept: "Active king in the endgame",
    explanation:
      "The pawns are identical. Only the kings differ. In A, White's king is central and gets in (about +3.4). In B, Black's king is the active one and White is the one suffering.",
  },
];
