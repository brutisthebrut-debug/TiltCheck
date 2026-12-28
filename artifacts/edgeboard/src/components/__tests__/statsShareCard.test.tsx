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

  it("labels fictional demo data inside both exported cards", () => {
    const { unmount } = render(<StatsShareCard data={{ ...data, fictional: true }} />)
    expect(screen.getByTestId("share-fictional-label").textContent).toContain("Fictional demo data")
    expect(screen.getByText(/Not real results or proof/)).toBeTruthy()
    unmount()
    render(<StatsShareCardPortrait data={{ ...data, fictional: true }} />)
    expect(screen.getByTestId("share-fictional-label").textContent).toContain("Fictional demo data")
    expect(screen.getByText(/Not real results or proof/)).toBeTruthy()
  })

  it("fictional cards headline process only, never Net Profit, ROI, or bankroll money", () => {
    const landscape = render(<StatsShareCard data={{ ...data, fictional: true }} />)
    expect(landscape.container.textContent).toContain("Fictional demo data")
    expect(landscape.container.textContent).toContain("Calibration Spread")
    expect(landscape.container.textContent).toContain("Decisions Settled")
    expect(landscape.container.textContent).not.toMatch(/net profit|\broi\b|bankroll|wagered|\$/i)
    landscape.unmount()
    const portrait = render(<StatsShareCardPortrait data={{ ...data, fictional: true }} />)
    expect(portrait.container.textContent).toContain("Fictional demo data")
    expect(portrait.container.textContent).toContain("Calibration Spread")
    expect(portrait.container.textContent).not.toMatch(/net profit|\broi\b|bankroll|wagered|\$/i)
  })

  it("does not label a real tape fictional", () => {
    const { unmount } = render(<StatsShareCard data={data} />)
    expect(screen.queryByTestId("share-fictional-label")).toBeNull()
    unmount()
    render(<StatsShareCardPortrait data={data} />)
    expect(screen.queryByTestId("share-fictional-label")).toBeNull()
  })

  it("portrait card shows process and no money or streak claim", () => {
    render(<StatsShareCardPortrait data={data} />)
    expect(screen.getByText("Calibration Spread")).toBeTruthy()
    expect(screen.getByText("Decisions Settled")).toBeTruthy()
    expect(screen.getByText("Receipts")).toBeTruthy()
    expect(screen.queryByText(/ROI|streak|Best Sport|\$/i)).toBeNull()
  })
})
