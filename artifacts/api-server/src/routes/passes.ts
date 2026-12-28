import { Router, type IRouter } from "express";
import { eq, desc, and, gte, inArray } from "drizzle-orm";
import { db, consideredPassesTable, usersTable } from "@workspace/db";
import {
  ListPassesQueryParams,
  CreatePassBody,
  GetPassParams,
  SharePassParams,
  SharePassBody,
} from "@workspace/api-zod";
import { requireProfile } from "../middlewares/auth";
import { userScopeCondition, getSocialUsers, userInSocialScope } from "../lib/scope";
import { clampPageSize } from "../lib/search";
import { crewSortError } from "../lib/crewOrdering";
import {
  formatPass,
  validatePassInput,
  passDedupeKey,
  PASS_DAILY_CAP,
} from "../lib/passes";

const router: IRouter = Router();

// GET /passes — crew-scoped pass receipts, newest first. Amounts do not
// exist on a pass; rationale and the if-then rule stay private unless
// the owner shared them (see formatPass).
router.get("/passes", async (req, res): Promise<void> => {
  const sortError = crewSortError(req.query as Record<string, unknown>);
  if (sortError) { res.status(400).json({ error: sortError }); return; }
  const query = ListPassesQueryParams.safeParse(req.query);
  if (!query.success) {
    res.status(400).json({ error: query.error.message });
    return;
  }
  const { userId, limit, offset } = query.data;
  const socialUsers = await getSocialUsers(req);
  if (userId != null && !socialUsers.some((u) => u.id === userId)) {
    res.status(404).json({ error: "User not found" });
    return;
  }
  if (socialUsers.length === 0) {
    res.json([]);
    return;
  }
  const conditions = [userScopeCondition(req)];
  if (userId != null) conditions.push(eq(consideredPassesTable.userId, userId));
  else conditions.push(inArray(consideredPassesTable.userId, socialUsers.map((u) => u.id)));

  const rows = await db
    .select({ pass: consideredPassesTable, user: usersTable })
    .from(consideredPassesTable)
    .innerJoin(usersTable, eq(consideredPassesTable.userId, usersTable.id))
    .where(and(...conditions))
    .orderBy(desc(consideredPassesTable.createdAt), desc(consideredPassesTable.id))
    .limit(clampPageSize(limit, 50))
    .offset(Math.max(0, offset ?? 0));

  res.json(rows.map(({ pass, user }) => formatPass(pass, user?.displayName ?? "Unknown", req.currentUser?.id)));
});

// POST /passes — lock a considered pass before the event starts.
// Immutable once locked: there is no edit, delete, settle, or outcome
// endpoint, so a pass can never be rewritten after the result or turned
// into a would-have-won chase. The only later change is the owner
// choosing to share (or unshare) their own words.
router.post("/passes", requireProfile, async (req, res): Promise<void> => {
  const parsed = CreatePassBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const d = parsed.data;
  const now = new Date();
  const validationError = validatePassInput(d, now);
  if (validationError) {
    res.status(400).json({ error: validationError });
    return;
  }

  const me = req.currentUser!.id;
  // Anti pass-farming, part 1: daily cap. A pass is a considered
  // decision, not a volume badge.
  const dayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const todays = await db
    .select({ id: consideredPassesTable.id })
    .from(consideredPassesTable)
    .where(and(eq(consideredPassesTable.userId, me), gte(consideredPassesTable.createdAt, dayStart)));
  if (todays.length >= PASS_DAILY_CAP) {
    res.status(429).json({
      error: `Pass receipts cap at ${PASS_DAILY_CAP} a day so they stay considered decisions, not farmed status. Your locked passes still count.`,
    });
    return;
  }

  // Anti pass-farming, part 2: one receipt per considered bet. The same
  // event + pick on the same start day is the same decision.
  const key = passDedupeKey(d);
  const mine = await db
    .select()
    .from(consideredPassesTable)
    .where(eq(consideredPassesTable.userId, me));
  if (mine.some((p) => passDedupeKey(p) === key)) {
    res.status(409).json({
      error: "You already locked a pass on this considered bet. One receipt per decision; it already counts.",
    });
    return;
  }

  const [pass] = await db
    .insert(consideredPassesTable)
    .values({
      userId: me,
      sport: d.sport.trim(),
      event: d.event.trim(),
      betType: d.betType,
      pickConsidered: d.pickConsidered.trim(),
      oddsConsidered: d.oddsConsidered,
      eventStartsAt: new Date(d.eventStartsAt),
      passReason: d.passReason,
      ifThenRule: d.ifThenRule.trim(),
      rationale: d.rationale?.trim() ? d.rationale.trim() : null,
      rationaleShared: d.rationaleShared ?? false,
    })
    .returning();

  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, pass.userId));
  res.status(201).json(formatPass(pass, user?.displayName ?? "Unknown", pass.userId));
});

// GET /passes/:id
router.get("/passes/:id", async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const params = GetPassParams.safeParse({ id: parseInt(raw, 10) });
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const rows = await db
    .select({ pass: consideredPassesTable, user: usersTable })
    .from(consideredPassesTable)
    .innerJoin(usersTable, eq(consideredPassesTable.userId, usersTable.id))
    .where(and(eq(consideredPassesTable.id, params.data.id), userScopeCondition(req)));
  if (rows.length === 0 || !(await userInSocialScope(req, rows[0].pass.userId))) {
    // Out-of-crew passes read as "not found" — never confirm they exist.
    res.status(404).json({ error: "Pass not found" });
    return;
  }
  res.json(formatPass(rows[0].pass, rows[0].user?.displayName ?? "Unknown", req.currentUser?.id));
});

// PATCH /passes/:id/share — owner-only toggle for sharing their own
// rationale and if-then rule with the crew. Nothing else about a locked
// pass can change.
router.patch("/passes/:id/share", requireProfile, async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const params = SharePassParams.safeParse({ id: parseInt(raw, 10) });
  const body = SharePassBody.safeParse(req.body);
  if (!params.success || !body.success) {
    res.status(400).json({ error: "rationaleShared must be true or false." });
    return;
  }
  const [existing] = await db
    .select()
    .from(consideredPassesTable)
    .where(eq(consideredPassesTable.id, params.data.id))
    .limit(1);
  if (!existing || existing.userId !== req.currentUser!.id) {
    res.status(404).json({ error: "Pass not found" });
    return;
  }
  const [pass] = await db
    .update(consideredPassesTable)
    .set({ rationaleShared: body.data.rationaleShared })
    .where(eq(consideredPassesTable.id, params.data.id))
    .returning();
  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, pass.userId));
  res.json(formatPass(pass, user?.displayName ?? "Unknown", pass.userId));
});

export default router;
