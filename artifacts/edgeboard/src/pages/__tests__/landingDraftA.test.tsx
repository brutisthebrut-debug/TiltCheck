// @vitest-environment jsdom
//
// Draft A landing regression: signup-first hero with the approved lines,
// fictional mock labeled inside the card, harm line present, approved
// pricing test with checkout closed, no stale $9.99.

import { describe, it, expect, afterEach } from "vitest"
import { render, screen, cleanup } from "@testing-library/react"
import Landing from "../Landing"

afterEach(() => cleanup())

describe("Draft A landing", () => {
  it("leads with tilt headline, Draft A subhead, and signup CTA", () => {
    render(<Landing />)
    expect(screen.getByText(/tilt problem/)).toBeTruthy()
    expect(screen.getByTestId("text-draft-a-subhead").textContent).toContain(
      "Lock your why before kickoff. Grade the decision after. Bring receipts to your crew.",
    )
    const signup = screen.getByTestId("button-hero-signup")
    expect(signup.textContent).toContain("Claim your seat")
    expect(signup.querySelector("a")?.getAttribute("href") ?? signup.getAttribute("href")).toBe("/sign-up")
    expect(screen.getByTestId("button-hero-demo").textContent).toContain("Walk the demo")
  })

  it("labels fictional mock inside the card and carries trust plus harm lines", () => {
    render(<Landing />)
    expect(screen.getByTestId("text-mock-fictional").textContent).toContain("Fictional demo data")
    expect(screen.queryByText(/ROI/)).toBeNull()
    expect(screen.getByTestId("receipt-theatre").textContent).toContain("Locked before kickoff")
    expect(screen.getByText(/PASSES COUNTED \(FICTIONAL\)/)).toBeTruthy()
    expect(screen.queryByTestId("hero-glow")).toBeNull()
    expect(screen.getByTestId("text-trust-line").textContent).toContain("No picks. No touts.")
    expect(screen.getByTestId("text-trust-line").textContent).toContain("Amounts hidden by default")
    expect(screen.getAllByText("Crew ritual, building")).toHaveLength(2)
    expect(screen.getByTestId("text-harm-line").textContent).toContain("1-800-MY-RESET")
    expect(screen.getByTestId("text-harm-line").textContent).toContain("21+")
  })

  it("shows approved founding pricing test with checkout closed, no stale price", () => {
    const { container } = render(<Landing />)
    const text = container.textContent ?? ""
    expect(screen.getByTestId("section-pricing").textContent).toContain("$12/month")
    expect(text).toContain("$99/year")
    expect(text).toContain("$70/year")
    expect(text).toContain("first 25 paid users or first 5 crews")
    expect(text).toContain("$39/month")
    expect(screen.getByTestId("text-checkout-closed").textContent).toContain("Checkout is not open yet. No charge today.")
    expect(text).not.toContain("$9.99")
    expect(text).not.toMatch(/subscribe now|start free|free beta/i)
  })
})
