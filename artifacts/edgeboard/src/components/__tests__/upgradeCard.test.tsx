/**
 * @vitest-environment jsdom
 *
 * UpgradeCard — charging gate closed:
 *   - no price is shown (the stale $7 must never render)
 *   - the button is disabled and cannot start checkout
 *   - copy says no charge today and names the gate plainly
 */
import { describe, it, expect, afterEach } from "vitest"
import { render, screen, cleanup } from "@testing-library/react"
import { UpgradeCard } from "../UpgradeCard"

afterEach(() => {
  cleanup()
})

describe("UpgradeCard", () => {
  it("shows no price and a disabled button while checkout is gated", () => {
    const { container } = render(<UpgradeCard feature="The insight layer" />)
    expect(screen.getByTestId("card-upgrade-pro")).toBeTruthy()
    expect(screen.queryByText(/\$7/)).toBeNull()
    expect(container.textContent).not.toMatch(/\$\d/)
    expect(screen.getByText(/No charge today/)).toBeTruthy()
    const button = screen.getByTestId("button-upgrade-pro") as HTMLButtonElement
    expect(button.disabled).toBe(true)
    expect(button.textContent).toContain("Pro not open yet")
  })

  it("compact variant keeps the same gate", () => {
    render(<UpgradeCard compact feature="The Lessons feed" />)
    expect(screen.queryByText(/\$\d/)).toBeNull()
    const button = screen.getByTestId("button-upgrade-pro") as HTMLButtonElement
    expect(button.disabled).toBe(true)
  })
})
