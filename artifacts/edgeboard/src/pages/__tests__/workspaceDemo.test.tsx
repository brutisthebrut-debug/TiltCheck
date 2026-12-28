// @vitest-environment jsdom
//
// Demo workspace regression: the public demo reuses the real Workspace page,
// so it must show Sharpest process only. Richest and profit ordering are
// retired in demo and real crews alike.

import { describe, it, expect, vi, afterEach } from "vitest"
import { render, screen, cleanup } from "@testing-library/react"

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
    profit: null,
    roi: null,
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


vi.mock("@/hooks/use-crews", () => ({
  useCrews: () => ({ crews: [], activeCrew: null }),
  getCrewActionsEnabled: () => false,
}))

vi.mock("@/components/CrewSwitcher", () => ({ CrewSwitcher: () => null }))
vi.mock("@/components/TrophyCase", () => ({ TrophyCase: () => null }))
vi.mock("@/components/CrewChallengeSection", () => ({ CrewChallengeSection: () => null }))

import Workspace from "../Workspace"

afterEach(() => { cleanup(); window.history.pushState({}, "", "/") })

describe("demo workspace", () => {
  it("shows Sharpest process only and labels fictional crew", () => {
    window.history.pushState({}, "", "/demo/workspace")
    render(<Workspace />)

    expect(screen.queryByTestId("tab-rank-richest")).toBeNull()
    expect(screen.queryByText("Richest")).toBeNull()
    expect(screen.getByTestId("text-demo-fictional-amounts").textContent).toContain("fictional people")
    expect(screen.getByTestId("text-calibration-1").textContent).toContain("82.5")
    expect(screen.queryByText(/2,703/)).toBeNull()
    expect(screen.queryByText(/ROI/)).toBeNull()
  })

  it("does not show demo labeling in a real crew", () => {
    window.history.pushState({}, "", "/workspace")
    render(<Workspace />)
    expect(screen.queryByTestId("text-demo-fictional-amounts")).toBeNull()
    expect(screen.queryByText("Richest")).toBeNull()
  })
})
