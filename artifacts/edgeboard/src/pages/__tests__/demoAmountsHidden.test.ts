// Demo amounts-hidden guard: demo Bets and Parlays must render Hidden for
// every cast member, including POV Mav, even if an API payload carried a
// stake. Owner surfaces keep formatCurrency.
import { describe, it, expect } from "vitest"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const pages = fileURLToPath(new URL("..", import.meta.url))

describe("demo amounts hidden uniformly", () => {
  it.each([
    ["Bets.tsx", "bet"],
    ["Parlays.tsx", "parlay"],
  ])("%s hides demo stakes in cards and table", (file, variable) => {
    const source = readFileSync(join(pages, file), "utf8")
    expect(source).toContain('window.location.pathname.startsWith("/demo/")')
    expect(source).toContain(`stake={demo ? "Hidden" : formatCurrency(${variable}.stake)}`)
    expect(source).toContain(`{demo ? "Hidden" : formatCurrency(${variable}.stake)}`)
    expect(source).not.toContain(`stake={formatCurrency(${variable}.stake)}`)
    expect(source).toContain("{!demo && <ExportCsvButton")
    expect(source).toContain("!demo && filters.sportsbook")
  })

  it("Bets strips stake filter params in demo", () => {
    const source = readFileSync(join(pages, "Bets.tsx"), "utf8")
    expect(source).toContain("!demo && numOrUndef(filters.stakeMin)")
    expect(source).toContain("!demo && numOrUndef(filters.stakeMax)")
    expect(source).toContain("demo ? undefined : numOrUndef(filters.stakeMin)")
  })
})
