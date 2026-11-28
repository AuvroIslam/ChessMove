// Club-level opening repertoire. Lines are written like PGN: move numbers are optional,
// {comments} explain the move before them, and "?" / "??" marks a mistake (used in traps).
import type { IconName } from "../components/Icon";

export type LineKind = "main" | "alternative" | "trap";

export interface OpeningLineSource {
  id: string;
  name: string;
  kind: LineKind;
  /** Rough share of club games — used to pick opponent replies from the book. */
  weight: number;
  summary: string;
  pgn: string;
}

export interface Opening {
  id: string;
  name: string;
  eco: string;
  side: "white" | "black";
  level: "Beginner" | "Intermediate";
  icon: IconName;
  tagline: string;
  description: string;
  ideas: string[];
  lines: OpeningLineSource[];
}

export const OPENINGS: Opening[] = [
  {
    id: "italian",
    name: "Italian Game",
    eco: "C50-C54",
    side: "white",
    level: "Beginner",
    icon: "bishop",
    tagline: "Quick development and an eye on f7.",
    description:
      "The most popular opening at club level after 1.e4 e5. White develops fast, castles early and points the bishop at Black's weakest square, f7. It leads to calm positions where good plans beat memorization.",
    ideas: [
      "Develop knights before bishops, castle early.",
      "The bishop on c4 eyes f7, a square only the king defends.",
      "Prepare d4 with c3 to build a big center, or play slowly with d3.",
      "In the quiet lines, re-route the b1-knight via d2-f1-g3.",
    ],
    lines: [
      {
        id: "giuoco-piano",
        name: "Giuoco Piano (quiet main line)",
        kind: "main",
        weight: 55,
        summary: "The calm, most common club setup: c3 + d3, castle, then slowly improve.",
        pgn: `1.e4 {Grab the center and open lines for the queen and bishop.} e5 2.Nf3 {Develops with tempo by attacking the e5 pawn.} Nc6 {Defends e5 while developing.} 3.Bc4 {The Italian bishop: aims at f7.} Bc5 {Black copies the idea and eyes f2.} 4.c3 {Prepares d4 and gives the bishop a retreat on c2/b3.} Nf6 {Develops and hits e4.} 5.d3 {The modern, solid choice: defends e4 and keeps the tension.} d6 6.O-O {King safety first.} O-O 7.Re1 {The rook supports e4 and a later d4.} a6 {Gives the bishop a retreat on a7 so it can't be hit by Na4 or d4-d5.} 8.Bb3 Ba7 9.h3 {Stops ...Bg4 pinning the knight.} h6 10.Nbd2 {Heading for f1 and then g3. This is the classic Italian knight route.}`,
      },
      {
        id: "two-knights-ng5",
        name: "Two Knights: the Ng5 attack",
        kind: "alternative",
        weight: 30,
        summary: "Black answers with 3...Nf6 and White attacks f7 immediately.",
        pgn: `1.e4 e5 2.Nf3 Nc6 3.Bc4 Nf6 {Counter-attacks e4 instead of copying with ...Bc5.} 4.Ng5 {Knight and bishop now both attack f7.} d5 {The only good defense: block the bishop.} 5.exd5 Na5 {The right move. Black hits the bishop instead of taking back on d5.} 6.Bb5+ c6 7.dxc6 bxc6 8.Be2 {White is a pawn up; Black has fast development as compensation.} h6 9.Nf3 e4 10.Ne5 {A sharp position. Black has the initiative for the pawn.}`,
      },
      {
        id: "fried-liver",
        name: "Trap: the Fried Liver Attack",
        kind: "trap",
        weight: 10,
        summary: "If Black recaptures 5...Nxd5?, White sacrifices on f7 and hunts the king.",
        pgn: `1.e4 e5 2.Nf3 Nc6 3.Bc4 Nf6 4.Ng5 d5 5.exd5 Nxd5? {It looks natural, but it allows a sacrifice.} 6.Nxf7! {The Fried Liver sacrifice!} Kxf7 7.Qf3+ {Forks the king and the pinned knight on d5.} Ke6 {The king has to defend the knight, so it walks into the center.} 8.Nc3 {Piling up on the pinned knight. Black's king is in real danger, and this attack is very hard to defend over the board.}`,
      },
      {
        id: "blackburne-shilling",
        name: "Trap to avoid: Blackburne Shilling Gambit",
        kind: "trap",
        weight: 6,
        summary: "3...Nd4 looks silly, but grabbing e5 with 4.Nxe5? walks into a famous mating trap.",
        pgn: `1.e4 e5 2.Nf3 Nc6 3.Bc4 Nd4 {A dubious move that sets a trap. Best is simply 4.Nxd4 or 4.c3/4.O-O.} 4.Nxe5? {Greedy!} Qg5! {Hits the knight on e5 and the pawn on g2 at the same time.} 5.Nxf7?? {It forks queen and rook, but it's too slow.} Qxg2 6.Rf1 Qxe4+ 7.Be2 Nf3# {Checkmate. The king is smothered by its own pieces. Lesson: when someone offers you a pawn, check what they threaten after you take it.}`,
      },
    ],
  },
  {
    id: "ruy-lopez",
    name: "Ruy Lopez",
    eco: "C60-C99",
    side: "white",
    level: "Intermediate",
    icon: "rook",
    tagline: "Pressure the defender of e5.",
    description:
      "The 'Spanish Game' attacks the knight that defends e5. Plans are long-term: build a big center with c3 and d4, then expand. Club players often meet it with ...a6, the Berlin ...Nf6, or simple development.",
    ideas: [
      "Bb5 puts slow pressure on c6, the knight that defends e5.",
      "Typical setup: O-O, Re1, c3, h3 and d4.",
      "The bishop usually retreats to a4, then b3 or c2 when attacked.",
      "Watch out for Black's ...b5 and ...c5-c4 trapping ideas (Noah's Ark).",
    ],
    lines: [
      {
        id: "closed",
        name: "Closed Ruy Lopez",
        kind: "main",
        weight: 50,
        summary: "The classical main line: both sides castle and fight over d4 and e5.",
        pgn: `1.e4 e5 2.Nf3 Nc6 3.Bb5 {Attacks the defender of e5.} a6 {Asks the bishop what it wants.} 4.Ba4 {Keeping the pin-like pressure. 4.Bxc6 is the Exchange Variation.} Nf6 5.O-O {e4 is "hanging" but 5...Nxe4 runs into Re1 and d4 tricks.} Be7 6.Re1 {Now e4 is defended and Bxc6 + Nxe5 becomes a real threat.} b5 {Chases the bishop away.} 7.Bb3 d6 8.c3 {Prepares d4 and a retreat square on c2.} O-O 9.h3 {Prevents ...Bg4 pinning the knight that supports d4.} Na5 {Chases the strong bishop.} 10.Bc2 c5 11.d4 {White has achieved the dream center.}`,
      },
      {
        id: "berlin-d3",
        name: "Berlin with 4.d3",
        kind: "alternative",
        weight: 25,
        summary: "Against 3...Nf6, the quiet 4.d3 avoids the drawish endgame and keeps play.",
        pgn: `1.e4 e5 2.Nf3 Nc6 3.Bb5 Nf6 {The Berlin: counter-attack e4.} 4.d3 {Simple and popular: protect e4 and develop calmly.} Bc5 5.c3 {Gives the bishop a retreat (a4-c2) and prepares d4.} O-O 6.O-O d6 7.h3 {Stops ...Bg4.} a6 8.Ba4 {A slow manoeuvring game.}`,
      },
      {
        id: "exchange",
        name: "Exchange Variation",
        kind: "alternative",
        weight: 15,
        summary: "4.Bxc6 damages Black's pawns and heads for a favourable endgame structure.",
        pgn: `1.e4 e5 2.Nf3 Nc6 3.Bb5 a6 4.Bxc6 {Gives up the bishop to double Black's pawns.} dxc6 {Capturing towards the center would be bxc6, but dxc6 opens lines for Black's bishops.} 5.O-O f6 {Defends e5 solidly.} 6.d4 exd4 7.Nxd4 c5 8.Nb3 Qxd1 9.Rxd1 {White's 4 vs 3 kingside majority can create a passed pawn in the endgame.}`,
      },
      {
        id: "noahs-ark",
        name: "Trap to avoid: Noah's Ark",
        kind: "trap",
        weight: 6,
        summary: "Taking on d4 with the queen lets Black trap the b3-bishop with ...c5-c4.",
        pgn: `1.e4 e5 2.Nf3 Nc6 3.Bb5 a6 4.Ba4 d6 5.d4 b5 6.Bb3 Nxd4 7.Nxd4 exd4 8.Qxd4?? {Natural, but a blunder. 8.c3 or 8.Bd5 is fine.} c5 {Hits the queen.} 9.Qd5 Be6 10.Qc6+ Bd7 11.Qd5 c4 {The b3-bishop is trapped. Black's pawns on a6, b5 and c4 are the "ark" that shuts it in.}`,
      },
    ],
  },
  {
    id: "queens-gambit",
    name: "Queen's Gambit",
    eco: "D06-D69",
    side: "white",
    level: "Beginner",
    icon: "queen",
    tagline: "Offer a pawn to win the center.",
    description:
      "After 1.d4 d5, White offers the c-pawn to deflect Black's d-pawn and take over the center. It's not a real gambit: Black can't safely keep the pawn. At club level Black usually declines with ...e6 or ...c6, or takes and gives it back.",
    ideas: [
      "c4 challenges d5. If Black takes, e3/e4 and Bxc4 win the pawn back.",
      "Develop: Nc3, Bg5 (pinning the f6-knight), e3, Nf3, Bd3.",
      "The minority attack (b4-b5) is a typical plan against Black's queenside.",
      "Learn the Elephant Trap: Nxd5 isn't always a free pawn.",
    ],
    lines: [
      {
        id: "qgd",
        name: "Queen's Gambit Declined",
        kind: "main",
        weight: 50,
        summary: "Black holds d5 with ...e6 and develops solidly; White pins with Bg5.",
        pgn: `1.d4 d5 2.c4 {The Queen's Gambit.} e6 {Declines: supports d5 with a pawn.} 3.Nc3 Nf6 4.Bg5 {Pins the knight that defends d5.} Be7 {Breaks the pin.} 5.e3 O-O 6.Nf3 Nbd7 7.Rc1 {The rook joins the fight on the c-file.} c6 {Solidifies d5.} 8.Bd3 dxc4 {Black waits for White's bishop to move first, then takes and gains a tempo.} 9.Bxc4 Nd5 {Black trades pieces to free a cramped position (Capablanca's idea).} 10.Bxe7 Qxe7`,
      },
      {
        id: "qga",
        name: "Queen's Gambit Accepted",
        kind: "alternative",
        weight: 25,
        summary: "Black takes on c4 and gives it back for free, easy development.",
        pgn: `1.d4 d5 2.c4 dxc4 {Black takes, but isn't trying to keep the pawn.} 3.e3 {Opens the bishop to recapture on c4.} Nf6 4.Bxc4 e6 5.Nf3 c5 {Hits White's center straight away.} 6.O-O a6 {Prepares ...b5 to gain space with tempo.}`,
      },
      {
        id: "slav",
        name: "Slav Defense",
        kind: "alternative",
        weight: 25,
        summary: "Black holds d5 with ...c6, keeping the light-squared bishop free.",
        pgn: `1.d4 d5 2.c4 c6 {The Slav: defends d5 without blocking the c8-bishop.} 3.Nf3 Nf6 4.Nc3 dxc4 {Now Black can try to hold the pawn with ...b5.} 5.a4 {Stops ...b5.} Bf5 {The bishop gets out before ...e6.} 6.e3 e6 7.Bxc4 Bb4 8.O-O {Typical Slav: balanced, with White a bit more central.}`,
      },
      {
        id: "elephant-trap",
        name: "Trap to avoid: the Elephant Trap",
        kind: "trap",
        weight: 8,
        summary: "The d5 pawn looks free after cxd5 exd5, but Nxd5?? loses a piece.",
        pgn: `1.d4 d5 2.c4 e6 3.Nc3 Nf6 4.Bg5 Nbd7 5.cxd5 exd5 6.Nxd5?? {The f6-knight looks pinned, but it isn't really.} Nxd5! 7.Bxd8 {White wins the queen…} Bb4+ {…but this check is the point.} 8.Qd2 Bxd2+ 9.Kxd2 Kxd8 {Black has won a piece. Lesson: a pin against the queen is not an absolute pin.}`,
      },
      {
        id: "qga-greedy",
        name: "Trap: punishing a greedy ...b5",
        kind: "trap",
        weight: 6,
        summary: "If Black tries to hang on to the c4 pawn with ...b5, the long diagonal opens.",
        pgn: `1.d4 d5 2.c4 dxc4 3.e3 b5? {Trying to keep the extra pawn.} 4.a4 {Undermining the support of c4.} c6 5.axb5 cxb5?? {Natural, but now the long diagonal is wide open.} 6.Qf3 {The queen hits the a8-rook down the long diagonal, and blocking with ...Nc6 just loses the knight. White wins material.}`,
      },
    ],
  },
  {
    id: "london",
    name: "London System",
    eco: "D02/A46",
    side: "white",
    level: "Beginner",
    icon: "bishop",
    tagline: "One setup against everything.",
    description:
      "More a system than a sharp opening: you play d4, Bf4, e3, Nf3, c3, Nbd2 and Bd3 against almost anything. It's hugely popular at club level because it's easy to learn and you keep getting positions you know.",
    ideas: [
      "Get the dark-squared bishop out to f4 before playing e3.",
      "The c3-d4-e3 pawn pyramid is very solid.",
      "Typical attack: Ne5, Qf3/h4, and a kingside push with g4 or h4.",
      "Watch for ...Qb6 hitting b2. Answer with Qb3 or Qc1.",
    ],
    lines: [
      {
        id: "london-main",
        name: "Classic London vs ...d5",
        kind: "main",
        weight: 55,
        summary: "The standard pyramid setup, followed by Ne5 and kingside play.",
        pgn: `1.d4 d5 2.Bf4 {The London bishop comes out before e3 locks it in.} Nf6 3.e3 e6 4.Nf3 c5 {Black's most principled plan: hit d4.} 5.c3 {Keeps the d4 pawn rock-solid.} Nc6 6.Nbd2 Bd6 {Challenging the London bishop.} 7.Bg3 {Keep the bishop. If Black takes, hxg3 opens the h-file for White's rook.} O-O 8.Bd3 b6 9.Ne5 {The typical outpost: the knight dominates the kingside and prepares f4 or Qf3.}`,
      },
      {
        id: "london-qb6",
        name: "Black attacks b2 with ...Qb6",
        kind: "alternative",
        weight: 25,
        summary: "The most annoying club reply: ...c5 and ...Qb6. Meet it calmly with Qb3.",
        pgn: `1.d4 d5 2.Bf4 c5 3.e3 Nc6 4.c3 Qb6 {Hits b2, which the London bishop left behind.} 5.Qb3 {Offers a queen trade; ...Qxb3 axb3 opens the a-file for White's rook.} c4 {Gains space and kicks the queen.} 6.Qc2 Bf5 {Challenging the queen on the b1-h7 diagonal.} 7.Qc1 {It looks odd, but it's solid: b2 is defended again.} e6 8.Nd2`,
      },
      {
        id: "london-kid",
        name: "vs King's Indian setup",
        kind: "alternative",
        weight: 20,
        summary: "When Black fianchettoes, White keeps the same setup and adds h3.",
        pgn: `1.d4 Nf6 2.Bf4 g6 {Black fianchettoes.} 3.e3 Bg7 4.Nf3 O-O 5.Be2 {Against ...g6 the bishop is better on e2, since on d3 it can be hit by ...e5-e4.} d6 6.h3 {A useful escape square for the bishop on h2 if Black plays ...Nh5.} c5 7.c3 Nc6 8.O-O {A solid position with chances for both sides.}`,
      },
    ],
  },
  {
    id: "sicilian",
    name: "Sicilian Defense",
    eco: "B20-B99",
    side: "black",
    level: "Intermediate",
    icon: "zap",
    tagline: "Fight for the win with Black.",
    description:
      "1...c5 fights for d4 from the side and leads to an unbalanced game. At club level you'll mostly face the Open Sicilian, the Alapin (2.c3), the Grand Prix/Closed (2.Nc3 + f4), the Bb5 lines and the Smith-Morra Gambit, so that's what we cover.",
    ideas: [
      "Trade your c-pawn for White's d-pawn. That leaves you an extra central pawn.",
      "Use the half-open c-file for your rook and queen.",
      "...d6, ...Nf6, ...Nc6 and ...e5 or ...e6 are the main setups.",
      "Against the Smith-Morra, develop quickly and know the Siberian Trap.",
    ],
    lines: [
      {
        id: "open-classical",
        name: "Open Sicilian (Classical)",
        kind: "main",
        weight: 40,
        summary: "The main fight: White opens with d4; Black develops and claims the center with ...e5.",
        pgn: `1.e4 c5 2.Nf3 d6 3.d4 cxd4 {Trade a wing pawn for a center pawn.} 4.Nxd4 Nf6 {Attacks e4 and forces Nc3.} 5.Nc3 Nc6 6.Be2 e5 {Kicks the strong d4-knight and grabs space.} 7.Nb3 Be7 8.O-O O-O 9.Be3 Be6 {Black has a good share of the center and the c-file. The fight is all about the d5 square.}`,
      },
      {
        id: "alapin",
        name: "Alapin (2.c3)",
        kind: "alternative",
        weight: 25,
        summary: "White prepares d4 with c3. Hit back immediately in the center with ...d5.",
        pgn: `1.e4 c5 2.c3 {White wants a pawn on d4 supported by c3.} d5 {The most direct answer.} 3.exd5 Qxd5 {The queen is safe here, since White's pawn on c3 rules out Nc3.} 4.d4 Nf6 5.Nf3 Bg4 {Pressures d4 by pinning the knight.} 6.Be2 e6 7.O-O Nc6 {Comfortable equality for Black.}`,
      },
      {
        id: "rossolimo-moscow",
        name: "3.Bb5+ (Moscow)",
        kind: "alternative",
        weight: 20,
        summary: "White avoids theory with a check; trade bishops and develop.",
        pgn: `1.e4 c5 2.Nf3 d6 3.Bb5+ Bd7 {Offer a bishop trade, which suits Black.} 4.Bxd7+ Qxd7 5.O-O Nc6 6.c3 Nf6 7.Re1 e6 8.d4 cxd4 9.cxd4 d5 10.e5 Ne4 {The knight lands on a fine central square.}`,
      },
      {
        id: "smith-morra-siberian",
        name: "Smith-Morra & the Siberian Trap",
        kind: "trap",
        weight: 15,
        summary: "Against the Smith-Morra Gambit, Black has a lovely mating trick if White gets careless.",
        pgn: `1.e4 c5 2.d4 cxd4 3.c3 {The Smith-Morra: White gives a pawn for rapid development.} dxc3 4.Nxc3 Nc6 5.Nf3 e6 6.Bc4 Qc7 {Controls e5 and eyes h2 down the diagonal.} 7.O-O Nf6 8.Qe2 Ng4 {Threatens ...Nd4 and the h2 mate idea.} 9.h3?? {Natural, but a blunder. h3 is the normal way to kick a knight, just not here.} Nd4! {Attacks the queen and opens the c7-h2 diagonal.} 10.Nxd4 Qh2# {Checkmate. That's the Siberian Trap.}`,
      },
    ],
  },
  {
    id: "french",
    name: "French Defense",
    eco: "C00-C19",
    side: "black",
    level: "Beginner",
    icon: "pawn",
    tagline: "Solid wall, then counter-punch.",
    description:
      "1...e6 and 2...d5 build a solid pawn chain. Black accepts a little less space but gets clear plans: attack White's center with ...c5 and ...f6. The main thing to learn is how to handle your 'bad' light-squared bishop.",
    ideas: [
      "Attack the base of White's pawn chain with ...c5.",
      "Pressure d4 with ...Nc6, ...Qb6 and ...Nf5/ ...Nge7.",
      "Later, break with ...f6 to attack the head of the chain.",
      "The c8-bishop is the 'problem piece': aim to trade it or bring it out via d7-b5 or a6.",
    ],
    lines: [
      {
        id: "advance",
        name: "Advance Variation",
        kind: "main",
        weight: 40,
        summary: "White grabs space with e5; Black piles up on d4.",
        pgn: `1.e4 e6 2.d4 d5 3.e5 {Gains space and cramps Black's kingside.} c5 {Strike at the base of the chain right away.} 4.c3 Nc6 {More pressure on d4.} 5.Nf3 Qb6 {Now d4 is attacked three times and b2 is hit too.} 6.Be2 cxd4 7.cxd4 Nh6 {Heading to f5 to attack d4 once more.} 8.Nc3 Nf5 9.Na4 Qa5+ 10.Bd2 Bb4 {Active French play: Black pins and keeps the pressure on.}`,
      },
      {
        id: "exchange",
        name: "Exchange Variation",
        kind: "alternative",
        weight: 25,
        summary: "Symmetrical and calm. Black's light-squared bishop is free.",
        pgn: `1.e4 e6 2.d4 d5 3.exd5 exd5 {The bishop on c8 is no longer blocked.} 4.Bd3 Bd6 5.Nf3 Nf6 6.O-O O-O 7.Bg5 Bg4 {Mirror moves: equal and easy to play.}`,
      },
      {
        id: "steinitz",
        name: "3.Nc3 Nf6 (Steinitz)",
        kind: "alternative",
        weight: 25,
        summary: "White kicks the knight with e5 and builds a big center with f4.",
        pgn: `1.e4 e6 2.d4 d5 3.Nc3 Nf6 4.e5 Nfd7 5.f4 c5 {Black's standard strike.} 6.Nf3 Nc6 7.Be3 cxd4 8.Nxd4 Bc5 {Black trades off White's good pieces and fights for d4.}`,
      },
    ],
  },
  {
    id: "caro-kann",
    name: "Caro-Kann Defense",
    eco: "B10-B19",
    side: "black",
    level: "Beginner",
    icon: "shield",
    tagline: "Rock solid, with a healthy bishop.",
    description:
      "1...c6 prepares ...d5 without blocking the light-squared bishop. It's a reliable, easy-to-learn defense that rarely loses quickly. Learn the Advance, the Classical and the Exchange, plus one nasty trap to avoid.",
    ideas: [
      "...c6 + ...d5: challenge e4 immediately.",
      "Develop the light-squared bishop (to f5 or g4) BEFORE playing ...e6.",
      "In the Advance, strike with ...c5 to attack White's chain.",
      "Never play ...Ngf6 when White's queen is on e2 and a knight can reach d6!",
    ],
    lines: [
      {
        id: "advance",
        name: "Advance Variation",
        kind: "main",
        weight: 40,
        summary: "White grabs space with e5; Black develops the bishop to f5 then hits with ...c5.",
        pgn: `1.e4 c6 2.d4 d5 3.e5 {Gains space.} Bf5 {The bishop gets out before ...e6. That's the main point of the Caro-Kann.} 4.Nf3 e6 5.Be2 c5 {Even though ...c6 was played, ...c5 is the right break.} 6.O-O Nc6 7.c3 cxd4 8.cxd4 Nge7 {Heading for c8 or f5.} 9.Nc3 Nc8 {Rerouting to b6 to control the light squares.}`,
      },
      {
        id: "classical",
        name: "Classical (4...Bf5)",
        kind: "alternative",
        weight: 30,
        summary: "Black takes on e4 and develops the bishop with tempo.",
        pgn: `1.e4 c6 2.d4 d5 3.Nc3 dxe4 4.Nxe4 Bf5 {Develops with tempo on the knight.} 5.Ng3 Bg6 6.Nf3 Nd7 7.h4 {White chases the bishop.} h6 8.h5 Bh7 9.Bd3 Bxd3 10.Qxd3 e6 {Solid and sound for Black.}`,
      },
      {
        id: "exchange",
        name: "Exchange Variation",
        kind: "alternative",
        weight: 20,
        summary: "A symmetrical structure. Develop your pieces and use the c-file.",
        pgn: `1.e4 c6 2.d4 d5 3.exd5 cxd5 4.Bd3 Nc6 5.c3 Nf6 6.Bf4 Bg4 {Get the bishop out actively.} 7.Qb3 {Hitting b7.} Qd7 {Defends b7 and connects the pieces.}`,
      },
      {
        id: "smothered",
        name: "Trap to avoid: the smothered mate",
        kind: "trap",
        weight: 8,
        summary: "One of the fastest mates in chess. Avoid ...Ngf6 while the queen is on e2.",
        pgn: `1.e4 c6 2.d4 d5 3.Nc3 dxe4 4.Nxe4 Nd7 5.Qe2 {Sets a trap: the queen lines up on the e-file.} Ngf6?? {Looks like normal development, but it's a terrible mistake. 5...Ndf6 is correct.} 6.Nd6# {Smothered mate! The e7 pawn is pinned by the queen.}`,
      },
    ],
  },
  {
    id: "scandinavian",
    name: "Scandinavian Defense",
    eco: "B01",
    side: "black",
    level: "Beginner",
    icon: "queen",
    tagline: "Take on e4's partner immediately.",
    description:
      "1...d5 hits e4 straight away. White gets some time chasing Black's queen, but Black gets a clear, simple structure. Great for club players who don't want to learn tons of 1.e4 theory.",
    ideas: [
      "After 2...Qxd5 3.Nc3, put the queen on a5 or d6, where it's harder to chase with tempo.",
      "Develop the c8-bishop to f5 or g4 before ...e6.",
      "Set up with ...c6 and ...e6: a solid 'Caro-Kann-like' structure.",
      "Watch out for Nd5 / Bd2 tricks against a queen on a5.",
    ],
    lines: [
      {
        id: "qa5",
        name: "Main line 3...Qa5",
        kind: "main",
        weight: 45,
        summary: "The classic setup: queen on a5, bishop on f5, pawns on c6 and e6.",
        pgn: `1.e4 d5 2.exd5 Qxd5 3.Nc3 {Gains time on the queen.} Qa5 {Safe and active: pins the c3-knight along the diagonal to e1.} 4.d4 Nf6 5.Nf3 c6 {Gives the queen a retreat square on c7 and supports ...Bf5.} 6.Bc4 Bf5 7.Bd2 e6 {A solid setup. Black will be fully developed soon.} 8.Qe2 Bb4 9.O-O-O Nbd7`,
      },
      {
        id: "qd6",
        name: "Modern 3...Qd6",
        kind: "alternative",
        weight: 30,
        summary: "The queen goes to d6. Very popular with club players online.",
        pgn: `1.e4 d5 2.exd5 Qxd5 3.Nc3 Qd6 {Centralized and out of Nb5 range thanks to ...a6 next.} 4.d4 Nf6 5.Nf3 a6 {Stops Nb5 and Bb5.} 6.Be2 Nc6 {Puts pressure on d4 straight away.} 7.O-O Bf5 8.Be3 e6 {Everything is developed harmoniously; next comes ...Be7 or ...O-O-O.}`,
      },
      {
        id: "nf6",
        name: "2...Nf6 (Marshall)",
        kind: "alternative",
        weight: 25,
        summary: "Recapture with the knight instead of the queen.",
        pgn: `1.e4 d5 2.exd5 Nf6 {Recapture with a piece, not the queen.} 3.d4 Nxd5 4.Nf3 g6 5.Be2 Bg7 6.O-O O-O 7.c4 Nb6 {A Grünfeld-like position: Black will pressure d4.}`,
      },
    ],
  },
  {
    id: "kings-indian",
    name: "King's Indian Defense",
    eco: "E60-E99",
    side: "black",
    level: "Intermediate",
    icon: "king",
    tagline: "Let White build, then attack the king.",
    description:
      "Black lets White take the center, castles quickly and then strikes with ...e5 or ...c5. In many lines Black's pawns storm White's king with ...f5-f4-g5. A great fighting choice against 1.d4.",
    ideas: [
      "Fianchetto: ...Nf6, ...g6, ...Bg7, ...O-O, ...d6.",
      "Strike the center with ...e5 (main plan) or ...c5.",
      "When the center closes (d5), attack on the side your pawns point to: ...f5!",
      "The g7-bishop is your best piece, so don't trade it lightly.",
    ],
    lines: [
      {
        id: "classical",
        name: "Classical: the kingside attack",
        kind: "main",
        weight: 45,
        summary: "White closes the center with d5 and Black launches ...f5.",
        pgn: `1.d4 Nf6 2.c4 g6 3.Nc3 Bg7 4.e4 d6 5.Nf3 O-O 6.Be2 e5 {The main King's Indian pawn break.} 7.O-O Nc6 8.d5 {White closes the center.} Ne7 {The knight heads for the kingside.} 9.Ne1 Nd7 {Clears the f-pawn's path.} 10.Nd3 f5 {Black's attack begins: ...f4, ...g5, ...g4 will follow.}`,
      },
      {
        id: "vs-london",
        name: "vs the London System",
        kind: "alternative",
        weight: 30,
        summary: "Against the London, fianchetto and hit the center with ...c5.",
        pgn: `1.d4 Nf6 2.Bf4 g6 3.e3 Bg7 4.Nf3 O-O 5.Be2 d6 6.O-O Nbd7 {Prepares ...e5.} 7.h3 c5 8.c3 b6 {Flexible: ...Bb7 and ...e5 or ...cxd4 will come.}`,
      },
      {
        id: "fianchetto",
        name: "Fianchetto Variation",
        kind: "alternative",
        weight: 25,
        summary: "White fianchettoes too; Black plays ...Nc6 and ...a6 for queenside play.",
        pgn: `1.d4 Nf6 2.c4 g6 3.Nf3 Bg7 4.g3 O-O 5.Bg2 d6 6.O-O Nc6 7.Nc3 a6 {Prepares ...Rb8 and ...b5.} 8.d5 Na5 {Hits c4, and Black's queenside play is under way.}`,
      },
    ],
  },
  // Scotch Game. Theory: https://en.wikipedia.org/wiki/Scotch_Game
  // Move choices and weights: Lichess opening explorer, 1400-1800 rated games (https://lichess.org/analysis#explorer).
  // After 4.Nxd4 club players pick 4...Nxd4 42%, 4...Bc5 23%, 4...Nf6 12%.
  // Trap: 5.Be3 Nf6?? is 7% of club replies and White then scores 83%:
  // https://lichess.org/analysis/standard/r1bqk1nr/pppp1ppp/2n5/2b5/3NP3/4B3/PPP2PPP/RN1QKB1R_b_KQkq_-_2_5#explorer
  {
    id: "scotch",
    name: "Scotch Game",
    eco: "C44-C45",
    side: "white",
    level: "Beginner",
    icon: "swords",
    tagline: "Open the center on move three.",
    description:
      "After 1.e4 e5 2.Nf3 Nc6, White plays 3.d4 and opens the game straight away. You get free piece play and clear plans, and you skip a lot of slow Italian and Ruy Lopez theory. At club level Black usually answers with 4...Nxd4, 4...Bc5 or 4...Nf6.",
    ideas: [
      "3.d4 trades your d-pawn for Black's e-pawn and gives you more space.",
      "Your knight on d4 is a target. Guard it with Be3 and c3, or trade it on c6.",
      "If Black trades knights on d4, your queen sits in the center and is hard to chase.",
      "Look for loose pieces. Black's bishop on c5 is often left without a defender.",
    ],
    lines: [
      {
        id: "classical",
        name: "Classical (4...Bc5)",
        kind: "main",
        weight: 35,
        summary: "Black attacks the d4-knight with the bishop. Guard it with Be3 and c3, then castle.",
        pgn: `1.e4 e5 2.Nf3 Nc6 3.d4 {Hit the center right away. The pawn on e5 is attacked.} exd4 {Black has to take. Otherwise d5 would push the knight back and win space.} 4.Nxd4 {Take back with the knight. It stands well in the center.} Bc5 {The classical reply: the bishop attacks your knight.} 5.Be3 {Guard the knight and offer a bishop trade.} Qf6 {Black hits d4 a second time and also eyes f2.} 6.c3 {Now d4 is rock solid.} Nge7 {The knight goes to e7 so it doesn't block the queen.} 7.Bc4 {Develop and aim at f7.} O-O 8.O-O d6 9.Nxc6 {Trade knights now, before Black can take on d4.} Nxc6 10.Bxc5 dxc5 {Black's pawns on c7 and c5 are doubled.} 11.f4 {Use your central pawns. Next comes e5 to push Black's queen back.}`,
      },
      {
        id: "lolli-nxd4",
        name: "4...Nxd4 5.Qxd4",
        kind: "alternative",
        weight: 40,
        summary: "The most common club reply. It helps you: the queen lands on d4 and you castle long.",
        pgn: `1.e4 e5 2.Nf3 Nc6 3.d4 exd4 4.Nxd4 Nxd4 {The most common move at club level, but it helps you.} 5.Qxd4 {Your queen lands in the center and no black piece can chase it easily.} d6 6.Nc3 Nf6 7.Bg5 {Pin the knight and get ready to castle long.} Be7 8.O-O-O {Your king goes to the queenside and your rook lands on the d-file.} O-O 9.e5 {Push with tempo: the knight on f6 is attacked.} dxe5 10.Qxe5 {The queen takes back and stays active.} Bd6 11.Qd4 h6 12.Bh4 {You have more space and a rook on the open d-file. Black has to defend carefully.}`,
      },
      {
        id: "mieses",
        name: "4...Nf6: Mieses Variation",
        kind: "alternative",
        weight: 15,
        summary: "Black hits e4. Trade on c6, push e5 and kick the knight around.",
        pgn: `1.e4 e5 2.Nf3 Nc6 3.d4 exd4 4.Nxd4 Nf6 {Black counter-attacks the e4 pawn.} 5.Nxc6 bxc6 6.e5 {Kick the knight off its best square.} Qe7 {Pins the e5 pawn to your king.} 7.Qe2 {Break the pin.} Nd5 8.c4 {Chase the knight again.} Ba6 {Now the c4 pawn is pinned to your queen.} 9.b3 {Guard c4 so you can move the queen later.} g6 10.Bb2 Bg7 11.g3 O-O 12.Bg2 {Finish developing and castle next. Your e5 pawn gives you space, and Black has active pieces in return.}`,
      },
      {
        id: "be3-nf6-trap",
        name: "Trap: 5...Nf6?? drops a piece",
        kind: "trap",
        weight: 8,
        summary: "After 5.Be3, the natural 5...Nf6?? loses to 6.Nxc6, because the c5 bishop has no defender.",
        pgn: `1.e4 e5 2.Nf3 Nc6 3.d4 exd4 4.Nxd4 Bc5 5.Be3 Nf6?? {Normal development, but it drops a piece.} 6.Nxc6! {Take the knight. If 6...Bxe3 7.Nxd8 wins the queen. If 6...dxc6 7.Qxd8+ Kxd8 8.Bxc5 wins the bishop.} bxc6 7.Bxc5 {The c5 bishop had no defender. You're a whole piece up.} Nxe4 {Black grabs a pawn back and hits your bishop.} 8.Qe2! {Now the knight is pinned to Black's king. You stay a piece up with a big lead.}`,
      },
    ],
  },
  // Vienna Game. Theory: https://en.wikipedia.org/wiki/Vienna_Game
  // Move choices and weights: Lichess opening explorer, 1400-1800 rated games (https://lichess.org/analysis#explorer).
  // After 2.Nc3 club players pick 2...Nc6 37%, 2...Nf6 30%; against 3.f4 the most common reply is 3...exf4 (37%).
  // Trap: after 4.Qg4 Qf6? 5.Nd5 Qxf2+ 6.Kd1, Black's most common move 6...d6? is a mistake:
  // https://lichess.org/analysis/standard/r1b1k1nr/pppp1ppp/2n5/2bNp3/2B1P1Q1/8/PPPP1qPP/R1BK2NR_b_kq_-_1_6#explorer
  {
    id: "vienna",
    name: "Vienna Game",
    eco: "C25-C29",
    side: "white",
    level: "Intermediate",
    icon: "flame",
    tagline: "Knight first, then f4.",
    description:
      "1.e4 e5 2.Nc3 looks quiet, but White often follows with f4 and a fast attack on the f-file. Club players love it because many opponents don't know it well. Against 2...Nf6 we play the Vienna Gambit with 3.f4. Against 2...Nc6 we put the bishop on c4.",
    ideas: [
      "2.Nc3 guards e4 and keeps the f-pawn free to go to f4.",
      "After f4 and fxe5, your pawn on e5 cramps Black and kicks the f6-knight.",
      "Castle short and your rook is already on the half-open f-file.",
      "Against an early ...Bc5, Qg4 hits g7. It's hard to meet over the board.",
    ],
    lines: [
      {
        id: "vienna-gambit",
        name: "Vienna Gambit (3...d5)",
        kind: "main",
        weight: 25,
        summary: "Black's best reply to 3.f4 is to hit back with ...d5. You get a pawn on e5 and play on the kingside.",
        pgn: `1.e4 e5 2.Nc3 {Guard e4 and keep the f-pawn free.} Nf6 3.f4 {The Vienna Gambit: attack e5 straight away.} d5 {The best answer: strike back in the center.} 4.fxe5 Nxe4 {The knight jumps into the center.} 5.Nf3 {Develop and guard e5.} Nxc3 6.bxc3 {Take back toward the center. Your pawns on c3 and d4 will be strong.} Be7 7.d4 O-O 8.Bd3 {Point the bishop at h7, right next to Black's king.} c5 {Black hits your center from the side.} 9.O-O {Castle. Your rook is already on the half-open f-file.} Nc6 10.Qe1 {The queen heads for g3 or h4 to join the kingside attack.}`,
      },
      {
        id: "gambit-exf4",
        name: "Gambit accepted (3...exf4)",
        kind: "alternative",
        weight: 30,
        summary: "The most common club reply. Push e5, build a big center and win the pawn back.",
        pgn: `1.e4 e5 2.Nc3 Nf6 3.f4 exf4 {The most common club reply, but it hands you the center.} 4.e5 {Kick the knight. It has to go back home.} Ng8 {4...Qe7 is worse. After 5.Qe2 the knight still has to go back.} 5.Nf3 d6 6.d4 {Build a big center. You'll win the f4 pawn back soon.} dxe5 7.Qe2 {Line up on the e-file with Black's king. 7.Nxe5? lets Black check with ...Qh4+.} Be7 8.Qxe5 Nf6 9.Bxf4 {The pawn is back and you're ahead in development.} c6 {Guards c7. If Black castles here, Qxc7 grabs a free pawn.} 10.Bd3 O-O 11.O-O {Castle. Your rook is on the half-open f-file and your pieces are all active.}`,
      },
      {
        id: "nc6-bc4",
        name: "2...Nc6 3.Bc4 Nf6",
        kind: "alternative",
        weight: 30,
        summary: "Against the most common reply, bring the bishop to c4, then play d3 and f4.",
        pgn: `1.e4 e5 2.Nc3 Nc6 {The most common reply at club level.} 3.Bc4 {Aim at f7.} Nf6 4.d3 {Keep e4 solid. Next comes f4.} Bc5 5.f4 {Same idea as the gambit: open the f-file.} d6 6.Nf3 Bg4 {Pins your knight.} 7.Na4 {Go after the c5 bishop. You'll get the bishop pair.} Nd4 8.Nxc5 dxc5 9.c3 {Kick the knight out of d4.} Nxf3+ 10.gxf3 {Taking with the pawn opens the g-file for your rook.} Bh3 {Black stops you from castling short.} 11.Qe2 {Get ready to castle long. You have two bishops and a strong center.}`,
      },
      {
        id: "qg4-trap",
        name: "Trap: 4.Qg4 and the greedy queen",
        kind: "trap",
        weight: 12,
        summary: "Against 3...Bc5, 4.Qg4 hits g7. If Black answers ...Qf6 and grabs f2, the queen gets into trouble.",
        pgn: `1.e4 e5 2.Nc3 Nc6 3.Bc4 Bc5 4.Qg4 {Hits g7. This is hard to meet over the board.} Qf6 {It looks strong: g7 is covered and Black threatens ...Qxf2+.} 5.Nd5! {Hit the queen and threaten Nxc7+.} Qxf2+ 6.Kd1 {Your king looks unsafe, but Black has no follow-up. Now Qxg7 and Nxc7+ are both threats.} d6? {The most common club move, and it loses. 6...Kf8 was needed.} 7.Qxg7 {Hits the rook on h8.} Nd4 {Black hopes for 8.Qxh8?? Bg4+, which leads to mate.} 8.c3! {Don't grab the rook yet. Kick the knight first. Black's attack is over and you'll win a rook soon.}`,
      },
    ],
  },
  // Slav Defense. Theory: https://en.wikipedia.org/wiki/Slav_Defense
  // Move choices and weights: Lichess opening explorer, 1400-1800 rated games (https://lichess.org/analysis#explorer).
  // After 2...c6 club players pick 3.Nc3 55%, 3.Nf3 17%, 3.cxd5 12%, 3.e3 10%; after 3.Nc3 Nf6, 4.Bg5 is 22%.
  // Trap: 4.Bg5 Ne4 5.Nxe4 dxe4 6.e3?? is White's most common move (62%), and Black then scores 66%:
  // https://lichess.org/analysis/standard/rnbqkb1r/pp2pppp/2p5/6B1/2PPp3/4P3/PP3PPP/R2QKBNR_b_KQkq_-_0_6#explorer
  {
    id: "slav",
    name: "Slav Defense",
    eco: "D10-D19",
    side: "black",
    level: "Beginner",
    icon: "rook",
    tagline: "Hold d5 and keep your bishop free.",
    description:
      "Against 1.d4 d5 2.c4, Black guards d5 with the c-pawn. Unlike the Queen's Gambit Declined, your light-squared bishop isn't shut in, so it can come out to f5 or g4. At club level you'll mostly meet 3.Nc3 and 3.Nf3, the Exchange with 3.cxd5, and quiet setups with e3.",
    ideas: [
      "...c6 guards d5 without blocking the c8-bishop.",
      "Get the bishop out to f5 or g4 before you play ...e6.",
      "Taking on c4 is a real option. White has to spend time winning the pawn back.",
      "In the Exchange, copy White's setup, then use the open c-file.",
    ],
    lines: [
      {
        id: "czech",
        name: "Main line: 4...dxc4 5.a4 Bf5",
        kind: "main",
        weight: 40,
        summary: "Take on c4, get the bishop to f5, then pin with ...Bb4. Solid and easy to play.",
        pgn: `1.d4 d5 2.c4 c6 {The Slav: guard d5 and keep the c8-bishop free.} 3.Nc3 Nf6 4.Nf3 dxc4 {Take the pawn. White has to spend time getting it back.} 5.a4 {Stops ...b5, which would hold on to the pawn.} Bf5 {The bishop comes out before ...e6 shuts it in.} 6.e3 e6 7.Bxc4 Bb4 {Pin the knight and fight for the e4 square.} 8.O-O O-O 9.Qe2 {White gets ready for e4.} Nbd7 {Covers e5 and gets ready for ...Bg6 and ...e5.} 10.e4 Bg6 {The bishop steps back but keeps an eye on e4. Black is solid and comfortable.}`,
      },
      {
        id: "schallopp",
        name: "Quiet 4.e3 Bf5",
        kind: "alternative",
        weight: 25,
        summary: "White shuts in their own bishop with e3. Get your bishop out first, then castle.",
        pgn: `1.d4 d5 2.c4 c6 3.Nc3 Nf6 4.e3 {A quiet move that locks in White's own bishop.} Bf5 {Out comes the bishop. That's the point of the Slav.} 5.Nf3 e6 6.Bd3 {White offers a bishop trade.} Bxd3 7.Qxd3 Nbd7 8.O-O Be7 9.e4 {White grabs the center.} dxe4 10.Nxe4 Nxe4 11.Qxe4 O-O {Trade a pair of knights and castle. Black is solid and will hit back with ...c5 or ...Nf6.}`,
      },
      {
        id: "exchange",
        name: "Exchange Variation",
        kind: "alternative",
        weight: 20,
        summary: "White makes the position symmetrical. Copy the setup, trade dark-squared bishops and use the c-file.",
        pgn: `1.d4 d5 2.c4 c6 3.cxd5 {The Exchange: White makes the pawns symmetrical.} cxd5 4.Nc3 Nf6 5.Nf3 Nc6 6.Bf4 Bf5 {Copy White's setup. Your bishop is just as active.} 7.e3 e6 8.Bb5 {Pins the knight on c6.} Bd6 {Offer a bishop trade to free your position.} 9.Bxd6 Qxd6 10.O-O O-O {Level. Later put a rook on c8 and press on the c-file.}`,
      },
      {
        id: "bg5-ne4-trap",
        name: "Trap: 4.Bg5 Ne4 and the loose bishop",
        kind: "trap",
        weight: 10,
        summary: "Against 4.Bg5, jump in with ...Ne4. If White trades and plays e3, ...Qa5+ wins the bishop.",
        pgn: `1.d4 d5 2.c4 c6 3.Nc3 Nf6 4.Bg5 {Pins the knight. Very common at club level.} Ne4! {Jump in and hit the bishop on g5.} 5.Nxe4 dxe4 6.e3?? {Natural, but now the bishop on g5 has no way back to d2. 6.Qd2 was safe.} Qa5+! {Check, and the queen also attacks the bishop on g5.} 7.Qd2 Qxg5 {You win a whole piece.} 8.Ne2 e5 {Grab space in the center. You're a piece up, so trade pieces and keep it simple.}`,
      },
    ],
  },
  // Pirc Defense. Theory: https://en.wikipedia.org/wiki/Pirc_Defence
  // Move choices and weights: Lichess opening explorer, 1400-1800 rated games (https://lichess.org/analysis#explorer).
  // After 3...g6 club players pick 4.Nf3 30%, 4.Bg5 19%, 4.f4 13%, 4.Be3 9%.
  // Trap: 3.e5? scores only 32% for White at club level; 5...Ng4 threatens the f2 fork
  // (https://gameknot.com/annotation.pl/pirc-defense-classical-system?gm=8751, example game https://lichess.org/4M466Ooo):
  // https://lichess.org/analysis/standard/rnb1kb1r/ppp1pppp/8/4P3/6n1/8/PPP2PPP/RNBK1BNR_w_kq_-_1_6#explorer
  {
    id: "pirc",
    name: "Pirc Defense",
    eco: "B07-B09",
    side: "black",
    level: "Intermediate",
    icon: "target",
    tagline: "Let White build, then hit the center.",
    description:
      "With 1...d6, 2...Nf6 and 3...g6, Black lets White take the center, puts the bishop on g7 and castles fast. Then you strike with ...e5 or ...c5. It's flexible and leads to rich positions. At club level you'll mostly meet Nf3 setups, Bg5 with Qd2, and the aggressive f4.",
    ideas: [
      "Fianchetto: ...g6, ...Bg7, then castle early.",
      "Don't sit still. Hit White's center with ...e5 or ...c5.",
      "If White closes the center with d5, play on the kingside with ...Nd7 and ...f5.",
      "If White pushes e5 too early, trade queens and go after the e5 pawn.",
    ],
    lines: [
      {
        id: "classical",
        name: "Classical (4.Nf3)",
        kind: "main",
        weight: 40,
        summary: "White develops calmly. Castle, play ...Nc6 and ...e5, then ...f5 if the center closes.",
        pgn: `1.e4 d6 2.d4 Nf6 {Hit e4 right away.} 3.Nc3 g6 {The Pirc: the bishop is going to g7.} 4.Nf3 {The calm Classical setup.} Bg7 5.Bd3 O-O 6.O-O Nc6 {Pressure d4 and get ready for ...e5.} 7.h3 {Stops ...Bg4.} e5 {Your main break. Challenge the center now.} 8.d5 {White closes the center.} Ne7 {The knight heads for the kingside.} 9.Be3 Nd7 {Clear the way for the f-pawn.} 10.Qd2 f5 {Strike at e4. This is the typical Pirc and King's Indian plan.}`,
      },
      {
        id: "byrne-bg5",
        name: "4.Bg5 and Qd2",
        kind: "alternative",
        weight: 25,
        summary: "White wants Qd2 and Bh6 to trade your best bishop. Kick the bishop and break with ...e5.",
        pgn: `1.e4 d6 2.d4 Nf6 3.Nc3 g6 4.Bg5 {White wants Qd2 and Bh6 to trade your g7-bishop.} Bg7 5.Qd2 h6 {Ask the bishop right away.} 6.Be3 Ng4 {Hit the bishop again. White doesn't want to give it up.} 7.Bf4 e5 {Your central break, and it attacks the bishop.} 8.dxe5 Nxe5 {The knight lands on a great square.} 9.O-O-O Nbc6 {Develop and castle next. Black is fine.}`,
      },
      {
        id: "austrian",
        name: "Austrian Attack (4.f4)",
        kind: "alternative",
        weight: 20,
        summary: "White grabs space with f4. Castle, play ...Nc6 and ...e5, and know the ...Nxe4 trick.",
        pgn: `1.e4 d6 2.d4 Nf6 3.Nc3 g6 4.f4 {The Austrian Attack: White grabs a lot of space.} Bg7 5.Nf3 O-O {Castle first. Don't rush into the fight.} 6.Bd3 Nc6 {Hit d4 and get ready for ...e5.} 7.O-O e5 {Strike before White can push e5.} 8.fxe5 dxe5 9.d5 Nd4 {The knight lands on a strong central square.} 10.Nxe5 Nxe4! {A neat trick. After 11.Nxe4 or 11.Bxe4, ...Bxe5 wins the piece back.} 11.Nxe4 Bxe5 {Material is level and your bishop on e5 is very strong.}`,
      },
      {
        id: "early-e5-trap",
        name: "Trap: punishing an early e5",
        kind: "trap",
        weight: 8,
        summary: "If White pushes 3.e5 too soon, trade queens and ...Ng4 hits e5 and threatens a fork on f2.",
        pgn: `1.e4 d6 2.d4 Nf6 3.e5? {Too early. The pawn on e5 just becomes a target.} dxe5 4.dxe5 Qxd1+ {Trade queens. Now White's king can't castle.} 5.Kxd1 Ng4 {Hits e5 and eyes the f2 square.} 6.f4?? {Guards e5 but forgets about f2. 6.Ke1 was the calm way, though you still win the e5 pawn.} Nf2+ {A fork: king and rook.} 7.Ke1 Nxh1 {You grab a whole rook.} 8.Nf3 Nc6 {Develop. Even if White traps the knight on h1 later, you've won the exchange and you're clearly better.}`,
      },
    ],
  },
];

// ---------------------------------------------------------------------------
// Parsing helpers
// ---------------------------------------------------------------------------

export interface ParsedMove {
  san: string;
  note?: string;
  /** Marked with ? or ?? in the source: a mistake (used in traps). */
  bad?: boolean;
  /** Marked with ! in the source. */
  good?: boolean;
}

export function parseLine(pgn: string): ParsedMove[] {
  const out: ParsedMove[] = [];
  for (const raw of pgn.match(/\{[^}]*\}|[^\s{}]+/g) ?? []) {
    if (raw.startsWith("{")) {
      const last = out[out.length - 1];
      if (last) last.note = raw.slice(1, -1).trim();
      continue;
    }
    const token = raw.replace(/^\d+\.+/, "");
    if (!token || /^\d+\.*$/.test(token)) continue;
    const ann = token.match(/[!?]+$/)?.[0] ?? "";
    const san = token.slice(0, token.length - ann.length);
    out.push({ san, bad: ann.includes("?") || undefined, good: ann === "!" || ann === "!!" || undefined });
  }
  return out;
}

export function getOpening(id: string): Opening | undefined {
  return OPENINGS.find((o) => o.id === id);
}
