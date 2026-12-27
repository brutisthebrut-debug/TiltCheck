/**
 * Benchmarking explicit opt-in tests. Runs in CI against a dedicated
 * Postgres (see .github/workflows/ci.yml) — the cohort boundary assertions
 * assume no other consented contributors exist in the database.
 *
 * Covers: default off, legacy flip-all reset, fail-closed boolean/timestamp
 * disagreement, server-set consent timestamp/version, client timestamp
 * ignored, non-owner toggle rejected, demo/founder/TEST exclusion, the
 * 24 vs 25 distinct-contributor boundary, per-metric suppression, bands-only
 * payload (no percentile/breakpoints/exact sampleSize), and opt-out cache
 * invalidation.
 */
import { describe, it, expect, afterAll, beforeAll, vi } from "vitest";
import request from "supertest";
import { eq, inArray } from "drizzle-orm";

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

const generateMock = vi.fn();
vi.mock("@workspace/integrations-openai-ai-server", () => ({
  openai: { chat: { completions: { create: (...args: unknown[]) => generateMock(...args) } } },
}));

import app from "../app";
import {
  db,
  pool,
  usersTable,
  betsTable,
  platformStatsTable,
  recapNarrativesTable,
} from "@workspace/db";
import {
  BENCHMARK_CONSENT_VERSION,
  ensureBenchmarkingConsentReset,
  hasBenchmarkConsent,
} from "../lib/peerBenchmarks";

const createdUserIds: number[] = [];
let counter = 0;

async function createUser(opts: Partial<typeof usersTable.$inferInsert> = {}) {
  const username = `bench_${Date.now()}_${counter++}`;
  const clerkUserId = `clerk_${username}`;
  const [row] = await db
    .insert(usersTable)
    .values({
      username,
      displayName: "Benchmark Test Bettor",
      avatarColor: "#6366f1",
      startingBankroll: "1000",
      clerkUserId,
      proUntil: new Date(Date.now() + 24 * 60 * 60 * 1000),
      ...opts,
    })
    .returning();
  createdUserIds.push(row.id);
  return { ...row, clerkUserId };
}

function consented() {
  return {
    includedInBenchmarks: true,
    benchmarkingConsentAt: new Date(),
    benchmarkingConsentVersion: BENCHMARK_CONSENT_VERSION,
  };
}

/** Ten settled straight bets: enough for ROI/win-rate, never calibration. */
async function seedSettledBets(userId: number, wins: number) {
  const rows = Array.from({ length: 10 }, (_, i) => ({
    userId,
    sport: "NBA",
    event: `Benchmark Game ${counter++}`,
    betType: "moneyline",
    pick: "Home",
    odds: -110,
    stake: "100",
    potentialPayout: "190.91",
    actualPayout: i < wins ? "190.91" : "0.00",
    status: i < wins ? "won" : "lost",
    gameDate: "2026-12-01",
    confidenceScore: 5,
    settledAt: new Date(),
  }));
  await db.insert(betsTable).values(rows);
}

async function fetchBenchmarks(clerkUserId: string) {
  currentClerkUserId = clerkUserId;
  const res = await request(app).get("/api/stats/peer-benchmarks");
  expect(res.status).toBe(200);
  return res.body;
}

beforeAll(async () => {
  await db.delete(platformStatsTable);
});

afterAll(async () => {
  if (createdUserIds.length > 0) {
    await db.delete(recapNarrativesTable).where(inArray(recapNarrativesTable.userId, createdUserIds));
    await db.delete(betsTable).where(inArray(betsTable.userId, createdUserIds));
    await db.delete(usersTable).where(inArray(usersTable.id, createdUserIds));
  }
  await db.delete(platformStatsTable);
  await pool.end();
});

describe("benchmarking consent", () => {
  it("defaults new users off with no consent timestamp", async () => {
    const user = await createUser();
    expect(user.includedInBenchmarks).toBe(false);
    expect(user.benchmarkingConsentAt).toBeNull();
    expect(user.benchmarkingConsentVersion).toBeNull();
    expect(hasBenchmarkConsent(user)).toBe(false);

    const body = await fetchBenchmarks(user.clerkUserId);
    expect(body.optedOut).toBe(true);
    expect(body.sampleSize).toBeNull();
    expect(body.benchmarks).toEqual([]);
  });

  it("flips legacy default-on rows off and clears stale aggregates", async () => {
    const legacy = await createUser({ includedInBenchmarks: true });
    await db.insert(platformStatsTable).values({
      metric: "roi",
      p10: -50,
      p25: -10,
      p50: 0,
      p75: 10,
      p90: 50,
      sampleSize: 99,
      computedAt: new Date(),
    });
    await db.insert(recapNarrativesTable).values({
      userId: legacy.id,
      weekStart: "2026-12-21",
      narrative: "You ranked top_10 against the field.",
      model: "test",
    });
    const bystander = await createUser(consented());
    await db.insert(recapNarrativesTable).values({
      userId: bystander.id,
      weekStart: "2026-12-21",
      narrative: "Your band came from the legacy pool.",
      model: "test",
    });

    const flipped = await ensureBenchmarkingConsentReset();
    expect(flipped).toBeGreaterThanOrEqual(1);

    const [row] = await db.select().from(usersTable).where(eq(usersTable.id, legacy.id));
    expect(row.includedInBenchmarks).toBe(false);
    expect(row.benchmarkingConsentAt).toBeNull();
    expect(await db.select().from(platformStatsTable)).toEqual([]);
    const narratives = await db
      .select()
      .from(recapNarrativesTable)
      .where(eq(recapNarrativesTable.userId, legacy.id));
    expect(narratives).toEqual([]);
    // Bystander narratives mentioning legacy-pool bands are cleared too.
    expect(
      await db
        .select()
        .from(recapNarrativesTable)
        .where(eq(recapNarrativesTable.userId, bystander.id)),
    ).toEqual([]);

    // Idempotent: a second boot flips nothing new for this row.
    await ensureBenchmarkingConsentReset();
    const [again] = await db.select().from(usersTable).where(eq(usersTable.id, legacy.id));
    expect(again.includedInBenchmarks).toBe(false);
  });

  it("opt-in sets server timestamp and version, ignores client fields, rejects non-owners", async () => {
    const user = await createUser();
    const other = await createUser();

    currentClerkUserId = other.clerkUserId;
    const forbidden = await request(app)
      .patch(`/api/users/${user.id}`)
      .send({ includedInBenchmarks: true });
    expect(forbidden.status).toBe(403);

    currentClerkUserId = user.clerkUserId;
    const before = Date.now();
    const res = await request(app)
      .patch(`/api/users/${user.id}`)
      .send({
        includedInBenchmarks: true,
        benchmarkingConsentAt: "2000-01-01T00:00:00.000Z",
        benchmarkingConsentVersion: "client-forged",
      });
    expect(res.status).toBe(200);
    expect(res.body.includedInBenchmarks).toBe(true);

    const [row] = await db.select().from(usersTable).where(eq(usersTable.id, user.id));
    expect(row.benchmarkingConsentAt).not.toBeNull();
    expect(row.benchmarkingConsentAt!.getTime()).toBeGreaterThanOrEqual(before - 1000);
    expect(row.benchmarkingConsentVersion).toBe(BENCHMARK_CONSENT_VERSION);
    expect(hasBenchmarkConsent(row)).toBe(true);
  });

  it("suppresses bands at 24 contributors, shows bands only at 25, excludes demo/founder/TEST", async () => {
    await db.delete(platformStatsTable);
    const viewer = await createUser(consented());
    await seedSettledBets(viewer.id, 6);

    // 23 more consented contributors: viewer + 23 = 24 distinct people.
    for (let i = 0; i < 23; i++) {
      const contributor = await createUser(consented());
      await seedSettledBets(contributor.id, i % 11);
    }
    // Excluded by class even with toggle, timestamp, version, and plays.
    const demo = await createUser({ ...consented(), isDemo: true });
    await seedSettledBets(demo.id, 10);
    const founder = await createUser({ ...consented(), isFounder: true });
    await seedSettledBets(founder.id, 10);
    const testAccount = await createUser({
      ...consented(),
      displayName: "TEST ONLY Finch Simulator",
    });
    await seedSettledBets(testAccount.id, 10);
    // Boolean true without consent timestamp never counts.
    const legacyTrue = await createUser({ includedInBenchmarks: true });
    await seedSettledBets(legacyTrue.id, 10);

    const below = await fetchBenchmarks(viewer.clerkUserId);
    expect(below.optedOut).toBe(false);
    expect(below.sampleSize).toBeNull();
    for (const b of below.benchmarks) {
      expect(b.band).toBeNull();
      expect(b).not.toHaveProperty("percentile");
      expect(b).not.toHaveProperty("breakpoints");
    }

    // The 25th distinct consented contributor clears the floor.
    const twentyFifth = await createUser(consented());
    await seedSettledBets(twentyFifth.id, 5);
    await db.delete(platformStatsTable);

    const above = await fetchBenchmarks(viewer.clerkUserId);
    expect(above.optedOut).toBe(false);
    expect(above.sampleSize).toBe("25+");
    const roi = above.benchmarks.find((b: { metric: string }) => b.metric === "roi");
    expect(roi.band).not.toBeNull();
    expect(roi).not.toHaveProperty("percentile");
    expect(roi).not.toHaveProperty("breakpoints");
    // Per-metric cell: nobody has calibration data, so that band stays null
    // even though ROI cleared the floor.
    const calibration = above.benchmarks.find(
      (b: { metric: string }) => b.metric === "calibration",
    );
    expect(calibration.band).toBeNull();

    // Excluded classes cannot view bands even with consent fields set.
    for (const excluded of [demo, founder, testAccount]) {
      const body = await fetchBenchmarks(excluded.clerkUserId);
      expect(body.optedOut).toBe(true);
      expect(body.sampleSize).toBeNull();
      expect(body.benchmarks).toEqual([]);
    }
    // And the toggle itself rejects founder opt-in.
    currentClerkUserId = founder.clerkUserId;
    const toggle = await request(app)
      .patch(`/api/users/${founder.id}`)
      .send({ includedInBenchmarks: true });
    expect(toggle.status).toBe(403);
  });

  it("opt-out clears consent and invalidates cached aggregates and narratives", async () => {
    const user = await createUser(consented());
    await seedSettledBets(user.id, 5);
    await db.insert(recapNarrativesTable).values({
      userId: user.id,
      weekStart: "2026-12-21",
      narrative: "Your ROI band was median.",
      model: "test",
    });
    const bystander = await createUser(consented());
    await db.insert(recapNarrativesTable).values({
      userId: bystander.id,
      weekStart: "2026-12-21",
      narrative: "Your band included a bettor who just opted out.",
      model: "test",
    });

    currentClerkUserId = user.clerkUserId;
    const res = await request(app)
      .patch(`/api/users/${user.id}`)
      .send({ includedInBenchmarks: false });
    expect(res.status).toBe(200);
    expect(res.body.includedInBenchmarks).toBe(false);

    const [row] = await db.select().from(usersTable).where(eq(usersTable.id, user.id));
    expect(row.includedInBenchmarks).toBe(false);
    expect(row.benchmarkingConsentAt).toBeNull();
    expect(row.benchmarkingConsentVersion).toBeNull();
    expect(await db.select().from(platformStatsTable)).toEqual([]);
    const narratives = await db
      .select()
      .from(recapNarrativesTable)
      .where(eq(recapNarrativesTable.userId, user.id));
    expect(narratives).toEqual([]);
    expect(
      await db
        .select()
        .from(recapNarrativesTable)
        .where(eq(recapNarrativesTable.userId, bystander.id)),
    ).toEqual([]);

    const body = await fetchBenchmarks(user.clerkUserId);
    expect(body.optedOut).toBe(true);
    expect(body.sampleSize).toBeNull();
  });
});
