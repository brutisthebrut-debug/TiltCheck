// @vitest-environment jsdom
//
// Demo workspace regression: the public demo reuses the real Workspace page,
// so it must open on Sharpest (decision quality), not Richest, and any
// fictional crew amounts must be labeled as fictional next to the board.
// Real crews hide other people's amounts; the demo keeps its richness only
// because the people and money are invented and say so.

import { describe, it, expect, vi, afterEach } from "vitest"
import { render, screen, cleanup, fireEvent } from "@testing-library/react"

const board = vi.hoisted(() => [
  {
    userId: 1,
    userName: "Demo Mav",
    avatarColor: "#00ffcc",
    rank: 1,
    wins: 10,
    losses: 5,
    pushes: 0,
    settledCount: 15,
    inPlayCount: 1,
    profit: 2703.51,
    roi: 69.3,
    calibrationScore: 82.5,
    postmortemRate: 90,
    soundRate: 73,
    currentStreak: 2,
    currentStreakType: "win",
    bestSport: "NBA",
    favoriteMistake: null,
    badges: [],
  },
  {
    userId: 2,
    userName: "Demo Steady",
    avatarColor: "#ff66cc",
    rank: 2,
    wins: 8,
    losses: 7,
    pushes: 0,
    settledCount: 15,
    inPlayCount: 0,
    profit: null,
    roi: null,
    calibrationScore: 61,
    postmortemRate: 80,
    soundRate: 67,
    currentStreak: 1,
    currentStreakType: "win",
    bestSport: null,
    favoriteMistake: null,
    badges: [],
  },
])

vi.mock("@workspace/api-client-react", () => ({
  useGetWorkspaceLeaderboard: () => ({
    data: board as never,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
    isRefetching: false,
  }),
  getGetWorkspaceLeaderboardQueryKey: () => ["leaderboard"],
  useCompareWorkspaceMembers: () => ({ data: [] }),
  getCompareWorkspaceMembersQueryKey: () => ["compare"],
  useListBets: () => ({ data: [], isLoading: false }),
  getListBetsQueryKey: () => ["bets"],
  useListParlays: () => ({ data: [], isLoading: false }),
  getListParlaysQueryKey: () => ["parlays"],
}))

vi.mock("@/contexts/UserContext", () => ({
  useUser: () => ({ activeUser: { id: 1, displayName: "Demo Mav" } }),
}))

vi.mock("@/hooks/use-pro", () => ({
  useProStatus: () => ({ isPro: true, isProLoading: false, isProUnknown: false }),
}))

vi.mock("@/hooks/use-crews", () => ({
  useCrews: () => ({ crews: [], activeCrew: null }),
  getCrewActionsEnabled: () => false,
}))

vi.mock("@/components/CrewSwitcher", () => ({ CrewSwitcher: () => null }))
vi.mock("@/components/TrophyCase", () => ({ TrophyCase: () => null }))
vi.mock("@/components/CrewChallengeSection", () => ({ CrewChallengeSection: () => null }))
vi.mock("@/components/UpgradeCard", () => ({ UpgradeCard: () => null }))

import Workspace from "../Workspace"

afterEach(() => { cleanup(); window.history.pushState({}, "", "/") })

describe("demo workspace", () => {
  it("opens on Sharpest and labels fictional amounts", () => {
    window.history.pushState({}, "", "/demo/workspace")
    render(<Workspace />)

    expect(screen.getByTestId("tab-rank-sharpest").getAttribute("aria-selected")).toBe("true")
    expect(screen.getByTestId("tab-rank-richest").getAttribute("aria-selected")).toBe("false")
    expect(screen.getByTestId("text-demo-fictional-amounts").textContent).toContain(
      "fictional amounts",
    )
    // Decision-quality numbers first; fictional profit is not the opening view.
    expect(screen.getByTestId("text-calibration-1").textContent).toContain("82.5")
    expect(screen.queryByText(/2,703/)).toBeNull()

    fireEvent.click(screen.getByTestId("tab-rank-richest"))
    expect(screen.getByText(/Fictional demo amounts/)).toBeTruthy()
    expect(screen.getByText(/2,703/)).toBeTruthy()
    // Other demo members stay redacted exactly like a real crew.
    expect(screen.getByText("Hidden")).toBeTruthy()
    expect(screen.getByText("Amounts hidden")).toBeTruthy()
  })

  it("does not show demo labeling in a real crew", () => {
    window.history.pushState({}, "", "/workspace")
    render(<Workspace />)
    expect(screen.queryByTestId("text-demo-fictional-amounts")).toBeNull()
    expect(screen.getByTestId("tab-rank-sharpest").getAttribute("aria-selected")).toBe("true")
  })
})
