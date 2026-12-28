/**
 * Badge engine + streaks. Proves:
 *  - pure engine: each badge triggers on its rule and not before
 *  - streak math: logging streak (with yesterday grace), settle streak stops
 *    at the day an overdue play existed
 *  - GET /users/:id/badges awards on read, persists, never revokes, and is
 *    idempotent; unknown user is 404
 *  - GET /stats/streaks returns the signed-in crew member's numbers
 *  - retired outcome and volume badges never qualify
 */
import { describe, it, expect, afterAll, vi } from "vitest";
import request from "supertest";
import { inArray, eq } from "drizzle-orm";

let currentClerkUserId: string | null = null;

vi.mock("@clerk/express", () => ({
  getAuth: () => ({ userId: currentClerkUserId }),
  clerkMiddleware: () => (_req: unknown, _res: unknown, next: () => void) => next(),
  clerkClient: {
    users: {
      getUser: async () => ({
        primaryEmailAddress: null,
        emailAddresses: [],
        firstName: null,
        lastName: null,
      }),
    },
  },
}));

import app from "../app";
import { db, pool, usersTable, betsTable, userBadgesTable } from "@workspace/db";
import { computeQualifiedBadges, computeStreaks, type BadgeInput } from "../lib/badges";

const createdUserIds: number[] = [];
let counter = 0;

async function createUser(displayName = "Badge Tester") {
  const username = `test_badge_${Date.now()}_${counter++}`;
  const clerkUserId = `clerk_${username}`;
  const [row] = await db
    .insert(usersTable)
    .values({ username, displayName, avatarColor: "#6366f1", startingBankroll: "1000", clerkUserId })
    .returning();
  createdUserIds.push(row.id);
  currentClerkUserId = clerkUserId;
  return row;
}

afterAll(async () => {
  if (createdUserIds.length > 0) {
    await db.delete(userBadgesTable).where(inArray(userBadgesTable.userId, createdUserIds));
    await db.delete(betsTable).where(inArray(betsTable.userId, createdUserIds));
    await db.delete(usersTable).where(inArray(usersTable.id, createdUserIds));
  }
  await pool.end();
});

// ── Pure engine ──────────────────────────────────────────────────────────────

const TODAY = "2026-07-14";

function play(over: Partial<BadgeInput["bets"][0]> = {}): BadgeInput["bets"][0] {
  return {
    odds: -110,
    stake: "50",
    status: "won",
    createdAt: new Date(`${TODAY}T12:00:00Z`),
    settledAt: new Date(`${TODAY}T18:00:00Z`),
    reasoningQuality: null,
    whatHappened: null,
    missReason: null,
    confidenceScore: 5,
    correctionNotes: [],
    gameDate: TODAY,
    ...over,
  };
}

function input(bets: BadgeInput["bets"], parlays: BadgeInput["parlays"] = []): BadgeInput {
  return { bets, parlays, startingBankroll: 1000, today: TODAY };
}

describe("computeQualifiedBadges", () => {
  it("awards process badges and retires outcome and volume badges", () => {
    const plays = [
      play({ status: "won", reasoningQuality: "flawed" }),
      play({ status: "lost", reasoningQuality: "sound", missReason: "emotional" }),
      play({ status: "won", reasoningQuality: "sound" }),
      play({ status: "lost", reasoningQuality: "flawed" }),
      play({ status: "push", reasoningQuality: "sound", correctionNotes: [{ note: "changed mind" }] }),
    ];
    const earned = computeQualifiedBadges(input(plays));
    expect(earned).toContain("first_lock");
    expect(earned).toContain("receipt_reader");
    expect(earned).toContain("sound_loss");
    expect(earned).toContain("honest_flawed");
    expect(earned).toContain("changed_mind");
    expect(earned).toContain("tilt_spotter");
    for (const retired of ["first_blood", "hot_hand", "dog_whisperer", "chalk_eater", "degen_night", "parlay_prophet", "comeback_kid", "sharp", "week_warrior"]) {
      expect(earned).not.toContain(retired);
    }
  });

  it("iron_bankroll: 20 plays all staking at most 10% of starting bankroll", () => {
    const disciplined = Array.from({ length: 20 }, () => play({ stake: "100" }));
    expect(computeQualifiedBadges(input(disciplined))).toContain("iron_bankroll");
    const oneGreedy = [...disciplined.slice(1), play({ stake: "101" })];
    expect(computeQualifiedBadges(input(oneGreedy))).not.toContain("iron_bankroll");
  });

  it("parlay_reviewed and film_junkie reward review, not parlay outcome", () => {
    const parlay = { ...play({ status: "lost", reasoningQuality: "sound" }), legCount: 3, lastLegGameDate: TODAY };
    delete (parlay as Record<string, unknown>).gameDate;
    expect(computeQualifiedBadges(input([], [parlay]))).toContain("parlay_reviewed");
    const reviewed = Array.from({ length: 10 }, () => play({ reasoningQuality: "sound" }));
    expect(computeQualifiedBadges(input(reviewed))).toContain("film_junkie");
    const naOnly = Array.from({ length: 10 }, () => play({ missReason: "na" }));
    expect(computeQualifiedBadges(input(naOnly))).not.toContain("film_junkie");
  });

  it("calibration_club needs calibration, not win rate", () => {
    const calibrated = [
      ...Array.from({ length: 10 }, () => play({ status: "won", confidenceScore: 9 })),
      ...Array.from({ length: 10 }, () => play({ status: "lost", confidenceScore: 1 })),
    ];
    expect(computeQualifiedBadges(input(calibrated))).toContain("calibration_club");
    const lucky = Array.from({ length: 20 }, () => play({ status: "won", confidenceScore: 1 }));
    expect(computeQualifiedBadges(input(lucky))).not.toContain("calibration_club");
    const allFives = [
      ...Array.from({ length: 10 }, () => play({ status: "won", confidenceScore: 5 })),
      ...Array.from({ length: 10 }, () => play({ status: "lost", confidenceScore: 5 })),
    ];
    expect(computeQualifiedBadges(input(allFives))).not.toContain("calibration_club");
  });

  it("crew_regular rewards reviewed decisions in two weeks, no consecutive-day streak", () => {
    const plays = [
      play({ createdAt: new Date("2026-07-01T12:00:00Z"), settledAt: new Date("2026-07-01T18:00:00Z"), reasoningQuality: "sound", gameDate: "2026-07-01" }),
      play({ createdAt: new Date("2026-07-10T12:00:00Z"), settledAt: new Date("2026-07-10T18:00:00Z"), reasoningQuality: "flawed", gameDate: "2026-07-10" }),
    ];
    expect(computeQualifiedBadges(input(plays))).toContain("crew_regular");
    expect(computeQualifiedBadges(input(plays.slice(0, 1)))).not.toContain("crew_regular");
  });
});

describe("computeStreaks", () => {
  it("logging streak counts back from today, allows a yesterday anchor, and breaks on gaps", () => {
    const mk = (d: string) => play({ createdAt: new Date(`${d}T12:00:00Z`), status: "pending", settledAt: null, gameDate: d });
    const s = computeStreaks(input([mk("2026-07-14"), mk("2026-07-13"), mk("2026-07-11")]));
    expect(s.loggingStreakDays).toBe(2); // 14 + 13, gap at 12
    const yesterdayOnly = computeStreaks(input([mk("2026-07-13")]));
    expect(yesterdayOnly.loggingStreakDays).toBe(1); // grace day
    const stale = computeStreaks(input([mk("2026-07-10")]));
    expect(stale.loggingStreakDays).toBe(0);
  });

  it("settle streak stops at the last day an overdue play existed", () => {
    // Game on 7/8, settled on 7/11 → overdue on 7/9 and 7/10, clean from 7/11
    const b = play({ gameDate: "2026-07-08", createdAt: new Date("2026-07-08T12:00:00Z"), settledAt: new Date("2026-07-11T12:00:00Z") });
    const s = computeStreaks(input([b]));
    expect(s.settleStreakDays).toBe(4); // 7/11..7/14
    expect(s.overdueCount).toBe(0);

    const neverSettled = play({ gameDate: "2026-07-12", createdAt: new Date("2026-07-12T12:00:00Z"), status: "pending", settledAt: null });
    const s2 = computeStreaks(input([neverSettled]));
    expect(s2.settleStreakDays).toBe(0); // overdue right now → no streak
    expect(s2.overdueCount).toBe(1);
  });

  it("settle streak is anchored to the bettor's own history — no free 365 days", () => {
    // First-ever play logged and settled today → streak is exactly 1 day
    const s = computeStreaks(input([play()]));
    expect(s.settleStreakDays).toBe(1);
    // No plays at all → no streak
    expect(computeStreaks(input([])).settleStreakDays).toBe(0);
  });
});

describe("bookkeeper gating", () => {
  it("needs real grading history, not just 'nothing was ever overdue'", () => {
    // 8 days of logged-but-future pending plays: settle streak spans 8 clean
    // days but nothing has ever been graded → no bookkeeper
    const days = ["2026-07-07", "2026-07-08", "2026-07-09", "2026-07-10", "2026-07-11", "2026-07-12", "2026-07-13", "2026-07-14"];
    const pendingFuture = days.map((d) =>
      play({ createdAt: new Date(`${d}T12:00:00Z`), status: "pending", settledAt: null, gameDate: "2099-01-01" }),
    );
    expect(computeQualifiedBadges(input(pendingFuture))).not.toContain("bookkeeper");
    // Same history plus one settled play → bookkeeper
    const withSettled = [...pendingFuture, play({ createdAt: new Date("2026-07-07T13:00:00Z"), gameDate: "2026-07-07", settledAt: new Date("2026-07-07T23:00:00Z") })];
    expect(computeQualifiedBadges(input(withSettled))).toContain("bookkeeper");
  });
});

// ── HTTP endpoints ───────────────────────────────────────────────────────────

describe("GET /users/:id/badges", () => {
  it("awards on read, persists, and stays idempotent", async () => {
    const user = await createUser();
    await db.insert(betsTable).values({
      userId: user.id,
      sport: "NBA",
      event: "A @ B",
      betType: "moneyline",
      pick: "A ML",
      odds: 210,
      stake: "50",
      potentialPayout: "155",
      actualPayout: "155",
      status: "won",
      gameDate: "2026-07-10",
      confidenceScore: 7,
      settledAt: new Date("2026-07-10T22:00:00Z"),
    });

    const res = await request(app).get(`/api/users/${user.id}/badges`);
    expect(res.status).toBe(200);
    const byId = Object.fromEntries(res.body.map((b: { id: string; earnedAt: string | null }) => [b.id, b.earnedAt]));
    expect(byId.first_lock).toBeTruthy();
    expect(byId.dog_whisperer).toBeUndefined();
    expect(byId.receipt_reader).toBeNull();

    // Idempotent: second read returns the same earnedAt, no duplicate rows
    const res2 = await request(app).get(`/api/users/${user.id}/badges`);
    const byId2 = Object.fromEntries(res2.body.map((b: { id: string; earnedAt: string | null }) => [b.id, b.earnedAt]));
    expect(byId2.first_lock).toBe(byId.first_lock);
    const rows = await db.select().from(userBadgesTable).where(eq(userBadgesTable.userId, user.id));
    expect(rows.filter((r) => r.badgeId === "first_lock")).toHaveLength(1);
  });

  it("404s for a user that doesn't exist", async () => {
    await createUser(); // just to be signed in
    const res = await request(app).get("/api/users/999999/badges");
    expect(res.status).toBe(404);
  });
});

describe("GET /stats/streaks", () => {
  it("returns streaks for the requested user", async () => {
    const user = await createUser();
    await db.insert(betsTable).values({
      userId: user.id,
      sport: "NBA",
      event: "A @ B",
      betType: "moneyline",
      pick: "A ML",
      odds: -110,
      stake: "20",
      potentialPayout: "38.18",
      status: "pending",
      gameDate: "2099-01-01", // future game — never overdue
      confidenceScore: 5,
    });
    const res = await request(app).get(`/api/stats/streaks?userId=${user.id}`);
    expect(res.status).toBe(200);
    expect(res.body.userId).toBe(user.id);
    expect(res.body.loggingStreakDays).toBeGreaterThanOrEqual(1); // logged today
    expect(res.body.overdueCount).toBe(0);
  });

  it("defaults to the signed-in bettor when userId is omitted", async () => {
    const user = await createUser();
    const res = await request(app).get("/api/stats/streaks");
    expect(res.status).toBe(200);
    expect(res.body.userId).toBe(user.id);
  });
});
