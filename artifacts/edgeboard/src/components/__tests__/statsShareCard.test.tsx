// @vitest-environment jsdom
import { describe, it, expect, afterEach } from "vitest"
import { render, screen, cleanup } from "@testing-library/react"
import { StatsShareCard, StatsShareCardPortrait } from "../StatsShareCard"

const data = {
  displayName: "Test Bettor",
  avatarColor: "#6366f1",
  calibrationSpread: 18.5,
  avgConfidence: 6.4,
  wins: 5,
  losses: 4,
  pushes: 1,
  filterLabel: "All time",
}

afterEach(() => cleanup())

describe("StatsShareCard process brag", () => {
  it("landscape card shows process and no money or streak claim", () => {
    render(<StatsShareCard data={data} />)
    expect(screen.getByText("Calibration Spread")).toBeTruthy()
    expect(screen.getByText("Decisions Settled")).toBeTruthy()
    expect(screen.getByText("Avg Confidence")).toBeTruthy()
    expect(screen.getAllByText(/graded on process, not picks/i).length).toBeGreaterThan(0)
    expect(screen.queryByText(/ROI|streak|Best Sport|\$/i)).toBeNull()
  })

  it("portrait card shows process and no money or streak claim", () => {
    render(<StatsShareCardPortrait data={data} />)
    expect(screen.getByText("Calibration Spread")).toBeTruthy()
    expect(screen.getByText("Decisions Settled")).toBeTruthy()
    expect(screen.getByText("Receipts")).toBeTruthy()
    expect(screen.queryByText(/ROI|streak|Best Sport|\$/i)).toBeNull()
  })
})
