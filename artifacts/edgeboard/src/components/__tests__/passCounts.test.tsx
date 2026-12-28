// @vitest-environment jsdom
//
// Pass Counts UI: a locked pass renders as an equal-status decision
// receipt with sample n, crew sees no private rationale, and no amount
// or would-have-won framing appears anywhere.

import { describe, it, expect, vi, beforeEach } from "vitest"
import { render, screen, cleanup } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import type { ConsideredPass } from "@workspace/api-client-react"
import { PassCountsSection } from "../PassCountsSection"

const mockUseListPasses = vi.fn()

vi.mock("@workspace/api-client-react", () => ({
  useListPasses: (...args: unknown[]) => mockUseListPasses(...args),
  useCreatePass: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useSharePass: () => ({ mutateAsync: vi.fn(), isPending: false }),
  getListPassesQueryKey: () => ["/api/passes"],
}))

const crewPass: ConsideredPass = {
  id: 7,
  userId: 2,
  userName: "Jo",
  sport: "NFL",
  event: "Chiefs at Bills",
  betType: "spread",
  pickConsidered: "Chiefs -3",
  oddsConsidered: -110,
  eventStartsAt: "2026-12-28T01:00:00Z",
  passReason: "price_too_short",
  passReasonLabel: "Price too short",
  ifThenRule: null,
  rationale: null,
  rationaleShared: false,
  status: "pass",
  createdAt: "2026-12-27T20:00:00Z",
}

function renderSection(activeUserId = 1) {
  const client = new QueryClient()
  return render(
    <QueryClientProvider client={client}>
      <PassCountsSection activeUserId={activeUserId} />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  cleanup()
  mockUseListPasses.mockReset()
})

describe("PassCountsSection", () => {
  it("renders a pass as an equal-status receipt with sample n and private rationale", () => {
    mockUseListPasses.mockReturnValue({ data: [crewPass], isLoading: false, isError: false })
    renderSection()
    expect(screen.getByTestId("section-pass-counts")).toBeTruthy()
    expect(screen.getByTestId("badge-pass-sample-n").textContent).toContain("n=1")
    expect(screen.getByTestId("badge-pass-status-7").textContent).toContain("Pass counts")
    expect(screen.getByTestId("row-pass-7").textContent).toContain("Chiefs -3")
    expect(screen.getByTestId("row-pass-7").textContent).toContain("Price too short")
    expect(screen.getByTestId("row-pass-7").textContent).toContain("Rationale private")
    // No profit brag, no chase framing, no amounts.
    const text = screen.getByTestId("section-pass-counts").textContent ?? ""
    expect(text).not.toMatch(/\$\d/)
    expect(text.toLowerCase()).not.toContain("would have won")
    expect(text.toLowerCase()).not.toContain("saved you")
  })

  it("shows shared rationale and the if-then rule", () => {
    mockUseListPasses.mockReturnValue({
      data: [
        {
          ...crewPass,
          rationaleShared: true,
          rationale: "My number was -2.",
          ifThenRule: "If the price is worse than -120, I pass.",
        },
      ],
      isLoading: false,
      isError: false,
    })
    renderSection()
    expect(screen.getByTestId("text-pass-rationale-7").textContent).toContain("My number was -2.")
    expect(screen.getByTestId("text-pass-rule-7").textContent).toContain("-120")
  })

  it("owner gets the share toggle; crew does not", () => {
    mockUseListPasses.mockReturnValue({ data: [crewPass], isLoading: false, isError: false })
    renderSection(2)
    expect(screen.getByTestId("button-pass-share-7")).toBeTruthy()
    cleanup()
    renderSection(1)
    expect(screen.queryByTestId("button-pass-share-7")).toBeNull()
  })

  it("empty state invites a pre-event lock, with n=0 shown", () => {
    mockUseListPasses.mockReturnValue({ data: [], isLoading: false, isError: false })
    renderSection()
    expect(screen.getByTestId("badge-pass-sample-n").textContent).toContain("n=0")
    expect(screen.getByTestId("text-pass-empty").textContent).toContain("locked before it starts")
    expect(screen.getByTestId("button-lock-pass")).toBeTruthy()
  })
})
