/**
 * Glicko-2 rating system, following Mark Glickman's "Example of the Glicko-2 system"
 * (http://www.glicko.net/glicko/glicko2.pdf). Pure functions, no I/O.
 *
 * Ratings use Glicko-2 math (only differences matter). New players start at PLO 100 with RD 350, and a
 * rating never drops below RATING_FLOOR (100), like chess.com's floor. PLO is round(rating).
 */

export interface Rating {
  rating: number;
  rd: number;
  vol: number;
}

export interface GameResult {
  /** Opponent's rating and RD (Glicko scale) before the period. */
  rating: number;
  rd: number;
  /** 1 win, 0.5 draw, 0 loss. */
  score: number;
}

export const DEFAULT_RATING: Readonly<Rating> = Object.freeze({ rating: 100, rd: 350, vol: 0.06 });
/** No one goes below where they started. */
export const RATING_FLOOR = 100;
/** PLO and puzzle ratings are on different scales: a player of PLO p solves like a puzzle rating of p + 500. */
export const PLO_TO_PUZZLE = 500;
const floor = (r: Rating): Rating => (r.rating < RATING_FLOOR ? { ...r, rating: RATING_FLOOR } : r);
export const TAU = 0.5;
export const MAX_RD = 350;
export const PROVISIONAL_RD = 110;
/** Glicko scale <-> Glicko-2 scale conversion factor. */
export const SCALE = 173.7178;
const EPSILON = 0.000001;
const DAY_MS = 24 * 60 * 60 * 1000;

const g = (phi: number) => 1 / Math.sqrt(1 + (3 * phi * phi) / (Math.PI * Math.PI));
const expected = (mu: number, muJ: number, phiJ: number) => 1 / (1 + Math.exp(-g(phiJ) * (mu - muJ)));

export const isProvisional = (rd: number) => rd > PROVISIONAL_RD;
export const toPlo = (rating: number) => Math.round(rating);

/** Expected score of a player against an opponent (Glicko-2 E function). */
export function expectedScore(player: Rating, opponent: Pick<Rating, "rating" | "rd">): number {
  return expected((player.rating - 1500) / SCALE, (opponent.rating - 1500) / SCALE, opponent.rd / SCALE);
}

/**
 * Rating period with no games: only the deviation grows, phi' = sqrt(phi^2 + sigma^2)
 * (Glickman step 6 applied alone). Applied `periods` times, RD capped at MAX_RD.
 */
export function decay(r: Rating, periods: number): Rating {
  const n = Math.max(0, Math.floor(periods));
  if (n === 0) return { ...r };
  const phi2 = (r.rd / SCALE) ** 2 + n * r.vol * r.vol;
  return { rating: r.rating, rd: Math.min(MAX_RD, Math.sqrt(phi2) * SCALE), vol: r.vol };
}

/** Full days of inactivity between `lastMatchAt` and `now` (both ms). 0 when never played. */
export function idleDays(lastMatchAt: number | null | undefined, now: number): number {
  if (!lastMatchAt || now <= lastMatchAt) return 0;
  return Math.floor((now - lastMatchAt) / DAY_MS);
}

/** One Glicko-2 rating period (steps 2 to 8 of the paper). */
export function update(player: Rating, results: GameResult[], tau = TAU): Rating {
  if (results.length === 0) return decay(player, 1);

  // Step 2: convert to the Glicko-2 scale.
  const mu = (player.rating - 1500) / SCALE;
  const phi = player.rd / SCALE;
  const sigma = player.vol;

  // Steps 3 and 4: estimated variance v and improvement delta.
  let vInv = 0;
  let deltaSum = 0;
  for (const res of results) {
    const muJ = (res.rating - 1500) / SCALE;
    const phiJ = res.rd / SCALE;
    const gJ = g(phiJ);
    const e = expected(mu, muJ, phiJ);
    vInv += gJ * gJ * e * (1 - e);
    deltaSum += gJ * (res.score - e);
  }
  const v = 1 / vInv;
  const delta = v * deltaSum;

  // Step 5: new volatility (Illinois algorithm).
  const a = Math.log(sigma * sigma);
  const phi2 = phi * phi;
  const f = (x: number) => {
    const ex = Math.exp(x);
    return (ex * (delta * delta - phi2 - v - ex)) / (2 * (phi2 + v + ex) ** 2) - (x - a) / (tau * tau);
  };
  let A = a;
  let B: number;
  if (delta * delta > phi2 + v) {
    B = Math.log(delta * delta - phi2 - v);
  } else {
    let k = 1;
    while (f(a - k * tau) < 0) k++;
    B = a - k * tau;
  }
  let fA = f(A);
  let fB = f(B);
  for (let i = 0; i < 1000 && Math.abs(B - A) > EPSILON; i++) {
    const C = A + ((A - B) * fA) / (fB - fA);
    const fC = f(C);
    if (fC * fB <= 0) {
      A = B;
      fA = fB;
    } else {
      fA = fA / 2;
    }
    B = C;
    fB = fC;
  }
  const sigmaNew = Math.exp(A / 2);

  // Step 6: pre-rating-period value.
  const phiStar = Math.sqrt(phi2 + sigmaNew * sigmaNew);

  // Step 7: new deviation and rating.
  const phiNew = 1 / Math.sqrt(1 / (phiStar * phiStar) + 1 / v);
  const muNew = mu + phiNew * phiNew * deltaSum;

  // Step 8: back to the Glicko scale.
  return {
    rating: muNew * SCALE + 1500,
    rd: Math.min(MAX_RD, phiNew * SCALE),
    vol: sigmaNew,
  };
}

/**
 * Rate one finished match between A and B as one rating period for each.
 * Each player's RD first grows for the full idle days since their last match.
 * `scoreA` is 1 (A won), 0.5 (draw) or 0 (B won).
 */
export function rateMatch(
  a: Rating & { lastMatchAt?: number | null },
  b: Rating & { lastMatchAt?: number | null },
  scoreA: number,
  now = Date.now(),
): [Rating, Rating] {
  const a0 = decay(clean(a), idleDays(a.lastMatchAt, now));
  const b0 = decay(clean(b), idleDays(b.lastMatchAt, now));
  return [
    floor(update(a0, [{ rating: b0.rating, rd: b0.rd, score: scoreA }])),
    floor(update(b0, [{ rating: a0.rating, rd: a0.rd, score: 1 - scoreA }])),
  ];
}

/** Defensive copy with sane values (missing or broken fields fall back to the defaults). */
export function clean(r: Partial<Rating> | null | undefined): Rating {
  const num = (x: unknown, d: number, lo: number, hi: number) =>
    typeof x === "number" && Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d;
  return {
    rating: num(r?.rating, DEFAULT_RATING.rating, 100, 4000),
    rd: num(r?.rd, DEFAULT_RATING.rd, 20, MAX_RD),
    vol: num(r?.vol, DEFAULT_RATING.vol, 0.01, 0.2),
  };
}
