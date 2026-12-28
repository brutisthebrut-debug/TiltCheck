import { addDays, dayOf } from "@workspace/weeks";

/**
 * Badge engine — everything is computed from plays the crew already logs.
 * Definitions live here (server-side source of truth); earned badges are
 * persisted in user_badges by the badges route the first time they qualify,
 * and are never revoked.
 *
 * Calibration excludes dead-zone-odds rows, exactly like the stats endpoints.
 * Process badges never reward outcome, volume, or stake size.
 */

export type BadgeDefinition = {
  id: string;
  name: string;
  description: string;
  emoji: string;
};

export const BADGE_DEFINITIONS: BadgeDefinition[] = [
  { id: "first_lock", name: "First Lock", emoji: "🔒", description: "Locked your first decision on the record." },
  { id: "receipt_reader", name: "Receipt Reader", emoji: "🧾", description: "Reviewed 5 settled decisions." },
  { id: "sound_loss", name: "Sound Loss", emoji: "🧭", description: "Graded a loss sound. Good process, bad bounce." },
  { id: "honest_flawed", name: "Honest Flawed", emoji: "🪞", description: "Graded a win flawed. Luck does not get the crown." },
  { id: "changed_mind", name: "Changed Mind", emoji: "↩️", description: "Added an append-only correction. Original stands, learning counts." },
  { id: "iron_bankroll", name: "Iron Bankroll", emoji: "🧊", description: "20 plays logged without ever staking more than 10% of your starting bankroll." },
  { id: "parlay_reviewed", name: "Parlay Reviewed", emoji: "🎞️", description: "Reviewed a settled parlay instead of pretending it never happened." },
  { id: "film_junkie", name: "Film Junkie", emoji: "🎬", description: "Wrote the honest post-game review on 10 settled plays." },
  { id: "tilt_spotter", name: "Tilt Spotter", emoji: "🛑", description: "Named an emotional bet in your own review." },
  { id: "calibration_club", name: "Calibration Club", emoji: "🎯", description: "Calibration score above 75 across 20+ decided plays." },
  { id: "crew_regular", name: "Crew Regular", emoji: "📅", description: "Reviewed decisions in two different weeks. Missing a weekend costs nothing." },
  { id: "bookkeeper", name: "Bookkeeper", emoji: "📒", description: "Every finished game graded, nothing overdue for 7 straight days." },
];

const SETTLED = ["won", "lost", "push"];

/** The subset of bet/parlay fields the engine needs (both shapes satisfy it). */
export type PlayLike = {
  odds: number;
  stake: string;
  status: string;
  createdAt: Date;
  settledAt: Date | null;
  reasoningQuality: string | null;
  whatHappened: string | null;
  missReason: string | null;
  confidenceScore?: number | null;
  correctionNotes?: unknown;
};

export type BadgeInput = {
  bets: (PlayLike & { gameDate: string })[];
  /** Parlays with their leg count and the latest leg game date (YYYY-MM-DD, null when legless). */
  parlays: (PlayLike & { legCount: number; lastLegGameDate: string | null })[];
  startingBankroll: number;
  /** "Today" as a UTC calendar date, injectable for tests. */
  today?: string;
};

/** Longest run of consecutive calendar days present in the set. */
function longestConsecutiveRun(days: Set<string>): number {
  let longest = 0;
  for (const day of days) {
    if (days.has(addDays(day, -1))) continue; // not a run start
    let len = 1;
    let cur = day;
    while (days.has(addDays(cur, 1))) { cur = addDays(cur, 1); len++; }
    longest = Math.max(longest, len);
  }
  return longest;
}

/** Run of consecutive logged days ending today or yesterday (grace day). */
function currentRun(days: Set<string>, today: string): number {
  let anchor = days.has(today) ? today : days.has(addDays(today, -1)) ? addDays(today, -1) : null;
  if (!anchor) return 0;
  let len = 0;
  while (days.has(anchor)) { len++; anchor = addDays(anchor, -1); }
  return len;
}

/**
 * Was any play overdue on day D? A play is overdue on D when its game ended
 * before D and it wasn't settled yet as of the end of D.
 */
function hasOverdueOn(input: BadgeInput, day: string): boolean {
  const endOfDay = new Date(`${day}T23:59:59.999Z`);
  for (const b of input.bets) {
    if (b.status === "void") continue;
    if (b.gameDate >= day) continue;
    if (b.settledAt == null ? b.status === "pending" : b.settledAt > endOfDay) return true;
  }
  for (const p of input.parlays) {
    if (p.status === "void") continue;
    if (p.lastLegGameDate == null || p.lastLegGameDate >= day) continue;
    if (p.settledAt == null ? p.status === "pending" : p.settledAt > endOfDay) return true;
  }
  return false;
}

export type StreaksSummary = {
  loggingStreakDays: number;
  longestLoggingStreakDays: number;
  settleStreakDays: number;
  overdueCount: number;
};

/** How many days back we bother scanning for the settle streak. */
const SETTLE_SCAN_DAYS = 365;

export function computeStreaks(input: BadgeInput): StreaksSummary {
  const today = input.today ?? dayOf(new Date());
  const loggedDays = new Set<string>([
    ...input.bets.map((b) => dayOf(b.createdAt)),
    ...input.parlays.map((p) => dayOf(p.createdAt)),
  ]);

  // The settle streak is anchored to the bettor's own history: it can never
  // be longer than the days since their first logged play. A brand-new
  // account is not "365 days clean" — it has no history at all.
  const firstLoggedDay = [...loggedDays].sort()[0] ?? null;
  let settleStreakDays = 0;
  if (firstLoggedDay != null) {
    for (let i = 0; i < SETTLE_SCAN_DAYS; i++) {
      const day = addDays(today, -i);
      if (day < firstLoggedDay) break;
      if (hasOverdueOn(input, day)) break;
      settleStreakDays++;
    }
  }

  const overdueCount =
    input.bets.filter((b) => b.status === "pending" && b.gameDate < today).length +
    input.parlays.filter(
      (p) => p.status === "pending" && p.lastLegGameDate != null && p.lastLegGameDate < today,
    ).length;

  return {
    loggingStreakDays: currentRun(loggedDays, today),
    longestLoggingStreakDays: longestConsecutiveRun(loggedDays),
    settleStreakDays,
    overdueCount,
  };
}

/** Badge ids the bettor currently qualifies for (persistence handles "earned"). */
export function computeQualifiedBadges(input: BadgeInput): Set<string> {
  const today = input.today ?? dayOf(new Date());
  const earned = new Set<string>();
  const allPlays: PlayLike[] = [...input.bets, ...input.parlays];
  const settledPlays = allPlays.filter((p) => SETTLED.includes(p.status));
  const reviewed = settledPlays.filter(
    (p) =>
      p.reasoningQuality != null ||
      (p.whatHappened != null && p.whatHappened.trim() !== "") ||
      (p.missReason != null && p.missReason !== "na"),
  );

  if (allPlays.some((p) => p.status !== "void")) earned.add("first_lock");
  if (reviewed.length >= 5) earned.add("receipt_reader");
  if (settledPlays.some((p) => p.status === "lost" && p.reasoningQuality === "sound")) earned.add("sound_loss");
  if (settledPlays.some((p) => p.status === "won" && p.reasoningQuality === "flawed")) earned.add("honest_flawed");
  if (allPlays.some((p) => Array.isArray(p.correctionNotes) && p.correctionNotes.length > 0)) earned.add("changed_mind");

  if (
    input.startingBankroll > 0 &&
    allPlays.length >= 20 &&
    allPlays.every((p) => Number(p.stake) <= input.startingBankroll * 0.1)
  )
    earned.add("iron_bankroll");

  if (
    input.parlays.some(
      (p) =>
        SETTLED.includes(p.status) &&
        (p.reasoningQuality != null ||
          (p.whatHappened != null && p.whatHappened.trim() !== "") ||
          (p.missReason != null && p.missReason !== "na")),
    )
  )
    earned.add("parlay_reviewed");

  if (reviewed.length >= 10) earned.add("film_junkie");
  if (settledPlays.some((p) => p.missReason === "emotional")) earned.add("tilt_spotter");

  const decided = settledPlays.filter(
    (p) => (p.status === "won" || p.status === "lost") && (p.odds <= -100 || p.odds >= 100),
  );
  if (decided.length >= 20) {
    const brier =
      decided.reduce((acc, p) => {
        const predicted = (p.confidenceScore ?? 5) / 10;
        const outcome = p.status === "won" ? 1 : 0;
        return acc + (predicted - outcome) ** 2;
      }, 0) / decided.length;
    const hasHigh = decided.some((p) => (p.confidenceScore ?? 5) >= 7);
    const hasLow = decided.some((p) => (p.confidenceScore ?? 5) <= 3);
    if ((1 - brier) * 100 > 75 && hasHigh && hasLow) earned.add("calibration_club");
  }

  const reviewedWeeks = new Set(
    reviewed
      .map((p) => p.settledAt)
      .filter((d): d is Date => d != null)
      .map((d) => {
        const day = dayOf(d);
        const dow = new Date(`${day}T00:00:00Z`).getUTCDay();
        return addDays(day, -((dow + 6) % 7));
      }),
  );
  if (reviewedWeeks.size >= 2) earned.add("crew_regular");

  const streaks = computeStreaks({ ...input, today });
  if (settledPlays.length > 0 && streaks.settleStreakDays >= 7) earned.add("bookkeeper");

  return earned;
}
