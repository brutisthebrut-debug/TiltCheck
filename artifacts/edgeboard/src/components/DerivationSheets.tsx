import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { listBets, listPasses, type Bet, type ConsideredPass } from "@workspace/api-client-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Link } from "wouter"

// Show the math: every own-habit stat taps to its derivation.
// Formula, n, included receipts, excluded drawer, what it does not prove,
// one next-lock prompt. Owner tape only; no crew amounts, no edge claim.

export function impliedProb(odds: number): number {
  return odds < 0 ? -odds / (-odds + 100) : 100 / (odds + 100)
}
export function priceGapPoints(bets: Pick<Bet, "confidenceScore" | "odds">[]): number | null {
  if (!bets.length) return null
  const gaps = bets.map((b) => Math.min(b.confidenceScore, 9.5) * 10 - impliedProb(b.odds) * 100)
  return gaps.reduce((a, g) => a + g, 0) / gaps.length
}
export function quadrant(bets: Pick<Bet, "status" | "reasoningQuality">[]) {
  const q = { soundWin: 0, soundLoss: 0, flawedWin: 0, flawedLoss: 0, push: 0 }
  for (const b of bets) {
    if (b.status === "push" || b.status === "void") { q.push++; continue }
    if (b.reasoningQuality === "sound" && b.status === "won") q.soundWin++
    else if (b.reasoningQuality === "sound" && b.status === "lost") q.soundLoss++
    else if (b.reasoningQuality === "flawed" && b.status === "won") q.flawedWin++
    else if (b.reasoningQuality === "flawed" && b.status === "lost") q.flawedLoss++
  }
  return q
}
export function calibrationGate(settled: number): "too-early" | "coarse" | "buckets" {
  return settled < 50 ? "too-early" : settled < 200 ? "coarse" : "buckets"
}
export function passRate(passes: number, plays: number): number | null {
  return passes + plays === 0 ? null : passes / (passes + plays)
}
export function wilson(wins: number, n: number): [number, number] {
  if (!n) return [0, 1]
  const p = wins / n, z = 1.96, d = 1 + (z * z) / n
  const c = (p + (z * z) / (2 * n)) / d
  const m = (z * Math.sqrt((p * (1 - p) + (z * z) / (4 * n)) / n)) / d
  return [Math.max(0, c - m), Math.min(1, c + m)]
}

type Sheet = { passIncluded?: ConsideredPass[]; id: string; title: string; headline: string; formula: string; n: string; included: Bet[]; excluded: string; notProve: string; prompt: string; extra?: string }

export function DerivationSheets({ activeUserId }: { activeUserId?: number | null }) {
  const [open, setOpen] = useState<Sheet | null>(null)
  const betsQ = useQuery({
    queryKey: ["derivation-bets", activeUserId],
    queryFn: async () => { const out: Bet[] = []; for (let o = 0; ; o += 200) { const page = await listBets({ userId: activeUserId ?? undefined, limit: 200, offset: o }); out.push(...page); if (page.length < 200) break } return out },
    enabled: !!activeUserId,
  })
  const passesQ = useQuery({
    queryKey: ["derivation-passes", activeUserId],
    queryFn: async () => { const out: ConsideredPass[] = []; for (let o = 0; ; o += 200) { const page = await listPasses({ userId: activeUserId ?? undefined, limit: 200, offset: o }); out.push(...page); if (page.length < 200) break } return out },
    enabled: !!activeUserId,
  })
  const bets = betsQ.data ?? []
  const passes = (passesQ.data ?? []).filter((x) => x.userId === activeUserId)
  if (!activeUserId || betsQ.isLoading || passesQ.isLoading) return <p className="text-sm text-muted-foreground" data-testid="derivation-loading">Loading your tape derivation...</p>
  if (betsQ.isError || passesQ.isError) return <p className="text-sm text-destructive" data-testid="derivation-error">Derivation did not load. Your numbers have not gone anywhere.</p>
  const ownAll = bets.filter((b) => b.userId === activeUserId)
  const own = ownAll.filter((b) => b.createdAt.slice(0, 10) <= b.gameDate.slice(0, 10))
  const backfilled = ownAll.length - own.length
  const settled = own.filter((b) => ["won", "lost"].includes(b.status))
  const graded = own.filter((b) => b.reasoningQuality === "sound" || b.reasoningQuality === "flawed")
  const gap = priceGapPoints(own)
  const gaps = own.map((b) => Math.min(b.confidenceScore, 9.5) * 10 - impliedProb(b.odds) * 100).sort((a, b) => a - b)
  const medianGap = gaps.length ? gaps[Math.floor(gaps.length / 2)] : null
  const shareAbove = gaps.length ? Math.round((gaps.filter((g) => g > 0).length / gaps.length) * 100) : null
  const q = quadrant(own)
  const gate = calibrationGate(settled.length)
  const pr = passRate(passes.length, own.filter((b) => b.status !== "void").length)
  const sub = [
    ["Rationale written", own.filter((b) => b.rationale?.trim()).length],
    ["Logged on/before game date", own.filter((b) => b.createdAt.slice(0, 10) <= b.gameDate.slice(0, 10)).length],
    ["Decision graded", graded.length],
    ["Sound grade", graded.filter((b) => b.reasoningQuality === "sound").length],
    ["Honest flawed grade", graded.filter((b) => b.reasoningQuality === "flawed").length],
    ["Correction appended", own.filter((b) => b.correctionCount > 0).length],
    ["Counter-reason / stake-in-limit", "not recorded yet"],
  ] as const
  const buckets = ([[1, 3], [4, 6], [7, 10]] as const).map(([lo, hi]) => {
    const inB = settled.filter((b) => b.confidenceScore >= lo && b.confidenceScore <= hi)
    const wins = inB.filter((b) => b.status === "won").length
    const [a, z] = wilson(wins, inB.length)
    if (inB.length < 10) return `Confidence ${lo}-${hi}: suppressed (bucket under 10)`
    const stated = Math.round((inB.reduce((s, b) => s + Math.min(b.confidenceScore, 9.5), 0) / inB.length) * 10)
    return `Confidence ${lo}-${hi}: stated about ${stated}%, won ${wins}/${inB.length}, band ${Math.round(a * 100)}-${Math.round(z * 100)}%`
  }).join(" · ")
  const sheets: Sheet[] = [
    { id: "price-gap", title: "Price gap", headline: gap == null ? "No plays yet" : `mean ${gap >= 0 ? "+" : ""}${gap.toFixed(1)} pts, median ${medianGap?.toFixed(1)} pts, ${shareAbove}% above price`, formula: "Mean of (confidence as wins in 10, capped at 9.5, minus raw price-implied probability, includes book margin, not de-vigged) across plays logged on/before game date. Known before outcome.", n: `n=${own.length} plays, ${new Set(own.map((b) => b.event)).size} distinct events`, included: own, excluded: `Parlays and passes excluded. Backfilled plays logged after game date excluded: ${backfilled}.`, notProve: "A positive gap is not edge. It only says you rate your reads above the price.", prompt: "Confidence 8 means wins 8 in 10. Price says about 5 in 10. Still 8, lower it, or pass?" },
    { id: "grade-subscores", title: "Grade subscores", headline: sub.map(([k, v]) => `${k} ${v}`).join(" · "), formula: "Counts of process steps on your own tape. No stake penalty, no ever-passed bonus. Grade adherence to your own plan.", n: `n=${own.length} plays, ${graded.length} graded`, included: graded, excluded: "Ungraded plays count in denominator, not in graded counts.", notProve: "Process counts do not prove skill or future wins.", prompt: "Next lock: write the counter-reason before kickoff." },
    { id: "pass", title: "Pass counts", headline: `${passes.length} passes${pr == null ? "" : `, ${Math.round(pr * 100)}% of considered decisions`}`, formula: "Pass rate = locked passes divided by locked plays plus locked passes. Denominator always attached.", n: `n=${passes.length + own.length} considered decisions`, included: [], passIncluded: passes, excluded: "Would-have-won is never shown. Urge reasons stay owner-only.", notProve: "Passing more is not automatically better. Quality is the reason locked before start.", prompt: "If you cannot state why the price is wrong, pass counts." },
    { id: "quadrant", title: "Process vs result", headline: `Sound loss ${q.soundLoss} · Flawed win ${q.flawedWin} · Sound win ${q.soundWin} · Flawed loss ${q.flawedLoss}`, formula: "Decision grade crossed with result. Push and void neutral, counted separately.", n: `n=${q.soundWin + q.soundLoss + q.flawedWin + q.flawedLoss} graded settled, push/void ${q.push} separate`, included: graded, excluded: "Ungraded settled plays excluded until you grade the decision.", notProve: "Sound plays are not claimed to win more. This fights outcome bias.", prompt: "Grade the flawed win honestly. That receipt is the trophy." },
    { id: "calibration", title: "Calibration", headline: gate === "too-early" ? `Too early to read, n=${settled.length} settled, gate at 50` : buckets, formula: "Win rate by confidence bucket with Wilson band. Below 50 settled: counts and price gap only. 50-199: three coarse buckets, under 10 suppressed. 200+: same coarse buckets until each finer bucket reaches 30.", n: `n=${settled.length} settled won/lost`, included: settled, excluded: "Pending, push, void, and parlays excluded from calibration n.", notProve: "No skill, edge, or sharp verdict at single-user sample sizes.", prompt: "Keep locking confidence as wins in 10. The band earns meaning with n." },
  ]
  return (
    <section aria-label="Show the math" data-testid="derivation-sheets">
      <h2 className="text-xl font-bold">Show the math</h2>
      <p className="text-sm text-muted-foreground mb-4">Tap any stat. Formula, sample size, receipts, exclusions, and what it does not prove.</p>
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {sheets.map((s) => (
          <button key={s.id} type="button" onClick={() => setOpen(s)} data-testid={`button-derivation-${s.id}`} className="text-left min-h-[44px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-xl">
            <Card className="h-full hover:border-primary/50 transition-colors">
              <CardHeader><CardTitle className="text-sm">{s.title}</CardTitle><CardDescription>{s.n}</CardDescription></CardHeader>
              <CardContent><p className="font-mono text-sm">{s.headline}</p><p className="text-xs text-primary mt-2">Tap for derivation</p></CardContent>
            </Card>
          </button>
        ))}
      </div>
      <Dialog open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent className="max-h-[85dvh] overflow-y-auto" data-testid="dialog-derivation">
          {open && <>
            <DialogHeader><DialogTitle>{open.title}</DialogTitle><DialogDescription>{open.n}</DialogDescription></DialogHeader>
            <p className="font-mono">{open.headline}</p>
            <p><strong>Formula:</strong> {open.formula}</p>
            <p><strong>Excluded:</strong> {open.excluded}</p>
            <p><strong>What this does not prove:</strong> {open.notProve}</p>
            <p><strong>Next lock:</strong> {open.prompt}</p>
            <div>
              <strong>Included receipts</strong>
              {(open.passIncluded?.length ?? 0) > 0 ? <ul className="mt-2 space-y-1 text-sm">{open.passIncluded!.map((x) => <li key={x.id}>{x.pickConsidered} <span className="text-muted-foreground">{x.event} · {x.passReasonLabel}</span></li>)}</ul> : open.included.length === 0 ? <p className="text-sm text-muted-foreground">No included plays yet. Receipts appear here as you lock them.</p> :
                <ul className="mt-2 space-y-1 text-sm">{open.included.slice(0, 50).map((b) => (
                  <li key={b.id}><Link href={`/bets/${b.id}`} className="text-primary hover:underline">{b.pick}</Link> <span className="text-muted-foreground">{b.event} · conf {b.confidenceScore}/10 · {b.status}{b.reasoningQuality ? ` · ${b.reasoningQuality}` : ""}</span></li>
                ))}</ul>}
            </div>
          </>}
        </DialogContent>
      </Dialog>
    </section>
  )
}
