// @vitest-environment jsdom
//
// Demo profit de-emphasis (Dec 28, 2026): the fictional demo must headline
// process, never Net Profit, ROI, bankroll, wagered, or tilt-tax money, and
// the fictional label must sit inside the tiles and cards themselves. The
// signed-in owner's own money stays visible on personal surfaces.

import type React from "react"
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { render, screen, cleanup } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import Dashboard from "../Dashboard"
import Stats from "../Stats"

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal("ResizeObserver", ResizeObserverStub)

vi.mock("recharts", () => ({
  ResponsiveContainer: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  BarChart: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  LineChart: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Bar: () => null,
  Line: () => null,
  XAxis: () => null,
  YAxis: () => null,
  CartesianGrid: () => null,
  Tooltip: () => null,
  Cell: () => null,
}))

vi.mock("@/components/ui/select", () => ({
  Select: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  SelectTrigger: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  SelectContent: () => null,
  SelectItem: () => null,
  SelectValue: ({ placeholder }: { placeholder?: string }) => <span>{placeholder}</span>,
}))

// Derivation sheets keep their own math tests; stub the surface here so this
// file pins only the demo/owner headline behavior.
vi.mock("@/components/DerivationSheets", () => ({
  DerivationSheets: () => null,
}))

vi.mock("@/lib/shareCard", () => ({
  exportAndShare: vi.fn().mockResolvedValue(undefined),
  exportToClipboard: vi.fn().mockResolvedValue(undefined),
  canCopyImage: () => true,
}))

vi.mock("@/contexts/UserContext", () => ({
  useUser: () => ({
    activeUser: { id: 7, displayName: "Test Bettor", avatarColor: "#6366f1", recapSeenWeek: null },
    allUsers: [],
    isLoading: false,
    needsClaim: false,
    refreshUser: () => {},
  }),
}))

vi.mock("@/hooks/use-pro", () => ({
  useProStatus: () => ({ isPro: true, isProLoading: false, isProUnknown: false }),
}))

vi.mock("@/lib/recapTeaser", () => ({
  isRecapUnseen: () => false,
}))

vi.mock("wouter", async (importOriginal) => {
  const actual = await importOriginal<typeof import("wouter")>()
  return {
    ...actual,
    useParams: () => ({}),
    Link: ({ href, children, ...props }: { href: string; children: React.ReactNode; [k: string]: unknown }) => (
      <a href={href} {...props}>{children}</a>
    ),
  }
})

vi.mock("@workspace/weeks", () => ({
  dayOf: () => "2026-07-15",
  addDays: () => "2026-06-15",
}))

function queryOk<T>(data: T) {
  return { data, isLoading: false, isError: false, isRefetching: false, refetch: vi.fn() }
}

// One summary shape serving both pages, carrying the exact money figures the
// live demo used to headline so absence assertions cannot pass vacuously.
const summary = {
  wins: 30,
  losses: 12,
  pushes: 1,
  pending: 1,
  winRate: 71.4,
  roi: 69.3,
  totalProfit: 4303.29,
  totalWagered: 6210,
  avgConfidence: 6.4,
  currentStreak: 2,
  currentStreakType: "win",
  longestWinStreak: 5,
  straightBetRecord: { wins: 28, losses: 11, pushes: 1 },
  parlayRecord: { wins: 2, losses: 1, pushes: 0 },
  bestBetProfit: 120,
  avgOdds: -108,
}

const sportStats = [
  { sport: "NFL", wins: 18, losses: 6, pushes: 0, winRate: 75, totalWagered: 4000, profit: 2900, roi: 72.5 },
  { sport: "NBA", wins: 10, losses: 5, pushes: 1, winRate: 66.7, totalWagered: 2210, profit: 1403.29, roi: 63.5 },
]

const insights = {
  reviewedCount: 20,
  lossesWithReason: 8,
  missReasons: [{ reason: "emotional", count: 3 }],
  soundReasoning: { winRate: 75, wins: 15, total: 20 },
  flawedReasoning: { winRate: 40, wins: 4, total: 10 },
  recentNotes: [],
}

const confidenceData = [
  { confidenceRange: "1-3", winRate: 40, totalBets: 10 },
  { confidenceRange: "7-10", winRate: 75, totalBets: 20 },
]

const leakProfile = {
  settledCount: 43,
  recentWindowDays: 30,
  avgStake: 150,
  lastLossAt: "2026-07-10T00:00:00.000Z",
  worstSport: { sport: "NBA", netLoss: -230.5, bets: 12, recentNet: -80.25, recentBets: 4 },
  overconfidence: null,
  topMissReason: null,
  roiBand: "top_10",
  trendFlip: false,
  tiltSpiral: {
    recentLosses: 3,
    windowHours: 6,
    rapidPlays: 4,
    stakeRatio: 2.5,
    burstAvgStake: 375,
    tiltEventCount: 3,
    tiltCostDollars: 900,
  },
}

const pendingBet = {
  id: 99,
  pick: "Fictional pick",
  event: "Fictional game",
  gameDate: "2026-07-15",
  stake: 250,
  confidenceScore: 8,
  status: "pending",
}

vi.mock("@workspace/api-client-react", () => ({
  useGetStatsSummary: () => queryOk(summary),
  useGetStatsBySport: () => queryOk(sportStats),
  useGetConfidenceAnalysis: () => queryOk(confidenceData),
  useGetStatsInsights: () => queryOk(insights),
  useGetStatsPeerBenchmarks: () => ({ data: undefined, isLoading: false }),
  useGetRecentActivity: () => queryOk([
    { id: 1, userName: "Demo Bettor", type: "bet", sport: "NFL", description: "Fictional play", stake: 250, profit: 227.27, status: "won" },
  ]),
  useGetBankroll: () => queryOk({ currentBalance: 9303.29 }),
  useListBets: () => queryOk([pendingBet]),
  useListParlays: () => queryOk([]),
  useGetNeedsSettling: () => queryOk({ count: 1, bets: [pendingBet], parlays: [] }),
  useGetStreaks: () => queryOk(undefined),
  useGetUserBadges: () => queryOk([]),
  useGetLeakProfile: () => queryOk(leakProfile),
  useGetBillingStatus: () => queryOk({ isPro: true, proUntil: null, source: "subscription" }),
  useMarkLeakCelebrationSeen: () => ({ mutate: vi.fn() }),
  getGetBillingStatusQueryKey: () => ["billing-status"],
  getGetLeakProfileQueryKey: () => ["leak-profile"],
  getGetStreaksQueryKey: () => ["streaks"],
  getGetUserBadgesQueryKey: () => ["user-badges"],
  getGetStatsSummaryQueryKey: (p: unknown) => ["stats-summary", p],
  getGetStatsBySportQueryKey: (p: unknown) => ["stats-by-sport", p],
  getGetConfidenceAnalysisQueryKey: (p: unknown) => ["confidence-analysis", p],
  getGetStatsInsightsQueryKey: (p: unknown) => ["stats-insights", p],
  getGetStatsPeerBenchmarksQueryKey: () => ["stats-peer-benchmarks"],
  getGetRecentActivityQueryKey: () => ["recent-activity"],
  getGetBankrollQueryKey: () => ["bankroll"],
  getListBetsQueryKey: () => ["bets"],
  getListParlaysQueryKey: () => ["parlays"],
  getGetNeedsSettlingQueryKey: () => ["needs-settling"],
}))

function renderWithClient(node: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={client}>{node}</QueryClientProvider>)
}

function goTo(path: string) {
  window.history.pushState({}, "", path)
}

beforeEach(() => {
  cleanup()
  localStorage.clear()
})

afterEach(() => {
  goTo("/")
})

const MONEY_HEADLINE = /net profit|\broi\b|bankroll|wagered|tilt tax|\$/i

describe("demo Dashboard process headlines", () => {
  it("shows graded count and confidence with fictional in-tile labels, no money headline", () => {
    goTo("/demo/dashboard")
    const { container } = renderWithClient(<Dashboard />)

    expect(screen.getByTestId("card-demo-decisions-graded").textContent).toContain("Decisions graded (fictional)")
    expect(screen.getByTestId("card-demo-decisions-graded").textContent).toContain("43")
    expect(screen.getByTestId("card-demo-avg-confidence").textContent).toContain("Avg confidence (fictional)")
    expect(screen.getByTestId("card-demo-avg-confidence").textContent).toContain("6.4/10")
    expect(screen.getByTestId("card-demo-avg-confidence").textContent).toContain("n=43")
    expect(screen.getAllByText(/fictional demo data/i).length).toBeGreaterThan(0)
    // Leak and tilt read as counts and pace in demo, never dollars.
    expect(screen.getByTestId("badge-demo-leak-fictional")).toBeTruthy()
    expect(screen.getByTestId("text-leak-figure").textContent).toBe("12")
    expect(screen.getByTestId("text-demo-tilt-fictional")).toBeTruthy()
    expect(container.textContent).not.toMatch(MONEY_HEADLINE)
    expect(container.textContent).not.toContain("69.3")
    expect(container.textContent).not.toContain("4,303")
  })

  it("owner Dashboard still shows bankroll, net, ROI, and wagered", () => {
    goTo("/dashboard")
    const { container } = renderWithClient(<Dashboard />)

    expect(container.textContent).toContain("Current Bankroll")
    expect(container.textContent).toContain("$9,303.29")
    expect(container.textContent).toContain("ROI")
    expect(container.textContent).toContain("+69.3%")
    expect(container.textContent).toMatch(/total wagered/i)
    expect(screen.getByTestId("text-leak-figure").textContent).toBe("-$230.50")
    expect(screen.queryByTestId("card-demo-decisions-graded")).toBeNull()
  })
})

describe("demo Stats process headlines", () => {
  it("shows decisions by sport and graded count, hides money columns, labels fictional in-surface", () => {
    goTo("/demo/stats")
    const { container } = renderWithClient(<Stats />)

    expect(screen.getByTestId("card-demo-stats-graded").textContent).toContain("Decisions graded (fictional)")
    expect(container.textContent).toContain("Decisions by Sport (fictional)")
    expect(container.textContent).toContain("Sound reasoning")
    expect(screen.getByTestId("badge-demo-lessons-fictional")).toBeTruthy()
    // Both off-screen share cards carry the fictional label inside the card.
    expect(screen.getAllByTestId("share-fictional-label").length).toBe(2)
    expect(container.textContent).not.toMatch(MONEY_HEADLINE)
    expect(container.textContent).not.toMatch(/profit by sport|best bet p\/l/i)
    expect(container.textContent).not.toContain("69.3")
  })

  it("owner Stats still shows profit by sport, best bet, and money columns", () => {
    goTo("/stats")
    const { container } = renderWithClient(<Stats />)

    expect(container.textContent).toContain("Profit by Sport")
    expect(container.textContent).toContain("Best Bet P/L")
    expect(container.textContent).toContain("Wagered")
    expect(container.textContent).toContain("Profit")
    expect(container.textContent).toContain("ROI")
    expect(screen.queryByTestId("card-demo-stats-graded")).toBeNull()
    expect(screen.queryByTestId("share-fictional-label")).toBeNull()
  })
})
