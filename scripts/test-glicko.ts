/**
 * Unit tests for server/arena/glicko2.ts.  Run: npm run test:glicko
 */
import {
  DEFAULT_RATING,
  decay,
  expectedScore,
  idleDays,
  isProvisional,
  rateMatch,
  update,
  type Rating,
} from "../server/arena/glicko2";

let failed = 0;
let passed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
}
const near = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol;
const fmt = (r: Rating) => `${r.rating.toFixed(2)} / ${r.rd.toFixed(2)} / ${r.vol.toFixed(6)}`;

// 1. Glickman's worked example (glicko2.pdf): 1500/200/0.06 plays three games.
{
  const r = update({ rating: 1500, rd: 200, vol: 0.06 }, [
    { rating: 1400, rd: 30, score: 1 },
    { rating: 1550, rd: 100, score: 0 },
    { rating: 1700, rd: 300, score: 0 },
  ]);
  check("paper example rating 1464.06", near(r.rating, 1464.06, 0.01), fmt(r));
  check("paper example RD 151.52", near(r.rd, 151.52, 0.01), fmt(r));
  check("paper example volatility 0.05999", near(r.vol, 0.05999, 0.00001), fmt(r));
}

// 2. Expected score is symmetric and 0.5 for equal players.
{
  const a = { rating: 1500, rd: 100, vol: 0.06 };
  check("E(equal) = 0.5", near(expectedScore(a, a), 0.5, 1e-9));
  const s = expectedScore({ rating: 1700, rd: 50, vol: 0.06 }, { rating: 1500, rd: 50 });
  check("higher rated is favourite", s > 0.7 && s < 0.8, s.toFixed(4));
}

// 3. No games: only the RD grows, capped at 350.
{
  const r = { rating: 1600, rd: 50, vol: 0.06 };
  const one = decay(r, 1);
  const expectRd = Math.sqrt((50 / 173.7178) ** 2 + 0.06 ** 2) * 173.7178;
  check("one idle period grows RD", near(one.rd, expectRd, 1e-9) && one.rating === 1600, one.rd.toFixed(3));
  check("update with no games = one idle period", near(update(r, []).rd, expectRd, 1e-9));
  const many = decay(r, 100000);
  check("idle RD is capped at 350", many.rd === 350, many.rd.toFixed(2));
  check("decay(0) keeps RD", decay(r, 0).rd === 50);
  const thirty = decay(r, 30);
  check("30 idle days: RD about 76", near(thirty.rd, 75.9, 0.5), thirty.rd.toFixed(2));
}

// 4. idleDays counts full days only.
{
  const day = 86400000;
  check("idleDays(null) = 0", idleDays(null, Date.now()) === 0);
  check("idleDays 23h = 0", idleDays(1000, 1000 + day - 1) === 0);
  check("idleDays 3.5 days = 3", idleDays(1000, 1000 + 3.5 * day) === 3);
}

// 5. A match between two new players.
{
  const [a, b] = rateMatch({ ...DEFAULT_RATING }, { ...DEFAULT_RATING }, 1);
  check("new players start at 100", DEFAULT_RATING.rating === 100);
  check("new players: winner gains about +162", near(a.rating - DEFAULT_RATING.rating, 162.3, 1), fmt(a));
  check("new players: loser stays at the 100 floor", b.rating === 100, fmt(b));
  check("RD shrinks after a game", a.rd < 350 && b.rd < 350, `${a.rd.toFixed(1)}`);
  check("still provisional after one game", isProvisional(a.rd));
  const [d1, d2] = rateMatch({ ...DEFAULT_RATING }, { ...DEFAULT_RATING }, 0.5);
  check("draw between equals keeps ratings", near(d1.rating, 100, 1e-6) && near(d2.rating, 100, 1e-6));
  const [, low] = rateMatch({ rating: 120, rd: 200, vol: 0.06 }, { rating: 130, rd: 200, vol: 0.06 }, 1);
  check("a rating never drops below 100", low.rating === 100, fmt(low));
}

// 6. Established players move less; upsets move more.
{
  const est = { rating: 1800, rd: 60, vol: 0.06 };
  const [w] = rateMatch(est, { rating: 1800, rd: 60, vol: 0.06 }, 1);
  check("established win is small (+5 to +15)", w.rating - 1800 > 5 && w.rating - 1800 < 15, (w.rating - 1800).toFixed(2));
  const [upset] = rateMatch({ rating: 1500, rd: 60, vol: 0.06 }, { rating: 1900, rd: 60, vol: 0.06 }, 1);
  const [expectedWin] = rateMatch({ rating: 1900, rd: 60, vol: 0.06 }, { rating: 1500, rd: 60, vol: 0.06 }, 1);
  check("upset gains more than an expected win", upset.rating - 1500 > (expectedWin.rating - 1900) * 3);
}

// 7. Inactivity is applied before the rating period.
{
  const now = Date.UTC(2026, 10, 28);
  const fresh = { rating: 1700, rd: 60, vol: 0.06, lastMatchAt: now - 3600_000 };
  const stale = { rating: 1700, rd: 60, vol: 0.06, lastMatchAt: now - 200 * 86400000 };
  const opp = { rating: 1700, rd: 60, vol: 0.06, lastMatchAt: now };
  const [f] = rateMatch(fresh, opp, 1, now);
  const [s] = rateMatch(stale, opp, 1, now);
  check("an idle player's rating moves more", s.rating - 1700 > f.rating - 1700, `${(s.rating - 1700).toFixed(2)} vs ${(f.rating - 1700).toFixed(2)}`);
}

// 8. Many games converge: a 70% scorer against 1500s ends up well above 1500, RD drops below 110.
{
  let r: Rating = { ...DEFAULT_RATING };
  for (let i = 0; i < 60; i++) {
    r = update(r, [{ rating: 1500, rd: 80, score: i % 10 < 7 ? 1 : 0 }]);
  }
  check("70% vs 1500 converges to 1600-1720", r.rating > 1600 && r.rating < 1720, fmt(r));
  check("RD becomes non-provisional", !isProvisional(r.rd), r.rd.toFixed(1));
  check("volatility stays sane", r.vol > 0.04 && r.vol < 0.09, r.vol.toFixed(5));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
