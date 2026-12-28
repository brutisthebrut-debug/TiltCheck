import { describe, it, expect } from "vitest";
import {
  validatePassInput,
  passDedupeKey,
  formatPass,
  PASS_DAILY_CAP,
  type PassRow,
} from "../lib/passes";
import { computeWeeklyRecap } from "../lib/recap";

const NOW = new Date("2026-12-27T20:00:00Z");
const future = "2026-12-28T01:00:00Z";

const valid = {
  sport: "NFL",
  event: "Chiefs at Bills",
  betType: "spread",
  pickConsidered: "Chiefs -3",
  oddsConsidered: -110,
  eventStartsAt: future,
  passReason: "price_too_short",
  ifThenRule: "If the price is worse than -120, I pass.",
  rationale: "My number was -2, the market moved past it.",
  rationaleShared: false,
};

describe("considered pass validation (pre-event, real considered bet)", () => {
  it("accepts a real considered bet locked before start", () => {
    expect(validatePassInput(valid, NOW)).toBeNull();
  });

  it("rejects a pass locked after the event started (no backdating)", () => {
    const err = validatePassInput({ ...valid, eventStartsAt: "2026-12-27T19:59:00Z" }, NOW);
    expect(err).toMatch(/already started/);
  });

  it("rejects a pass at exactly start time", () => {
    expect(validatePassInput({ ...valid, eventStartsAt: NOW.toISOString() }, NOW)).toMatch(
      /already started/,
    );
  });

  it("rejects far-future stockpiling beyond the horizon", () => {
    expect(validatePassInput({ ...valid, eventStartsAt: "2027-02-01T01:00:00Z" }, NOW)).toMatch(
      /within 14 days/,
    );
  });

  it("requires the considered bet, a reason code, and an if-then rule", () => {
    expect(validatePassInput({ ...valid, pickConsidered: "  " }, NOW)).toMatch(/real bet/);
    expect(validatePassInput({ ...valid, passReason: "vibes" }, NOW)).toMatch(/pass reason/);
    expect(validatePassInput({ ...valid, ifThenRule: "pass" }, NOW)).toMatch(/if-then/);
  });

  it("rejects dead-zone odds that are not a real price", () => {
    expect(validatePassInput({ ...valid, oddsConsidered: -50 }, NOW)).toMatch(/American odds/);
    expect(validatePassInput({ ...valid, oddsConsidered: 0 }, NOW)).toMatch(/American odds/);
  });

  it("daily cap is a small anti-farming bound", () => {
    expect(PASS_DAILY_CAP).toBeGreaterThan(0);
    expect(PASS_DAILY_CAP).toBeLessThanOrEqual(5);
  });
});

describe("pass dedupe (one receipt per considered bet)", () => {
  it("same event + pick + start day dedupes despite casing and spacing", () => {
    const a = passDedupeKey(valid);
    const b = passDedupeKey({
      event: "  chiefs   at bills ",
      pickConsidered: "CHIEFS -3",
      eventStartsAt: "2026-12-28T23:00:00Z",
    });
    expect(a).toBe(b);
  });

  it("a different pick or day is a different decision", () => {
    expect(passDedupeKey({ ...valid, pickConsidered: "Bills +3" })).not.toBe(passDedupeKey(valid));
    expect(passDedupeKey({ ...valid, eventStartsAt: "2026-12-29T01:00:00Z" })).not.toBe(
      passDedupeKey(valid),
    );
  });
});

const row: PassRow = {
  id: 7,
  userId: 2,
  sport: "NFL",
  event: "Chiefs at Bills",
  betType: "spread",
  pickConsidered: "Chiefs -3",
  oddsConsidered: -110,
  eventStartsAt: new Date(future),
  passReason: "price_too_short",
  ifThenRule: "If the price is worse than -120, I pass.",
  rationale: "My number was -2.",
  rationaleShared: false,
  createdAt: NOW,
};

describe("formatPass crew privacy", () => {
  it("owner sees their own words; crew sees the receipt without them", () => {
    const own = formatPass(row, "Sam", 2);
    expect(own.rationale).toBe("My number was -2.");
    expect(own.ifThenRule).toMatch(/-120/);

    const crew = formatPass(row, "Sam", 99);
    expect(crew.rationale).toBeNull();
    expect(crew.ifThenRule).toBeNull();
    expect(crew.passReasonLabel).toBe("Price too short");
    expect(crew.status).toBe("pass");
  });

  it("shared rationale reaches the crew only when the owner shared it", () => {
    const crew = formatPass({ ...row, rationaleShared: true }, "Sam", 99);
    expect(crew.rationale).toBe("My number was -2.");
    expect(crew.ifThenRule).toMatch(/-120/);
  });

  it("carries no amount, payout, profit, or outcome field at all", () => {
    const crew = formatPass(row, "Sam", 99) as unknown as Record<string, unknown>;
    for (const key of ["stake", "potentialPayout", "actualPayout", "profit", "result", "wouldHaveWon"]) {
      expect(key in crew).toBe(false);
    }
  });
});

describe("recap pass counts", () => {
  it("a pass counts as a decision beside settled plays, with sample n", () => {
    const recap = computeWeeklyRecap({
      users: [
        { id: 1, displayName: "Sam" },
        { id: 2, displayName: "Jo" },
      ],
      bets: [],
      parlays: [],
      passes: [
        {
          id: 1,
          userId: 1,
          pickConsidered: "Chiefs -3",
          event: "Chiefs at Bills",
          oddsConsidered: -110,
          passReason: "price_too_short",
          createdAt: new Date("2026-12-22T18:00:00Z"),
        },
        {
          id: 2,
          userId: 2,
          pickConsidered: "Lakers ML",
          event: "Lakers at Suns",
          oddsConsidered: 120,
          passReason: "no_edge",
          createdAt: new Date("2026-12-23T18:00:00Z"),
        },
      ],
      userId: 1,
      weekStart: "2026-12-21",
    });
    expect(recap.personal.passCount).toBe(1);
    expect(recap.personal.decisionCount).toBe(1);
    expect(recap.personal.sampleN).toBe(1);
    expect(recap.crew.passCount).toBe(2);
    expect(recap.crew.bestPass?.userName).toBe("Sam");
    // No amount rides along on a pass highlight.
    expect(recap.crew.bestPass?.amount).toBeNull();
  });
});
