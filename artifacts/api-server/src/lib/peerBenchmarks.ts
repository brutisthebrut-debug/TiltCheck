/**
 * Peer benchmarking — platform-wide anonymous band computation.
 *
 * Explicit opt-in only: the pool requires includedInBenchmarks, a server-set
 * consent timestamp, and the current consent-copy version. Demo, founder,
 * and TEST accounts are excluded by class and never counted. A metric cell
 * needs at least 25 distinct consented contributors with ≥10 settled plays
 * before any band is shown.
 *
 * The job runs lazily: the first call to getOrRefreshPercentiles() after the
 * data ages past REFRESH_DAYS triggers a recompute. No external cron needed.
 *
 * Raw per-user values, exact percentiles, breakpoints, and exact sample
 * sizes are never returned. Breakpoints persist server-side only for cells
 * at or above the cohort floor; suppressed cells store zeroed breakpoints.
 */

import { and, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import {
  db,
  betsTable,
  parlaysTable,
  usersTable,
  platformStatsTable,
  recapNarrativesTable,
} from "@workspace/db";
import { dayOf } from "./recap";

const REFRESH_DAYS = 7;
const MIN_SETTLED_PLAYS = 10;
export const BENCHMARK_MIN_COHORT = 25;
export const BENCHMARK_CONSENT_VERSION = "2026-12-26-v1";

type BenchmarkUser = Pick<
  typeof usersTable.$inferSelect,
  | "includedInBenchmarks"
  | "benchmarkingConsentAt"
  | "benchmarkingConsentVersion"
  | "isDemo"
  | "isFounder"
  | "displayName"
  | "email"
  | "username"
>;

/** TEST accounts are operator fixtures, never pool contributors. */
export function isBenchmarkTestAccount(
  user: Pick<BenchmarkUser, "displayName" | "email" | "username">,
): boolean {
  return (
    /^TEST ONLY\b/i.test(user.displayName.trim()) ||
    /^test[_-]/i.test(user.username) ||
    (user.email != null && /\+test[^@]*@/i.test(user.email))
  );
}

/** Consent is fail-closed: boolean, timestamp, and current version together. */
export function hasBenchmarkConsent(
  user: Pick<
    BenchmarkUser,
    "includedInBenchmarks" | "benchmarkingConsentAt" | "benchmarkingConsentVersion"
  >,
): boolean {
  return (
    user.includedInBenchmarks === true &&
    user.benchmarkingConsentAt != null &&
    user.benchmarkingConsentVersion === BENCHMARK_CONSENT_VERSION
  );
}

/** Demo, founder, and TEST rows never contribute to or count toward the pool. */
export function isBenchmarkPoolExcluded(user: BenchmarkUser): boolean {
  return user.isDemo || user.isFounder || isBenchmarkTestAccount(user);
}

/**
 * One-time legacy reset, idempotent at every boot: rows from the old silent
 * default-on era have no consent timestamp, so flip them off, clear any
 * platform aggregates computed from that pool, and drop cached narratives
 * that may mention a band. Consented rows (timestamp + version) are untouched.
 */
export async function ensureBenchmarkingConsentReset(): Promise<number> {
  return db.transaction(async (tx) => {
    const flipped = await tx
      .update(usersTable)
      .set({ includedInBenchmarks: false, benchmarkingConsentVersion: null })
      .where(
        and(
          eq(usersTable.includedInBenchmarks, true),
          isNull(usersTable.benchmarkingConsentAt),
        ),
      )
      .returning({ id: usersTable.id });
    if (flipped.length > 0) {
      await tx.delete(platformStatsTable);
      // Any cached narrative may mention a band from the legacy pool,
      // including narratives belonging to users who were not flipped.
      await tx.delete(recapNarrativesTable);
    }
    return flipped.length;
  });
}

/**
 * A toggle changes pool membership, so cached aggregates and all cached
 * narratives (which may mention bands from the old pool) must not outlive it.
 */
export async function invalidateBenchmarkCaches(): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.delete(platformStatsTable);
    // Other users' cached narratives may mention bands from a pool that
    // included the toggling user, so invalidation is not owner-scoped.
    await tx.delete(recapNarrativesTable);
  });
}

export type BenchmarkMetric =
  | "roi"
  | "win_rate"
  | "calibration"
  | "postmortem_rate"
  | "tilt_frequency";

export const BENCHMARK_METRICS: BenchmarkMetric[] = [
  "roi",
  "win_rate",
  "calibration",
  "postmortem_rate",
  "tilt_frequency",
];

export const METRIC_META: Record<
  BenchmarkMetric,
  { label: string; unit: string; higherIsBetter: boolean }
> = {
  roi: { label: "Overall ROI", unit: "%", higherIsBetter: true },
  win_rate: { label: "Win Rate", unit: "%", higherIsBetter: true },
  calibration: {
    label: "Calibration Score",
    unit: "%",
    higherIsBetter: true,
  },
  postmortem_rate: {
    label: "Post-Mortem Rate",
    unit: "%",
    higherIsBetter: true,
  },
  tilt_frequency: {
    label: "Tilt Frequency",
    unit: "%",
    higherIsBetter: false,
  },
};

/** Compute a single user's metric values from their bet/parlay history. */
async function computeUserMetricValues(
  userId: number,
): Promise<Record<BenchmarkMetric, number | null>> {
  const [bets, parlays] = await Promise.all([
    db
      .select()
      .from(betsTable)
      .where(
        and(
          eq(betsTable.userId, userId),
          inArray(betsTable.status, ["won", "lost", "push"]),
        ),
      ),
    db
      .select()
      .from(parlaysTable)
      .where(
        and(
          eq(parlaysTable.userId, userId),
          inArray(parlaysTable.status, ["won", "lost", "push"]),
        ),
      ),
  ]);

  const settledBets = bets.filter(
    (b) => b.odds > 99 || b.odds < -99 || b.odds === 0,
  );
  // Simpler valid odds filter: exclude dead-zone odds (-99 to +99, not 0)
  const validBets = bets.filter(
    (b) => Math.abs(b.odds) >= 100 || b.odds === 0,
  );
  const validParlays = parlays.filter(
    (p) => Math.abs(p.odds) >= 100 || p.odds === 0,
  );

  const decidedBets = validBets.filter(
    (b) => b.status === "won" || b.status === "lost",
  );
  const wins = decidedBets.filter((b) => b.status === "won").length;
  const losses = decidedBets.filter((b) => b.status === "lost").length;

  // ── ROI ─────────────────────────────────────────────────────────────────
  const betWagered = validBets.reduce((acc, b) => acc + Number(b.stake), 0);
  const betPayout = validBets.reduce(
    (acc, b) => acc + (b.actualPayout != null ? Number(b.actualPayout) : 0),
    0,
  );
  const parlayWagered = validParlays.reduce(
    (acc, p) => acc + Number(p.stake),
    0,
  );
  const parlayPayout = validParlays.reduce(
    (acc, p) => acc + (p.actualPayout != null ? Number(p.actualPayout) : 0),
    0,
  );
  const totalWagered = betWagered + parlayWagered;
  const totalPayout = betPayout + parlayPayout;
  const roi =
    totalWagered > 0
      ? ((totalPayout - totalWagered) / totalWagered) * 100
      : null;

  // ── Win Rate ─────────────────────────────────────────────────────────────
  const winRate =
    wins + losses > 0 ? (wins / (wins + losses)) * 100 : null;

  // ── Calibration ──────────────────────────────────────────────────────────
  // High confidence (7-10) win rate minus low confidence (1-3) win rate.
  // Positive = well-calibrated (high confidence → higher win rate).
  const highConf = validBets.filter(
    (b) =>
      b.confidenceScore >= 7 &&
      (b.status === "won" || b.status === "lost"),
  );
  const lowConf = validBets.filter(
    (b) =>
      b.confidenceScore <= 3 &&
      (b.status === "won" || b.status === "lost"),
  );
  const highWr =
    highConf.length >= 3
      ? (highConf.filter((b) => b.status === "won").length / highConf.length) *
        100
      : null;
  const lowWr =
    lowConf.length >= 3
      ? (lowConf.filter((b) => b.status === "won").length / lowConf.length) *
        100
      : null;
  const calibration =
    highWr != null && lowWr != null ? highWr - lowWr : null;

  // ── Post-Mortem Rate ─────────────────────────────────────────────────────
  // Percentage of settled plays that have a completed post-mortem.
  const allPlays = [
    ...validBets,
    ...validParlays,
  ];
  const reviewed = allPlays.filter(
    (p) =>
      (p as typeof betsTable.$inferSelect).reasoningQuality != null ||
      ((p as typeof betsTable.$inferSelect).missReason != null &&
        (p as typeof betsTable.$inferSelect).missReason !== "na") ||
      ((p as typeof betsTable.$inferSelect).whatHappened != null &&
        ((p as typeof betsTable.$inferSelect).whatHappened as string).trim() !==
          ""),
  ).length;
  const postmortemRate =
    allPlays.length > 0 ? (reviewed / allPlays.length) * 100 : null;

  // ── Tilt Frequency ───────────────────────────────────────────────────────
  // Percentage of betting days that ended with a net loss (money down > 0
  // on that calendar day across bets placed that day by settledAt date).
  // We use settledAt to group by calendar day — a proxy for "session".
  const dayMap = new Map<string, { wagered: number; payout: number }>();
  for (const b of validBets) {
    if (!b.settledAt) continue;
    const day = dayOf(b.settledAt);
    const entry = dayMap.get(day) ?? { wagered: 0, payout: 0 };
    entry.wagered += Number(b.stake);
    entry.payout += b.actualPayout != null ? Number(b.actualPayout) : 0;
    dayMap.set(day, entry);
  }
  const days = [...dayMap.values()];
  const tiltDays = days.filter((d) => d.payout - d.wagered < 0).length;
  const tiltFrequency =
    days.length >= 3 ? (tiltDays / days.length) * 100 : null;

  return { roi, win_rate: winRate, calibration, postmortem_rate: postmortemRate, tilt_frequency: tiltFrequency };
}

/** Compute a percentile value from a sorted (ascending) array of numbers. */
function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = (p / 100) * (sorted.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

/** Refresh the platform percentile breakpoints across all opted-in real users. */
async function computeAndStorePlatformPercentiles(): Promise<void> {
  // Fetch explicitly consented contributors only. Demo, founder, and TEST
  // accounts are excluded by class even if their toggle is on.
  const candidates = await db
    .select({
      id: usersTable.id,
      includedInBenchmarks: usersTable.includedInBenchmarks,
      benchmarkingConsentAt: usersTable.benchmarkingConsentAt,
      benchmarkingConsentVersion: usersTable.benchmarkingConsentVersion,
      isDemo: usersTable.isDemo,
      isFounder: usersTable.isFounder,
      displayName: usersTable.displayName,
      email: usersTable.email,
      username: usersTable.username,
    })
    .from(usersTable)
    .where(
      and(
        eq(usersTable.isDemo, false),
        eq(usersTable.isFounder, false),
        eq(usersTable.includedInBenchmarks, true),
        isNotNull(usersTable.benchmarkingConsentAt),
        eq(usersTable.benchmarkingConsentVersion, BENCHMARK_CONSENT_VERSION),
        sql`${usersTable.displayName} !~* '^TEST ONLY( |$)'`,
        sql`${usersTable.username} !~* '^test[_-]'`,
        sql`(${usersTable.email} IS NULL OR ${usersTable.email} !~* '[+]test[^@]*@')`,
      ),
    );
  const users = candidates.filter(
    (u) => hasBenchmarkConsent(u) && !isBenchmarkPoolExcluded(u),
  );

  // Compute each user's metric values
  const allValues: Record<BenchmarkMetric, number[]> = {
    roi: [],
    win_rate: [],
    calibration: [],
    postmortem_rate: [],
    tilt_frequency: [],
  };

  for (const user of users) {
    const vals = await computeUserMetricValues(user.id);
    // Count total settled plays for this user to enforce the minimum threshold
    const [betsCount, parlaysCount] = await Promise.all([
      db
        .select({ count: betsTable.id })
        .from(betsTable)
        .where(
          and(
            eq(betsTable.userId, user.id),
            inArray(betsTable.status, ["won", "lost", "push"]),
          ),
        ),
      db
        .select({ count: parlaysTable.id })
        .from(parlaysTable)
        .where(
          and(
            eq(parlaysTable.userId, user.id),
            inArray(parlaysTable.status, ["won", "lost", "push"]),
          ),
        ),
    ]);
    const totalSettled =
      betsCount.length + parlaysCount.length;
    if (totalSettled < MIN_SETTLED_PLAYS) continue;

    for (const metric of BENCHMARK_METRICS) {
      const v = vals[metric];
      if (v != null && isFinite(v)) allValues[metric].push(v);
    }
  }

  // Compute percentile breakpoints for each metric and upsert
  const now = new Date();
  for (const metric of BENCHMARK_METRICS) {
    const sorted = [...allValues[metric]].sort((a, b) => a - b);
    const sampleSize = sorted.length;
    // Below the cohort floor, persist only the internal count and zeroed
    // breakpoints. Never leave a stale above-floor row in place, and never
    // store small-cohort breakpoints that a later bug could expose.
    const enough = sampleSize >= BENCHMARK_MIN_COHORT;
    const values = {
      metric,
      p10: enough ? percentile(sorted, 10) : 0,
      p25: enough ? percentile(sorted, 25) : 0,
      p50: enough ? percentile(sorted, 50) : 0,
      p75: enough ? percentile(sorted, 75) : 0,
      p90: enough ? percentile(sorted, 90) : 0,
      sampleSize,
      computedAt: now,
    };
    await db
      .insert(platformStatsTable)
      .values(values)
      .onConflictDoUpdate({
        target: platformStatsTable.metric,
        set: values,
      });
  }
}

/** Get the current percentile breakpoints, refreshing them if stale (>7 days). */
export async function getOrRefreshPercentiles(): Promise<
  Map<BenchmarkMetric, typeof platformStatsTable.$inferSelect>
> {
  const existing = await db.select().from(platformStatsTable);

  const staleCutoff = new Date(
    Date.now() - REFRESH_DAYS * 24 * 60 * 60 * 1000,
  );
  const isStale =
    existing.length < BENCHMARK_METRICS.length ||
    existing.some((r) => r.computedAt < staleCutoff);

  if (isStale) {
    await computeAndStorePlatformPercentiles();
    // Re-fetch after refresh
    const fresh = await db.select().from(platformStatsTable);
    return new Map(fresh.map((r) => [r.metric as BenchmarkMetric, r]));
  }

  return new Map(existing.map((r) => [r.metric as BenchmarkMetric, r]));
}

/** Determine which percentile band a value falls into for a given set of breakpoints. */
export function computeBand(
  value: number,
  metric: BenchmarkMetric,
  bp: typeof platformStatsTable.$inferSelect,
): "top_10" | "top_25" | "median" | "bottom_25" | "bottom_10" {
  const higherIsBetter = METRIC_META[metric].higherIsBetter;

  if (higherIsBetter) {
    if (value >= bp.p90) return "top_10";
    if (value >= bp.p75) return "top_25";
    if (value >= bp.p25) return "median";
    if (value >= bp.p10) return "bottom_25";
    return "bottom_10";
  } else {
    // For lower-is-better metrics (tilt_frequency), invert the band
    if (value <= bp.p10) return "top_10";
    if (value <= bp.p25) return "top_25";
    if (value <= bp.p75) return "median";
    if (value <= bp.p90) return "bottom_25";
    return "bottom_10";
  }
}

/**
 * The single ROI band for the Leak Profile callout. Null when the peer
 * pool is below the 25-contributor floor or the user has no computable ROI.
 * Callers are responsible for consent / demo gating — this only computes.
 */
export async function getRoiBand(userId: number): Promise<string | null> {
  const [bpMap, userVals] = await Promise.all([
    getOrRefreshPercentiles(),
    computeUserMetricValues(userId),
  ]);
  const bp = bpMap.get("roi");
  if (!bp || bp.sampleSize < BENCHMARK_MIN_COHORT) return null;
  const value = userVals["roi"];
  if (value == null) return null;
  return computeBand(value, "roi", bp);
}

/** Compute the full peer benchmark response for a single user. Bands only. */
export async function buildPeerBenchmarks(userId: number): Promise<{
  sampleSize: "25+" | null;
  computedAt: string | null;
  benchmarks: Array<{
    metric: BenchmarkMetric;
    label: string;
    userValue: number | null;
    band: string | null;
    unit: string;
    higherIsBetter: boolean;
  }>;
}> {
  const [bpMap, userVals] = await Promise.all([
    getOrRefreshPercentiles(),
    computeUserMetricValues(userId),
  ]);

  // Exact contributor counts never leave the server: watching n tick would
  // identify who just opted in. The payload carries only the bucket.
  let maxSampleSize = 0;
  let computedAt: string | null = null;
  for (const row of bpMap.values()) {
    if (row.sampleSize > maxSampleSize) maxSampleSize = row.sampleSize;
    const ts = row.computedAt.toISOString();
    if (computedAt === null || ts > computedAt) computedAt = ts;
  }

  const benchmarks = BENCHMARK_METRICS.map((metric) => {
    const bp = bpMap.get(metric);
    const meta = METRIC_META[metric];
    const userValue = userVals[metric] ?? null;
    // Per-metric cell: this metric's own contributor count decides, even if
    // another metric clears the floor.
    const enough = bp != null && bp.sampleSize >= BENCHMARK_MIN_COHORT;
    return {
      metric,
      label: meta.label,
      userValue: userValue != null ? Math.round(userValue * 10) / 10 : null,
      band: enough && userValue != null ? computeBand(userValue, metric, bp) : null,
      unit: meta.unit,
      higherIsBetter: meta.higherIsBetter,
    };
  });

  return {
    sampleSize: maxSampleSize >= BENCHMARK_MIN_COHORT ? "25+" : null,
    computedAt,
    benchmarks,
  };
}
