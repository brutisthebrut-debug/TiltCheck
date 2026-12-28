import { useState } from "react"
import { Link } from "wouter"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  DEMO_CAST,
  DEMO_CAST_BANNER,
  DEMO_CAST_REACTIONS,
  DEMO_CAST_WEEKS,
  cumulativeThroughWeek,
  passRuleForMethod,
} from "@/lib/demoCast"

/**
 * Fictional demo cast week scrubber (W1-W8).
 *
 * Read-only static fixture: no account, no API call, no writes, no
 * analytics. Reaction try-outs live in component state only, reset when
 * the week changes, and never persist as social proof. The cast is
 * excluded from founder counts, benchmarking, and the reviewer
 * denominator by class label (is_test_demo) and by construction: there
 * are no database rows behind this page.
 */

function CastBanner({ testId }: { testId: string }) {
  return (
    <p
      className="rounded-md border border-primary/50 bg-primary/10 px-3 py-2 text-center text-[11px] font-bold uppercase tracking-wide text-primary sm:text-xs"
      data-testid={testId}
      role="note"
    >
      {DEMO_CAST_BANNER}
    </p>
  )
}

export default function DemoCast() {
  const [week, setWeek] = useState(1)
  const [tried, setTried] = useState<Record<string, string>>({})
  const weekData = DEMO_CAST_WEEKS.find((row) => row.week === week) ?? DEMO_CAST_WEEKS[0]
  const methodByCastId = new Map(DEMO_CAST.map((member) => [member.id, member.method]))

  const selectWeek = (next: number) => {
    setWeek(next)
    // Try-out reactions never carry across weeks and never persist.
    setTried({})
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-3 py-6" data-testid="page-demo-cast">
      <CastBanner testId="banner-demo-cast-top" />
      <header className="space-y-2 text-center">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Meet the fictional demo cast</h1>
        <p className="mx-auto max-w-2xl text-sm text-muted-foreground">
          Twelve invented TEST players, eight fictional weeks. Scrub the weeks to feel the crew
          ritual: lock the why, grade the decision, reveal receipts, count the passes. Graded on
          process, not picks. Amounts are never shown.
        </p>
      </header>

      <section aria-label="Week scrubber" className="space-y-3">
        <CastBanner testId="banner-demo-cast-scrubber" />
        <div className="flex flex-wrap items-center justify-center gap-2" role="group" aria-label="Choose fictional week">
          {DEMO_CAST_WEEKS.map((row) => (
            <Button
              key={row.week}
              type="button"
              size="sm"
              variant={row.week === week ? "default" : "outline"}
              aria-pressed={row.week === week}
              onClick={() => selectWeek(row.week)}
              data-testid={`button-demo-cast-week-${row.week}`}
            >
              W{row.week}
            </Button>
          ))}
        </div>
        <input
          type="range"
          min={1}
          max={8}
          step={1}
          value={week}
          onChange={(event) => selectWeek(Number(event.target.value))}
          aria-label="Scrub fictional demo weeks 1 to 8"
          className="w-full accent-primary"
          data-testid="slider-demo-cast-week"
        />
        <p className="text-center text-xs text-muted-foreground" data-testid="text-demo-cast-week-summary">
          Fictional week {week} of 8: {weekData.plays} invented plays, {weekData.passes} considered
          passes. Sample sizes are shown on every card. This is a story, not traction.
        </p>
      </section>

      <section aria-label="Fictional cast methodology cards" className="space-y-3">
        <CastBanner testId="banner-demo-cast-cards" />
        <h2 className="text-lg font-bold">Methodology cards, cumulative through W{week}</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {DEMO_CAST.map((member) => {
            const total = cumulativeThroughWeek(member, week)
            const decisions = total.plays + total.passes
            const passRate = decisions === 0 ? 0 : Math.round((total.passes / decisions) * 100)
            const reviewRate = total.plays === 0 ? 0 : Math.round((total.reviewed / total.plays) * 100)
            return (
              <Card key={member.id} data-testid={`card-demo-cast-${member.id}`}>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm">{member.name}</CardTitle>
                  <CardDescription className="text-xs">
                    {member.methodLabel} playbook. {member.methodology}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-1 text-xs text-muted-foreground">
                  <p>
                    <Badge variant="outline" className="uppercase">TEST</Badge>{" "}
                    <span data-testid={`text-demo-cast-n-${member.id}`}>
                      n={decisions} fictional decisions ({total.plays} plays, {total.passes} passes)
                    </span>
                  </p>
                  <p>Pass rate {passRate}% · Review rate {reviewRate}%</p>
                  <p>
                    Grade mix: {total.sound} Sound · {total.mixed} Mixed · {total.flawed} Flawed
                  </p>
                </CardContent>
              </Card>
            )
          })}
        </div>
      </section>

      <section aria-label="Fictional receipt reveal" className="space-y-3">
        <CastBanner testId="banner-demo-cast-reveal" />
        <h2 className="text-lg font-bold">Receipt Reveal, fictional W{week}</h2>
        <p className="text-xs text-muted-foreground">
          Try the reaction. Real crews set roast consent. Taps here are a try-out only: they do
          not persist, are not counted, and reset when you change weeks.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          {weekData.receipts.map((receipt, index) =>
            receipt === null ? (
              <Card key={`empty-${index}`} data-testid={`card-demo-cast-receipt-empty-${index}`}>
                <CardContent className="py-4 text-sm text-muted-foreground">
                  No receipt in this slot this fictional week. The slot stays empty rather than
                  inventing a highlight.
                </CardContent>
              </Card>
            ) : (
              <Card key={receipt.id} data-testid={`card-demo-cast-receipt-${receipt.id}`}>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm">
                    {receipt.slot}: {receipt.name}
                  </CardTitle>
                  <CardDescription className="text-xs">
                    {receipt.pick}
                    {receipt.legs > 1 ? ` · ${receipt.legs}-leg fictional parlay` : ""} ·{" "}
                    {receipt.result} · graded {receipt.grade} ({receipt.gradeScore})
                    {receipt.reviewed ? " · reviewed" : ""}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-2 text-xs">
                  <p className="text-muted-foreground">
                    {receipt.rationale ?? "Rationale private in this fictional receipt. The receipt still counts."}
                  </p>
                  <div className="flex flex-wrap gap-2" role="group" aria-label={`Try a fixed reaction on ${receipt.slot}`}>
                    {DEMO_CAST_REACTIONS.map((token) => (
                      <Button
                        key={token}
                        type="button"
                        size="sm"
                        variant={tried[receipt.id] === token ? "default" : "outline"}
                        aria-pressed={tried[receipt.id] === token}
                        onClick={() => setTried((prev) => ({ ...prev, [receipt.id]: token }))}
                        data-testid={`button-demo-cast-reaction-${receipt.id}-${token}`}
                      >
                        {token}
                      </Button>
                    ))}
                  </div>
                  {tried[receipt.id] && (
                    <p className="text-muted-foreground" data-testid={`text-demo-cast-tried-${receipt.id}`}>
                      You tried “{tried[receipt.id]}”. Not saved, not counted, not social proof.
                    </p>
                  )}
                </CardContent>
              </Card>
            ),
          )}
          <Card data-testid="card-demo-cast-changed-mind">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Changed Mind, private by design</CardTitle>
              <CardDescription className="text-xs">
                {weekData.changedMindCount > 0
                  ? `${weekData.changedMindCount} fictional private pause${weekData.changedMindCount === 1 ? "" : "s"} this week. No name, no crew event, no reaction.`
                  : "No fictional private pause this week. When it happens, it stays private."}
              </CardDescription>
            </CardHeader>
            <CardContent className="text-xs text-muted-foreground">
              Pause, pass, breathe. If betting stops being fun, call or text 1-800-MY-RESET.
            </CardContent>
          </Card>
        </div>
        <p className="text-center text-xs text-muted-foreground">Graded on process, not picks.</p>
      </section>

      <section aria-label="Fictional pass counts" className="space-y-3">
        <CastBanner testId="banner-demo-cast-passes" />
        <h2 className="text-lg font-bold">Pass Counts, fictional W{week}</h2>
        <p className="text-xs text-muted-foreground">
          A considered pass recorded before start counts with equal status to a play.{" "}
          {weekData.passes} fictional passes this week; sample receipts below.
        </p>
        <ul className="space-y-2">
          {weekData.passReceipts.map((pass, passIndex) => (
            <li
              key={pass.id}
              className="rounded-lg border border-border/60 bg-background/60 px-3 py-3 text-xs"
              data-testid={`row-demo-cast-pass-${pass.id}`}
            >
              <p className="text-sm font-bold">
                <Badge variant="outline" className="uppercase">{passIndex === 0 ? "Best Pass" : "Pass counts"}</Badge> {pass.name}
              </p>
              <p className="mt-1 text-muted-foreground">
                Considered play at {Math.round(pass.implied * 100)}% implied probability, passed
                before it started. No amount, no would-have-won, no outcome grade.
              </p>
              <p className="mt-1">
                {passRuleForMethod(methodByCastId.get(pass.castId) ?? "")}
              </p>
            </li>
          ))}
        </ul>
      </section>

      <footer className="space-y-3 text-center">
        <CastBanner testId="banner-demo-cast-footer" />
        <p className="text-sm text-muted-foreground">
          The cast did not join, pay, win, or love anything. They are invented so you can feel the
          ritual before logging your own tape.
        </p>
        <Button asChild size="lg">
          <Link href="~/sign-up" data-testid="link-demo-cast-signup">Claim your seat</Link>
        </Button>
        <p className="text-[11px] text-muted-foreground">21+. If betting stops being fun, call or text 1-800-MY-RESET.</p>
      </footer>
    </div>
  )
}
