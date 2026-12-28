// Process brag loud, profit brag gone (Daniel, Dec 27, 2026).
//
// Regression guard across every page and component surface, demo included
// (demo reuses the real Workspace page): no profit-ranking tab, rank mode,
// or tab testid may return. Anti-profit copy such as "Never richest" on the
// landing page is intentional and allowed; a ranking surface is not.

import { describe, it, expect } from "vitest"

const sources = import.meta.glob(
  ["../*.tsx", "../../components/*.tsx"],
  { query: "?raw", import: "default", eager: true },
) as Record<string, string>

describe("no profit-ranking surface", () => {
  it("scans page and component sources", () => {
    expect(Object.keys(sources).length).toBeGreaterThan(20)
  })

  it("has no richest tab, rank mode, or profit ordering switch", () => {
    const offenders = Object.entries(sources)
      .filter(([, text]) =>
        /tab-rank-richest|rankBy|["']richest["']\s*[,:\]]|label:\s*["']Richest["']/.test(text),
      )
      .map(([path]) => path)
    expect(offenders).toEqual([])
  })
})
