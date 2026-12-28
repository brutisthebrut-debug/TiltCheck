import { isValidAmericanOdds } from "./odds";
import { addDays } from "@workspace/weeks";
import { CROWN_WINDOW_DAYS, crownEligible } from "./crewOrdering";

// Week math (UTC, Monday-start weeks) lives in @workspace/weeks — shared with
// the web app's recap teaser so the two can't drift. Re-exported here for
// convenience of recap consumers.
export { dayOf, addDays, mondayOf, lastCompletedWeekStart } from "@workspace/weeks";

// ── Recap computation ───────────────────────────────────────────────────────

type PlayRow = {
  id: number;
  userId: number;
  status: string;
  odds: number;
  stake: string | number;
  actualPayout: string | number | null;
  missReason: string | null;
  reasoningQuality?: string | null;
  confidenceScore?: number | null;
  createdAt: Date;
  settledAt: Date | null;
};

export type RecapBet = PlayRow & { pick: string; event: string; sport: string };
export type RecapParlay = PlayRow & { name: string };

export type RecapUser = { id: number; displayName: string };

/** A considered pass inside the recap week. No amount or outcome exists. */
export type RecapPass = {
  id: number;
  userId: number;
  pickConsidered: string;
  event: string;
  oddsConsidered: number;
  passReason: string;
  createdAt: Date;
};

export type RecapPlay = {
  type: "bet" | "parlay";
  id: number;
  userId: number;
  userName: string;
  title: string;
  odds: number;
  /** Null when this play belongs to someone other than the viewer. */
  amount: number | null;
  reasoningQuality: "sound" | "flawed" | null;
};

export type RecapLeak = {
  kind: "sport" | "miss_reason" | "parlays";
  label: string;
  /** Null when the recap belongs to someone other than the viewer. */
  amount: number | null;
  count: number;
};

export type WeeklyRecap = {
  weekStart: string;
  weekEnd: string;
  personal: {
    userId: number;
    loggedCount: number;
    settledCount: number;
    /** Considered passes locked this week. A pass counts as a decision. */
    passCount: number;
    /** Settled plays + passes: decisions on the record this week. */
    decisionCount: number;
    /** Sample size shown beside every rate: settled + passes. */
    sampleN: number;
    wins: number;
    losses: number;
    pushes: number;
    /** Money fields are null when the recap is not the viewer's own. */
    profit: number | null;
    totalWagered: number | null;
    roi: number | null;
    bestWin: RecapPlay | null;
    worstBeat: RecapPlay | null;
    leak: RecapLeak | null;
  };
  crew: {
    /** Considered passes locked by the whole crew this week. */
    passCount: number;
    /** Best Pass: a pass receipt with equal status to a play highlight. */
    bestPass: RecapPlay | null;
    winner: { userId: number; userName: string; profit: number | null; wins: number; losses: number } | null;
    biggestUpset: RecapPlay | null;
    worstBeat: RecapPlay | null;
  };
};

const round2 = (n: number) => Math.round(n * 100) / 100;
const net = (p: PlayRow) => (p.actualPayout != null ? Number(p.actualPayout) : 0) - Number(p.stake);
const isSettled = (p: PlayRow) => p.status === "won" || p.status === "lost" || p.status === "push";

export function computeWeeklyRecap(input: {
  users: RecapUser[];
  bets: RecapBet[];
  parlays: RecapParlay[];
  passes?: RecapPass[];
  userId: number;
  weekStart: string; // must already be a Monday
}): WeeklyRecap {
  const { users, userId, weekStart } = input;
  const weekEnd = addDays(weekStart, 6);
  const from = new Date(`${weekStart}T00:00:00Z`).getTime();
  const to = new Date(`${addDays(weekStart, 7)}T00:00:00Z`).getTime();
  const inWeek = (d: Date | null) => d != null && d.getTime() >= from && d.getTime() < to;

  const nameOf = new Map(users.map((u) => [u.id, u.displayName]));
  const toRecapPlay = (p: RecapBet | RecapParlay, type: "bet" | "parlay"): RecapPlay => ({
    type,
    id: p.id,
    userId: p.userId,
    userName: nameOf.get(p.userId) ?? "Unknown",
    title: type === "bet" ? `${(p as RecapBet).pick} (${(p as RecapBet).event})` : `Parlay: ${(p as RecapParlay).name}`,
    odds: p.odds,
    amount: round2(net(p)),
    // The bettor's own grade of their reasoning — lets the recap call a
    // flawed-reasoning win what it is (luck) and a sound-reasoning loss a
    // bad beat, in their own words.
    reasoningQuality:
      p.reasoningQuality === "sound" || p.reasoningQuality === "flawed" ? p.reasoningQuality : null,
  });

  // Dead-zone odds rows carry nonsense payouts — recap math skips them, same
  // as the stats endpoints do.
  const bets = input.bets.filter((b) => isValidAmericanOdds(b.odds));
  const parlays = input.parlays.filter((p) => isValidAmericanOdds(p.odds));

  const allPlays: { row: RecapBet | RecapParlay; type: "bet" | "parlay" }[] = [
    ...bets.map((row) => ({ row, type: "bet" as const })),
    ...parlays.map((row) => ({ row, type: "parlay" as const })),
  ];
  const settledInWeek = allPlays.filter((p) => isSettled(p.row) && inWeek(p.row.settledAt));
  const passesInWeek = (input.passes ?? []).filter((p) => inWeek(p.createdAt));
  const myPasses = passesInWeek.filter((p) => p.userId === userId);
  // Best Pass is the week's first locked pass receipt: process status,
  // never ranked by what the considered bet later did (unrecorded).
  const bestPassRow = [...passesInWeek].sort(
    (a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id - b.id,
  )[0] ?? null;

  // ── Personal ──
  const mine = settledInWeek.filter((p) => p.row.userId === userId);
  const myLogged = allPlays.filter((p) => p.row.userId === userId && inWeek(p.row.createdAt)).length;
  const wins = mine.filter((p) => p.row.status === "won").length;
  const losses = mine.filter((p) => p.row.status === "lost").length;
  const pushes = mine.filter((p) => p.row.status === "push").length;
  const totalWagered = mine.reduce((acc, p) => acc + Number(p.row.stake), 0);
  const profit = mine.reduce((acc, p) => acc + net(p.row), 0);

  // Personal highlights are process awards, not amount awards.
  const best =
    mine
      .filter((p) => p.row.status === "won" && p.row.reasoningQuality === "sound")
      .sort((a, b) => (b.row.confidenceScore ?? 0) - (a.row.confidenceScore ?? 0) || b.row.odds - a.row.odds)[0] ?? null;
  const worst =
    mine
      .filter((p) => p.row.status === "lost" && p.row.reasoningQuality === "sound")
      .sort((a, b) => (b.row.confidenceScore ?? 0) - (a.row.confidenceScore ?? 0) || b.row.odds - a.row.odds)[0] ?? null;

  // ── Leak: the week's most expensive pattern ──
  const candidates: RecapLeak[] = [];

  const mySettledBets = bets.filter((b) => b.userId === userId && isSettled(b) && inWeek(b.settledAt));
  const bySport = new Map<string, { amount: number; lossCount: number }>();
  for (const b of mySettledBets) {
    const s = bySport.get(b.sport) ?? { amount: 0, lossCount: 0 };
    s.amount += net(b);
    if (b.status === "lost") s.lossCount++;
    bySport.set(b.sport, s);
  }
  for (const [sport, s] of bySport) {
    if (s.amount < 0 && s.lossCount > 0) candidates.push({ kind: "sport", label: sport, amount: round2(s.amount), count: s.lossCount });
  }

  const mySettledParlays = parlays.filter((p) => p.userId === userId && isSettled(p) && inWeek(p.settledAt));
  const parlayAmount = mySettledParlays.reduce((acc, p) => acc + net(p), 0);
  const parlayLosses = mySettledParlays.filter((p) => p.status === "lost").length;
  if (parlayAmount < 0 && parlayLosses > 0) {
    candidates.push({ kind: "parlays", label: "parlays", amount: round2(parlayAmount), count: parlayLosses });
  }

  const byReason = new Map<string, { amount: number; count: number }>();
  for (const p of mine) {
    if (p.row.status !== "lost") continue;
    const reason = p.row.missReason;
    if (reason == null || reason === "na" || reason === "normal_variance") continue;
    const r = byReason.get(reason) ?? { amount: 0, count: 0 };
    r.amount += net(p.row);
    r.count++;
    byReason.set(reason, r);
  }
  for (const [reason, r] of byReason) {
    candidates.push({ kind: "miss_reason", label: reason, amount: round2(r.amount), count: r.count });
  }

  const leak = candidates.sort((a, b) => (a.amount ?? 0) - (b.amount ?? 0))[0] ?? null;

  // ── Crew: process awards only. Field names stay for API compatibility;
  // winner means Sharpest Week, biggestUpset means Best Read Against the
  // Grain, worstBeat means Sound Loss of the Week.
  const processScore = (plays: typeof settledInWeek) => {
    if (plays.length === 0) return -1;
    const decided = plays.filter((p) => p.row.status === "won" || p.row.status === "lost");
    const calibration =
      decided.length > 0
        ? (1 -
            decided.reduce((acc, p) => {
              const predicted = (p.row.confidenceScore ?? 5) / 10;
              const outcome = p.row.status === "won" ? 1 : 0;
              return acc + (predicted - outcome) ** 2;
            }, 0) /
              decided.length) *
          100
        : 0;
    const reviewed = plays.filter(
      (p) => p.row.reasoningQuality != null || (p.row.missReason != null && p.row.missReason !== "na"),
    ).length;
    const honest = plays.filter(
      (p) =>
        (p.row.status === "lost" && p.row.reasoningQuality === "sound") ||
        (p.row.status === "won" && p.row.reasoningQuality === "flawed"),
    ).length;
    return calibration * 0.5 + (reviewed / plays.length) * 30 + (honest / plays.length) * 20;
  };
  // Crown window is rolling, not the single week: one or two plays cannot
  // crown anyone, and a 7-day floor of 3 is unreachable in a quiet week.
  // Sharpest is decided over the 28 days ending with this week, needs at
  // least CROWN_MIN_SETTLED settled plays, and a tie crowns nobody.
  const crownFrom = to - CROWN_WINDOW_DAYS * 24 * 60 * 60 * 1000;
  const settledInCrownWindow = allPlays.filter(
    (p) => isSettled(p.row) && p.row.settledAt != null && p.row.settledAt.getTime() >= crownFrom && p.row.settledAt.getTime() < to,
  );
  const byUser = new Map<number, typeof settledInWeek>();
  for (const p of settledInCrownWindow) {
    const list = byUser.get(p.row.userId) ?? [];
    list.push(p);
    byUser.set(p.row.userId, list);
  }
  const crownRanked = [...byUser.entries()]
    .filter(([, plays]) => crownEligible(plays.length))
    .sort((a, b) => processScore(b[1]) - processScore(a[1]) || b[1].length - a[1].length);
  const winnerEntry =
    crownRanked.length > 0 &&
    (crownRanked.length === 1 || processScore(crownRanked[0][1]) > processScore(crownRanked[1][1]))
      ? crownRanked[0]
      : null;
  const winnerWins = winnerEntry?.[1].filter((p) => p.row.status === "won").length ?? 0;
  const winnerLosses = winnerEntry?.[1].filter((p) => p.row.status === "lost").length ?? 0;

  const upset =
    settledInWeek
      .filter((p) => p.row.status === "won" && p.row.reasoningQuality === "sound" && p.row.odds >= 100)
      .sort((a, b) => b.row.odds - a.row.odds)[0] ?? null;

  const crewWorst =
    settledInWeek
      .filter((p) => p.row.status === "lost" && p.row.reasoningQuality === "sound")
      .sort(
        (a, b) =>
          (b.row.confidenceScore ?? 0) - (a.row.confidenceScore ?? 0) || b.row.odds - a.row.odds,
      )[0] ?? null;

  return {
    weekStart,
    weekEnd,
    personal: {
      userId,
      loggedCount: myLogged,
      settledCount: mine.length,
      passCount: myPasses.length,
      decisionCount: mine.length + myPasses.length,
      sampleN: mine.length + myPasses.length,
      wins,
      losses,
      pushes,
      profit: round2(profit),
      totalWagered: round2(totalWagered),
      roi: totalWagered > 0 ? round2((profit / totalWagered) * 100) : 0,
      bestWin: best ? { ...toRecapPlay(best.row, best.type), amount: null } : null,
      worstBeat: worst ? { ...toRecapPlay(worst.row, worst.type), amount: null } : null,
      leak,
    },
    crew: {
      passCount: passesInWeek.length,
      bestPass: bestPassRow
        ? {
            type: "bet" as const,
            id: bestPassRow.id,
            userId: bestPassRow.userId,
            userName: nameOf.get(bestPassRow.userId) ?? "Unknown",
            title: `${bestPassRow.pickConsidered} (${bestPassRow.event})`,
            odds: bestPassRow.oddsConsidered,
            amount: null,
            reasoningQuality: null,
          }
        : null,
      winner: winnerEntry
        ? {
            userId: winnerEntry[0],
            userName: nameOf.get(winnerEntry[0]) ?? "Unknown",
            profit: null,
            wins: winnerWins,
            losses: winnerLosses,
          }
        : null,
      biggestUpset: upset ? { ...toRecapPlay(upset.row, upset.type), amount: null } : null,
      worstBeat: crewWorst ? { ...toRecapPlay(crewWorst.row, crewWorst.type), amount: null } : null,
    },
  };
}

/**
 * Owner-aware money redaction for a computed recap, fail closed.
 * Crew-visible by default: identity, record, result, grade/process, counts.
 * Money (profit, wagered, ROI, play amounts, leak amount, crew winner
 * profit) is owner-only: every amount belonging to someone other than the
 * viewer becomes null. Null renders as Hidden in the UI, never $0.
 * Crew winner ranking is process-based; money never orders the receipt.
 */
export function redactWeeklyRecapForViewer(recap: WeeklyRecap, viewerId: number): WeeklyRecap {
  const redactPlay = (play: RecapPlay | null): RecapPlay | null =>
    play == null || play.userId === viewerId ? play : { ...play, amount: null };
  const isOwnRecap = recap.personal.userId === viewerId;
  return {
    ...recap,
    personal: {
      ...recap.personal,
      profit: isOwnRecap ? recap.personal.profit : null,
      totalWagered: isOwnRecap ? recap.personal.totalWagered : null,
      roi: isOwnRecap ? recap.personal.roi : null,
      bestWin: redactPlay(recap.personal.bestWin),
      worstBeat: redactPlay(recap.personal.worstBeat),
      leak:
        recap.personal.leak == null || isOwnRecap
          ? recap.personal.leak
          : { ...recap.personal.leak, amount: null },
    },
    crew: {
      passCount: recap.crew.passCount,
      bestPass: redactPlay(recap.crew.bestPass),
      winner:
        recap.crew.winner == null || recap.crew.winner.userId === viewerId
          ? recap.crew.winner
          : { ...recap.crew.winner, profit: null },
      biggestUpset: redactPlay(recap.crew.biggestUpset),
      worstBeat: redactPlay(recap.crew.worstBeat),
    },
  };
}
