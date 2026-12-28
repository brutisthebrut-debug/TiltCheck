import { describe, it, expect } from "vitest"
import { impliedProb, priceGapPoints, quadrant, calibrationGate, passRate, wilson } from "../DerivationSheets"

describe("derivation math", () => {
  it("implied probability and price gap, capped confidence", () => {
    expect(impliedProb(-110)).toBeCloseTo(0.5238, 3)
    expect(priceGapPoints([{ confidenceScore: 8, odds: -110 }])).toBeCloseTo(27.6, 0)
    expect(priceGapPoints([{ confidenceScore: 10, odds: 100 }])).toBeCloseTo(45, 0)
    expect(priceGapPoints([])).toBeNull()
  })
  it("quadrant separates process from result, push neutral", () => {
    const q = quadrant([
      { status: "lost", reasoningQuality: "sound" }, { status: "won", reasoningQuality: "flawed" },
      { status: "push", reasoningQuality: "sound" }, { status: "won", reasoningQuality: null },
    ] as never)
    expect(q).toEqual({ soundWin: 0, soundLoss: 1, flawedWin: 1, flawedLoss: 0, push: 1 })
  })
  it("calibration gates and pass denominator", () => {
    expect(calibrationGate(49)).toBe("too-early"); expect(calibrationGate(50)).toBe("coarse"); expect(calibrationGate(200)).toBe("buckets")
    expect(passRate(5, 15)).toBe(0.25); expect(passRate(0, 0)).toBeNull()
    const [a, b] = wilson(5, 10); expect(a).toBeLessThan(0.5); expect(b).toBeGreaterThan(0.5)
  })
})
