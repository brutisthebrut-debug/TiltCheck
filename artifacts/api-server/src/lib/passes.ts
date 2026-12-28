import { isValidAmericanOdds } from "./odds";

/**
 * Pass Counts: a considered pass is a first-class decision receipt.
 *
 * Guardrails baked into this module:
 * - Pre-event only. A pass must name a real considered bet (sport, event,
 *   pick, price) and an event start still in the future on the server
 *   clock. No backdating a pass after the result is known.
 * - No amounts, ever. The object carries no stake/payout/profit/result,
 *   so crew views cannot leak money and nobody can brag about what a
 *   pass "saved" or chase what it "would have won".
 * - Rationale and the if-then rule are private unless the owner shares
 *   them. The pass reason code is the crew-visible process receipt.
 * - Anti pass-farming: one receipt per considered bet (dedupe key), a
 *   daily cap, and an event horizon so far-future fixtures cannot be
 *   stockpiled for status.
 */

export const PASS_REASONS = [
  "no_edge",
  "price_too_short",
  "limit_hit",
  "no_time_to_research",
  "crew_inactive",
  "big_event_only",
  "boredom_override",
  "tilt_pause",
] as const;
export type PassReason = (typeof PASS_REASONS)[number];

export const PASS_REASON_LABELS: Record<PassReason, string> = {
  no_edge: "No edge",
  price_too_short: "Price too short",
  limit_hit: "Limit hit",
  no_time_to_research: "No time to research",
  crew_inactive: "Crew inactive",
  big_event_only: "Big event only",
  boredom_override: "Boredom override",
  tilt_pause: "Tilt pause",
};

/** Status farming cap: at most this many pass receipts per user per UTC day. */
export const PASS_DAILY_CAP = 5;
/** A considered bet must start within this horizon to count as real. */
export const PASS_MAX_HORIZON_DAYS = 14;

export type PassInput = {
  sport: string;
  event: string;
  betType: string;
  pickConsidered: string;
  oddsConsidered: number;
  eventStartsAt: string;
  passReason: string;
  ifThenRule: string;
  rationale?: string | null;
  rationaleShared?: boolean;
};

/**
 * Validate a pass against the pre-event / real-considered-bet rules.
 * Returns an error message, or null when the pass may be locked.
 * `now` is injectable for tests; routes pass the server clock.
 */
export function validatePassInput(input: PassInput, now: Date = new Date()): string | null {
  if (!input.sport?.trim() || !input.event?.trim() || !input.pickConsidered?.trim()) {
    return "A pass needs the real bet you considered: sport, event, and pick.";
  }
  if (!isValidAmericanOdds(input.oddsConsidered)) {
    return "Odds considered must be valid American odds: -100 or lower, or +100 or higher.";
  }
  if (!(PASS_REASONS as readonly string[]).includes(input.passReason)) {
    return "Pick a pass reason so the receipt says why you passed.";
  }
  if (!input.ifThenRule?.trim() || input.ifThenRule.trim().length < 8) {
    return "Write your if-then rule, e.g. \"If the price is worse than -120, I pass.\"";
  }
  const startsAt = new Date(input.eventStartsAt);
  if (Number.isNaN(startsAt.getTime())) {
    return "Event start time must be a valid date and time.";
  }
  if (startsAt.getTime() <= now.getTime()) {
    return "Passes lock before the event starts. This event has already started, so it cannot count as a considered pass.";
  }
  if (startsAt.getTime() > now.getTime() + PASS_MAX_HORIZON_DAYS * 24 * 60 * 60 * 1000) {
    return `A considered pass must start within ${PASS_MAX_HORIZON_DAYS} days. Log it closer to the event so the receipt stays real.`;
  }
  return null;
}

/**
 * One receipt per considered bet: same user, same event + pick, same UTC
 * start day is the same decision, however it is retyped.
 */
export function passDedupeKey(input: {
  event: string;
  pickConsidered: string;
  eventStartsAt: string | Date;
}): string {
  const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
  const day = new Date(input.eventStartsAt).toISOString().slice(0, 10);
  return `${norm(input.event)}|${norm(input.pickConsidered)}|${day}`;
}

export type PassRow = {
  id: number;
  userId: number;
  sport: string;
  event: string;
  betType: string;
  pickConsidered: string;
  oddsConsidered: number;
  eventStartsAt: Date;
  passReason: string;
  ifThenRule: string;
  rationale: string | null;
  rationaleShared: boolean;
  createdAt: Date;
};

/**
 * Crew-safe serializer. Amounts do not exist on this object. Rationale
 * and the if-then rule reach the crew only when the owner shared them;
 * the owner always sees their own words.
 */
export function formatPass(p: PassRow, userName: string, viewerId?: number | null) {
  const isOwner = viewerId != null && viewerId === p.userId;
  const wordsVisible = isOwner || p.rationaleShared;
  return {
    id: p.id,
    userId: p.userId,
    userName,
    sport: p.sport,
    event: p.event,
    betType: p.betType,
    pickConsidered: p.pickConsidered,
    oddsConsidered: p.oddsConsidered,
    eventStartsAt: p.eventStartsAt.toISOString(),
    passReason: p.passReason,
    passReasonLabel:
      PASS_REASON_LABELS[p.passReason as PassReason] ?? p.passReason,
    ifThenRule: wordsVisible ? p.ifThenRule : null,
    rationale: wordsVisible ? (p.rationale ?? null) : null,
    rationaleShared: p.rationaleShared,
    // A pass counts as a decision with the same status as a play. There
    // is no outcome to settle, grade against a result, or chase.
    status: "pass" as const,
    createdAt: p.createdAt.toISOString(),
  };
}
