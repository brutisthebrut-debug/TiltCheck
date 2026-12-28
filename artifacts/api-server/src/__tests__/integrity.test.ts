/**
 * Data-integrity guards added for the friends handover:
 *   - bankroll transactions: zero / wrong-direction amounts are rejected
 *   - settlement: negative actualPayoutOverride can't record impossible wins
 *   - settled bets/parlays: financial fields (odds/stake) and the
 *     pre-commitment record (rationale/confidenceScore) are frozen, and the
 *     rationale/confidence lock is ever-settled: unsettling reopens only the
 *     result, corrections are append-only notes
 *   - stats summary: money math includes settled parlays (matches bankroll ROI)
 *   - beta email allowlist: only invited emails can claim/create a profile
 */
import { describe, it, expect, afterAll, vi } from "vitest";
import request from "supertest";
import { eq, inArray, like } from "drizzle-orm";

let currentClerkUserId: string | null = null;

vi.mock("@clerk/express", () => ({
  getAuth: (req: { headers?: Record<string, string | string[] | undefined> }) => ({
    userId: (req?.headers?.["x-test-clerk-id"] as string | undefined) ?? currentClerkUserId,
  }),
  clerkMiddleware: () => (_req: unknown, _res: unknown, next: () => void) => next(),
  clerkClient: {
    users: {
      getUser: async (id: string) =>
        id.startsWith("noemail")
          ? { primaryEmailAddress: null, emailAddresses: [], firstName: "Test", lastName: "User" }
          : {
              primaryEmailAddress: { emailAddress: `${id}@example.com` },
              emailAddresses: [{ emailAddress: `${id}@example.com` }],
              firstName: "Test",
              lastName: "User",
            },
    },
  },
}));

process.env.BETA_SEAT_LIMIT = "0";
delete process.env.BETA_ALLOWED_EMAILS;

import app from "../app";
import { formatBet } from "../routes/bets";
import { formatParlay } from "../routes/parlays";
import {
  db,
  pool,
  usersTable,
  betsTable,
  parlaysTable,
  parlayLegsTable,
  transactionsTable,
} from "@workspace/db";

const createdUserIds: number[] = [];
let counter = 0;

async function createLinkedUser(startingBankroll = 1000) {
  const username = `integrity_${Date.now()}_${counter++}`;
  const clerkUserId = `clerk_${username}`;
  const [row] = await db
    .insert(usersTable)
    .values({
      username,
      displayName: "Integrity Test User",
      avatarColor: "#22c55e",
      startingBankroll: String(startingBankroll),
      clerkUserId,
    })
    .returning();
  createdUserIds.push(row.id);
  return { id: row.id, clerkUserId };
}

async function createBet(user: { clerkUserId: string }, overrides: Record<string, unknown> = {}) {
  currentClerkUserId = user.clerkUserId;
  const res = await request(app).post("/api/bets").send({
    sport: "NBA",
    event: "Integrity Test Game",
    betType: "moneyline",
    pick: "Team A ML",
    odds: -110,
    stake: 25,
    gameDate: "2026-07-13",
    confidenceScore: 5,
    ...overrides,
  });
  expect(res.status).toBe(201);
  return res.body as { id: number };
}

async function createParlay(user: { clerkUserId: string }, overrides: Record<string, unknown> = {}) {
  currentClerkUserId = user.clerkUserId;
  const res = await request(app).post("/api/parlays").send({
    name: "Integrity Test Parlay",
    stake: 20,
    confidenceScore: 5,
    legs: [
      { sport: "NBA", event: "Game 1", betType: "moneyline", pick: "A ML", odds: -110, gameDate: "2026-07-13" },
      { sport: "NFL", event: "Game 2", betType: "spread", pick: "B -3", odds: -105, gameDate: "2026-07-13" },
    ],
    ...overrides,
  });
  expect(res.status).toBe(201);
  return res.body as { id: number };
}

afterAll(async () => {
  if (createdUserIds.length > 0) {
    await db.delete(transactionsTable).where(inArray(transactionsTable.userId, createdUserIds));
    const parlays = await db
      .select({ id: parlaysTable.id })
      .from(parlaysTable)
      .where(inArray(parlaysTable.userId, createdUserIds));
    if (parlays.length > 0) {
      await db.delete(parlayLegsTable).where(inArray(parlayLegsTable.parlayId, parlays.map((p) => p.id)));
    }
    await db.delete(parlaysTable).where(inArray(parlaysTable.userId, createdUserIds));
    await db.delete(betsTable).where(inArray(betsTable.userId, createdUserIds));
    await db.delete(usersTable).where(inArray(usersTable.id, createdUserIds));
  }
  // Profiles created through the claim flow during allowlist tests
  await db.delete(usersTable).where(like(usersTable.username, "invited\\_%"));
  await pool.end();
});

describe("bankroll transaction sign discipline", () => {
  it("rejects a zero-amount transaction", async () => {
    const user = await createLinkedUser();
    currentClerkUserId = user.clerkUserId;
    const res = await request(app).post("/api/bankroll/transactions").send({ type: "deposit", amount: 0 });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/zero/i);
  });

  it("rejects negative deposits and negative withdrawals", async () => {
    const user = await createLinkedUser();
    currentClerkUserId = user.clerkUserId;
    for (const type of ["deposit", "withdraw"] as const) {
      const res = await request(app).post("/api/bankroll/transactions").send({ type, amount: -50 });
      expect(res.status).toBe(400);
      expect(res.body.error).toMatch(/positive/i);
    }
  });

  it("rejects amounts beyond the 1,000,000 cap", async () => {
    const user = await createLinkedUser();
    currentClerkUserId = user.clerkUserId;
    const res = await request(app).post("/api/bankroll/transactions").send({ type: "deposit", amount: 2000000 });
    expect(res.status).toBe(400);
  });

  it("records a positive withdrawal as a negative ledger amount", async () => {
    const user = await createLinkedUser(1000);
    currentClerkUserId = user.clerkUserId;
    const res = await request(app).post("/api/bankroll/transactions").send({ type: "withdraw", amount: 50 });
    expect(res.status).toBe(201);
    expect(res.body.amount).toBe(-50);
    expect(res.body.balanceAfter).toBe(950);
  });

  it("still allows a negative manual adjustment (corrections go down too)", async () => {
    const user = await createLinkedUser(1000);
    currentClerkUserId = user.clerkUserId;
    const res = await request(app).post("/api/bankroll/transactions").send({ type: "adjustment", amount: -25 });
    expect(res.status).toBe(201);
    expect(res.body.amount).toBe(-25);
    expect(res.body.balanceAfter).toBe(975);
  });
});

describe("negative payout override rejection", () => {
  it("rejects a negative actualPayoutOverride when settling a bet", async () => {
    const user = await createLinkedUser();
    const bet = await createBet(user);
    const res = await request(app)
      .patch(`/api/bets/${bet.id}/settle`)
      .send({ status: "won", actualPayoutOverride: -50 });
    expect(res.status).toBe(400);
  });

  it("rejects a negative actualPayoutOverride when settling a parlay", async () => {
    const user = await createLinkedUser();
    const parlay = await createParlay(user);
    const res = await request(app)
      .patch(`/api/parlays/${parlay.id}/settle`)
      .send({ status: "won", actualPayoutOverride: -50 });
    expect(res.status).toBe(400);
  });

  it("still accepts a legitimate positive override", async () => {
    const user = await createLinkedUser();
    const bet = await createBet(user);
    const res = await request(app)
      .patch(`/api/bets/${bet.id}/settle`)
      .send({ status: "won", actualPayoutOverride: 40 });
    expect(res.status).toBe(200);
    expect(res.body.actualPayout).toBe(40);
  });
});

describe("settled bets/parlays freeze financial and pre-commitment fields", () => {
  it("rejects odds/stake/rationale/confidence edits on a settled bet with 409, keeps tags editable", async () => {
    const user = await createLinkedUser();
    const bet = await createBet(user, { rationale: "locked-in why" });
    await request(app).patch(`/api/bets/${bet.id}/settle`).send({ status: "lost" });

    const oddsEdit = await request(app).patch(`/api/bets/${bet.id}`).send({ odds: 150 });
    expect(oddsEdit.status).toBe(409);
    const stakeEdit = await request(app).patch(`/api/bets/${bet.id}`).send({ stake: 99 });
    expect(stakeEdit.status).toBe(409);
    const rationaleEdit = await request(app)
      .patch(`/api/bets/${bet.id}`)
      .send({ rationale: "post-mortem rewrite" });
    expect(rationaleEdit.status).toBe(409);
    const confidenceEdit = await request(app)
      .patch(`/api/bets/${bet.id}`)
      .send({ confidenceScore: 9 });
    expect(confidenceEdit.status).toBe(409);

    const tagEdit = await request(app)
      .patch(`/api/bets/${bet.id}`)
      .send({ tags: ["lesson"] });
    expect(tagEdit.status).toBe(200);
    expect(tagEdit.body.tags).toEqual(["lesson"]);
    // The recorded numbers and pre-commitment record must be untouched
    expect(tagEdit.body.stake).toBe(25);
    expect(tagEdit.body.odds).toBe(-110);
    expect(tagEdit.body.rationale).toBe("locked-in why");
    expect(tagEdit.body.confidenceScore).toBe(5);
  });

  it("rejects stake/rationale/confidence edits on a settled parlay with 409, keeps name editable", async () => {
    const user = await createLinkedUser();
    const parlay = await createParlay(user, { rationale: "locked-in why" });
    await request(app).patch(`/api/parlays/${parlay.id}/settle`).send({ status: "won" });

    const stakeEdit = await request(app).patch(`/api/parlays/${parlay.id}`).send({ stake: 500 });
    expect(stakeEdit.status).toBe(409);
    const rationaleEdit = await request(app)
      .patch(`/api/parlays/${parlay.id}`)
      .send({ rationale: "post-mortem rewrite" });
    expect(rationaleEdit.status).toBe(409);
    const confidenceEdit = await request(app)
      .patch(`/api/parlays/${parlay.id}`)
      .send({ confidenceScore: 9 });
    expect(confidenceEdit.status).toBe(409);

    const nameEdit = await request(app)
      .patch(`/api/parlays/${parlay.id}`)
      .send({ name: "Renamed after settle" });
    expect(nameEdit.status).toBe(200);
    expect(nameEdit.body.name).toBe("Renamed after settle");
    expect(nameEdit.body.stake).toBe(20);
    expect(nameEdit.body.rationale).toBe("locked-in why");
    expect(nameEdit.body.confidenceScore).toBe(5);
  });

  it("still allows rationale/confidence edits while a bet and parlay are pending", async () => {
    const user = await createLinkedUser();
    const bet = await createBet(user);
    const betEdit = await request(app)
      .patch(`/api/bets/${bet.id}`)
      .send({ rationale: "sharpened why", confidenceScore: 7 });
    expect(betEdit.status).toBe(200);
    expect(betEdit.body.rationale).toBe("sharpened why");
    expect(betEdit.body.confidenceScore).toBe(7);

    const parlay = await createParlay(user);
    const parlayEdit = await request(app)
      .patch(`/api/parlays/${parlay.id}`)
      .send({ rationale: "sharpened why", confidenceScore: 7 });
    expect(parlayEdit.status).toBe(200);
    expect(parlayEdit.body.rationale).toBe("sharpened why");
    expect(parlayEdit.body.confidenceScore).toBe(7);
  });

  it("keeps rationale/confidence locked after unsettle and appends correction notes only", async () => {
    const user = await createLinkedUser();
    const bet = await createBet(user, { rationale: "locked-in why" });
    const settled = await request(app)
      .patch(`/api/bets/${bet.id}/settle`)
      .send({ status: "lost" });
    expect(settled.status).toBe(200);
    expect(settled.body.firstSettledAt).toBeTruthy();

    const reopened = await request(app).post(`/api/bets/${bet.id}/unsettle`).send({});
    expect(reopened.status).toBe(200);
    expect(reopened.body.status).toBe("pending");
    expect(reopened.body.settledAt).toBeNull();
    expect(reopened.body.firstSettledAt).toBe(settled.body.firstSettledAt);

    const rationaleEdit = await request(app)
      .patch(`/api/bets/${bet.id}`)
      .send({ rationale: "rewrite after unsettle" });
    expect(rationaleEdit.status).toBe(409);
    const confidenceEdit = await request(app)
      .patch(`/api/bets/${bet.id}`)
      .send({ confidenceScore: 9 });
    expect(confidenceEdit.status).toBe(409);

    const firstNote = await request(app)
      .post(`/api/bets/${bet.id}/corrections`)
      .send({ note: "Correction: I meant the other side of the total." });
    expect(firstNote.status).toBe(201);
    expect(firstNote.body.rationale).toBe("locked-in why");
    expect(firstNote.body.correctionNotes).toHaveLength(1);
    expect(firstNote.body.correctionNotes[0].note).toBe(
      "Correction: I meant the other side of the total.",
    );
    expect(firstNote.body.correctionNotes[0].createdAt).toBeTruthy();

    const secondNote = await request(app)
      .post(`/api/bets/${bet.id}/corrections`)
      .send({ note: "Second correction stays after the first." });
    expect(secondNote.status).toBe(201);
    expect(secondNote.body.correctionNotes.map((n: { note: string }) => n.note)).toEqual([
      "Correction: I meant the other side of the total.",
      "Second correction stays after the first.",
    ]);

    const fetched = await request(app).get(`/api/bets/${bet.id}`);
    expect(fetched.status).toBe(200);
    expect(fetched.body.correctionNotes).toHaveLength(2);
    expect(fetched.body.rationale).toBe("locked-in why");
    expect(fetched.body.confidenceScore).toBe(5);
  });

  it("keeps parlay rationale/confidence locked after unsettle and appends correction notes only", async () => {
    const user = await createLinkedUser();
    const parlay = await createParlay(user, { rationale: "locked-in why" });
    const settled = await request(app)
      .patch(`/api/parlays/${parlay.id}/settle`)
      .send({ status: "won" });
    expect(settled.status).toBe(200);
    expect(settled.body.firstSettledAt).toBeTruthy();

    const reopened = await request(app).post(`/api/parlays/${parlay.id}/unsettle`).send({});
    expect(reopened.status).toBe(200);
    expect(reopened.body.status).toBe("pending");
    expect(reopened.body.settledAt).toBeNull();
    expect(reopened.body.firstSettledAt).toBe(settled.body.firstSettledAt);

    const rationaleEdit = await request(app)
      .patch(`/api/parlays/${parlay.id}`)
      .send({ rationale: "rewrite after unsettle" });
    expect(rationaleEdit.status).toBe(409);
    const confidenceEdit = await request(app)
      .patch(`/api/parlays/${parlay.id}`)
      .send({ confidenceScore: 9 });
    expect(confidenceEdit.status).toBe(409);

    const note = await request(app)
      .post(`/api/parlays/${parlay.id}/corrections`)
      .send({ note: "Correction: leg two was the typo, original why stands." });
    expect(note.status).toBe(201);
    expect(note.body.rationale).toBe("locked-in why");
    expect(note.body.correctionNotes).toHaveLength(1);

    const fetched = await request(app).get(`/api/parlays/${parlay.id}`);
    expect(fetched.status).toBe(200);
    expect(fetched.body.correctionNotes[0].note).toBe(
      "Correction: leg two was the typo, original why stands.",
    );
  });

  it("backfills the ever-settled lock for legacy settled rows on unsettle", async () => {
    const user = await createLinkedUser();
    const bet = await createBet(user, { rationale: "legacy why" });
    const settled = await request(app)
      .patch(`/api/bets/${bet.id}/settle`)
      .send({ status: "lost" });
    expect(settled.status).toBe(200);
    // Simulate a row settled before firstSettledAt existed.
    await db
      .update(betsTable)
      .set({ firstSettledAt: null })
      .where(eq(betsTable.id, bet.id));

    const reopened = await request(app).post(`/api/bets/${bet.id}/unsettle`).send({});
    expect(reopened.status).toBe(200);
    expect(reopened.body.firstSettledAt).toBe(settled.body.settledAt);

    const rationaleEdit = await request(app)
      .patch(`/api/bets/${bet.id}`)
      .send({ rationale: "legacy rewrite" });
    expect(rationaleEdit.status).toBe(409);
  });

  it("locks legacy plays that were settled and reopened before firstSettledAt existed", async () => {
    const user = await createLinkedUser();
    const bet = await createBet(user, { rationale: "legacy reopened why" });
    await request(app).patch(`/api/bets/${bet.id}/settle`).send({ status: "lost" });
    await request(app).post(`/api/bets/${bet.id}/unsettle`).send({});
    await db.update(betsTable).set({ firstSettledAt: null }).where(eq(betsTable.id, bet.id));

    const betEdit = await request(app)
      .patch(`/api/bets/${bet.id}`)
      .send({ rationale: "legacy rewrite" });
    expect(betEdit.status).toBe(409);
    const betNote = await request(app)
      .post(`/api/bets/${bet.id}/corrections`)
      .send({ note: "Legacy correction, original stands." });
    expect(betNote.status).toBe(201);
    expect(betNote.body.firstSettledAt).toBeTruthy();
    expect(betNote.body.rationale).toBe("legacy reopened why");

    const parlay = await createParlay(user, { rationale: "legacy reopened why" });
    await request(app).patch(`/api/parlays/${parlay.id}/settle`).send({ status: "won" });
    await request(app).post(`/api/parlays/${parlay.id}/unsettle`).send({});
    await db
      .update(parlaysTable)
      .set({ firstSettledAt: null })
      .where(eq(parlaysTable.id, parlay.id));

    const parlayEdit = await request(app)
      .patch(`/api/parlays/${parlay.id}`)
      .send({ confidenceScore: 9 });
    expect(parlayEdit.status).toBe(409);
    const parlayNote = await request(app)
      .post(`/api/parlays/${parlay.id}/corrections`)
      .send({ note: "Legacy parlay correction, original stands." });
    expect(parlayNote.status).toBe(201);
    expect(parlayNote.body.firstSettledAt).toBeTruthy();
  });

  it("backfills the ever-settled lock for a legacy settled parlay on unsettle", async () => {
    const user = await createLinkedUser();
    const parlay = await createParlay(user, { rationale: "legacy why" });
    const settled = await request(app)
      .patch(`/api/parlays/${parlay.id}/settle`)
      .send({ status: "won" });
    expect(settled.status).toBe(200);
    await db
      .update(parlaysTable)
      .set({ firstSettledAt: null })
      .where(eq(parlaysTable.id, parlay.id));

    const reopened = await request(app).post(`/api/parlays/${parlay.id}/unsettle`).send({});
    expect(reopened.status).toBe(200);
    expect(reopened.body.firstSettledAt).toBe(settled.body.settledAt);
  });

  it("keeps correction notes and firstSettledAt owner-only in formatted payloads", async () => {
    const user = await createLinkedUser();
    const bet = await createBet(user, { rationale: "private why" });
    await request(app).patch(`/api/bets/${bet.id}/settle`).send({ status: "lost" });
    await request(app)
      .post(`/api/bets/${bet.id}/corrections`)
      .send({ note: "Private correction" });
    const [betRow] = await db.select().from(betsTable).where(eq(betsTable.id, bet.id));
    const ownerView = formatBet(betRow, "Owner", user.id);
    const otherView = formatBet(betRow, "Owner", user.id + 999999);
    expect(ownerView.correctionNotes).toHaveLength(1);
    expect(ownerView.firstSettledAt).toBeTruthy();
    expect(otherView.correctionNotes).toEqual([]);
    expect(otherView.firstSettledAt).toBeNull();
    expect(otherView.rationale).toBeNull();

    const parlay = await createParlay(user, { rationale: "private why" });
    await request(app).patch(`/api/parlays/${parlay.id}/settle`).send({ status: "won" });
    await request(app)
      .post(`/api/parlays/${parlay.id}/corrections`)
      .send({ note: "Private parlay correction" });
    const [parlayRow] = await db
      .select()
      .from(parlaysTable)
      .where(eq(parlaysTable.id, parlay.id));
    const parlayOwnerView = await formatParlay(parlayRow, "Owner", user.id);
    const parlayOtherView = await formatParlay(parlayRow, "Owner", user.id + 999999);
    expect(parlayOwnerView.correctionNotes).toHaveLength(1);
    expect(parlayOtherView.correctionNotes).toEqual([]);
    expect(parlayOtherView.firstSettledAt).toBeNull();
    expect(parlayOtherView.rationale).toBeNull();
  });

  it("rejects correction notes before first settlement and from other users", async () => {
    const user = await createLinkedUser();
    const bet = await createBet(user, { rationale: "pending why" });
    const pendingNote = await request(app)
      .post(`/api/bets/${bet.id}/corrections`)
      .send({ note: "Too early" });
    expect(pendingNote.status).toBe(409);

    await request(app).patch(`/api/bets/${bet.id}/settle`).send({ status: "lost" });
    const other = await createLinkedUser();
    currentClerkUserId = other.clerkUserId;
    const foreignNote = await request(app)
      .post(`/api/bets/${bet.id}/corrections`)
      .send({ note: "Not my bet" });
    expect(foreignNote.status).toBe(403);
    currentClerkUserId = user.clerkUserId;
  });

  it("still allows odds/stake edits while a bet is pending", async () => {
    const user = await createLinkedUser();
    const bet = await createBet(user);
    const res = await request(app).patch(`/api/bets/${bet.id}`).send({ odds: 120, stake: 30 });
    expect(res.status).toBe(200);
    expect(res.body.odds).toBe(120);
    expect(res.body.stake).toBe(30);
  });
});

describe("stats summary includes parlay money", () => {
  it("shows parlay stakes and payouts in totalWagered/totalProfit/ROI", async () => {
    const user = await createLinkedUser();
    const parlay = await createParlay(user, { stake: 100 });
    const settle = await request(app).patch(`/api/parlays/${parlay.id}/settle`).send({ status: "lost" });
    expect(settle.status).toBe(200);

    const res = await request(app).get(`/api/stats/summary?userId=${user.id}`);
    expect(res.status).toBe(200);
    expect(res.body.totalWagered).toBe(100);
    expect(res.body.totalProfit).toBe(-100);
    expect(res.body.roi).toBe(-100);
    // Counts stay straight-bet-only; the parlay shows up in parlayRecord
    expect(res.body.losses).toBe(0);
    expect(res.body.parlayRecord).toEqual({ wins: 0, losses: 1, pushes: 0 });
  });

  it("combines straight-bet and parlay money consistently", async () => {
    const user = await createLinkedUser();
    const bet = await createBet(user, { stake: 50, odds: 100 });
    await request(app).patch(`/api/bets/${bet.id}/settle`).send({ status: "won" }); // payout 100
    const parlay = await createParlay(user, { stake: 50 });
    await request(app).patch(`/api/parlays/${parlay.id}/settle`).send({ status: "lost" });

    const res = await request(app).get(`/api/stats/summary?userId=${user.id}`);
    expect(res.status).toBe(200);
    expect(res.body.totalWagered).toBe(100); // 50 bet + 50 parlay
    expect(res.body.totalProfit).toBe(0); // +50 bet win, -50 parlay loss
    expect(res.body.roi).toBe(0);
  });
});

describe("beta email allowlist", () => {
  it("blocks uninvited emails from claiming and lets invited emails in", async () => {
    const invitedId = `invited_${Date.now()}_${counter++}`;
    const strangerId = `stranger_${Date.now()}_${counter++}`;
    process.env.BETA_ALLOWED_EMAILS = ` ${invitedId}@Example.com , someone-else@example.com `;
    try {
      currentClerkUserId = strangerId;
      const blocked = await request(app).post("/api/users/claim").send({});
      expect(blocked.status).toBe(403);
      expect(blocked.body.error).toBe("not_invited");

      currentClerkUserId = invitedId;
      const allowed = await request(app).post("/api/users/claim").send({});
      expect(allowed.status).toBe(200);
      createdUserIds.push(allowed.body.id);
    } finally {
      delete process.env.BETA_ALLOWED_EMAILS;
    }
  });

  it("fails closed when the account has no email and an allowlist is configured", async () => {
    process.env.BETA_ALLOWED_EMAILS = "someone@example.com";
    try {
      currentClerkUserId = `noemail_${Date.now()}_${counter++}`;
      const res = await request(app).post("/api/users/claim").send({});
      expect(res.status).toBe(403);
      expect(res.body.error).toBe("not_invited");
    } finally {
      delete process.env.BETA_ALLOWED_EMAILS;
    }
  });

  it("does not restrict claims when no allowlist is configured", async () => {
    delete process.env.BETA_ALLOWED_EMAILS;
    currentClerkUserId = `invited_open_${Date.now()}_${counter++}`;
    const res = await request(app).post("/api/users/claim").send({});
    expect(res.status).toBe(200);
    createdUserIds.push(res.body.id);
  });
});


describe("delete-relog lock and correction visibility (Dec 27 hardening)", () => {
  it("pending never-settled bet can be deleted; ever-settled cannot, even after unsettle", async () => {
    const user = await createLinkedUser();
    const pending = await createBet(user);
    const delPending = await request(app).delete(`/api/bets/${pending.id}`);
    expect(delPending.status).toBe(204);

    const bet = await createBet(user, { rationale: "why" });
    await request(app).patch(`/api/bets/${bet.id}/settle`).send({ status: "lost" });
    const delSettled = await request(app).delete(`/api/bets/${bet.id}`);
    expect(delSettled.status).toBe(409);
    expect(delSettled.body.error).toBe("ever_settled_locked");

    await request(app).post(`/api/bets/${bet.id}/unsettle`).send({});
    const delReopened = await request(app).delete(`/api/bets/${bet.id}`);
    expect(delReopened.status).toBe(409);
    const fetched = await request(app).get(`/api/bets/${bet.id}`);
    expect(fetched.status).toBe(200);
  });

  it("ever-settled parlay cannot be deleted", async () => {
    const user = await createLinkedUser();
    const parlay = await createParlay(user);
    await request(app).patch(`/api/parlays/${parlay.id}/settle`).send({ status: "won" });
    const res = await request(app).delete(`/api/parlays/${parlay.id}`);
    expect(res.status).toBe(409);
    expect(res.body.error).toBe("ever_settled_locked");
  });

  it("crew sees correctionCount, never correction text or rationale", async () => {
    const owner = await createLinkedUser();
    const bet = await createBet(owner, { rationale: "private why" });
    await request(app).patch(`/api/bets/${bet.id}/settle`).send({ status: "lost" });
    await request(app).post(`/api/bets/${bet.id}/corrections`).send({ note: "private correction" });

    const [row] = await db.select().from(betsTable).where(inArray(betsTable.id, [bet.id]));
    const crewView = formatBet(row, "Owner", owner.id + 999);
    expect(crewView.correctionCount).toBe(1);
    expect(crewView.correctionNotes).toEqual([]);
    expect(crewView.rationale).toBeNull();
    const ownerView = formatBet(row, "Owner", owner.id);
    expect(ownerView.correctionCount).toBe(1);
    expect(ownerView.correctionNotes).toHaveLength(1);
  });

  it("amount-derived sort and crew stake filters are rejected", async () => {
    const user = await createLinkedUser();
    currentClerkUserId = user.clerkUserId;
    const sorted = await request(app).get("/api/bets?sort=profit");
    expect(sorted.status).toBe(400);
    const crewStake = await request(app).get("/api/bets?stakeMin=10");
    expect(crewStake.status).toBe(400);
    const ownStake = await request(app).get(`/api/bets?userId=${user.id}&stakeMin=10`);
    expect(ownStake.status).toBe(200);
  });
});


describe("unsettle cannot rewrite the play (checker Dec 27)", () => {
  it("bet identity and financial fields stay locked after unsettle; tags stay editable", async () => {
    const user = await createLinkedUser();
    const bet = await createBet(user, { rationale: "why" });
    await request(app).patch(`/api/bets/${bet.id}/settle`).send({ status: "lost" });
    await request(app).post(`/api/bets/${bet.id}/unsettle`).send({});
    for (const body of [{ pick: "Other ML" }, { odds: 150 }, { stake: 999 }, { event: "Other Game" }]) {
      const res = await request(app).patch(`/api/bets/${bet.id}`).send(body);
      expect(res.status).toBe(409);
    }
    const tags = await request(app).patch(`/api/bets/${bet.id}`).send({ tags: ["reviewed"] });
    expect(tags.status).toBe(200);
  });

  it("parlay stake and legs stay locked after unsettle", async () => {
    const user = await createLinkedUser();
    const parlay = await createParlay(user);
    const fetched = await request(app).get(`/api/parlays/${parlay.id}`);
    const legId = fetched.body.legs[0].id;
    await request(app).patch(`/api/parlays/${parlay.id}/settle`).send({ status: "won" });
    await request(app).post(`/api/parlays/${parlay.id}/unsettle`).send({});
    const stake = await request(app).patch(`/api/parlays/${parlay.id}`).send({ stake: 999 });
    expect(stake.status).toBe(409);
    const leg = await request(app).patch(`/api/parlays/${parlay.id}/legs/${legId}`).send({ odds: 200 });
    expect(leg.status).toBe(409);
    const recompute = await request(app).post(`/api/parlays/${parlay.id}/recompute-odds`).send({});
    expect(recompute.status).toBe(409);
  });

  it("crew sees parlay correctionCount, never text", async () => {
    const owner = await createLinkedUser();
    const parlay = await createParlay(owner, { rationale: "private why" });
    await request(app).patch(`/api/parlays/${parlay.id}/settle`).send({ status: "lost" });
    await request(app).post(`/api/parlays/${parlay.id}/corrections`).send({ note: "private correction" });
    const [row] = await db.select().from(parlaysTable).where(inArray(parlaysTable.id, [parlay.id]));
    const crewView = await formatParlay(row, "Owner", owner.id + 999);
    expect(crewView.correctionCount).toBe(1);
    expect(crewView.correctionNotes).toEqual([]);
    expect(crewView.rationale).toBeNull();
  });
});
