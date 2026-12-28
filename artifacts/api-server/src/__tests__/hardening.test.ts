/**
 * Dec 27, 2026 hardening policy units: crew sort allowlist, crown floor
 * and rolling window, rematch cooldown. Pure functions, no DB.
 */
import { describe, it, expect } from "vitest";
import {
  crewSortError,
  crownEligible,
  rematchCooldownActive,
  rematchEarliestStart,
  CROWN_MIN_SETTLED,
} from "../lib/crewOrdering";
import { computeWeeklyRecap } from "../lib/recap";

describe("crew sort allowlist", () => {
  it("allows process and time keys, absent sort", () => {
    expect(crewSortError({})).toBeNull();
    expect(crewSortError({ sort: "calibration" })).toBeNull();
    expect(crewSortError({ sort: "-settledAt" })).toBeNull();
    expect(crewSortError({ orderBy: "postmortemRate" })).toBeNull();
  });

  it("rejects amount-derived keys in every spelling", () => {
    for (const key of ["profit", "stake", "roi", "bankroll", "totalWagered", "richest", "biggest_win", "sportsbook"]) {
      expect(crewSortError({ sort: key })).toMatch(/process and time only/);
    }
    expect(crewSortError({ order_by: "-profit" })).toMatch(/process and time only/);
  });

  it("rejects unknown keys instead of guessing", () => {
    expect(crewSortError({ sort: "vibes" })).toMatch(/Unsupported crew sort key/);
  });
});

describe("crown floor", () => {
  it("needs the minimum settled sample", () => {
    expect(crownEligible(CROWN_MIN_SETTLED - 1)).toBe(false);
    expect(crownEligible(CROWN_MIN_SETTLED)).toBe(true);
  });
});

describe("rematch cooldown", () => {
  it("blocks the two full days after the end date, allows the third", () => {
    expect(rematchEarliestStart("2026-12-27")).toBe("2026-12-30");
    expect(rematchCooldownActive("2026-12-28", "2026-12-27")).toBe(true);
    expect(rematchCooldownActive("2026-12-29", "2026-12-27")).toBe(true);
    expect(rematchCooldownActive("2026-12-30", "2026-12-27")).toBe(false);
    expect(rematchCooldownActive("2026-12-30", null)).toBe(false);
  });
});

// ── Rolling crown window in the recap engine ────────────────────────────────

const USERS = [
  { id: 1, displayName: "Ari" },
  { id: 2, displayName: "Bo" },
];
let seq = 1;
function bet(over: Record<string, unknown> = {}) {
  return {
    id: seq++,
    userId: 1,
    status: "won",
    odds: -110,
    stake: "100",
    actualPayout: "190.91",
    missReason: null,
    reasoningQuality: "sound",
    confidenceScore: 6,
    createdAt: new Date("2026-07-07T12:00:00Z"),
    settledAt: new Date("2026-07-08T02:00:00Z"),
    pick: "Celtics -3",
    event: "Celtics @ Knicks",
    sport: "NBA",
    ...over,
  } as Parameters<typeof computeWeeklyRecap>[0]["bets"][0];
}
const recap = (bets: ReturnType<typeof bet>[]) =>
  computeWeeklyRecap({ users: USERS, bets, parlays: [], userId: 1, weekStart: "2026-07-06" });

describe("recap crown window", () => {
  it("one perfect play crowns nobody", () => {
    seq = 1;
    expect(recap([bet()]).crew.winner).toBeNull();
  });

  it("three settled inside rolling 28 days crowns, even across weeks", () => {
    seq = 1;
    const r = recap([
      bet({ settledAt: new Date("2026-06-20T02:00:00Z") }),
      bet({ settledAt: new Date("2026-06-27T02:00:00Z") }),
      bet({ settledAt: new Date("2026-07-08T02:00:00Z") }),
    ]);
    expect(r.crew.winner?.userId).toBe(1);
    expect(r.crew.winner?.wins).toBe(3);
  });

  it("plays older than 28 days do not count toward the floor", () => {
    seq = 1;
    const r = recap([
      bet({ settledAt: new Date("2026-05-20T02:00:00Z") }),
      bet({ settledAt: new Date("2026-05-27T02:00:00Z") }),
      bet({ settledAt: new Date("2026-07-08T02:00:00Z") }),
    ]);
    expect(r.crew.winner).toBeNull();
  });

  it("a process tie crowns nobody", () => {
    seq = 1;
    const mine = [bet(), bet(), bet()];
    const theirs = [bet({ userId: 2 }), bet({ userId: 2 }), bet({ userId: 2 })];
    expect(recap([...mine, ...theirs]).crew.winner).toBeNull();
  });
});
