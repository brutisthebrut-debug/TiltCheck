// @vitest-environment jsdom
//
// Correction composer: original why stands, corrections append owner-only,
// crew sees count receipt only, pending never-settled shows nothing.

import { describe, it, expect, vi, beforeEach } from "vitest"
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react"
import { CorrectionComposer } from "../CorrectionComposer"

const mockAddBet = vi.fn()
const mockAddParlay = vi.fn()

vi.mock("@workspace/api-client-react", () => ({
  useAddBetCorrection: () => ({ mutateAsync: mockAddBet, isPending: false }),
  useAddParlayCorrection: () => ({ mutateAsync: mockAddParlay, isPending: false }),
}))

beforeEach(() => {
  cleanup()
  mockAddBet.mockReset()
  mockAddParlay.mockReset()
  window.history.pushState({}, "", "/bets/9")
})

describe("CorrectionComposer", () => {
  it("owner sees history and appends a trimmed note", async () => {
    mockAddBet.mockResolvedValue({})
    const onAdded = vi.fn()
    render(
      <CorrectionComposer
        kind="bet"
        id={9}
        notes={[{ note: "I misread the injury report.", createdAt: "2026-12-27T20:00:00Z" }]}
        correctionCount={1}
        everSettled
        isOwner
        onAdded={onAdded}
      />,
    )
    expect(screen.getByTestId("list-correction-history").textContent).toContain(
      "misread the injury report",
    )
    expect(screen.getByTestId("section-corrections").textContent).toContain(
      "Original why stands",
    )
    fireEvent.change(screen.getByTestId("input-correction-note"), {
      target: { value: "  Price was worse than I wrote.  " },
    })
    fireEvent.click(screen.getByTestId("button-add-correction"))
    await waitFor(() => expect(onAdded).toHaveBeenCalled())
    expect(mockAddBet).toHaveBeenCalledWith({
      id: 9,
      data: { note: "Price was worse than I wrote." },
    })
  })

  it("crew sees count receipt only, never text or composer", () => {
    render(
      <CorrectionComposer
        kind="parlay"
        id={4}
        notes={[]}
        correctionCount={2}
        everSettled
        isOwner={false}
        onAdded={vi.fn()}
      />,
    )
    expect(screen.getByTestId("text-correction-crew-receipt").textContent).toContain("2")
    expect(screen.queryByTestId("input-correction-note")).toBeNull()
    expect(screen.queryByTestId("list-correction-history")).toBeNull()
  })

  it("never-settled renders nothing; demo owner is read-only", () => {
    const { container } = render(
      <CorrectionComposer
        kind="bet"
        id={9}
        notes={[]}
        correctionCount={0}
        everSettled={false}
        isOwner
        onAdded={vi.fn()}
      />,
    )
    expect(container.textContent).toBe("")
    cleanup()
    window.history.pushState({}, "", "/demo/bets/9")
    render(
      <CorrectionComposer
        kind="bet"
        id={9}
        notes={[]}
        correctionCount={0}
        everSettled
        isOwner
        onAdded={vi.fn()}
      />,
    )
    expect(screen.getByTestId("text-correction-demo-readonly")).toBeTruthy()
    expect(screen.queryByTestId("input-correction-note")).toBeNull()
  })

  it("surfaces API error and keeps the draft", async () => {
    mockAddParlay.mockRejectedValue({ data: { error: "Correction history is full" } })
    render(
      <CorrectionComposer
        kind="parlay"
        id={4}
        notes={[]}
        correctionCount={99}
        everSettled
        isOwner
        onAdded={vi.fn()}
      />,
    )
    fireEvent.change(screen.getByTestId("input-correction-note"), {
      target: { value: "One more honest note." },
    })
    fireEvent.click(screen.getByTestId("button-add-correction"))
    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toContain("Correction history is full"),
    )
    expect(
      (screen.getByTestId("input-correction-note") as HTMLTextAreaElement).value,
    ).toContain("One more honest note")
  })
})
