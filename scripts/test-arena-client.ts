// Drives the Arena client state machine (src/lib/arenaState.ts) without a browser.
// Run: npx tsx scripts/test-arena-client.ts
import assert from "node:assert/strict";
import {
  arenaReducer as R,
  backoffMs,
  clockMs,
  countdownMs,
  initialArenaState,
  parseServerMsg,
  type ArenaAction,
  type ArenaState,
  type ServerMsg,
} from "../src/lib/arenaState";

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed++;
  console.log("ok  " + name);
}

const me = { uid: "u1", name: "Guest0042", plo: 1500, provisional: true, guest: true };
const T0 = 1_000_000;
const srv = (msg: ServerMsg, now = T0): ArenaAction => ({ type: "server", msg, now });
const run = (s: ArenaState, ...as: ArenaAction[]) => as.reduce(R, s);
const matched = (startsAt: number, extra: Partial<Extract<ServerMsg, { t: "matched" }>> = {}): ServerMsg => ({
  t: "matched",
  matchId: "m1",
  mode: "puzzle",
  startsAt,
  durationMs: 180000,
  me: { name: "Guest0042", plo: 1500, provisional: true },
  opponent: { name: "Guest7781", plo: 1530, provisional: true, guest: true },
  ...extra,
});

test("queue before the socket is ready waits in connecting", () => {
  const s = run(initialArenaState, { type: "queue", mode: "puzzle" });
  assert.equal(s.status, "connecting");
  assert.equal(s.wantQueue, "puzzle");
  const s2 = run(s, { type: "conn", conn: "open" }, srv({ t: "welcome", me }));
  assert.equal(s2.conn, "ready");
  assert.equal(s2.status, "connecting"); // provider sends queue now; server answers "queued"
  const s3 = run(s2, srv({ t: "queued", mode: "puzzle", range: 100, waitedMs: 1000 }));
  assert.equal(s3.status, "queued");
  assert.equal(s3.range, 100);
});

test("queue when ready goes straight to queued; cancel returns to idle and ignores late queued", () => {
  let s = run(initialArenaState, { type: "conn", conn: "open" }, srv({ t: "welcome", me }), { type: "queue", mode: "position" });
  assert.equal(s.status, "queued");
  s = run(s, { type: "cancel" });
  assert.equal(s.status, "idle");
  assert.equal(s.wantQueue, null);
  s = run(s, srv({ t: "queued", mode: "position", range: 125, waitedMs: 2000 }));
  assert.equal(s.status, "idle");
});

test("matched -> countdown -> playing, clock from startsAt with offset", () => {
  // Server clock is 5 s ahead of ours: matched arrives at local T0, server time T0+5000, startsAt = +3 s.
  let s = run(initialArenaState, { type: "conn", conn: "open" }, srv({ t: "welcome", me }), { type: "queue", mode: "puzzle" });
  s = run(s, srv(matched(T0 + 5000 + 3000)));
  assert.equal(s.status, "countdown");
  assert.equal(s.match!.offsetMs, 5000);
  assert.equal(s.wantQueue, null);
  assert.equal(countdownMs(s, T0 + 1000), 2000);
  assert.equal(clockMs(s, T0 + 1000), 180000);
  s = run(s, { type: "tick", now: T0 + 2999 });
  assert.equal(s.status, "countdown");
  s = run(s, { type: "tick", now: T0 + 3000 });
  assert.equal(s.status, "playing");
  assert.equal(clockMs(s, T0 + 3000 + 60000), 120000);
  assert.equal(clockMs(s, T0 + 3000 + 999999), 0);
  assert.deepEqual(s.score, { me: { solved: 0, mistakes: 0 }, opponent: { solved: 0, mistakes: 0 } });
});

test("serverNow in matched sets the offset exactly", () => {
  let s = run(initialArenaState, { type: "queue", mode: "puzzle" });
  s = run(s, srv(matched(T0 + 10000, { serverNow: T0 + 7500 })));
  assert.equal(s.match!.offsetMs, 7500);
});

test("items, verdicts, score and end", () => {
  let s = run(initialArenaState, { type: "conn", conn: "ready" }, { type: "queue", mode: "puzzle" }, srv(matched(T0 + 3000)));
  s = run(s, srv({ t: "item", matchId: "m1", idx: 0, kind: "puzzle", fen: "8/8/8/8/8/8/8/8 w - - 0 1", setup: "e2e4", rating: 1200 }));
  assert.equal(s.status, "playing");
  assert.equal(s.item!.idx, 0);
  assert.equal((s.item as { t?: string }).t, undefined);
  s = run(s, srv({ t: "verdict", matchId: "m1", idx: 0, correct: true, reply: "e7e5", done: false }));
  assert.equal(s.verdict!.reply, "e7e5");
  // messages for another match are ignored
  const same = run(s, srv({ t: "verdict", matchId: "zzz", idx: 0, correct: false, done: true }));
  assert.equal(same, s);
  s = run(s, srv({ t: "score", matchId: "m1", me: { solved: 1, mistakes: 0 }, opponent: { solved: 0, mistakes: 1 } }));
  assert.equal(s.score!.me.solved, 1);
  s = run(s, { type: "conn", conn: "ready" }, srv({ t: "welcome", me }));
  s = run(
    s,
    srv({
      t: "end",
      matchId: "m1",
      result: "win",
      me: { solved: 7, mistakes: 1, plo: 1562, ploDelta: 62 },
      opponent: { name: "Guest7781", solved: 5, mistakes: 2, plo: 1530 },
    }),
  );
  assert.equal(s.status, "ended");
  assert.equal(s.end!.me.ploDelta, 62);
  assert.equal(s.me!.plo, 1562);
  assert.equal(s.score!.opponent.solved, 5);
  assert.equal(clockMs(s, T0), 0);
  // late items after the end are ignored; reset goes back to idle
  assert.equal(run(s, srv({ t: "item", matchId: "m1", idx: 9, kind: "puzzle", fen: "x", setup: "a2a3", rating: 1 })), s);
  const r = run(s, { type: "reset" });
  assert.equal(r.status, "idle");
  assert.equal(r.match, null);
  assert.equal(r.me!.plo, 1562);
});

test("socket loss: queued player re-queues, match player keeps the match and rejoins", () => {
  let q = run(initialArenaState, { type: "conn", conn: "ready" }, { type: "queue", mode: "puzzle" });
  q = run(q, { type: "conn", conn: "closed" });
  assert.equal(q.status, "connecting");
  assert.equal(q.wantQueue, "puzzle");

  let s = run(initialArenaState, { type: "conn", conn: "ready" }, { type: "queue", mode: "puzzle" }, srv(matched(T0 + 3000)));
  s = run(s, { type: "tick", now: T0 + 4000 }, srv({ t: "item", matchId: "m1", idx: 3, kind: "puzzle", fen: "f", setup: "a2a3", rating: 1300 }));
  const offset = s.match!.offsetMs;
  s = run(s, { type: "conn", conn: "closed" });
  assert.equal(s.status, "playing");
  assert.equal(s.rejoining, true);
  // after hello the server re-sends matched for the same match; keep the item, score and offset
  s = run(s, { type: "conn", conn: "open" }, srv({ t: "welcome", me }, T0 + 9000), srv(matched(T0 + 3000), T0 + 9000));
  assert.equal(s.rejoining, false);
  assert.equal(s.status, "playing");
  assert.equal(s.item!.idx, 3);
  assert.equal(s.match!.offsetMs, offset);
});

test("a match that never ends gives up after the grace period", () => {
  let s = run(initialArenaState, { type: "conn", conn: "ready" }, { type: "queue", mode: "position" }, srv(matched(T0 + 3000)));
  s = run(s, { type: "tick", now: T0 + 3000 + 180000 + 1000 });
  assert.equal(s.status, "playing");
  s = run(s, { type: "tick", now: T0 + 3000 + 180000 + 25000 });
  assert.equal(s.status, "ended");
  assert.equal(s.end, null);
  assert.ok(s.error);
});

test("queue is ignored mid-match; rejoin after a reload (not queued) trusts the local clock", () => {
  let s = run(initialArenaState, { type: "conn", conn: "ready" }, srv({ t: "welcome", me }), srv(matched(T0 - 30000)));
  assert.equal(s.status, "playing");
  assert.equal(s.match!.offsetMs, 0);
  assert.equal(clockMs(s, T0), 150000);
  assert.equal(run(s, { type: "queue", mode: "position" }), s);
});

test("helpers", () => {
  assert.equal(parseServerMsg("nope"), null);
  assert.equal(parseServerMsg(42), null);
  assert.deepEqual(parseServerMsg('{"t":"error","message":"x"}'), { t: "error", message: "x" });
  assert.equal(backoffMs(0, 0.5), 500);
  assert.equal(backoffMs(3, 0.5), 4000);
  assert.equal(backoffMs(20, 0.5), 10000);
});

console.log(`\n${passed} tests passed`);
