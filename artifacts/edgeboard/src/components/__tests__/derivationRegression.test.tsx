// @vitest-environment jsdom
//
// Trust regression, executed in CI with the edgeboard suite (Dec 28, 2026).
// Derivation sheets are own-tape only: crew plays and backfilled plays must
// never enter the math, pass rate always carries its denominator, and
// calibration stays too-early below the sample gate. These assertions run
// on every PR, unlike the API integration suite, which is typechecked in
// CI but executed only against a dedicated Postgres. See docs/TESTING.md.

import { describe, it, expect, vi, beforeEach } from "vitest"
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import type { Bet, ConsideredPass } from "@workspace/api-client-react"
import { DerivationSheets, impliedProb, passRate, quadrant, wilson } from "../DerivationSheets"

const mockListBets = vi.fn()
const mockListPasses = vi.fn()

vi.mock("@workspace/api-client-react", () => ({
  listBets: (...args: unknown[]) => mockListBets(...args),
  listPasses: (...args: unknown[]) => mockListPasses(...args),
}))

function bet(over: Partial<Bet>): Bet {
  return {
    id: 1,
    userId: 1,
    sport: "NFL",
    event: "Chiefs at Bills",
    betType: "spread",
    pick: "Chiefs -3",
    odds: -110,
    stake: 10,
    potentialPayout: 19.09,
    status: "lost",
    gameDate: "2026-12-27",
    confidenceScore: 8,
    rationale: "Price was short.",
    createdAt: "2026-12-26T20:00:00Z",
    correctionCount: 0,
    reasoningQuality: "sound",
    ...over,
  }
}

function pass(over: Partial<ConsideredPass>): ConsideredPass {
  return {
    id: 7,
    userId: 1,
    userName: "Daniel",
    sport: "NFL",
    event: "Chiefs at Bills",
    betType: "spread",
    pickConsidered: "Bills +3",
    oddsConsidered: -110,
    eventStartsAt: "2026-12-28T01:00:00Z",
    passReason: "price_too_short",
    passReasonLabel: "Price too short",
    ifThenRule: "If worse than -120, I pass.",
    rationale: null,
    rationaleShared: false,
    status: "pass",
    createdAt: "2026-12-27T20:00:00Z",
    ...over,
  }
}

const ownSoundLoss = bet({ id: 1 })
const ownFlawedWin = bet({
  id: 2,
  event: "Eagles at Cowboys",
  pick: "Eagles ML",
  status: "won",
  reasoningQuality: "flawed",
  confidenceScore: 6,
})
const crewBet = bet({ id: 3, userId: 2, pick: "SECRET CREW PICK", event: "Crew Only Game" })
const backfilled = bet({
  id: 4,
  pick: "BACKFILLED PICK",
  createdAt: "2026-12-28T20:00:00Z",
  gameDate: "2026-12-27",
})

function renderSheets(activeUserId: number | null = 1) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <DerivationSheets activeUserId={activeUserId} />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  cleanup()
  mockListBets.mockReset()
  mockListPasses.mockReset()
  mockListBets.mockResolvedValue([ownSoundLoss, ownFlawedWin, crewBet, backfilled])
  mockListPasses.mockResolvedValue([pass({}), pass({ id: 8, userId: 2, pickConsidered: "CREW PASS" })])
})

describe("DerivationSheets trust regression", () => {
  it("own tape only: crew and backfilled plays never enter price-gap math", async () => {
    renderSheets()
    const card = await screen.findByTestId("button-derivation-price-gap")
    expect(card.textContent).toContain("n=2 plays")
    expect(card.textContent).toContain("2 distinct events")
    fireEvent.click(card)
    const dialog = await screen.findByTestId("dialog-derivation")
    expect(dialog.textContent).toContain("not de-vigged")
    expect(dialog.textContent).toContain("Backfilled plays logged after game date excluded: 1")
    expect(dialog.textContent).toContain("A positive gap is not edge")
    expect(dialog.textContent).toContain("Chiefs -3")
    expect(dialog.textContent).not.toContain("SECRET CREW PICK")
    expect(dialog.textContent).not.toContain("BACKFILLED PICK")
  })

  it("pass rate carries denominator and excludes crew passes", async () => {
    renderSheets()
    const card = await screen.findByTestId("button-derivation-pass")
    expect(card.textContent).toContain("n=3 considered decisions")
    fireEvent.click(card)
    const dialog = await screen.findByTestId("dialog-derivation")
    expect(dialog.textContent).toContain("1 passes, 33% of considered decisions")
    expect(dialog.textContent).toContain("Denominator always attached")
    expect(dialog.textContent).toContain("Would-have-won is never shown")
    expect(dialog.textContent).not.toContain("CREW PASS")
  })

  it("quadrant separates process from result; calibration too early under gate", async () => {
    renderSheets()
    const quad = await screen.findByTestId("button-derivation-quadrant")
    expect(quad.textContent).toContain("Sound loss 1")
    expect(quad.textContent).toContain("Flawed win 1")
    expect(quad.textContent).toContain("n=2 graded settled")
    const cal = screen.getByTestId("button-derivation-calibration")
    expect(cal.textContent).toContain("Too early to read, n=2 settled, gate at 50")
    expect(cal.textContent?.toLowerCase()).not.toContain("sharp")
  })

  it("no active user means no tape fetch", async () => {
    renderSheets(null)
    expect(screen.getByTestId("derivation-loading")).toBeTruthy()
    await waitFor(() => expect(mockListBets).not.toHaveBeenCalled())
    expect(mockListPasses).not.toHaveBeenCalled()
  })
})

describe("derivation math edges", () => {
  it("implied probability both sides of even money", () => {
    expect(impliedProb(100)).toBeCloseTo(0.5, 6)
    expect(impliedProb(-100)).toBeCloseTo(0.5, 6)
    expect(impliedProb(150)).toBeCloseTo(0.4, 6)
    expect(impliedProb(-200)).toBeCloseTo(2 / 3, 6)
  })

  it("pass rate extremes keep denominator meaning", () => {
    expect(passRate(3, 0)).toBe(1)
    expect(passRate(0, 3)).toBe(0)
    expect(passRate(0, 0)).toBeNull()
  })

  it("quadrant counts void with push and ignores pending ungraded", () => {
    const q = quadrant([
      { status: "void", reasoningQuality: "flawed" },
      { status: "pending", reasoningQuality: null },
      { status: "lost", reasoningQuality: "flawed" },
    ] as never)
    expect(q).toEqual({ soundWin: 0, soundLoss: 0, flawedWin: 0, flawedLoss: 1, push: 1 })
  })

  it("wilson bands stay honest at extremes", () => {
    const [lo0, hi0] = wilson(0, 10)
    expect(lo0).toBe(0)
    expect(hi0).toBeGreaterThan(0.2)
    expect(hi0).toBeLessThan(0.4)
    const [lo1, hi1] = wilson(10, 10)
    expect(hi1).toBe(1)
    expect(lo1).toBeGreaterThan(0.6)
    expect(wilson(0, 0)).toEqual([0, 1])
  })
})
