// @vitest-environment jsdom
//
// Draft A landing regression: signup-first hero with the approved lines,
// fictional mock labeled inside the card, harm line present, and no
// pricing or charging claims while checkout is disabled.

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

  it("makes no pricing or charging claims", () => {
    const { container } = render(<Landing />)
    const text = container.textContent ?? ""
    expect(text).not.toMatch(/\$\d+\s*\/\s*(month|mo|year|yr)/i)
    expect(text).not.toMatch(/per month|checkout|subscribe now/i)
    expect(text).not.toMatch(/\$\d/)
    expect(text).not.toMatch(/free beta|start free/i)
  })
})
