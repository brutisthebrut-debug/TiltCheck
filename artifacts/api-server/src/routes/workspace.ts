import { Router, type IRouter } from "express";
import { eq, inArray } from "drizzle-orm";
import { db, betsTable, parlaysTable, userBadgesTable, consideredPassesTable } from "@workspace/db";
import { GetWorkspaceLeaderboardQueryParams, CompareWorkspaceMembersQueryParams } from "@workspace/api-zod";
import { isValidAmericanOdds } from "../lib/odds";
import { BADGE_DEFINITIONS } from "../lib/badges";
import { requireProfile } from "../middlewares/auth";
import { userScopeCondition, getSocialUsers } from "../lib/scope";
import { crewSortError } from "../lib/crewOrdering";

const router: IRouter = Router();

// Explicit column sets for the board queries. Selecting whole rows pulled
// every bet/parlay/badge in the database (including rationale and correction
// history the board never shows) and filtered in JS; on the free tier that
// full scan is what made the demo leaderboard time out. Scope in SQL, fetch
// only what the board renders.
const boardBetColumns = {
  userId: betsTable.userId,
  sport: betsTable.sport,
  odds: betsTable.odds,
  status: betsTable.status,
  confidenceScore: betsTable.confidenceScore,
  reasoningQuality: betsTable.reasoningQuality,
  whatHappened: betsTable.whatHappened,
  missReason: betsTable.missReason,
  settledAt: betsTable.settledAt,
};
const boardParlayColumns = {
  userId: parlaysTable.userId,
  odds: parlaysTable.odds,
  status: parlaysTable.status,
  confidenceScore: parlaysTable.confidenceScore,
  reasoningQuality: parlaysTable.reasoningQuality,
  whatHappened: parlaysTable.whatHappened,
  missReason: parlaysTable.missReason,
  settledAt: parlaysTable.settledAt,
};

// ── Decision-quality metrics ────────────────────────────────────────────────
// The board shouldn't only celebrate whoever ran hottest — these three numbers
// measure the decisions, not the results. Shared by the leaderboard and the
// head-to-head so the two views can never disagree.
type JournaledPlay = {
  status: string;
  confidenceScore: number;
  reasoningQuality: string | null;
  whatHappened: string | null;
  missReason: string | null;
};

export function computeDecisionQuality(settled: JournaledPlay[]): {
  calibrationScore: number | null;
  postmortemRate: number | null;
  soundRate: number | null;
} {
  // Calibration: confidence/10 read as an implied win probability, scored
  // Brier-style against won/lost outcomes (pushes prove nothing either way).
  const decided = settled.filter((p) => p.status === "won" || p.status === "lost");
  let calibrationScore: number | null = null;
  if (decided.length > 0) {
    const brier =
      decided.reduce((acc, p) => {
        const predicted = p.confidenceScore / 10;
        const outcome = p.status === "won" ? 1 : 0;
        return acc + (predicted - outcome) ** 2;
      }, 0) / decided.length;
    calibrationScore = Math.round((1 - brier) * 1000) / 10;
  }

  // Post-mortem completion: a settled play counts as reviewed once the bettor
  // graded the reasoning, named a miss reason, or wrote what happened — the
  // same definition the lesson library uses.
  const reviewed = settled.filter(
    (p) =>
      p.reasoningQuality != null ||
      (p.missReason != null && p.missReason !== "na") ||
      (p.whatHappened != null && p.whatHappened.trim() !== ""),
  );
  const postmortemRate =
    settled.length > 0 ? Math.round((reviewed.length / settled.length) * 1000) / 10 : null;

  // Sound-reasoning rate: of the plays they actually graded, how many they
  // called sound. Self-reported on purpose — the board keeps them honest.
  const graded = settled.filter((p) => p.reasoningQuality === "sound" || p.reasoningQuality === "flawed");
  const soundRate =
    graded.length > 0
      ? Math.round((graded.filter((p) => p.reasoningQuality === "sound").length / graded.length) * 1000) / 10
      : null;

  return { calibrationScore, postmortemRate, soundRate };
}

// GET /workspace
router.get("/workspace", async (req, res): Promise<void> => {
  // Crew-scoped: members are the viewer's active crew, not the whole world.
  const users = await getSocialUsers(req);
  const memberIds = users.map((u) => u.id);
  const betCount =
    memberIds.length === 0
      ? []
      : await db
          .select({ count: betsTable.id })
          .from(betsTable)
          .where(inArray(betsTable.userId, memberIds));

  res.json({
    id: 1,
    name: "EdgeBoard Workspace",
    members: users.map((u) => ({
      id: u.id,
      username: u.username,
      displayName: u.displayName,
      avatarColor: u.avatarColor,
      startingBankroll: req.currentUser?.id === u.id ? Number(u.startingBankroll) : null,
      createdAt: u.createdAt.toISOString(),
    })),
    totalBets: betCount.length,
    createdAt: new Date().toISOString(),
  });
});

// GET /workspace/compare — free basic process head-to-head for every member.
// Same math rules as the leaderboard so the two views can never disagree:
// settled straight bets AND parlays (won/lost/push), dead-zone-odds rows
// excluded, and the same settledAt window (week/month/all).
router.get("/workspace/compare", requireProfile, async (req, res): Promise<void> => {
  const sortError = crewSortError(req.query as Record<string, unknown>);
  if (sortError) { res.status(400).json({ error: sortError }); return; }
  const query = CompareWorkspaceMembersQueryParams.safeParse(req.query);
  if (!query.success) {
    res.status(400).json({ error: query.error.message });
    return;
  }
  const period = query.data.period ?? "all";
  const windowStart =
    period === "week"
      ? new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)
      : period === "month"
        ? new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
        : null;
  const inWindow = (settledAt: Date | null) =>
    windowStart == null || (settledAt != null && settledAt >= windowStart);
  const SETTLED = ["won", "lost", "push"];

  // Crew-scoped: the head-to-head only ever covers the active crew.
  const users = await getSocialUsers(req);

  const comparisons = await Promise.all(
    users.map(async (user) => {
      const allBets = (
        await db.select(boardBetColumns).from(betsTable).where(eq(betsTable.userId, user.id))
      ).filter((b) => isValidAmericanOdds(b.odds));
      const allParlays = (
        await db
          .select(boardParlayColumns)
          .from(parlaysTable)
          .where(eq(parlaysTable.userId, user.id))
      ).filter((p) => isValidAmericanOdds(p.odds));

      const passRows = await db
        .select({ createdAt: consideredPassesTable.createdAt })
        .from(consideredPassesTable)
        .where(eq(consideredPassesTable.userId, user.id));
      const passCount = passRows.filter((p) => inWindow(p.createdAt)).length;
      const settledBets = allBets.filter((b) => SETTLED.includes(b.status) && inWindow(b.settledAt));
      const settledParlays = allParlays.filter((p) => SETTLED.includes(p.status) && inWindow(p.settledAt));
      const settled = [...settledBets, ...settledParlays];

      const wins = settled.filter((i) => i.status === "won").length;
      const losses = settled.filter((i) => i.status === "lost").length;
      // Wins ÷ (wins + losses): pushes are money back, not losses.
      const winRate = wins + losses > 0 ? Math.round((wins / (wins + losses)) * 1000) / 10 : 0;

      const avgConfidence = allBets.length > 0
        ? Math.round(allBets.reduce((acc, b) => acc + b.confidenceScore, 0) / allBets.length * 10) / 10
        : 0;

      // Hot sport (most wins inside the window; straight bets carry the sport)
      const sportWins: Record<string, number> = {};
      settledBets.filter((b) => b.status === "won").forEach((b) => {
        sportWins[b.sport] = (sportWins[b.sport] ?? 0) + 1;
      });
      const hotSport = Object.keys(sportWins).length > 0
        ? Object.entries(sportWins).sort(([, a], [, b]) => b - a)[0][0]
        : null;

      return {
        userId: user.id,
        userName: user.displayName,
        avatarColor: user.avatarColor,
        totalBets: allBets.length + allParlays.length,
        passCount,
        decisionCount: settled.length + passCount,
        sampleN: settled.length + passCount,
        wins,
        losses,
        winRate,
        roi: null,
        totalProfit: null,
        currentBankroll: null,
        avgConfidence,
        hotSport,
        ...computeDecisionQuality(settled),
      };
    })
  );

  res.json(comparisons);
});

// GET /workspace/leaderboard — crew ranked by process over a window.
// Settled plays decide calibration; considered passes count as decisions
// beside them (passCount / decisionCount / sampleN). Pending plays
// surface as inPlayCount. Crown still needs 3+ settled plays.
// Dead-zone-odds rows are excluded exactly like the stats endpoints do.
router.get("/workspace/leaderboard", requireProfile, async (req, res): Promise<void> => {
  const sortError = crewSortError(req.query as Record<string, unknown>);
  if (sortError) { res.status(400).json({ error: sortError }); return; }
  const query = GetWorkspaceLeaderboardQueryParams.safeParse(req.query);
  if (!query.success) {
    res.status(400).json({ error: query.error.message });
    return;
  }
  const period = query.data.period ?? "all";
  const windowStart =
    period === "week"
      ? new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)
      : period === "month"
        ? new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
        : null;

  // Crew-scoped: the board ranks the viewer's active crew only.
  const users = await getSocialUsers(req);
  const scopedIds = users.map((u) => u.id);
  const allBets =
    scopedIds.length === 0
      ? []
      : (
          await db
            .select(boardBetColumns)
            .from(betsTable)
            .where(inArray(betsTable.userId, scopedIds))
        ).filter((b) => isValidAmericanOdds(b.odds));
  const allParlays =
    scopedIds.length === 0
      ? []
      : (
          await db
            .select(boardParlayColumns)
            .from(parlaysTable)
            .where(inArray(parlaysTable.userId, scopedIds))
        ).filter((p) => isValidAmericanOdds(p.odds));
  // Pass receipts in scope: counts only, never rationale or amounts
  // (amounts do not exist on a pass).
  const allPasses =
    scopedIds.length === 0
      ? []
      : await db
          .select({
            userId: consideredPassesTable.userId,
            createdAt: consideredPassesTable.createdAt,
          })
          .from(consideredPassesTable)
          .where(inArray(consideredPassesTable.userId, scopedIds));

  // Badge chips: up to 3 most recently earned per member (persisted awards
  // only — awarding itself happens on the badge-case endpoint).
  const defById = new Map(BADGE_DEFINITIONS.map((d) => [d.id, d]));
  const allBadges =
    scopedIds.length === 0
      ? []
      : await db
          .select({
            userId: userBadgesTable.userId,
            badgeId: userBadgesTable.badgeId,
            earnedAt: userBadgesTable.earnedAt,
          })
          .from(userBadgesTable)
          .where(inArray(userBadgesTable.userId, scopedIds));
  const badgesByUser = new Map<number, { id: string; name: string; emoji: string }[]>();
  for (const b of [...allBadges].sort((a, z) => z.earnedAt.getTime() - a.earnedAt.getTime())) {
    const def = defById.get(b.badgeId);
    if (!def) continue; // a retired badge id — skip rather than crash
    const list = badgesByUser.get(b.userId) ?? [];
    if (list.length < 3) {
      list.push({ id: def.id, name: def.name, emoji: def.emoji });
      badgesByUser.set(b.userId, list);
    }
  }

  const SETTLED = ["won", "lost", "push"];
  const inWindow = (settledAt: Date | null) =>
    windowStart == null || (settledAt != null && settledAt >= windowStart);

  const rows = users.map((user) => {
    const bets = allBets.filter((b) => b.userId === user.id);
    const parlays = allParlays.filter((p) => p.userId === user.id);

    // Everything settled (any time) — used for the current streak, which is
    // inherently "right now" and shouldn't reset at a window boundary.
    const settledAll = [
      ...bets.filter((b) => SETTLED.includes(b.status)),
      ...parlays.filter((p) => SETTLED.includes(p.status)),
    ].sort((a, b) => (a.settledAt?.getTime() ?? 0) - (b.settledAt?.getTime() ?? 0));

    let curWin = 0;
    let curLoss = 0;
    for (const item of settledAll) {
      if (item.status === "won") { curWin++; curLoss = 0; }
      else if (item.status === "lost") { curLoss++; curWin = 0; }
      else { curWin = 0; curLoss = 0; }
    }
    const currentStreak = curWin > 0 ? curWin : curLoss;
    const currentStreakType = curWin > 0 ? "win" : curLoss > 0 ? "loss" : "none";

    // Window-scoped settled plays decide the ranking numbers
    const settled = settledAll.filter((item) => inWindow(item.settledAt));
    const wins = settled.filter((i) => i.status === "won").length;
    const losses = settled.filter((i) => i.status === "lost").length;
    const pushes = settled.filter((i) => i.status === "push").length;

    const passCount = allPasses.filter(
      (p) => p.userId === user.id && inWindow(p.createdAt),
    ).length;

    const inPlayCount =
      bets.filter((b) => b.status === "pending").length +
      parlays.filter((p) => p.status === "pending").length;

    // Best sport = most wins inside the window (straight bets carry the sport)
    const sportWins: Record<string, number> = {};
    for (const b of bets) {
      if (b.status !== "won" || !inWindow(b.settledAt)) continue;
      sportWins[b.sport] = (sportWins[b.sport] ?? 0) + 1;
    }
    const bestSport =
      Object.keys(sportWins).length > 0
        ? Object.entries(sportWins).sort(([, a], [, b]) => b - a)[0][0]
        : null;

    // Favorite mistake = most common miss reason on losses inside the window
    const reasonCounts: Record<string, number> = {};
    for (const item of settled) {
      if (item.status !== "lost") continue;
      if (item.missReason == null || item.missReason === "na") continue;
      reasonCounts[item.missReason] = (reasonCounts[item.missReason] ?? 0) + 1;
    }
    const favoriteMistake =
      Object.keys(reasonCounts).length > 0
        ? Object.entries(reasonCounts).sort(([, a], [, b]) => b - a)[0][0]
        : null;

    return {
      userId: user.id,
      userName: user.displayName,
      avatarColor: user.avatarColor,
      wins,
      losses,
      pushes,
      settledCount: settled.length,
      passCount,
      decisionCount: settled.length + passCount,
      sampleN: settled.length + passCount,
      profit: null,
      totalWagered: null,
      roi: null,
      inPlayCount,
      currentStreak,
      currentStreakType,
      bestSport,
      favoriteMistake,
      badges: badgesByUser.get(user.id) ?? [],
      ...computeDecisionQuality(settled),
    };
  });

  // Rank by process only: calibration, review discipline, sound rate,
  // then settled sample. Profit ordering is retired, including in demo.
  rows.sort((a, b) => {
    if ((a.decisionCount > 0) !== (b.decisionCount > 0)) return a.decisionCount > 0 ? -1 : 1;
    const cal = (r: typeof a) => r.calibrationScore ?? -1;
    const pm = (r: typeof a) => r.postmortemRate ?? -1;
    const sr = (r: typeof a) => r.soundRate ?? -1;
    if (cal(a) !== cal(b)) return cal(b) - cal(a);
    if (pm(a) !== pm(b)) return pm(b) - pm(a);
    if (sr(a) !== sr(b)) return sr(b) - sr(a);
    return b.decisionCount - a.decisionCount;
  });

  res.json(rows.map((row, i) => ({
    rank: i + 1,
    ...row,
    // Money fields stay in the schema for compatibility, always null here.
    // The board cannot leak profit by value or by ordering.
    profit: null,
    totalWagered: null,
    roi: null,
  })));
});

export default router;
