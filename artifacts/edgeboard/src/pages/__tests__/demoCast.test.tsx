// @vitest-environment jsdom
//
// Fictional demo cast regression: the W1-W8 scrubber is a labeled TEST
// story, never proof. Every surface carries the banner, every record
// carries the is_test_demo class label, amounts are absent, reactions
// are a non-persisting try-out, and cast records never count toward
// founder counts, benchmarking, analytics, or the reviewer denominator.

import { describe, it, expect, afterEach, vi } from "vitest"
import { render, screen, cleanup, fireEvent } from "@testing-library/react"
import DemoCast from "../DemoCast"
import {
  DEMO_CAST,
  DEMO_CAST_BANNER,
  DEMO_CAST_CLASS,
  DEMO_CAST_REACTIONS,
  DEMO_CAST_WEEKS,
  countsTowardRealTotals,
  cumulativeThroughWeek,
} from "@/lib/demoCast"

afterEach(() => {
  cleanup()
  window.localStorage.clear()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe("demo cast fixture labels and exclusion", () => {
  it("labels every cast member and week is_test_demo with amount null", () => {
    expect(DEMO_CAST).toHaveLength(12)
    expect(DEMO_CAST_WEEKS).toHaveLength(8)
    for (const member of DEMO_CAST) {
      expect(member.classLabel).toBe(DEMO_CAST_CLASS)
      expect(member.isTest).toBe(true)
      expect(member.isDemo).toBe(true)
      expect(member.amount).toBeNull()
      expect(member.name.startsWith("TEST ")).toBe(true)
      expect(member.weeks).toHaveLength(8)
      for (const row of member.weeks) {
        expect(row.classLabel).toBe(DEMO_CAST_CLASS)
        expect(row.amount).toBeNull()
        expect(countsTowardRealTotals(row)).toBe(false)
      }
    }
    for (const week of DEMO_CAST_WEEKS) {
      expect(week.classLabel).toBe(DEMO_CAST_CLASS)
      expect(week.isTest).toBe(true)
      expect(week.isDemo).toBe(true)
      expect(week.amount).toBeNull()
      for (const receipt of [...week.receipts.filter(Boolean), ...week.passReceipts]) {
        expect(receipt!.classLabel).toBe(DEMO_CAST_CLASS)
        expect(receipt!.isTest).toBe(true)
        expect(receipt!.isDemo).toBe(true)
        expect(receipt!.amount).toBeNull()
        expect(countsTowardRealTotals(receipt!)).toBe(false)
      }
    }
  })

  it("excludes cast from founder, benchmarking, analytics, and denominator totals", () => {
    for (const record of [...DEMO_CAST, ...DEMO_CAST_WEEKS]) {
      expect(countsTowardRealTotals(record)).toBe(false)
    }
    expect(countsTowardRealTotals({})).toBe(true)
    expect(countsTowardRealTotals({ isDemo: true })).toBe(false)
    expect(countsTowardRealTotals({ isTest: true })).toBe(false)
  })

  it("reconciles to the fictional playbook totals", () => {
    expect(DEMO_CAST_WEEKS.reduce((sum, week) => sum + week.plays, 0)).toBe(123)
    expect(DEMO_CAST_WEEKS.reduce((sum, week) => sum + week.passes, 0)).toBe(55)
    for (const member of DEMO_CAST) {
      const total = cumulativeThroughWeek(member, 8)
      expect(total.sound + total.mixed + total.flawed).toBe(total.plays)
    }
  })

  it("keeps unshared rationale null and never duplicates a receipt in a week", () => {
    for (const week of DEMO_CAST_WEEKS) {
      const ids = week.receipts.filter(Boolean).map((receipt) => receipt!.id)
      expect(new Set(ids).size).toBe(ids.length)
      for (const receipt of week.receipts) {
        if (receipt) expect(receipt.name.startsWith("TEST ")).toBe(true)
      }
    }
  })
})

describe("demo cast page", () => {
  it("shows the fictional banner on every surface and no amounts or profit rank", () => {
    const { container } = render(<DemoCast />)
    for (const testId of [
      "banner-demo-cast-top",
      "banner-demo-cast-scrubber",
      "banner-demo-cast-cards",
      "banner-demo-cast-reveal",
      "banner-demo-cast-passes",
      "banner-demo-cast-footer",
    ]) {
      expect(screen.getByTestId(testId).textContent).toContain(DEMO_CAST_BANNER)
    }
    expect(container.textContent).not.toMatch(/\$\d/)
    expect(container.textContent).not.toMatch(/Richest|ROI|bankroll|profit/i)
    expect(screen.getAllByText(/Graded on process, not picks/).length).toBeGreaterThan(0)
    expect(screen.getByText(/did not join, pay, win, or love/)).toBeTruthy()
  })

  it("scrubs W1 to W8 and updates cumulative sample sizes", () => {
    render(<DemoCast />)
    expect(screen.getByTestId("text-demo-cast-week-summary").textContent).toContain("week 1 of 8")
    const before = screen.getByTestId("text-demo-cast-n-test-captain").textContent
    fireEvent.click(screen.getByTestId("button-demo-cast-week-8"))
    expect(screen.getByTestId("text-demo-cast-week-summary").textContent).toContain("week 8 of 8")
    expect(screen.getByTestId("text-demo-cast-n-test-captain").textContent).not.toBe(before)
    fireEvent.change(screen.getByTestId("slider-demo-cast-week"), { target: { value: "3" } })
    expect(screen.getByTestId("text-demo-cast-week-summary").textContent).toContain("week 3 of 8")
  })

  it("reaction try-out does not persist, fetch, or survive a week change", () => {
    const fetchSpy = vi.fn()
    vi.stubGlobal("fetch", fetchSpy)
    render(<DemoCast />)
    const receipt = DEMO_CAST_WEEKS[0].receipts[0]!
    const token = DEMO_CAST_REACTIONS[0]
    fireEvent.click(screen.getByTestId(`button-demo-cast-reaction-${receipt.id}-${token}`))
    expect(screen.getByTestId(`text-demo-cast-tried-${receipt.id}`).textContent).toContain(
      "Not saved, not counted, not social proof",
    )
    expect(fetchSpy).not.toHaveBeenCalled()
    expect(window.localStorage.length).toBe(0)
    fireEvent.click(screen.getByTestId("button-demo-cast-week-2"))
    expect(screen.queryByTestId(`text-demo-cast-tried-${receipt.id}`)).toBeNull()
  })

  it("shows Pass Counts receipts and the private changed-mind card with helpline", () => {
    render(<DemoCast />)
    expect(screen.getAllByText("Pass counts").length).toBeGreaterThan(0)
    expect(screen.getByTestId("card-demo-cast-changed-mind").textContent).toContain("1-800-MY-RESET")
    expect(screen.getByTestId("card-demo-cast-changed-mind").textContent).toContain("No name")
  })
})
