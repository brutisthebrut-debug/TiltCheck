/**
 * Privacy allowlist wave 2 (Dec 24, 2026). Two crew members plus a stranger:
 *  - stats summary/by-sport: other-member money null, own real, stranger 404
 *  - recent-activity: other-member stake/profit null, own real
 *  - recap: other-member personal and crew amounts null, own real
 *  - narrative: other member gets no cached or generated narrative;
 *    facts assembly nulls money for non-owners
 *  - lessons: other user still 403
 *  - challenges: roi/win_rate creation rejected, calibration/postmortem
 *    accepted; legacy standings/winner values null for other members,
 *    history labels stay
 *  - snapshot allowlist keys for summary, by-sport, activity, recap,
 *    standings, and narrative facts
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
import {
  db,
  pool,
  usersTable,
  betsTable,
  crewsTable,
  crewMembersTable,
  crewChallengesTable,
  recapNarrativesTable,
} from "@workspace/db";
import { computeWeeklyRecap, redactWeeklyRecapForViewer, mondayOf, dayOf, addDays } from "../lib/recap";
import { assembleRecapFacts, scrubEnrichedNarrativeFacts, type RecapFacts } from "../lib/narrative";
import { redactChallengeStandingsForViewer } from "../lib/challengeStandings";

const createdUserIds: number[] = [];
const createdCrewIds: number[] = [];
let counter = 0;

async function createUser(displayName: string) {
  const username = `test_wave2_${Date.now()}_${counter++}`;
  const clerkUserId = `clerk_${username}`;
  const [row] = await db
    .insert(usersTable)
    .values({ username, displayName, avatarColor: "#6366f1", startingBankroll: "1000", clerkUserId })
    .returning();
  createdUserIds.push(row.id);
  return { row, clerkUserId };
}

async function putInOneCrew(userIds: number[]) {
  const [crew] = await db
    .insert(crewsTable)
    .values({
      name: `Wave2 Crew ${Date.now()}_${counter++}`,
      ownerId: userIds[0],
      inviteCode: `W2${Date.now().toString(36).toUpperCase()}${counter}`.slice(0, 16),
    })
    .returning();
  createdCrewIds.push(crew.id);
  await db.insert(crewMembersTable).values(
    userIds.map((userId, i) => ({ crewId: crew.id, userId, role: i === 0 ? "owner" : "member" })),
  );
  await db.update(usersTable).set({ activeCrewId: crew.id }).where(inArray(usersTable.id, userIds));
  return crew;
}

async function seedSettledBet(
  userId: number,
  over: Partial<typeof betsTable.$inferInsert> = {},
) {
  const now = new Date();
  const [bet] = await db
    .insert(betsTable)
    .values({
      userId,
      sport: "NFL",
      event: "Chiefs @ Bills",
      betType: "moneyline",
      pick: "Chiefs ML",
      odds: -110,
      stake: "50",
      potentialPayout: "95.45",
      actualPayout: "95.45",
      gameDate: dayOf(now),
      confidenceScore: 7,
      status: "won",
      reasoningQuality: "sound",
      createdAt: now,
      settledAt: now,
      ...over,
    })
    .returning();
  return bet;
}

afterAll(async () => {
  if (createdCrewIds.length > 0) {
    await db.delete(crewChallengesTable).where(inArray(crewChallengesTable.crewId, createdCrewIds));
  }
  if (createdUserIds.length > 0) {
    await db.delete(recapNarrativesTable).where(inArray(recapNarrativesTable.userId, createdUserIds));
    await db.delete(betsTable).where(inArray(betsTable.userId, createdUserIds));
    await db.delete(usersTable).where(inArray(usersTable.id, createdUserIds));
  }
  await pool.end();
});

const keys = (obj: object) => Object.keys(obj).sort();

describe("wave2 money redaction, two crew members", () => {
  it("summary, by-sport, activity, recap, narrative, lessons", async () => {
    const { row: viewer, clerkUserId } = await createUser("Viewer");
    const { row: mate } = await createUser("Crewmate");
    const { row: stranger } = await createUser("Stranger");
    await putInOneCrew([viewer.id, mate.id]);
    await putInOneCrew([stranger.id]);

    // Mate: big upset win (+320) and a worst beat (-200), net +120.
    await seedSettledBet(mate.id, {
      odds: 320, stake: "100", potentialPayout: "420", actualPayout: "420", pick: "Dog ML",
    });
    await seedSettledBet(mate.id, {
      sport: "NBA", status: "lost", stake: "200", potentialPayout: "381.82",
      actualPayout: "0", pick: "Lock ML", missReason: "emotional",
    });
    // Viewer: one ordinary win (+45.45).
    await seedSettledBet(viewer.id);
    currentClerkUserId = clerkUserId;

    // Summary: mate money null, record stays; own money real; stranger 404.
    const mateSummary = await request(app).get(`/api/stats/summary?userId=${mate.id}`);
    expect(mateSummary.status).toBe(200);
    expect(mateSummary.body.totalWagered).toBeNull();
    expect(mateSummary.body.totalProfit).toBeNull();
    expect(mateSummary.body.roi).toBeNull();
    expect(mateSummary.body.bestBetProfit).toBeNull();
    expect(mateSummary.body.worstBetLoss).toBeNull();
    expect(mateSummary.body.wins).toBe(1);
    expect(mateSummary.body.losses).toBe(1);
    expect(keys(mateSummary.body)).toEqual([
      "avgConfidence", "avgOdds", "bestBetProfit", "currentStreak", "currentStreakType",
      "longestLossStreak", "longestWinStreak", "losses", "parlayRecord", "pending",
      "pushes", "roi", "straightBetRecord", "totalBets", "totalProfit", "totalWagered",
      "userId", "winRate", "wins", "worstBetLoss",
    ]);
    const ownSummary = await request(app).get(`/api/stats/summary?userId=${viewer.id}`);
    expect(ownSummary.body.totalWagered).toBe(50);
    expect(ownSummary.body.totalProfit).toBeCloseTo(45.45, 2);
    expect(ownSummary.body.roi).not.toBeNull();
    expect((await request(app).get(`/api/stats/summary?userId=${stranger.id}`)).status).toBe(404);

    // By-sport: mate rows null money; own row real; stranger 404.
    const mateSports = await request(app).get(`/api/stats/by-sport?userId=${mate.id}`);
    expect(mateSports.status).toBe(200);
    expect(mateSports.body.length).toBeGreaterThan(0);
    for (const row of mateSports.body) {
      expect(row.totalWagered).toBeNull();
      expect(row.profit).toBeNull();
      expect(row.roi).toBeNull();
      expect(keys(row)).toEqual([
        "avgConfidence", "losses", "profit", "pushes", "roi", "sport",
        "totalWagered", "winRate", "wins",
      ]);
    }
    const ownSports = await request(app).get(`/api/stats/by-sport?userId=${viewer.id}`);
    expect(ownSports.body[0].totalWagered).toBe(50);
    expect((await request(app).get(`/api/stats/by-sport?userId=${stranger.id}`)).status).toBe(404);

    // Recent activity: mate stake/profit null, own real, stranger absent.
    const activity = await request(app).get("/api/stats/recent-activity?limit=50");
    expect(activity.status).toBe(200);
    const mateRows = activity.body.filter((a: { userId: number }) => a.userId === mate.id);
    const ownRows = activity.body.filter((a: { userId: number }) => a.userId === viewer.id);
    expect(mateRows.length).toBeGreaterThan(0);
    for (const row of mateRows) {
      expect(row.stake).toBeNull();
      expect(row.profit).toBeNull();
      expect(keys(row)).toEqual([
        "createdAt", "description", "id", "profit", "referenceId", "sport",
        "stake", "status", "type", "userId", "userName",
      ]);
    }
    expect(ownRows[0].stake).toBe(50);
    expect(ownRows[0].profit).toBeCloseTo(45.45, 2);
    expect(activity.body.some((a: { userId: number }) => a.userId === stranger.id)).toBe(false);

    // Recap for mate: personal money and play/leak amounts null.
    const weekStart = mondayOf(dayOf(new Date()));
    const mateRecap = await request(app).get(`/api/stats/recap?userId=${mate.id}&weekStart=${weekStart}`);
    expect(mateRecap.status).toBe(200);
    expect(mateRecap.body.personal.profit).toBeNull();
    expect(mateRecap.body.personal.totalWagered).toBeNull();
    expect(mateRecap.body.personal.roi).toBeNull();
    expect(mateRecap.body.personal.bestWin.amount).toBeNull();
    expect(mateRecap.body.personal.worstBeat.amount).toBeNull();
    if (mateRecap.body.personal.leak) expect(mateRecap.body.personal.leak.amount).toBeNull();
    expect(keys(mateRecap.body)).toEqual(["crew", "personal", "weekEnd", "weekStart"]);
    expect(keys(mateRecap.body.personal)).toEqual([
      "bestWin", "leak", "loggedCount", "losses", "profit", "pushes", "roi",
      "settledCount", "totalWagered", "userId", "wins", "worstBeat",
    ]);
    expect(keys(mateRecap.body.crew)).toEqual(["biggestUpset", "winner", "worstBeat"]);

    // Own recap: personal money real; crew winner/upset/beat are mate's, null.
    const ownRecap = await request(app).get(`/api/stats/recap?userId=${viewer.id}&weekStart=${weekStart}`);
    expect(ownRecap.body.personal.profit).toBeCloseTo(45.45, 2);
    expect(ownRecap.body.crew.winner.userId).toBe(mate.id);
    expect(ownRecap.body.crew.winner.profit).toBeNull();
    expect(keys(ownRecap.body.crew.winner)).toEqual(["losses", "profit", "userId", "userName", "wins"]);
    expect(ownRecap.body.crew.biggestUpset.userId).toBe(mate.id);
    expect(ownRecap.body.crew.biggestUpset.amount).toBeNull();
    expect(ownRecap.body.crew.worstBeat.userId).toBe(mate.id);
    expect(ownRecap.body.crew.worstBeat.amount).toBeNull();
    expect((await request(app).get(`/api/stats/recap?userId=${stranger.id}&weekStart=${weekStart}`)).status).toBe(404);

    // Narrative: mate's cached tape is never served to the viewer.
    const lastWeek = addDays(weekStart, -7);
    await db.insert(recapNarrativesTable).values({
      userId: mate.id,
      weekStart: lastWeek,
      narrative: "Mate made $120 this week. Watch next week: stake sizing.",
      model: "test",
    });
    const mateNarrative = await request(app).get(
      `/api/stats/recap/narrative?userId=${mate.id}&weekStart=${lastWeek}`,
    );
    expect(mateNarrative.status).toBe(200);
    expect(mateNarrative.body.narrative).toBeNull();
    expect(
      (await request(app).get(`/api/stats/recap/narrative?userId=${stranger.id}&weekStart=${lastWeek}`)).status,
    ).toBe(404);

    // Lessons stay owner-only.
    expect((await request(app).get(`/api/stats/lessons?userId=${mate.id}`)).status).toBe(403);
    expect((await request(app).get(`/api/stats/lessons?userId=${viewer.id}`)).status).toBe(200);
  });
});

describe("wave2 challenge creation and legacy standings", () => {
  it("rejects roi/win_rate, accepts calibration and postmortem_rate", async () => {
    const { row: owner, clerkUserId } = await createUser("Owner");
    const { row: mate } = await createUser("Mate");
    const crew = await putInOneCrew([owner.id, mate.id]);
    currentClerkUserId = clerkUserId;

    for (const metric of ["roi", "win_rate"]) {
      const res = await request(app)
        .post(`/api/crews/${crew.id}/challenges`)
        .send({ metric, label: "Nope" });
      expect(res.status, metric).toBe(400);
    }
    const sharp = await request(app)
      .post(`/api/crews/${crew.id}/challenges`)
      .send({ metric: "calibration", label: "Sharpest Read" });
    expect(sharp.status).toBe(201);
    expect(sharp.body.metric).toBe("calibration");

    const cancel = await request(app).delete(`/api/crews/${crew.id}/challenges/${sharp.body.id}`);
    expect(cancel.status).toBe(204);

    const discipline = await request(app)
      .post(`/api/crews/${crew.id}/challenges`)
      .send({ metric: "postmortem_rate", label: "Discipline Run" });
    expect(discipline.status).toBe(201);
    expect(discipline.body.metric).toBe("postmortem_rate");
  });

  it("legacy roi standings and winner value null for other members, labels stay", async () => {
    const { row: viewer, clerkUserId: viewerClerk } = await createUser("Viewer");
    const { row: mate, clerkUserId: mateClerk } = await createUser("Mate");
    const crew = await putInOneCrew([viewer.id, mate.id]);
    await seedSettledBet(mate.id, { odds: 320, stake: "100", potentialPayout: "420", actualPayout: "420" });
    await seedSettledBet(viewer.id);
    const today = dayOf(new Date());
    const [legacy] = await db
      .insert(crewChallengesTable)
      .values({
        crewId: crew.id,
        metric: "roi",
        label: "Best ROI",
        startDate: today,
        endDate: addDays(today, 6),
        createdBy: viewer.id,
      })
      .returning();

    currentClerkUserId = viewerClerk;
    const standings = await request(app).get(`/api/crews/${crew.id}/challenges/active/standings`);
    expect(standings.status).toBe(200);
    expect(standings.body.challenge.label).toBe("Best ROI");
    expect(standings.body.challenge.metric).toBe("roi");
    const mateRow = standings.body.standings.find((s: { userId: number }) => s.userId === mate.id)!;
    const ownRow = standings.body.standings.find((s: { userId: number }) => s.userId === viewer.id)!;
    expect(mateRow.value).toBeNull();
    expect(ownRow.value).not.toBeNull();
    expect(keys(mateRow)).toEqual(["avatarColor", "rank", "settledCount", "userId", "userName", "value"]);

    // Close it as history with mate as winner; viewer sees label, not value.
    await db
      .update(crewChallengesTable)
      .set({ closedAt: new Date(), winnerId: mate.id, winnerValue: 320 })
      .where(eq(crewChallengesTable.id, legacy.id));
    const history = await request(app).get(`/api/crews/${crew.id}/challenges`);
    const row = history.body.find((c: { id: number }) => c.id === legacy.id)!;
    expect(row.label).toBe("Best ROI");
    expect(row.winnerName).toBe("Mate");
    expect(row.winnerValue).toBeNull();

    // The winner themselves still sees their own historical value.
    currentClerkUserId = mateClerk;
    const mateHistory = await request(app).get(`/api/crews/${crew.id}/challenges`);
    const mateRowHistory = mateHistory.body.find((c: { id: number }) => c.id === legacy.id)!;
    expect(mateRowHistory.winnerValue).toBe(320);
  });
});

describe("wave2 pure redaction helpers", () => {
  const users = [
    { id: 1, displayName: "Ari" },
    { id: 2, displayName: "Bo" },
  ];
  const bet = (over: Record<string, unknown> = {}) => ({
    id: 1, userId: 2, status: "won", odds: 320, stake: "100", actualPayout: "420",
    missReason: null, createdAt: new Date("2026-07-07T12:00:00Z"),
    settledAt: new Date("2026-07-08T02:00:00Z"),
    pick: "Dog ML", event: "Dog @ Fav", sport: "NFL", ...over,
  });

  it("redactWeeklyRecapForViewer nulls other-member amounts, keeps keys", () => {
    const full = computeWeeklyRecap({
      users, bets: [bet()] as never, parlays: [], userId: 2, weekStart: "2026-07-06",
    });
    const redacted = redactWeeklyRecapForViewer(full, 1);
    expect(redacted.personal.profit).toBeNull();
    expect(redacted.personal.bestWin?.amount).toBeNull();
    expect(redacted.crew.winner?.profit).toBeNull();
    expect(redacted.crew.biggestUpset?.amount).toBeNull();
    expect(keys(redacted.personal)).toEqual(keys(full.personal));
    expect(keys(redacted.crew)).toEqual(keys(full.crew));
    const own = redactWeeklyRecapForViewer(full, 2);
    expect(own.personal.profit).toBe(320);
    expect(own.crew.winner?.profit).toBe(320);
  });

  it("assembleRecapFacts nulls money facts for a non-owner viewer", () => {
    const recap = computeWeeklyRecap({
      users, bets: [bet()] as never, parlays: [], userId: 2, weekStart: "2026-07-06",
    });
    const result = assembleRecapFacts({
      displayName: "Bo", recap, myBets: [bet()] as never, myParlays: [], viewerIsOwner: false,
    });
    expect(result.hasData).toBe(true);
    if (!result.hasData) return;
    expect(result.facts.profit).toBeNull();
    expect(result.facts.totalWagered).toBeNull();
    expect(result.facts.roiPct).toBeNull();
    expect(result.facts.bestWin?.amount).toBeNull();
    expect(result.facts.stakeSizing).toBeNull();
    expect(result.facts.sportMix[0].profit).toBeNull();
    expect(keys(result.facts)).toEqual([
      "bestWin", "calibrationContext", "closedChallenge", "confidenceCheck",
      "displayName", "edgeFinderSummary", "leak", "leakContext", "parlays",
      "playsLogged", "playsSettled", "profit", "record", "roiPct",
      "roiPercentileBand", "sportMix", "stakeSizing", "totalWagered",
      "weekEnd", "weekStart", "worstBeat",
    ]);
  });

  it("redactChallengeStandingsForViewer only nulls legacy other-member values", () => {
    const rows = [
      { userId: 1, userName: "Ari", avatarColor: "#111", value: 10, rank: 2, settledCount: 3 },
      { userId: 2, userName: "Bo", avatarColor: "#222", value: 99, rank: 1, settledCount: 3 },
    ];
    expect(redactChallengeStandingsForViewer(rows, "roi", 1)[1].value).toBeNull();
    expect(redactChallengeStandingsForViewer(rows, "win_rate", 1)[1].value).toBeNull();
    expect(redactChallengeStandingsForViewer(rows, "calibration", 1)[1].value).toBe(99);
    expect(redactChallengeStandingsForViewer(rows, "roi", 2)[1].value).toBe(99);
  });
});

describe("insights owner-only and narrative scrub hardening", () => {
  it("insights: Pro crew mate and stranger 403, own notes stay", async () => {
    const { row: viewer, clerkUserId } = await createUser("InsightsViewer");
    const { row: mate } = await createUser("InsightsMate");
    const { row: stranger } = await createUser("InsightsStranger");
    await putInOneCrew([viewer.id, mate.id]);
    await putInOneCrew([stranger.id]);
    // Viewer is Pro, so the gate under test is ownership, not billing.
    await db
      .update(usersTable)
      .set({ proUntil: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000) })
      .where(eq(usersTable.id, viewer.id));
    await seedSettledBet(mate.id, {
      status: "lost", actualPayout: "0", missReason: "emotional",
      reasoningQuality: "flawed", whatHappened: "MATE_SECRET_POSTMORTEM chased the loss",
    });
    await seedSettledBet(viewer.id, {
      status: "lost", actualPayout: "0", missReason: "emotional",
      reasoningQuality: "flawed", whatHappened: "OWN_POSTMORTEM sized up after a loss",
    });
    currentClerkUserId = clerkUserId;

    const mateInsights = await request(app).get(`/api/stats/insights?userId=${mate.id}`);
    expect(mateInsights.status).toBe(403);
    expect(JSON.stringify(mateInsights.body)).not.toContain("MATE_SECRET_POSTMORTEM");
    const strangerInsights = await request(app).get(`/api/stats/insights?userId=${stranger.id}`);
    expect(strangerInsights.status).toBe(403);
    expect(JSON.stringify(strangerInsights.body)).not.toContain("MATE_SECRET_POSTMORTEM");

    const ownInsights = await request(app).get(`/api/stats/insights?userId=${viewer.id}`);
    expect(ownInsights.status).toBe(200);
    expect(JSON.stringify(ownInsights.body)).toContain("OWN_POSTMORTEM");
    const noParamInsights = await request(app).get("/api/stats/insights");
    expect(noParamInsights.status).toBe(200);
    expect(JSON.stringify(noParamInsights.body)).toContain("OWN_POSTMORTEM");
    expect(JSON.stringify(noParamInsights.body)).not.toContain("MATE_SECRET_POSTMORTEM");
  });

  it("assembleRecapFacts defaults fail closed when viewerIsOwner omitted", () => {
    const users = [
      { id: 1, displayName: "Ari" },
      { id: 2, displayName: "Bo" },
    ];
    const bet = {
      id: 1, userId: 2, status: "won", odds: 320, stake: "100", actualPayout: "420",
      missReason: null, createdAt: new Date("2026-07-07T12:00:00Z"),
      settledAt: new Date("2026-07-08T02:00:00Z"),
      pick: "Dog ML", event: "Dog @ Fav", sport: "NFL",
    };
    const recap = computeWeeklyRecap({
      users, bets: [bet] as never, parlays: [], userId: 2, weekStart: "2026-07-06",
    });
    const result = assembleRecapFacts({
      displayName: "Bo", recap, myBets: [bet] as never, myParlays: [],
    });
    expect(result.hasData).toBe(true);
    if (!result.hasData) return;
    expect(result.facts.profit).toBeNull();
    expect(result.facts.totalWagered).toBeNull();
    expect(result.facts.roiPct).toBeNull();
    expect(result.facts.stakeSizing).toBeNull();
  });

  it("scrubEnrichedNarrativeFacts nulls enriched fields for non-owner, owner unchanged", () => {
    const enriched = (): RecapFacts =>
      ({
        leakContext: {
          worstSport: { sport: "NBA", netLoss: -321.5, bets: 9 },
          topMissReason: { reason: "emotional", count: 4, recentCount: 2 },
          overconfidence: { winRate: 30, sample: 10 },
        },
        edgeFinderSummary: {
          top: [{ sport: "NFL", roi: 12.5, bets: 20, netProfit: 250 }],
          bottom: [{ sport: "NBA", roi: -40, bets: 15, netProfit: -321.5 }],
        },
        roiPercentileBand: "bottom_10",
        closedChallenge: {
          label: "Sharpest Read", metric: "calibration", winnerName: "Bo",
          formattedValue: "82.4", isNarrator: false,
        },
      }) as RecapFacts;

    const scrubbed = scrubEnrichedNarrativeFacts(enriched(), false);
    expect(scrubbed.leakContext?.worstSport?.netLoss).toBeNull();
    expect(scrubbed.leakContext?.worstSport?.sport).toBe("NBA");
    expect(scrubbed.leakContext?.topMissReason).toBeNull();
    expect(scrubbed.edgeFinderSummary?.top[0].roi).toBeNull();
    expect(scrubbed.edgeFinderSummary?.top[0].netProfit).toBeNull();
    expect(scrubbed.edgeFinderSummary?.bottom[0].roi).toBeNull();
    expect(scrubbed.edgeFinderSummary?.bottom[0].netProfit).toBeNull();
    expect(scrubbed.roiPercentileBand).toBeNull();
    expect(scrubbed.closedChallenge?.formattedValue).toBeNull();
    expect(scrubbed.closedChallenge?.winnerName).toBe("Bo");

    const own = scrubEnrichedNarrativeFacts(enriched(), true);
    expect(own.leakContext?.worstSport?.netLoss).toBe(-321.5);
    expect(own.leakContext?.topMissReason?.reason).toBe("emotional");
    expect(own.edgeFinderSummary?.top[0].roi).toBe(12.5);
    expect(own.edgeFinderSummary?.bottom[0].netProfit).toBe(-321.5);
    expect(own.roiPercentileBand).toBe("bottom_10");
    expect(own.closedChallenge?.formattedValue).toBe("82.4");
  });
});
