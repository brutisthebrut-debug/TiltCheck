/**
 * Crew ordering and crown policy (Dec 27, 2026 hardening).
 *
 * Amounts hidden is not ordering hidden. A crew surface may sort, filter,
 * or crown only on process and time keys named here. Stake, profit, ROI,
 * bankroll, payout, and sportsbook keys are owner-only: asking a crew
 * endpoint to order or filter by them is rejected, never silently applied,
 * because the resulting order would leak the hidden amounts.
 */
export const CREW_SORT_KEYS = [
  "calibration",
  "calibrationScore",
  "postmortem",
  "postmortemRate",
  "sound",
  "soundRate",
  "settledCount",
  "createdAt",
  "settledAt",
  "time",
] as const;

const AMOUNT_DERIVED_KEYS = new Set([
  "stake",
  "stakemin",
  "stakemax",
  "profit",
  "totalprofit",
  "roi",
  "bankroll",
  "currentbankroll",
  "payout",
  "actualpayout",
  "potentialpayout",
  "totalwagered",
  "wagered",
  "sportsbook",
  "richest",
  "biggestwin",
]);

function normalizeKey(key: string): string {
  return key.replace(/[^a-z]/gi, "").toLowerCase();
}

/**
 * Validate a client-supplied sort request against the crew allowlist.
 * Returns an error message, or null when the request is absent or allowed.
 * Unknown keys are rejected too: fail closed, do not guess.
 */
export function crewSortError(query: Record<string, unknown>): string | null {
  for (const param of ["sort", "orderBy", "order_by"]) {
    const raw = query[param];
    if (raw == null || raw === "") continue;
    const values = Array.isArray(raw) ? raw : [raw];
    for (const value of values) {
      const key = String(value).replace(/^-/, "");
      if (AMOUNT_DERIVED_KEYS.has(normalizeKey(key))) {
        return "Crew ordering is process and time only. Amount-derived sorting would leak hidden amounts.";
      }
      if (!(CREW_SORT_KEYS as readonly string[]).includes(key)) {
        return `Unsupported crew sort key: ${key}. Allowed: ${CREW_SORT_KEYS.join(", ")}.`;
      }
    }
  }
  return null;
}

/** Crown floor: no title on a tiny sample, however perfect it looks. */
export const CROWN_MIN_SETTLED = 3;
/** Rolling crown window: a week alone is too thin to crown honestly. */
export const CROWN_WINDOW_DAYS = 28;
/** Challenge length: two weekends, so the floor is reachable. */
export const CHALLENGE_WINDOW_DAYS = 14;
/**
 * Rematch cooldown: after a challenge closes or is cancelled, the next one
 * cannot start for two full days. Declining or losing must never be met
 * with an immediate re-invite; a post-loss restart is a chase cue.
 */
export const REMATCH_COOLDOWN_DAYS = 2;

export function crownEligible(settledCount: number): boolean {
  return settledCount >= CROWN_MIN_SETTLED;
}

/**
 * Earliest date (YYYY-MM-DD, UTC) a new challenge may start after the
 * previous one ended on endDate. Cooldown covers the two full days after
 * the end date; starting is allowed on the third day.
 */
export function rematchEarliestStart(endDate: string): string {
  const d = new Date(`${endDate}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + REMATCH_COOLDOWN_DAYS + 1);
  return d.toISOString().slice(0, 10);
}

export function rematchCooldownActive(today: string, lastEndDate: string | null): boolean {
  if (!lastEndDate) return false;
  return today < rematchEarliestStart(lastEndDate);
}
