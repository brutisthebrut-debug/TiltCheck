import { Router, type IRouter } from "express";
import { eq, desc, and, or, ilike, inArray, isNull, isNotNull, sql } from "drizzle-orm";
import { db, parlaysTable, parlayLegsTable, usersTable, transactionsTable } from "@workspace/db";
import {
  ListParlaysQueryParams,
  CreateParlayBody,
} from "@workspace/api-zod";
import { requireProfile } from "../middlewares/auth";
import { likeContains, clampPageSize } from "../lib/search";
import { userScopeCondition, getSocialUsers, userInSocialScope } from "../lib/scope";
import { lockUserLedger } from "../lib/ledger";
import { crewSortError } from "../lib/crewOrdering";
import { isDemoRequest } from "../middlewares/demo";
import { isRealCalendarDate, INVALID_GAME_DATE_MESSAGE } from "../lib/dates";
import {
  isValidAmericanOdds,
  INVALID_ODDS_MESSAGE,
  combineAmerican,
  combineDecimalExact,
  activeLegOdds,
} from "../lib/odds";
import {
  GetParlayParams,
  UpdateParlayParams,
  UpdateParlayBody,
  DeleteParlayParams,
  SettleParlayParams,
  SettleParlayBody,
  UnsettleParlayParams,
  UpdateParlayLegParams,
  RecomputeParlayOddsParams,
  UpdateParlayLegBody,
} from "@workspace/api-zod";

const router: IRouter = Router();

function formatLeg(leg: typeof parlayLegsTable.$inferSelect) {
  return {
    id: leg.id,
    parlayId: leg.parlayId,
    sport: leg.sport,
    event: leg.event,
    betType: leg.betType,
    pick: leg.pick,
    odds: leg.odds,
    gameDate: leg.gameDate,
    status: leg.status,
  };
}

// Legacy rows settled and reopened before firstSettledAt existed look
// pending with no lock timestamp. Settlement always wrote a ledger row, so
// the ledger is the recoverable proof that a play was ever settled.
async function earliestSettlementLedgerAt(userId: number, parlayId: number): Promise<Date | null> {
  const rows = await db
    .select({ createdAt: transactionsTable.createdAt })
    .from(transactionsTable)
    .where(
      and(
        eq(transactionsTable.userId, userId),
        eq(transactionsTable.referenceType, "parlay"),
        eq(transactionsTable.referenceId, parlayId),
        inArray(transactionsTable.type, ["bet_win", "bet_loss", "bet_push", "bet_void"]),
      ),
    )
    .orderBy(transactionsTable.createdAt, transactionsTable.id)
    .limit(1);
  return rows[0]?.createdAt ?? null;
}

export async function formatParlay(p: typeof parlaysTable.$inferSelect, userName: string, viewerId?: number | null, hideAmounts = false) {
  const isOwner = !hideAmounts && viewerId != null && viewerId === p.userId;
  const legs = await db.select().from(parlayLegsTable).where(eq(parlayLegsTable.parlayId, p.id));
  return {
    id: p.id,
    userId: p.userId,
    userName,
    name: p.name,
    stake: isOwner ? Number(p.stake) : null,
    odds: p.odds,
    potentialPayout: isOwner ? Number(p.potentialPayout) : null,
    actualPayout: isOwner && p.actualPayout != null ? Number(p.actualPayout) : null,
    status: p.status,
    legs: legs.map(formatLeg),
    confidenceScore: p.confidenceScore,
    rationale: isOwner ? (p.rationale ?? null) : null,
    postGameReview: isOwner ? (p.postGameReview ?? null) : null,
    sportsbook: isOwner ? (p.sportsbook ?? null) : null,
    promoNote: isOwner ? (p.promoNote ?? null) : null,
    reasoningQuality: p.reasoningQuality ?? null,
    whatHappened: isOwner ? (p.whatHappened ?? null) : null,
    missReason: p.missReason ?? null,
    createdAt: p.createdAt.toISOString(),
    settledAt: p.settledAt ? p.settledAt.toISOString() : null,
    firstSettledAt: isOwner ? ((p.firstSettledAt ?? p.settledAt)?.toISOString() ?? null) : null,
    // Correction notes can quote the private rationale, so they follow the
    // same owner-only visibility as rationale and post-game review.
    correctionNotes: isOwner ? (p.correctionNotes ?? []) : [],
    // Crew sees that a correction exists (honesty receipt), never its text.
    correctionCount: (p.correctionNotes ?? []).length,
  };
}

function calcParlayPayout(combinedDecimal: number, stake: number): number {
  return combinedDecimal * stake;
}

// GET /parlays
router.get("/parlays", async (req, res): Promise<void> => {
  const sortError = crewSortError(req.query as Record<string, unknown>);
  if (sortError) { res.status(400).json({ error: sortError }); return; }
  const query = ListParlaysQueryParams.safeParse(req.query);
  if (!query.success) {
    res.status(400).json({ error: query.error.message });
    return;
  }
  const { userId, status, sport, sportsbook, q, dateFrom, dateTo, limit, offset } = query.data;
  // Crew scoping: parlay history is visible only inside a shared crew (same
  // policy as bets, stats, badges, and streaks). The social scope also seals
  // the demo/real boundary; userScopeCondition stays as defense in depth.
  const socialUsers = await getSocialUsers(req);
  if (userId != null && !socialUsers.some((u) => u.id === userId)) {
    res.status(404).json({ error: "User not found" });
    return;
  }
  if (socialUsers.length === 0) {
    res.json([]);
    return;
  }
  // Sportsbook is owner-only; filtering a crew list by it leaks by inclusion.
  const ownTapeOnly = !isDemoRequest(req) && userId != null && req.currentUser?.id === userId;
  if (sportsbook != null && !ownTapeOnly) {
    res.status(400).json({ error: "Sportsbook filter is owner-only. Crew lists order and filter by process and time only." });
    return;
  }
  const conditions = [userScopeCondition(req)];
  if (userId != null) conditions.push(eq(parlaysTable.userId, userId));
  else conditions.push(inArray(parlaysTable.userId, socialUsers.map((u) => u.id)));
  if (status != null) conditions.push(eq(parlaysTable.status, status));
  if (sportsbook != null) conditions.push(eq(parlaysTable.sportsbook, sportsbook));
  if (sport != null) {
    // A parlay matches a sport filter when at least one leg is in that sport.
    conditions.push(
      inArray(
        parlaysTable.id,
        db
          .select({ id: parlayLegsTable.parlayId })
          .from(parlayLegsTable)
          .where(eq(parlayLegsTable.sport, sport))
      )
    );
  }
  if (q != null && q.trim() !== "") {
    const pattern = likeContains(q.trim());
    conditions.push(
      or(
        ilike(parlaysTable.name, pattern),
        inArray(
          parlaysTable.id,
          db
            .select({ id: parlayLegsTable.parlayId })
            .from(parlayLegsTable)
            .where(or(ilike(parlayLegsTable.event, pattern), ilike(parlayLegsTable.pick, pattern)))
        )
      )!
    );
  }
  // Date range compares the creation date (what the list displays).
  if (dateFrom != null) conditions.push(sql`${parlaysTable.createdAt}::date >= ${dateFrom}::date`);
  if (dateTo != null) conditions.push(sql`${parlaysTable.createdAt}::date <= ${dateTo}::date`);

  const rows = await db
    .select({ parlay: parlaysTable, user: usersTable })
    .from(parlaysTable)
    .innerJoin(usersTable, eq(parlaysTable.userId, usersTable.id))
    .where(and(...conditions))
    .orderBy(desc(parlaysTable.createdAt), desc(parlaysTable.id))
    .limit(clampPageSize(limit, 50))
    .offset(Math.max(0, offset ?? 0));

  const results = await Promise.all(
    rows.map(({ parlay, user }) => formatParlay(parlay, user?.displayName ?? "Unknown", req.currentUser?.id, isDemoRequest(req)))
  );
  res.json(results);
});

// POST /parlays — always created for the signed-in user
router.post("/parlays", requireProfile, async (req, res): Promise<void> => {
  const parsed = CreateParlayBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const d = parsed.data;
  const badDateLeg = d.legs.find((l) => !isRealCalendarDate(l.gameDate));
  if (badDateLeg) {
    res.status(400).json({
      error: `${INVALID_GAME_DATE_MESSAGE} (got "${badDateLeg.gameDate}" for ${badDateLeg.event})`,
    });
    return;
  }
  const badOddsLeg = d.legs.find((l) => !isValidAmericanOdds(l.odds));
  if (badOddsLeg) {
    res.status(400).json({
      error: `${INVALID_ODDS_MESSAGE} (got ${badOddsLeg.odds} for ${badOddsLeg.event})`,
    });
    return;
  }
  const legOddsArr = d.legs.map((l) => l.odds);
  const combinedOdds = combineAmerican(legOddsArr);
  const combinedDecimal = combineDecimalExact(legOddsArr);
  const payout = calcParlayPayout(combinedDecimal, Number(d.stake));

  // Even with each leg's odds bounded, the *combined* odds of many long-shot
  // legs can exceed what the database can store (int4 odds, numeric(12,2)
  // payout). Reject those up front with a clear 400 instead of a DB 500.
  const INT4_MAX = 2147483647;
  const MAX_PAYOUT = 9_999_999_999.99; // numeric(12,2) ceiling
  if (!Number.isFinite(combinedOdds) || Math.abs(combinedOdds) > INT4_MAX || payout > MAX_PAYOUT) {
    res.status(400).json({
      error:
        "Combined parlay odds are too large to store. Remove a leg or use less extreme odds.",
    });
    return;
  }

  // Insert the parlay and its legs atomically so an interrupted request
  // can't leave a parlay row with zero legs.
  const parlay = await db.transaction(async (tx) => {
    const [createdParlay] = await tx
      .insert(parlaysTable)
      .values({
        userId: req.currentUser!.id,
        name: d.name,
        stake: String(d.stake),
        odds: combinedOdds,
        potentialPayout: String(payout.toFixed(2)),
        confidenceScore: d.confidenceScore,
        rationale: d.rationale ?? null,
        sportsbook: d.sportsbook ?? null,
        promoNote: d.promoNote ?? null,
      })
      .returning();

    await tx.insert(parlayLegsTable).values(
      d.legs.map((leg) => ({
        parlayId: createdParlay.id,
        sport: leg.sport,
        event: leg.event,
        betType: leg.betType,
        pick: leg.pick,
        odds: leg.odds,
        gameDate: leg.gameDate,
      }))
    );

    return createdParlay;
  });

  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, parlay.userId));
  res.status(201).json(await formatParlay(parlay, user?.displayName ?? "Unknown", parlay.userId));
});

// GET /parlays/:id
router.get("/parlays/:id", async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const params = GetParlayParams.safeParse({ id: parseInt(raw, 10) });
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const rows = await db
    .select({ parlay: parlaysTable, user: usersTable })
    .from(parlaysTable)
    .innerJoin(usersTable, eq(parlaysTable.userId, usersTable.id))
    .where(and(eq(parlaysTable.id, params.data.id), userScopeCondition(req)));
  if (rows.length === 0 || !(await userInSocialScope(req, rows[0].parlay.userId))) {
    // Out-of-crew parlays read as "not found" — never confirm they exist.
    res.status(404).json({ error: "Parlay not found" });
    return;
  }
  res.json(await formatParlay(rows[0].parlay, rows[0].user?.displayName ?? "Unknown", req.currentUser?.id, isDemoRequest(req)));
});

// PATCH /parlays/:id
router.patch("/parlays/:id", requireProfile, async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const params = UpdateParlayParams.safeParse({ id: parseInt(raw, 10) });
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const parsed = UpdateParlayBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const d = parsed.data;
  const [owned] = await db.select().from(parlaysTable).where(eq(parlaysTable.id, params.data.id));
  if (!owned) {
    res.status(404).json({ error: "Parlay not found" });
    return;
  }
  if (owned.userId !== req.currentUser!.id) {
    res.status(403).json({ error: "You can only edit your own parlays" });
    return;
  }
  // The stake is frozen once a parlay is settled: the recorded payout and its
  // bankroll ledger entry were computed from the original stake, so editing it
  // would silently desync the parlay from the money that moved. (Leg odds are
  // guarded the same way in PATCH /parlays/:id/legs/:legId.)
  const lockedFieldEdit =
    d.stake !== undefined || d.rationale !== undefined || d.confidenceScore !== undefined;
  // The pre-commitment record is frozen once a parlay has ever been settled:
  // rationale and confidenceScore are the "why" locked in before the result,
  // so rewriting them after settlement would erase the decision being
  // graded. Unsettling reopens only the result; firstSettledAt is never
  // cleared, so it cannot be used to unlock the why. Corrections go in
  // append-only correction notes instead. The name stays editable.
  let everSettled =
    owned.status !== "pending" || owned.settledAt != null || owned.firstSettledAt != null;
  if (!everSettled && lockedFieldEdit) {
    const ledgerAt = await earliestSettlementLedgerAt(owned.userId, owned.id);
    if (ledgerAt) {
      everSettled = true;
      await db
        .update(parlaysTable)
        .set({ firstSettledAt: ledgerAt })
        .where(and(eq(parlaysTable.id, owned.id), isNull(parlaysTable.firstSettledAt)));
    }
  }
  if (lockedFieldEdit && everSettled) {
    res.status(409).json({
      error: "ever_settled_locked",
      message:
        "This parlay has already been settled once: its stake, rationale, and confidence are permanently locked. Unsettling reopens the result only. Add an append-only correction note instead of rewriting it.",
    });
    return;
  }
  const updateValues: Record<string, unknown> = {};
  if (d.name !== undefined) updateValues.name = d.name;
  if (d.stake !== undefined) updateValues.stake = String(d.stake);
  if (d.confidenceScore !== undefined) updateValues.confidenceScore = d.confidenceScore;
  if (d.rationale !== undefined) updateValues.rationale = d.rationale;

  // Re-check the ever-settled lock in the UPDATE itself so a settle landing
  // between the read above and this write cannot let a rationale/confidence
  // edit slip through.
  const lockGuard = lockedFieldEdit
      ? and(
          eq(parlaysTable.status, "pending"),
          isNull(parlaysTable.settledAt),
          isNull(parlaysTable.firstSettledAt),
        )
      : undefined;
  const [updated] = await db
    .update(parlaysTable)
    .set(updateValues)
    .where(and(eq(parlaysTable.id, params.data.id), lockGuard))
    .returning();
  if (!updated) {
    if (lockedFieldEdit) {
      res.status(409).json({
        error: "ever_settled_locked",
        message:
          "This parlay has already been settled once: its stake, rationale, and confidence are permanently locked. Add an append-only correction note instead of rewriting it.",
      });
    } else {
      res.status(404).json({ error: "Parlay not found" });
    }
    return;
  }
  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, updated.userId));
  res.json(await formatParlay(updated, user?.displayName ?? "Unknown", updated.userId));
});

// POST /parlays/:id/corrections — append a correction note to an
// ever-settled parlay. Owner-only. This is the only correction path for the
// locked rationale/confidence record: notes are appended with a timestamp
// and are never edited or deleted through the API.
router.post("/parlays/:id/corrections", requireProfile, async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const id = parseInt(raw, 10);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: "Invalid parlay id" });
    return;
  }
  const note = typeof req.body?.note === "string" ? req.body.note.trim() : "";
  if (note.length === 0 || note.length > 1000) {
    res.status(400).json({ error: "Correction note must be between 1 and 1000 characters" });
    return;
  }
  const [existing] = await db.select().from(parlaysTable).where(eq(parlaysTable.id, id));
  if (!existing) {
    res.status(404).json({ error: "Parlay not found" });
    return;
  }
  if (existing.userId !== req.currentUser!.id) {
    res.status(403).json({ error: "You can only add correction notes to your own parlays" });
    return;
  }
  if ((existing.correctionNotes ?? []).length >= 100) {
    res.status(409).json({ error: "Correction history is full for this parlay" });
    return;
  }
  if (existing.firstSettledAt == null && existing.settledAt == null && existing.status === "pending") {
    const ledgerAt = await earliestSettlementLedgerAt(existing.userId, existing.id);
    if (ledgerAt) {
      await db
        .update(parlaysTable)
        .set({ firstSettledAt: ledgerAt })
        .where(and(eq(parlaysTable.id, existing.id), isNull(parlaysTable.firstSettledAt)));
    }
  }
  const [updated] = await db
    .update(parlaysTable)
    .set({
      correctionNotes: sql`coalesce(${parlaysTable.correctionNotes}, '[]'::jsonb) || jsonb_build_array(jsonb_build_object('note', ${note}::text, 'createdAt', to_char(clock_timestamp() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')))`,
    })
    .where(
      and(
        eq(parlaysTable.id, id),
        eq(parlaysTable.userId, req.currentUser!.id),
        or(
          isNotNull(parlaysTable.firstSettledAt),
          isNotNull(parlaysTable.settledAt),
          sql`${parlaysTable.status} <> 'pending'`,
        ),
        sql`jsonb_array_length(coalesce(${parlaysTable.correctionNotes}, '[]'::jsonb)) < 100`,
      ),
    )
    .returning();
  if (!updated) {
    res.status(409).json({
      error: "Correction notes are for parlays that have been settled at least once; edit the rationale directly while the parlay is still pending.",
    });
    return;
  }
  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, updated.userId));
  res.status(201).json(await formatParlay(updated, user?.displayName ?? "Unknown", updated.userId));
});

// PATCH /parlays/:id/legs/:legId — correct a pending parlay leg's odds.
//
// Rows saved before the dead-zone guard existed can carry impossible American
// odds (abs(odds) < 100). Only the owner knows the real price, so this lets
// them fix a single leg without rebuilding the whole parlay. The parlay's
// combined odds and potential payout are recomputed from ALL legs (math
// mirrors POST /parlays and scripts/src/audit-dead-zone-odds.ts).
//
// Settled parlays are intentionally rejected with 409: their actual payout is
// already part of the bankroll ledger, so rewriting leg odds after settlement
// would desync the recorded payout from the money that moved.
router.patch("/parlays/:id/legs/:legId", requireProfile, async (req, res): Promise<void> => {
  const rawId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const rawLegId = Array.isArray(req.params.legId) ? req.params.legId[0] : req.params.legId;
  const params = UpdateParlayLegParams.safeParse({
    id: parseInt(rawId, 10),
    legId: parseInt(rawLegId, 10),
  });
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const parsed = UpdateParlayLegBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const newOdds = parsed.data.odds;
  if (!isValidAmericanOdds(newOdds)) {
    res.status(400).json({ error: `${INVALID_ODDS_MESSAGE} (got ${newOdds})` });
    return;
  }

  const [parlay] = await db.select().from(parlaysTable).where(eq(parlaysTable.id, params.data.id));
  if (!parlay) {
    res.status(404).json({ error: "Parlay not found" });
    return;
  }
  if (parlay.userId !== req.currentUser!.id) {
    res.status(403).json({ error: "You can only edit your own parlays" });
    return;
  }
  if (
    parlay.status !== "pending" || parlay.settledAt != null || parlay.firstSettledAt != null ||
    (await earliestSettlementLedgerAt(parlay.userId, parlay.id)) != null
  ) {
    res.status(409).json({
      error: "ever_settled_locked",
      message:
        "This parlay has already been settled once, so its legs are permanently locked. Unsettling reopens the result only; add an append-only correction note instead.",
    });
    return;
  }

  const legs = await db
    .select()
    .from(parlayLegsTable)
    .where(eq(parlayLegsTable.parlayId, params.data.id));
  const targetLeg = legs.find((l) => l.id === params.data.legId);
  if (!targetLeg) {
    res.status(404).json({ error: "Leg not found on this parlay" });
    return;
  }

  // Recompute combined odds and payout from all legs with the corrected price.
  const legOddsArr = legs.map((l) => (l.id === targetLeg.id ? newOdds : l.odds));
  const combinedOdds = combineAmerican(legOddsArr);
  const combinedDecimal = combineDecimalExact(legOddsArr);
  const payout = calcParlayPayout(combinedDecimal, Number(parlay.stake));

  // Same storage bounds as POST /parlays (int4 odds, numeric(12,2) payout).
  const INT4_MAX = 2147483647;
  const MAX_PAYOUT = 9_999_999_999.99;
  if (!Number.isFinite(combinedOdds) || Math.abs(combinedOdds) > INT4_MAX || payout > MAX_PAYOUT) {
    res.status(400).json({
      error:
        "With these odds the combined parlay odds become too large to store. Double-check the corrected price.",
    });
    return;
  }

  // Update the leg and the parlay's derived numbers atomically so a crash
  // can't leave the combined odds out of sync with the legs. The parlay
  // write re-checks pending status so a settle landing mid-request can't
  // have its ledger-recorded numbers overwritten (no row -> rollback).
  let updated: typeof parlaysTable.$inferSelect;
  try {
    updated = await db.transaction(async (tx) => {
      const [updatedParlay] = await tx
        .update(parlaysTable)
        .set({
          odds: combinedOdds,
          potentialPayout: String(payout.toFixed(2)),
        })
        .where(
          and(
            eq(parlaysTable.id, params.data.id),
            eq(parlaysTable.status, "pending"),
            isNull(parlaysTable.settledAt),
            isNull(parlaysTable.firstSettledAt),
          ),
        )
        .returning();
      if (!updatedParlay) {
        throw Object.assign(
          new Error(
            "This parlay has already been settled once, so its legs are permanently locked. Add an append-only correction note instead.",
          ),
          { statusCode: 409 },
        );
      }
      await tx
        .update(parlayLegsTable)
        .set({ odds: newOdds })
        .where(and(eq(parlayLegsTable.id, targetLeg.id), eq(parlayLegsTable.parlayId, params.data.id)));
      return updatedParlay;
    });
  } catch (err) {
    const statusCode = (err as { statusCode?: number }).statusCode;
    if (statusCode === 409) {
      res.status(409).json({ error: (err as Error).message });
      return;
    }
    throw err;
  }

  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, updated.userId));
  res.json(await formatParlay(updated, user?.displayName ?? "Unknown", updated.userId));
});

// POST /parlays/:id/recompute-odds — for parlays whose stored combined odds
// are wrong (e.g. a dead-zone price) while every leg is valid. Owner-only,
// pending-only; recomputes exactly like a leg correction does.
router.post("/parlays/:id/recompute-odds", requireProfile, async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const params = RecomputeParlayOddsParams.safeParse({ id: parseInt(raw, 10) });
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const [parlay] = await db.select().from(parlaysTable).where(eq(parlaysTable.id, params.data.id));
  if (!parlay) {
    res.status(404).json({ error: "Parlay not found" });
    return;
  }
  if (parlay.userId !== req.currentUser!.id) {
    res.status(403).json({ error: "You can only edit your own parlays" });
    return;
  }
  if (
    parlay.status !== "pending" || parlay.settledAt != null || parlay.firstSettledAt != null ||
    (await earliestSettlementLedgerAt(parlay.userId, parlay.id)) != null
  ) {
    res.status(409).json({
      error: "ever_settled_locked",
      message:
        "This parlay has already been settled once, so its odds are permanently locked. Add an append-only correction note instead.",
    });
    return;
  }

  const legs = await db
    .select()
    .from(parlayLegsTable)
    .where(eq(parlayLegsTable.parlayId, params.data.id));
  if (legs.length === 0) {
    res.status(400).json({ error: "This parlay has no legs to recompute from." });
    return;
  }
  const invalidLegs = legs.filter((l) => !isValidAmericanOdds(l.odds));
  if (invalidLegs.length > 0) {
    res.status(400).json({
      error: `${invalidLegs.length === 1 ? "One leg still carries" : `${invalidLegs.length} legs still carry`} odds that aren't a real American price. Correct the flagged legs first — the combined odds recompute automatically with each correction.`,
    });
    return;
  }

  const legOddsArr = legs.map((l) => l.odds);
  const combinedOdds = combineAmerican(legOddsArr);
  const combinedDecimal = combineDecimalExact(legOddsArr);
  const payout = calcParlayPayout(combinedDecimal, Number(parlay.stake));

  // Same storage bounds as POST /parlays (int4 odds, numeric(12,2) payout).
  const INT4_MAX = 2147483647;
  const MAX_PAYOUT = 9_999_999_999.99;
  if (!Number.isFinite(combinedOdds) || Math.abs(combinedOdds) > INT4_MAX || payout > MAX_PAYOUT) {
    res.status(400).json({
      error: "The recomputed combined odds are too large to store. Double-check the leg prices.",
    });
    return;
  }

  // Enforce pending-only in the write itself, not just the pre-check — a
  // settle landing between the read and this update must not overwrite a
  // now-settled parlay's numbers (they're part of the bankroll ledger).
  const [updated] = await db
    .update(parlaysTable)
    .set({ odds: combinedOdds, potentialPayout: String(payout.toFixed(2)) })
    .where(
      and(
        eq(parlaysTable.id, params.data.id),
        eq(parlaysTable.status, "pending"),
        isNull(parlaysTable.settledAt),
        isNull(parlaysTable.firstSettledAt),
      ),
    )
    .returning();
  if (!updated) {
    res.status(409).json({
      error:
        "This parlay was settled while the recompute was in flight — its recorded payout is part of the bankroll ledger and can no longer change.",
    });
    return;
  }

  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, updated.userId));
  res.json(await formatParlay(updated, user?.displayName ?? "Unknown", updated.userId));
});

// DELETE /parlays/:id
router.delete("/parlays/:id", requireProfile, async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const params = DeleteParlayParams.safeParse({ id: parseInt(raw, 10) });
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const [owned] = await db.select().from(parlaysTable).where(eq(parlaysTable.id, params.data.id));
  if (!owned) {
    res.status(404).json({ error: "Parlay not found" });
    return;
  }
  if (owned.userId !== req.currentUser!.id) {
    res.status(403).json({ error: "You can only delete your own parlays" });
    return;
  }
  // Delete-relog is grade-washing: ever-settled parlays stay on the tape
  // permanently, including after unsettle. Legacy rows prove it via ledger.
  const everSettled =
    owned.status !== "pending" ||
    owned.settledAt != null ||
    owned.firstSettledAt != null ||
    (await earliestSettlementLedgerAt(owned.userId, owned.id)) != null;
  if (everSettled) {
    res.status(409).json({
      error: "ever_settled_locked",
      message: "This parlay has already been settled once, so it stays on your tape permanently. Unsettling reopens the result only; add an append-only correction note instead of deleting and re-logging.",
    });
    return;
  }
  // Delete the parlay (and its legs) and reverse any bankroll impact
  // atomically so a deleted settled parlay can't leave ghost money in the ledger.
  //
  // Ledger convention (see transactionsTable schema): the ledger is
  // append-only and `balanceAfter` is a point-in-time snapshot. Rows recorded
  // between the original settle and this deletion keep their snapshots; the
  // appended "adjustment" row preserves the chain invariant
  // balanceAfter[n] = balanceAfter[n-1] + amount[n] for every row.
  const deleted = await db.transaction(async (tx) => {
    await lockUserLedger(tx, owned.userId);
    const [deletedParlay] = await tx
      .delete(parlaysTable)
      .where(
        and(
          eq(parlaysTable.id, params.data.id),
          eq(parlaysTable.status, "pending"),
          isNull(parlaysTable.settledAt),
          isNull(parlaysTable.firstSettledAt),
        ),
      )
      .returning();
    if (!deletedParlay) return "locked" as const;
    await tx.delete(parlayLegsTable).where(eq(parlayLegsTable.parlayId, params.data.id));

    // Find ledger entries tied to this parlay and reverse their net impact.
    const linkedTxs = await tx
      .select()
      .from(transactionsTable)
      .where(
        and(
          eq(transactionsTable.referenceId, deletedParlay.id),
          eq(transactionsTable.referenceType, "parlay"),
          eq(transactionsTable.userId, deletedParlay.userId)
        )
      );
    const netImpact = linkedTxs.reduce((sum, t) => sum + Number(t.amount), 0);

    if (linkedTxs.length > 0 && netImpact !== 0) {
      const lastTx = await tx
        .select()
        .from(transactionsTable)
        .where(eq(transactionsTable.userId, deletedParlay.userId))
        .orderBy(desc(transactionsTable.createdAt), desc(transactionsTable.id))
        .limit(1);
      const currentBalance = lastTx.length > 0 ? Number(lastTx[0].balanceAfter) : Number(
        (await tx.select().from(usersTable).where(eq(usersTable.id, deletedParlay.userId)))[0]?.startingBankroll ?? 0
      );
      await tx.insert(transactionsTable).values({
        userId: deletedParlay.userId,
        type: "adjustment",
        amount: String((-netImpact).toFixed(2)),
        balanceAfter: String((currentBalance - netImpact).toFixed(2)),
        referenceId: deletedParlay.id,
        referenceType: "parlay",
        note: `Reversal: deleted parlay ${deletedParlay.name}`,
        // Stamped inside the ledger lock with the DB clock (default now() is
        // tx-start time, which can misorder rows for lock waiters; JS clocks
        // can skew across instances).
        createdAt: sql`clock_timestamp()`,
      });
    }

    return deletedParlay;
  });
  if (deleted === "locked") {
    res.status(409).json({
      error: "ever_settled_locked",
      message: "This parlay has already been settled once, so it stays on your tape permanently. Add an append-only correction note instead of deleting and re-logging.",
    });
    return;
  }
  if (!deleted) {
    res.status(404).json({ error: "Parlay not found" });
    return;
  }
  res.sendStatus(204);
});

// PATCH /parlays/:id/settle
router.patch("/parlays/:id/settle", requireProfile, async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const params = SettleParlayParams.safeParse({ id: parseInt(raw, 10) });
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const parsed = SettleParlayBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const { status, postGameReview, legResults, actualPayoutOverride, reasoningQuality, whatHappened, missReason } = parsed.data;
  const [existing] = await db.select().from(parlaysTable).where(eq(parlaysTable.id, params.data.id));
  if (!existing) {
    res.status(404).json({ error: "Parlay not found" });
    return;
  }
  if (existing.userId !== req.currentUser!.id) {
    res.status(403).json({ error: "You can only settle your own parlays" });
    return;
  }
  if (existing.status !== "pending" || existing.settledAt != null) {
    res.status(409).json({ error: `Parlay is already settled (status: ${existing.status})` });
    return;
  }

  // Full legs are needed twice: to validate legResults ownership, and to
  // work out which legs still count toward the payout after pushes/voids.
  const ownLegs = await db
    .select()
    .from(parlayLegsTable)
    .where(eq(parlayLegsTable.parlayId, params.data.id));

  // Verify every legId in legResults belongs to this parlay before touching
  // anything — a stray legId must never mutate another parlay's legs.
  if (legResults && legResults.length > 0) {
    const ownLegIds = new Set(ownLegs.map((l) => l.id));
    const foreignLegIds = (legResults as Array<{ legId: number }>)
      .map((lr) => lr.legId)
      .filter((legId) => !ownLegIds.has(legId));
    if (foreignLegIds.length > 0) {
      res.status(400).json({
        error: `legResults contains leg IDs that do not belong to this parlay: ${foreignLegIds.join(", ")}`,
      });
      return;
    }

    // Reject duplicate legIds — two entries for the same leg are ambiguous.
    const seenLegIds = new Set<number>();
    for (const lr of legResults as Array<{ legId: number }>) {
      if (seenLegIds.has(lr.legId)) {
        res.status(400).json({
          error: `legResults contains duplicate entries for leg ${lr.legId}`,
        });
        return;
      }
      seenLegIds.add(lr.legId);
    }

    // Cross-check the parlay status against the provided leg results so a
    // parlay can never be recorded as "won" while its own legs say it lost
    // (or vice versa). Partial legResults are intentionally allowed — legs
    // not listed simply keep their current status — so the "lost" check only
    // fires when every leg's result was provided (an unlisted leg could be
    // the losing one).
    const legStatuses = (legResults as Array<{ status: string }>).map((lr) => lr.status);
    const hasLostLeg = legStatuses.includes("lost");
    if ((status === "won" || status === "push" || status === "void") && hasLostLeg) {
      res.status(400).json({
        error: `Parlay cannot be settled as "${status}" when legResults marks a leg as lost. A lost leg means the parlay is lost.`,
      });
      return;
    }
    if (status === "lost" && legResults.length === ownLegIds.size && !hasLostLeg) {
      res.status(400).json({
        error: `Parlay cannot be settled as "lost" when every leg result is ${[...new Set(legStatuses)].map((s) => `"${s}"`).join("/")}. At least one leg must be lost.`,
      });
      return;
    }
  }

  let actualPayout: number;
  if (status === "won") {
    // Pushed/voided legs come off the ticket the way books settle it: the
    // parlay pays from the combined odds of the remaining legs only. Legs
    // not listed in legResults keep their stored status (pending counts as
    // still on the ticket — a won parlay implies its unlisted legs won).
    const resultByLegId = new Map(
      ((legResults ?? []) as Array<{ legId: number; status: string }>).map((lr) => [lr.legId, lr.status]),
    );
    const effectiveLegs = ownLegs.map((l) => ({
      odds: l.odds,
      status: resultByLegId.get(l.id) ?? l.status,
    }));
    const remainingOdds = activeLegOdds(effectiveLegs);
    if (remainingOdds.length === 0) {
      res.status(400).json({
        error:
          'Every leg pushed or voided, so there is nothing left to win — settle this parlay as "push" to get the stake back.',
      });
      return;
    }
    const reduced = remainingOdds.length < effectiveLegs.length;
    if (actualPayoutOverride != null) {
      actualPayout = actualPayoutOverride;
    } else if (reduced) {
      actualPayout = calcParlayPayout(combineDecimalExact(remainingOdds), Number(existing.stake));
    } else {
      // No legs removed — keep the stored payout exactly as quoted at bet time.
      actualPayout = Number(existing.potentialPayout);
    }
  } else if (status === "push" || status === "void") {
    actualPayout = Number(existing.stake);
  } else {
    actualPayout = 0;
  }

  // Perform the parlay update, leg updates, and the bankroll ledger insert
  // atomically so a mid-settle crash can't leave the parlay settled without
  // the balance moving.
  const settledNow = new Date();
  const firstSettledAt =
    existing.firstSettledAt ??
    (await earliestSettlementLedgerAt(existing.userId, existing.id)) ??
    settledNow;
  let updated: typeof parlaysTable.$inferSelect;
  try {
    updated = await db.transaction(async (tx) => {
    await lockUserLedger(tx, existing.userId);
    // The write re-checks pending status so two concurrent settles can never
    // both land (a double ledger entry would corrupt the bankroll).
    const [updatedParlay] = await tx
      .update(parlaysTable)
      .set({
        status,
        actualPayout: String(actualPayout.toFixed(2)),
        postGameReview: postGameReview ?? null,
        reasoningQuality: reasoningQuality ?? null,
        whatHappened: whatHappened ?? null,
        missReason: missReason ?? null,
        settledAt: settledNow,
        firstSettledAt, 
      })
      .where(and(eq(parlaysTable.id, params.data.id), eq(parlaysTable.status, "pending"), isNull(parlaysTable.settledAt)))
      .returning();
    if (!updatedParlay) {
      throw Object.assign(new Error("Parlay was already settled by another request."), { statusCode: 409 });
    }

    // Update leg statuses if provided
    if (legResults && legResults.length > 0) {
      for (const lr of legResults as Array<{ legId: number; status: string }>) {
        // Scope the update to this parlay so a stray legId can never touch
        // another parlay's legs; a non-matching row aborts the transaction.
        const updatedLegs = await tx
          .update(parlayLegsTable)
          .set({ status: lr.status })
          .where(and(eq(parlayLegsTable.id, lr.legId), eq(parlayLegsTable.parlayId, params.data.id)))
          .returning({ id: parlayLegsTable.id });
        if (updatedLegs.length === 0) {
          throw Object.assign(new Error(`Leg ${lr.legId} does not belong to parlay ${params.data.id}`), {
            statusCode: 400,
          });
        }
      }
    }

    // Record transaction
    const txRows = await tx
      .select()
      .from(transactionsTable)
      .where(eq(transactionsTable.userId, existing.userId))
      .orderBy(desc(transactionsTable.createdAt), desc(transactionsTable.id))
      .limit(1);
    const currentBalance = txRows.length > 0 ? Number(txRows[0].balanceAfter) : Number(
      (await tx.select().from(usersTable).where(eq(usersTable.id, existing.userId)))[0]?.startingBankroll ?? 0
    );

    const profit = actualPayout - Number(existing.stake);
    const newBalance = currentBalance + profit;
    const txType = status === "won" ? "bet_win"
      : status === "push" ? "bet_push"
      : status === "void" ? "bet_void"
      : "bet_loss";
    const txNote = status === "won" ? `Won parlay: ${existing.name}`
      : status === "push" ? `Push parlay: ${existing.name}`
      : status === "void" ? `Void parlay: ${existing.name}`
      : `Lost parlay: ${existing.name}`;

    await tx.insert(transactionsTable).values({
      userId: existing.userId,
      type: txType,
      amount: String(profit.toFixed(2)),
      balanceAfter: String(newBalance.toFixed(2)),
      referenceId: existing.id,
      referenceType: "parlay",
      note: txNote,
      // Stamped inside the ledger lock with the DB clock (default now() is
      // tx-start time, which can misorder rows for lock waiters; JS clocks
      // can skew across instances).
      createdAt: sql`clock_timestamp()`,
    });

    return updatedParlay;
    });
  } catch (err) {
    const statusCode = (err as { statusCode?: number }).statusCode;
    if (statusCode === 400 || statusCode === 409) {
      res.status(statusCode).json({ error: (err as Error).message });
      return;
    }
    throw err;
  }

  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, updated.userId));
  res.json(await formatParlay(updated, user?.displayName ?? "Unknown", updated.userId));
});

// POST /parlays/:id/unsettle — reopen a settled parlay so a wrong result can
// be fixed. Owner-only. Appends a compensating ledger adjustment reversing
// the settlement's net impact (the ledger is append-only — recorded rows are
// never rewritten), returns the parlay AND its legs to pending, so the
// normal settle flow can run again with the right result.
router.post("/parlays/:id/unsettle", requireProfile, async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const params = UnsettleParlayParams.safeParse({ id: parseInt(raw, 10) });
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const [existing] = await db.select().from(parlaysTable).where(eq(parlaysTable.id, params.data.id));
  if (!existing) {
    res.status(404).json({ error: "Parlay not found" });
    return;
  }
  if (existing.userId !== req.currentUser!.id) {
    res.status(403).json({ error: "You can only reopen your own parlays" });
    return;
  }

  let reopened: typeof parlaysTable.$inferSelect;
  try {
    reopened = await db.transaction(async (tx) => {
      await lockUserLedger(tx, existing.userId);
      // The WHERE re-checks settled state so a concurrent unsettle (or a
      // racing settle) can never double-append the reversal.
      const [updatedParlay] = await tx
        .update(parlaysTable)
        .set({
          status: "pending",
          actualPayout: null,
          settledAt: null,
          // Preserve the ever-settled lock. Legacy rows settled before
          // firstSettledAt existed backfill from their settledAt here, the
          // last moment before it is cleared.
          firstSettledAt: sql`coalesce(${parlaysTable.firstSettledAt}, ${parlaysTable.settledAt}, clock_timestamp())`,
        })
        .where(and(eq(parlaysTable.id, params.data.id), isNotNull(parlaysTable.settledAt)))
        .returning();
      if (!updatedParlay) {
        throw Object.assign(new Error("This parlay isn't settled — there's nothing to reopen."), { statusCode: 409 });
      }

      // Legs go back to pending too — the re-settle records fresh outcomes,
      // and stale leg results would pre-fill the wrong ones.
      await tx
        .update(parlayLegsTable)
        .set({ status: "pending" })
        .where(eq(parlayLegsTable.parlayId, updatedParlay.id));

      // Reverse the settlement's net ledger impact with a compensating
      // adjustment, exactly like deletion does.
      const linkedTxs = await tx
        .select()
        .from(transactionsTable)
        .where(
          and(
            eq(transactionsTable.referenceId, updatedParlay.id),
            eq(transactionsTable.referenceType, "parlay"),
            eq(transactionsTable.userId, updatedParlay.userId)
          )
        );
      const netImpact = linkedTxs.reduce((sum, t) => sum + Number(t.amount), 0);
      if (linkedTxs.length > 0 && netImpact !== 0) {
        const lastTx = await tx
          .select()
          .from(transactionsTable)
          .where(eq(transactionsTable.userId, updatedParlay.userId))
          .orderBy(desc(transactionsTable.createdAt), desc(transactionsTable.id))
          .limit(1);
        const currentBalance = lastTx.length > 0 ? Number(lastTx[0].balanceAfter) : Number(
          (await tx.select().from(usersTable).where(eq(usersTable.id, updatedParlay.userId)))[0]?.startingBankroll ?? 0
        );
        await tx.insert(transactionsTable).values({
          userId: updatedParlay.userId,
          type: "adjustment",
          amount: String((-netImpact).toFixed(2)),
          balanceAfter: String((currentBalance - netImpact).toFixed(2)),
          referenceId: updatedParlay.id,
          referenceType: "parlay",
          note: `Reversal: reopened parlay ${updatedParlay.name}`,
          // Stamped inside the ledger lock with the DB clock (default now() is
          // tx-start time, which can misorder rows for lock waiters; JS clocks
          // can skew across instances).
          createdAt: sql`clock_timestamp()`,
        });
      }
      return updatedParlay;
    });
  } catch (err) {
    const statusCode = (err as { statusCode?: number }).statusCode;
    if (statusCode === 409) {
      res.status(409).json({ error: (err as Error).message });
      return;
    }
    throw err;
  }

  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, reopened.userId));
  res.json(await formatParlay(reopened, user?.displayName ?? "Unknown", reopened.userId));
});

export default router;
