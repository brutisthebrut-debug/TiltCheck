/**
 * /workspace/compare must use the SAME math rules as the leaderboard so the
 * head-to-head panel can never disagree with the rankings:
 *  - settled parlays count in process math; money fields are null
 *  - dead-zone-odds rows are excluded
 *  - the period window (week/month/all) filters on settledAt
 */
import { describe, it, expect, afterAll, vi } from "vitest";
import request from "supertest";
import { inArray } from "drizzle-orm";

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
import { db, pool, usersTable, betsTable, parlaysTable, parlayLegsTable, crewsTable, crewMembersTable } from "@workspace/db";

const createdUserIds: number[] = [];
let counter = 0;

async function createUser(displayName: string) {
  const username = `test_cmp_${Date.now()}_${counter++}`;
  const clerkUserId = `clerk_${username}`;
  const [row] = await db
    .insert(usersTable)
    .values({
      username,
      displayName,
      avatarColor: "#6366f1",
      startingBankroll: "1000",
      clerkUserId,
    })
    .returning();
  createdUserIds.push(row.id);
  currentClerkUserId = clerkUserId;
  return row;
}

afterAll(async () => {
  if (createdUserIds.length > 0) {
    const parlayIds = (
      await db.select({ id: parlaysTable.id }).from(parlaysTable).where(inArray(parlaysTable.userId, createdUserIds))
    ).map((p) => p.id);
    if (parlayIds.length > 0) {
      await db.delete(parlayLegsTable).where(inArray(parlayLegsTable.parlayId, parlayIds));
    }
    await db.delete(betsTable).where(inArray(betsTable.userId, createdUserIds));
    await db.delete(parlaysTable).where(inArray(parlaysTable.userId, createdUserIds));
    await db.delete(usersTable).where(inArray(usersTable.id, createdUserIds));
  }
  await pool.end();
});

function betRow(userId: number, odds: number, status: string, overrides: Record<string, unknown> = {}) {
  return {
    userId,
    sport: "NBA",
    event: `Event ${counter++}`,
    betType: "moneyline",
    pick: "Home",
    odds,
    stake: "100",
    potentialPayout: "200.00",
    gameDate: "2026-07-01",
    confidenceScore: 5,
    status,
    actualPayout: status === "won" ? "200.00" : status === "lost" ? "0.00" : null,
    settledAt: status === "pending" ? null : new Date(),
    ...overrides,
  };
}

type CompareRow = {
  userId: number;
  wins: number;
  losses: number;
  roi: number | null;
  totalProfit: number | null;
  currentBankroll: number | null;
  totalBets: number;
  calibrationScore: number | null;
  postmortemRate: number | null;
  soundRate: number | null;
};

async function fetchMine(ids: number[], period?: string): Promise<CompareRow[]> {
  const res = await request(app).get(`/api/workspace/compare${period ? `?period=${period}` : ""}`);
  expect(res.status).toBe(200);
  return (res.body as CompareRow[]).filter((r) => ids.includes(r.userId));
}

describe("GET /workspace/compare", () => {
  it("includes settled parlays in process math and hides money for free users", async () => {
    const user = await createUser("ParlayPlayer");

    // One lost straight bet (-100) and one won parlay (+150 profit).
    await db.insert(betsTable).values([betRow(user.id, -110, "lost")]);
    const [parlay] = await db
      .insert(parlaysTable)
      .values({
        userId: user.id,
        name: "Compare Parlay",
        stake: "50",
        odds: 300,
        potentialPayout: "200.00",
        confidenceScore: 6,
        status: "won",
        actualPayout: "200.00",
        settledAt: new Date(),
      })
      .returning();
    await db.insert(parlayLegsTable).values([
      { parlayId: parlay.id, sport: "NBA", event: "G1", betType: "moneyline", pick: "A", odds: 100, gameDate: "2026-07-14", status: "won" },
      { parlayId: parlay.id, sport: "NFL", event: "G2", betType: "spread", pick: "B", odds: 100, gameDate: "2026-07-14", status: "won" },
    ]);

    const [row] = await fetchMine([user.id]);
    expect(row.totalProfit).toBeNull();
    expect(row.wins).toBe(1);
    expect(row.losses).toBe(1);
    expect(row.roi).toBeNull();
    expect(row.currentBankroll).toBeNull();
  });

  it("excludes dead-zone-odds rows from the math", async () => {
    const user = await createUser("DeadZone");
    await db.insert(betsTable).values([
      betRow(user.id, -110, "won"), // +100
      betRow(user.id, 50, "won"),   // dead zone — must not count
    ]);
    const [row] = await fetchMine([user.id]);
    expect(row.wins).toBe(1);
    expect(row.totalProfit).toBeNull();
  });

  it("returns decision-quality metrics without money math", async () => {
    const user = await createUser("Calibrated");
    await db.insert(betsTable).values([
      // won at confidence 8 -> squared error 0.04; graded sound
      betRow(user.id, 150, "won", { actualPayout: "250.00", confidenceScore: 8, reasoningQuality: "sound" }),
      // lost at confidence 6 -> squared error 0.36; unreviewed
      betRow(user.id, -110, "lost", { confidenceScore: 6 }),
    ]);

    const [row] = await fetchMine([user.id]);
    // brier = (0.04 + 0.36) / 2 = 0.2 -> score 80
    expect(row.calibrationScore).toBe(80);
    expect(row.postmortemRate).toBe(50);
    expect(row.soundRate).toBe(100);
  });

  it("decision-quality metrics are null for a bettor with nothing settled", async () => {
    const user = await createUser("NothingSettled");
    await db.insert(betsTable).values([betRow(user.id, 120, "pending")]);

    const [row] = await fetchMine([user.id]);
    expect(row.calibrationScore).toBeNull();
    expect(row.postmortemRate).toBeNull();
    expect(row.soundRate).toBeNull();
  });

  it("honors the period window on settledAt", async () => {
    const user = await createUser("Windowed");
    const old = new Date(Date.now() - 40 * 24 * 60 * 60 * 1000);
    await db.insert(betsTable).values([
      betRow(user.id, -110, "won"), // settled now: +100
      betRow(user.id, -110, "lost", { settledAt: old }), // settled 40 days ago: -100
    ]);

    const [week] = await fetchMine([user.id], "week");
    expect(week.wins).toBe(1);
    expect(week.losses).toBe(0);
    expect(week.totalProfit).toBeNull();

    const [all] = await fetchMine([user.id], "all");
    expect(all.wins).toBe(1);
    expect(all.losses).toBe(1);
    expect(all.totalProfit).toBeNull();
  });
  it("free basic compare is crew-scoped and excludes outsiders", async () => {
    const me = await createUser("CrewMe");
    const mate = await createUser("CrewMate");
    const outsider = await createUser("Outsider");
    const [crew] = await db.insert(crewsTable).values({
      name: `Compare Crew ${Date.now()}_${counter++}`,
      ownerId: me.id,
      inviteCode: `CMP${Date.now().toString(36).toUpperCase()}${counter}`.slice(0, 16),
    }).returning();
    await db.insert(crewMembersTable).values([
      { crewId: crew.id, userId: me.id, role: "owner" },
      { crewId: crew.id, userId: mate.id, role: "member" },
    ]);
    await db.insert(betsTable).values([
      betRow(me.id, -110, "won", { reasoningQuality: "sound", confidenceScore: 8 }),
      betRow(mate.id, -110, "lost", { reasoningQuality: "sound", confidenceScore: 2 }),
      betRow(outsider.id, -110, "won", { reasoningQuality: "sound", confidenceScore: 8 }),
    ]);
    currentClerkUserId = me.clerkUserId;
    const rows = await fetchMine([me.id, mate.id, outsider.id]);
    expect(rows.map((r) => r.userId).sort()).toEqual([me.id, mate.id].sort());
    expect(rows.every((r) => r.totalProfit === null && r.roi === null && r.currentBankroll === null)).toBe(true);
  });
});
