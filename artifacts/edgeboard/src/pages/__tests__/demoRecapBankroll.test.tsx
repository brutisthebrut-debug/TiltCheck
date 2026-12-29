// @vitest-environment jsdom
//
// Demo profit de-emphasis, Recap, Bankroll, and Layout nav (Dec 29, 2026):
// the fictional demo headlines decisions graded, passes, sample size with
// its denominator arithmetic, and ledger pace, never Net Profit, ROI,
// bankroll, wagered, units, or dollar figures. The fictional label sits
// inside every demo card, including loading and error cards. Uncontrolled
// server strings (titles, names, leak label, ledger type, reference type,
// notes, narrative) never render raw in demo. The signed-in owner's own
// money, units, and controls stay visible, and crew amount hiding is
// untouched. Fixtures reconcile arithmetically and carry sentinel money
// figures everywhere the demo used to headline, so absence assertions
// cannot pass vacuously.

import type React from "react"
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { render, screen, cleanup, within } from "@testing-library/react"
import Recap from "../Recap"
import Bankroll from "../Bankroll"
import { Layout } from "@/components/Layout"

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal("ResizeObserver", ResizeObserverStub)

// Mutable query modes for loading/error states, plus captured chart props so
// the demo pace chart is proven to plot settled counts, not balances.
const harness = vi.hoisted(() => ({
  recapMode: "ok" as "ok" | "loading" | "error",
  tapeMode: "ok" as "ok" | "loading" | "error",
  bankrollMode: "ok" as "ok" | "loading" | "error",
  txMode: "ok" as "ok" | "loading" | "error",
  chart: {
    areaDataKeys: [] as Array<string | undefined>,
    chartData: [] as Array<Array<Record<string, unknown>>>,
    tooltipFormatters: [] as Array<((value: number) => [string, string]) | undefined>,
    yDomains: [] as Array<unknown>,
  },
}))

vi.mock("recharts", () => ({
  ResponsiveContainer: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  AreaChart: ({ children, data }: { children: React.ReactNode; data: Array<Record<string, unknown>> }) => {
    harness.chart.chartData.push(data)
    return <div>{children}</div>
  },
  Area: ({ dataKey }: { dataKey?: string }) => {
    harness.chart.areaDataKeys.push(dataKey)
    return null
  },
  XAxis: () => null,
  YAxis: ({ domain }: { domain?: unknown }) => {
    harness.chart.yDomains.push(domain)
    return null
  },
  CartesianGrid: () => null,
  Tooltip: ({ formatter }: { formatter?: (value: number) => [string, string] }) => {
    harness.chart.tooltipFormatters.push(formatter)
    return null
  },
}))

vi.mock("wouter", () => ({
  Link: ({ children, href, className }: { children: React.ReactNode; href: string; className?: string }) => (
    <a href={href} className={className}>{children}</a>
  ),
  useLocation: () => ["/bankroll", vi.fn()],
}))

vi.mock("@clerk/react", () => ({
  useClerk: () => ({ signOut: vi.fn() }),
}))

vi.mock("@/components/BadgeWatcher", () => ({ BadgeWatcher: () => null }))
vi.mock("@/components/ArcCredit", () => ({ ArcCredit: () => null }))
vi.mock("@/components/CrewSwitcher", () => ({ CrewSwitcher: () => null }))

vi.mock("@/components/ui/select", () => ({
  Select: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  SelectTrigger: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  SelectContent: () => null,
  SelectItem: () => null,
  SelectValue: ({ placeholder }: { placeholder?: string }) => <span>{placeholder}</span>,
}))

vi.mock("@/components/ExportCsvButton", () => ({
  ExportCsvButton: ({ testId }: { testId?: string }) => (
    <button type="button" data-testid={testId}>Export CSV</button>
  ),
}))

vi.mock("@/contexts/UserContext", () => ({
  useUser: () => ({
    activeUser: {
      id: 7,
      displayName: "Test Bettor",
      username: "testbettor",
      avatarColor: "#6366f1",
      recapSeenWeek: "2026-07-06",
      isFounder: false,
    },
    allUsers: [],
    isLoading: false,
    needsClaim: false,
    refreshUser: () => {},
  }),
}))

vi.mock("@/lib/recapTeaser", () => ({
  latestRecapWeekStart: () => "2026-07-06",
  isRecapUnseen: () => false,
  addDays: (day: string, days: number) => (days > 0 ? "2026-07-13" : day),
}))

function queryOk<T>(data: T) {
  return { data, isLoading: false, isError: false, isRefetching: false, refetch: vi.fn() }
}
function queryLoading() {
  return { data: undefined, isLoading: true, isError: false, isRefetching: false, refetch: vi.fn() }
}
function queryError() {
  return { data: undefined, isLoading: false, isError: true, isRefetching: false, refetch: vi.fn() }
}

// Reconciled recap fixture: 9 settled (6-3-0) + 2 passes = 11 decisions,
// sample n=11. Profit $125.00 on $450 wagered = +27.8% ROI (rounded), and
// units = 125 / (450 / 9) = +2.5u. Titles, names, and the leak label carry
// sentinel dollar strings so demo genericization is proven, not assumed.
const recap = {
  weekStart: "2026-07-06",
  weekEnd: "2026-07-12",
  personal: {
    userId: 7,
    loggedCount: 9,
    settledCount: 9,
    passCount: 2,
    decisionCount: 11,
    sampleN: 11,
    wins: 6,
    losses: 3,
    pushes: 0,
    profit: 125,
    totalWagered: 450,
    roi: 27.8,
    bestWin: {
      type: "bet",
      id: 1,
      userId: 7,
      userName: "Demo Bettor",
      title: "Fictional sound call $375.00",
      odds: 145,
      amount: 375,
      reasoningQuality: "sound",
    },
    worstBeat: {
      type: "bet",
      id: 2,
      userId: 7,
      userName: "Demo Bettor",
      title: "Fictional sound loss -$250.00",
      odds: -110,
      amount: -250,
      reasoningQuality: "sound",
    },
    leak: { kind: "sport", label: "NBA $230.50", amount: -230.5, count: 3 },
  },
  crew: {
    passCount: 4,
    bestPass: {
      type: "bet",
      id: 3,
      userId: 8,
      userName: "Crew Mate",
      title: "Fictional pass spot $555.55",
      odds: -105,
      amount: 555.55,
      reasoningQuality: null,
    },
    winner: { userId: 8, userName: "Crew Mate", profit: 777.77, wins: 8, losses: 2 },
    biggestUpset: {
      type: "bet",
      id: 4,
      userId: 8,
      userName: "Crew Mate",
      title: "Fictional grain read $888.88",
      odds: 220,
      amount: 888.88,
      reasoningQuality: "sound",
    },
    worstBeat: {
      type: "bet",
      id: 5,
      userId: 9,
      userName: "Other Mate",
      title: "Fictional crew beat $999.99",
      odds: -115,
      amount: -999.99,
      reasoningQuality: "sound",
    },
  },
}

// Reconciled bankroll fixture: starting $5,000 + $1,500 deposited - $200
// withdrawn + $125 net (the same $375 win and $250 loss as the recap, push
// $0) = $6,425 current. Net P/L $125, ROI 125 / 5,000 = +2.5%. Ledger
// shown: 5 entries = 3 settled + 2 other moves. History: 6 points = the
// starting point + those 5 entries, ending at the current balance.
const bankroll = {
  userId: 7,
  currentBalance: 6425,
  startingBalance: 5000,
  totalDeposited: 1500,
  totalWithdrawn: 200,
  netProfitLoss: 125,
  roi: 2.5,
}

const transactions = [
  {
    id: 1,
    userId: 7,
    type: "deposit",
    amount: 1500,
    balanceAfter: 6500,
    note: "$1,500 reload",
    referenceId: null,
    referenceType: null,
    createdAt: "2026-07-06T12:00:00.000Z",
  },
  {
    id: 2,
    userId: 7,
    type: "bet_win",
    amount: 375,
    balanceAfter: 6875,
    note: null,
    referenceId: 1,
    referenceType: "bet-$888.88",
    createdAt: "2026-07-07T12:00:00.000Z",
  },
  {
    id: 3,
    userId: 7,
    type: "bet_loss",
    amount: -250,
    balanceAfter: 6625,
    note: null,
    referenceId: 2,
    referenceType: "bet",
    createdAt: "2026-07-08T12:00:00.000Z",
  },
  {
    id: 4,
    userId: 7,
    type: "bet_push",
    amount: 0,
    balanceAfter: 6625,
    note: null,
    referenceId: 3,
    referenceType: "bet",
    createdAt: "2026-07-09T12:00:00.000Z",
  },
  {
    id: 5,
    userId: 7,
    type: "withdraw",
    amount: -200,
    balanceAfter: 6425,
    note: null,
    referenceId: null,
    referenceType: null,
    createdAt: "2026-07-10T12:00:00.000Z",
  },
]

const history = {
  startingBalance: 5000,
  points: [
    { date: "2026-07-06T00:00:00.000Z", balance: 5000, type: "starting", amount: 0 },
    { date: "2026-07-06T12:00:00.000Z", balance: 6500, type: "deposit", amount: 1500 },
    { date: "2026-07-07T12:00:00.000Z", balance: 6875, type: "bet_win", amount: 375 },
    { date: "2026-07-08T12:00:00.000Z", balance: 6625, type: "bet_loss", amount: -250 },
    { date: "2026-07-09T12:00:00.000Z", balance: 6625, type: "bet_push", amount: 0 },
    { date: "2026-07-10T12:00:00.000Z", balance: 6425, type: "withdraw", amount: -200 },
  ],
}

vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries: vi.fn(), setQueryData: vi.fn() }),
  useInfiniteQuery: () =>
    harness.txMode === "loading"
      ? {
          data: undefined,
          isLoading: true,
          isError: false,
          isRefetching: false,
          refetch: vi.fn(),
          fetchNextPage: vi.fn(),
          hasNextPage: false,
          isFetchingNextPage: false,
        }
      : harness.txMode === "error"
        ? {
            data: undefined,
            isLoading: false,
            isError: true,
            isRefetching: false,
            refetch: vi.fn(),
            fetchNextPage: vi.fn(),
            hasNextPage: false,
            isFetchingNextPage: false,
          }
        : {
            data: { pages: [transactions] },
            isLoading: false,
            isError: false,
            isRefetching: false,
            refetch: vi.fn(),
            fetchNextPage: vi.fn(),
            hasNextPage: false,
            isFetchingNextPage: false,
          },
}))

vi.mock("@workspace/api-client-react", () => ({
  useGetWeeklyRecap: () =>
    harness.recapMode === "loading" ? queryLoading() : harness.recapMode === "error" ? queryError() : queryOk(recap),
  useGetRecapNarrative: () =>
    harness.tapeMode === "loading"
      ? queryLoading()
      : harness.tapeMode === "error"
        ? queryError()
        : queryOk({
            weekStart: "2026-07-06",
            narrative: "You banked $125.00 in profit at +27.8% ROI this week.",
            limitReached: false,
          }),
  useMarkRecapSeen: () => ({ mutate: vi.fn() }),
  getGetWeeklyRecapQueryKey: (p: unknown) => ["weekly-recap", p],
  getGetRecapNarrativeQueryKey: (p: unknown) => ["recap-narrative", p],
  getGetCurrentUserQueryKey: () => ["current-user"],
  useGetBankroll: () =>
    harness.bankrollMode === "loading"
      ? queryLoading()
      : harness.bankrollMode === "error"
        ? queryError()
        : queryOk(bankroll),
  // Lazy: the hoisted mock factory runs during import, before the
  // transactions fixture initializes, so resolve it at call time.
  listTransactions: vi.fn(() => Promise.resolve(transactions)),
  useGetBankrollHistory: () => queryOk(history),
  getGetBankrollQueryKey: (p: unknown) => ["bankroll", p],
  getListTransactionsQueryKey: (p: unknown) => ["transactions", p],
  getGetBankrollHistoryQueryKey: (p: unknown) => ["bankroll-history", p],
  useCreateTransaction: () => ({ mutate: vi.fn(), isPending: false }),
  useUpdateUser: () => ({ mutate: vi.fn(), isPending: false }),
  exportTransactionsCsv: vi.fn().mockResolvedValue(""),
  useGetNeedsSettling: () => queryOk({ count: 0 }),
  getGetNeedsSettlingQueryKey: (p: unknown) => ["needs-settling", p],
}))

function goTo(path: string) {
  window.history.pushState({}, "", path)
}

beforeEach(() => {
  cleanup()
  localStorage.clear()
  harness.recapMode = "ok"
  harness.tapeMode = "ok"
  harness.bankrollMode = "ok"
  harness.txMode = "ok"
  harness.chart.areaDataKeys = []
  harness.chart.chartData = []
  harness.chart.tooltipFormatters = []
  harness.chart.yDomains = []
})

afterEach(() => {
  goTo("/")
})

const MONEY_HEADLINE = /net profit|net p\/l|\broi\b|bankroll|wagered|\$/i
const MONEY_FIGURES = /125\.00|6,425|27\.8|230\.50|777\.77|888\.88|999\.99|555\.55|375\.00|6,625|1,500/

describe("demo Recap process headlines", () => {
  it("headlines decisions graded, passes, and calibration sample with fictional label in every card, no money", () => {
    goTo("/demo/recap")
    const { container } = render(<Recap />)

    const record = screen.getByTestId("card-recap-record")
    expect(record.textContent).toContain("Decisions graded (fictional)")
    expect(record.textContent).toContain("11")
    expect(screen.getByTestId("text-demo-recap-process").textContent).toContain("9 settled decisions graded")
    expect(screen.getByTestId("text-demo-recap-process").textContent).toContain("2 considered passes counted")
    expect(screen.getByTestId("text-demo-recap-process").textContent).toContain("Calibration sample n=11")
    expect(screen.getByTestId("text-demo-recap-process").textContent).toContain("9 settled + 2 passes = 11 graded")
    expect(screen.getByTestId("text-demo-recap-process").textContent).toContain("Too early to read calibration")
    expect(screen.getByTestId("text-demo-recap-process").textContent).toContain("separate rolling 28-day process title")
    expect(screen.getByTestId("text-recap-pass-counts").textContent).toContain("n=11 decisions")

    // The narrated tape cannot smuggle a dollar brag into the demo.
    expect(screen.getByTestId("card-recap-tape").textContent).toContain("The tape (fictional)")
    expect(screen.getByTestId("card-recap-tape").textContent).toContain("sample n=11")

    // The leak reads a repeat-pattern count with its loss denominator.
    expect(screen.getByTestId("card-recap-leak").textContent).toContain("The repeat pattern (fictional)")
    expect(screen.getByTestId("card-recap-leak").textContent).toContain("One fictional market keeps showing up in the graded losses")
    expect(screen.getByTestId("card-recap-leak").textContent).toContain("of 3 graded losses")
    expect(screen.getByTestId("card-recap-leak").textContent).toContain("9 settled, weekly sample n=11")
    expect(screen.getByTestId("text-demo-recap-leak-count").textContent).toBe("3")

    // Crew title carries its own 28-day denominator, distinct from the week.
    expect(screen.getByTestId("card-recap-crew-winner").textContent).toContain("denominator n=10 settled in that 28-day window")
    expect(screen.getByTestId("card-recap-crew-winner").textContent).toContain("graded on process, not profit")
    expect(screen.getByTestId("card-recap-best-pass").textContent).toContain("amounts hidden")

    // Fictional label inside every single demo card, not just somewhere.
    for (const cardId of [
      "card-recap-record",
      "card-recap-tape",
      "card-recap-best-win",
      "card-recap-worst-beat",
      "card-recap-leak",
      "card-recap-crew-winner",
      "card-recap-best-pass",
      "card-recap-crew-upset",
      "card-recap-crew-beat",
    ]) {
      expect(within(screen.getByTestId(cardId)).getByTestId("text-demo-recap-fictional")).toBeTruthy()
    }

    // Uncontrolled strings never render raw in demo.
    expect(container.textContent).not.toContain("Crew Mate")
    expect(container.textContent).not.toContain("Other Mate")
    expect(container.textContent).not.toContain("NBA")
    expect(container.textContent).not.toMatch(MONEY_HEADLINE)
    expect(container.textContent).not.toMatch(MONEY_FIGURES)
    expect(container.textContent).not.toContain("winning week")
  })

  it("owner Recap still shows profit, units, ROI, dollar leak, titles, and narrative", () => {
    goTo("/recap")
    const { container } = render(<Recap />)

    expect(container.textContent).toContain("Your week")
    expect(container.textContent).toContain("6-3")
    expect(container.textContent).toContain("+$125.00")
    expect(container.textContent).toContain("+2.5u")
    expect(container.textContent).toContain("+27.8% ROI")
    expect(container.textContent).toContain("A winning week")
    expect(screen.getByTestId("card-recap-best-win").textContent).toContain("Fictional sound call $375.00")
    expect(screen.getByTestId("card-recap-leak").textContent).toContain("You lose money on NBA $230.50")
    expect(screen.getByTestId("card-recap-leak").textContent).toContain("-$230.50")
    expect(screen.getByTestId("card-recap-tape").textContent).toContain("You banked $125.00")
    expect(screen.getByTestId("card-recap-crew-winner").textContent).toContain("Crew Mate holds Sharpest")
    expect(screen.queryByTestId("text-demo-recap-process")).toBeNull()
    expect(screen.queryByTestId("text-demo-recap-fictional")).toBeNull()
    // Crew winner profit hiding holds for the owner too. (Crew titles are
    // owner-visible text; the amount fields behind them never render, and
    // demo genericizes the titles entirely, proven above.)
    expect(screen.getByTestId("card-recap-crew-winner").textContent).not.toContain("777.77")
  })

  it("demo Recap loading, tape loading, and error cards each carry the fictional label inside", () => {
    goTo("/demo/recap")
    harness.recapMode = "loading"
    render(<Recap />)
    for (const cardId of ["card-recap-loading-1", "card-recap-loading-2", "card-recap-loading-3"]) {
      expect(within(screen.getByTestId(cardId)).getByTestId("text-demo-recap-fictional")).toBeTruthy()
    }
    cleanup()

    harness.recapMode = "ok"
    harness.tapeMode = "loading"
    render(<Recap />)
    expect(within(screen.getByTestId("card-recap-tape-loading")).getByTestId("text-demo-recap-fictional")).toBeTruthy()
    cleanup()

    harness.tapeMode = "ok"
    harness.recapMode = "error"
    render(<Recap />)
    expect(within(screen.getByTestId("card-recap-error")).getByTestId("text-demo-recap-fictional")).toBeTruthy()
  })
})

describe("demo Bankroll process ledger", () => {
  it("shows decisions settled of entries shown and pace with fictional label in every card, no money", () => {
    goTo("/demo/bankroll")
    const { container } = render(<Bankroll />)

    expect(container.textContent).toContain("Decision Ledger")
    const process = screen.getByTestId("card-demo-ledger-process")
    expect(process.textContent).toContain("Decisions settled (fictional)")
    expect(process.textContent).toContain("3 of 5 ledger entries shown are settled decisions")
    expect(process.textContent).toContain("Ledger entries shown (fictional)")
    expect(process.textContent).toContain("Other ledger moves recorded (fictional)")
    expect(process.textContent).toContain("Shown-ledger denominator n=5 entries shown (3 settled + 2 other moves = 5)")
    expect(process.textContent).toContain("not a calibration sample")

    expect(screen.getByTestId("card-bankroll-trend").textContent).toContain("Decision Pace Over Time (fictional)")
    expect(screen.getByTestId("card-bankroll-trend").textContent).toContain("3 settled among 6 history points")
    expect(container.textContent).toContain("Ledger History (fictional)")
    expect(container.textContent).toContain("fictional entry, amount hidden")

    // Generic demo ledger types only: no raw type or reference strings.
    expect(screen.getAllByText("Settled decision (fictional)")).toHaveLength(3)
    expect(screen.getAllByText("Ledger move (fictional)")).toHaveLength(2)
    expect(container.textContent).not.toContain("Bet Win")
    expect(container.textContent).not.toContain("Bet Loss")
    expect(container.textContent).not.toContain("Deposit")
    expect(container.textContent).not.toContain("Withdraw")

    for (const cardId of ["card-demo-ledger-process-card", "card-bankroll-trend", "card-bankroll-ledger"]) {
      expect(within(screen.getByTestId(cardId)).getByTestId("text-demo-bankroll-fictional")).toBeTruthy()
    }

    // Chart props: pace of settled decisions, no balance field in the data.
    expect(harness.chart.areaDataKeys).toContain("settledSoFar")
    expect(harness.chart.areaDataKeys).not.toContain("balance")
    const demoData = harness.chart.chartData[harness.chart.chartData.length - 1]
    expect(demoData.map((d) => d.settledSoFar)).toEqual([0, 0, 1, 2, 3, 3])
    expect(demoData.every((d) => !("balance" in d) && !("amount" in d))).toBe(true)
    const demoFormatter = harness.chart.tooltipFormatters[harness.chart.tooltipFormatters.length - 1]
    expect(demoFormatter?.(3)).toEqual(["3", "Settled decisions (fictional)"])
    expect(harness.chart.yDomains).toContainEqual([0, "dataMax"])

    // Owner-only money controls stay out of the demo entirely.
    expect(screen.queryByTestId("button-export-bankroll-csv")).toBeNull()
    expect(container.textContent).not.toContain("Update Balance")
    expect(container.textContent).not.toContain("Edit Start")

    expect(container.textContent).not.toMatch(MONEY_HEADLINE)
    expect(container.textContent).not.toMatch(MONEY_FIGURES)
    expect(container.textContent).not.toContain("reload")
    expect(container.textContent).not.toContain("Current Balance")
    expect(container.textContent).not.toContain("Deposited")
  })

  it("owner Bankroll still shows balance, net P/L, ROI, deposits, controls, and ledger amounts", () => {
    goTo("/bankroll")
    const { container } = render(<Bankroll />)

    expect(container.textContent).toContain("Bankroll")
    expect(container.textContent).toContain("Current Balance")
    expect(container.textContent).toContain("$6,425.00")
    expect(container.textContent).toContain("Net P/L:")
    expect(container.textContent).toContain("+$125.00")
    expect(container.textContent).toContain("Total ROI")
    expect(container.textContent).toContain("+2.5%")
    expect(container.textContent).toContain("Starting Balance")
    expect(container.textContent).toContain("$5,000.00")
    expect(container.textContent).toContain("Deposited")
    expect(container.textContent).toContain("$1,500.00")
    expect(container.textContent).toContain("Withdrawn")
    expect(container.textContent).toContain("$200.00")
    expect(container.textContent).toContain("Balance Over Time")
    expect(container.textContent).toContain("Transaction History")
    expect(container.textContent).toContain("Bet Win")
    expect(container.textContent).toContain("bet-$888.88")
    expect(container.textContent).toContain("$1,500 reload")
    expect(container.textContent).toContain("Bal: $6,425.00")

    // Owner controls all present.
    expect(screen.getByTestId("button-export-bankroll-csv")).toBeTruthy()
    expect(container.textContent).toContain("Edit Start")
    expect(container.textContent).toContain("Update Balance")

    // Owner chart still plots balance.
    expect(harness.chart.areaDataKeys).toContain("balance")
    const ownerData = harness.chart.chartData[harness.chart.chartData.length - 1]
    expect(ownerData.map((d) => d.balance)).toEqual([5000, 6500, 6875, 6625, 6625, 6425])
    const ownerFormatter = harness.chart.tooltipFormatters[harness.chart.tooltipFormatters.length - 1]
    expect(ownerFormatter?.(6425)).toEqual(["$6,425.00", "Balance"])

    expect(screen.queryByTestId("card-demo-ledger-process")).toBeNull()
    expect(screen.queryByTestId("text-demo-bankroll-fictional")).toBeNull()
  })

  it("demo Bankroll loading and error cards carry the fictional label inside", () => {
    goTo("/demo/bankroll")
    harness.bankrollMode = "loading"
    harness.txMode = "loading"
    const { container } = render(<Bankroll />)
    for (const cardId of ["card-bankroll-loading-1", "card-bankroll-loading-2"]) {
      expect(within(screen.getByTestId(cardId)).getByTestId("text-demo-bankroll-fictional")).toBeTruthy()
    }
    expect(container.textContent).toContain("Decision Ledger")
    cleanup()

    harness.bankrollMode = "error"
    harness.txMode = "ok"
    render(<Bankroll />)
    expect(screen.getByTestId("card-bankroll-error").textContent).toContain("Fictional demo data")
    expect(screen.getByTestId("card-bankroll-error").textContent).toContain("The fictional ledger didn't load")
  })
})

describe("Layout demo nav rename", () => {
  it("renames Bankroll to Decision Ledger in demo nav only", () => {
    goTo("/demo/bankroll")
    const demoRender = render(
      <Layout>
        <p>demo child</p>
      </Layout>,
    )
    expect(demoRender.container.textContent).toContain("Decision Ledger")
    expect(demoRender.container.textContent).not.toContain("Bankroll")
    cleanup()

    goTo("/bankroll")
    const ownerRender = render(
      <Layout>
        <p>owner child</p>
      </Layout>,
    )
    expect(ownerRender.container.textContent).toContain("Bankroll")
    expect(ownerRender.container.textContent).not.toContain("Decision Ledger")
  })
})
