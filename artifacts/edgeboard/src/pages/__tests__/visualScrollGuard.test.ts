// Visual regression guards Dec 28, 2026: wide tables must scroll inside
// their card instead of clipping, and share-card glow must use rgba alpha
// (8-digit hex alpha can render as an opaque blob in html2canvas export).

import { describe, it, expect } from "vitest"

const sources = import.meta.glob(
  ["../*.tsx", "../../components/*.tsx", "../../components/ui/table.tsx"],
  { query: "?raw", import: "default", eager: true },
) as Record<string, string>

function sourceEnding(suffix: string): string {
  const hit = Object.entries(sources).find(([path]) => path.endsWith(suffix))
  if (!hit) throw new Error(`missing source ${suffix}`)
  return hit[1]
}

describe("visual scroll and glow guards", () => {
  it("wide raw tables carry a minimum width inside a scroll wrapper", () => {
    for (const [file, min] of [
      ["Stats.tsx", "min-w-[720px]"],
      ["EdgeFinder.tsx", "min-w-[720px]"],
      ["Bets.tsx", "min-w-[760px]"],
      ["Parlays.tsx", "min-w-[820px]"],
    ] as const) {
      const text = sourceEnding(file)
      expect(text).toContain(min)
      expect(text).toContain("max-w-full overflow-x-auto")
    }
    expect(sourceEnding("EdgeFinder.tsx")).toContain("min-w-[560px]")
    expect(sourceEnding("ui/table.tsx")).toContain("max-w-full overflow-x-auto")
    expect(sourceEnding("EdgeFinder.tsx")).toContain("pointer-events-auto max-w-full overflow-x-auto")
    expect(sourceEnding("Dashboard.tsx")).toContain('pathname === "/demo"')
    expect(sourceEnding("Stats.tsx")).toContain('pathname === "/demo"')
    expect(sourceEnding("Landing.tsx")).not.toContain("radial-gradient")
    expect(sourceEnding("Layout.tsx")).toContain("min-w-0 flex-1")
  })

  it("share glow uses rgba alpha, never 8-digit hex alpha", () => {
    const text = sourceEnding("StatsShareCard.tsx")
    expect(text).not.toMatch(/\$\{C\.(primary|pink|border)\}[0-9a-f]{2}/)
    expect(text).not.toMatch(/\$\{(glow|data\.avatarColor)\}[0-9a-f]{2}/)
    expect(text).not.toContain("glow blob")
    expect(text).not.toContain("radial-gradient(circle")
    expect(text).toContain("alpha(C.amber, 0.16)")
  })
})
