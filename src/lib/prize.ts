// The leaderboard cash prize: $10 to whoever is #1 when the round closes, 10 December 2026 at 12:00 AM
// Bangladesh time (UTC+6), i.e. 9 December 18:00 UTC. Used by the countdown (home, leaderboard) and the
// announcement modal (src/components/Prize.tsx).
import { useEffect, useState } from "react";

export const PRIZE = {
  amount: "$10",
  /** 2026-12-10 00:00 in Asia/Dhaka (UTC+6) */
  endsAt: Date.UTC(2026, 11, 9, 18, 0, 0),
  /** how the deadline is written everywhere */
  endsText: "10 December, 12:00 AM Bangladesh time",
};

export type Countdown = { ended: boolean; days: number; hours: number; minutes: number; seconds: number };

export function countdownAt(now: number): Countdown {
  const left = Math.max(0, PRIZE.endsAt - now);
  const s = Math.floor(left / 1000);
  return { ended: left <= 0, days: Math.floor(s / 86400), hours: Math.floor((s % 86400) / 3600), minutes: Math.floor((s % 3600) / 60), seconds: s % 60 };
}

/** Time left to the deadline, ticking every second (stops once it has ended). */
export function useCountdown(): Countdown {
  const [now, setNow] = useState(() => Date.now());
  const ended = now >= PRIZE.endsAt;
  useEffect(() => {
    if (ended) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [ended]);
  return countdownAt(now);
}

/* ---------------------------------------------------------------- the modal: once per 6 hours */

const SEEN_COOKIE = "chessmove_prize_seen";
const SEEN_FOR_S = 6 * 60 * 60;

/** True if the announcement was shown on this browser in the last 6 hours. */
export function prizeSeenRecently(): boolean {
  try {
    return document.cookie.split(";").some((c) => c.trim().startsWith(`${SEEN_COOKIE}=`));
  } catch {
    return true; // cookies blocked: never nag
  }
}

/** Remember for 6 hours that the announcement was shown (a cookie that expires on its own). */
export function markPrizeSeen() {
  try {
    const secure = location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `${SEEN_COOKIE}=1; Max-Age=${SEEN_FOR_S}; Path=/; SameSite=Lax${secure}`;
  } catch {
    /* cookies blocked */
  }
}
