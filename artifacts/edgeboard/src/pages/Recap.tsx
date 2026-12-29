import { useEffect, useMemo, useRef, useState } from "react"
import { useUser } from "@/contexts/UserContext"
import { useGetWeeklyRecap, getGetWeeklyRecapQueryKey, useGetRecapNarrative, getGetRecapNarrativeQueryKey, useMarkRecapSeen, getGetCurrentUserQueryKey } from "@workspace/api-client-react"
import { useQueryClient } from "@tanstack/react-query"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { formatCurrency, formatOdds } from "@/lib/format"
import { ChevronLeft, ChevronRight, Trophy, Skull, Droplets, Users, Sparkles, Crown, Rocket, CloudRain, WifiOff, RotateCw, Clapperboard } from "lucide-react"
import { addDays, latestRecapWeekStart, isRecapUnseen } from "@/lib/recapTeaser"

const MISS_REASON_PHRASES: Record<string, string> = {
  bad_read: "bad reads",
  bad_price: "bad prices",
  lineup_injury: "lineup and injury news you didn't check",
  emotional: "emotional bets",
  misunderstood_market: "markets you didn't understand",
}

function formatWeekRange(weekStart: string, weekEnd: string): string {
  const fmt = (day: string) =>
    new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })
  return `${fmt(weekStart)} – ${fmt(weekEnd)}`
}

export default function Recap() {
  const { activeUser } = useUser()
  // Demo profit de-emphasis: the fictional demo headlines decisions graded,
  // passes, and sample size. Money figures stay owner-only, and every demo
  // card carries its fictional label inside the card so a cropped screenshot
  // cannot pass invented results off as proof.
  const demo = typeof window !== "undefined" && (window.location.pathname === "/demo" || window.location.pathname.startsWith("/demo/"))
  const fictionalLabel = demo ? (
    <p className="text-[11px] font-semibold uppercase tracking-wide text-primary" data-testid="text-demo-recap-fictional">
      Fictional demo data. Process first, amounts hidden.
    </p>
  ) : null
  const latest = useMemo(() => latestRecapWeekStart(), [])
  const currentWeek = useMemo(() => addDays(latest, 7), [latest])
  const [weekStart, setWeekStart] = useState(latest)
  const inProgress = weekStart >= currentWeek

  // Reading any recap counts as having seen this week's — kills the teaser.
  // Recorded server-side so it holds on every device. Best-effort: if the
  // write fails, the teaser just shows again.
  const queryClient = useQueryClient()
  const markSeen = useMarkRecapSeen({
    mutation: {
      onSuccess: (updatedUser) => {
        queryClient.setQueryData(getGetCurrentUserQueryKey(), updatedUser)
      },
    },
  })
  const markedRef = useRef(false)
  useEffect(() => {
    if (!activeUser?.id || markedRef.current) return
    if (!isRecapUnseen(activeUser.recapSeenWeek)) return
    markedRef.current = true
    markSeen.mutate()
  }, [activeUser?.id, activeUser?.recapSeenWeek, markSeen])

  const { data: recap, isLoading, isError, refetch, isRefetching } = useGetWeeklyRecap(
    { userId: activeUser?.id, weekStart },
    { query: { enabled: !!activeUser?.id, queryKey: getGetWeeklyRecapQueryKey({ userId: activeUser?.id, weekStart }) } }
  )

  // The narrated tape review — generated once per week server-side, then
  // cached. Purely additive: while loading or unavailable, the recap reads
  // exactly like it did before this section existed.
  const {
    data: tape,
    isLoading: tapeLoading,
    isError: tapeError,
    refetch: refetchTape,
    isRefetching: tapeRefetching,
  } = useGetRecapNarrative(
    { userId: activeUser?.id, weekStart },
    {
      query: {
        enabled: !!activeUser?.id && !inProgress,
        queryKey: getGetRecapNarrativeQueryKey({ userId: activeUser?.id, weekStart }),
        staleTime: Infinity,
        retry: false,
      },
    }
  )

  if (!activeUser) return null

  const p = recap?.personal
  const personalProfit = p?.profit
  const personalRoi = p?.roi
  const leakAmount = p?.leak?.amount
        const quietWeek = p != null && p.loggedCount === 0 && p.settledCount === 0 && p.passCount === 0
  const units = p && p.settledCount > 0 && p.totalWagered != null && p.totalWagered > 0 && p.profit != null
    ? p.profit / (p.totalWagered / p.settledCount)
    : 0

  const recordLine = !p ? "" :
    demo ? (p.settledCount === 0 && p.passCount === 0
      ? "Nothing graded in this fictional week. The record book stays clean."
      : "Graded on process in this fictional tape: decisions locked, passes counted, sample shown.") :
    p.settledCount === 0 ? "Nothing graded this week. The record book stays clean." :
    p.profit == null ? "Amounts hidden. The record still tells the story." :
    p.profit > 0 ? "A winning week. Enjoy it — variance is taking notes." :
    p.profit < 0 ? "The books thank you for your continued service." :
    "Perfectly break-even. Riveting stuff."

  return (
    <div className="space-y-6 animate-in fade-in-50 duration-500 max-w-2xl mx-auto" data-testid="page-recap">
      <div className="flex items-end justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Weekly Recap</h1>
          <p className="text-muted-foreground mt-1">{demo ? "Fictional demo data. How the decisions graded, no spin." : "How you actually did. No spin."}{inProgress ? " This week is in progress, finalizes Monday." : ""}</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="icon" aria-label="Previous week" data-testid="button-recap-prev" onClick={() => setWeekStart(addDays(weekStart, -7))}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <div className="font-mono text-sm min-w-[7.5rem] text-center" data-testid="text-recap-week">
            {recap ? formatWeekRange(recap.weekStart, recap.weekEnd) : "…"}
          </div>
          <Button
            variant="outline"
            size="icon"
            aria-label="Next week" data-testid="button-recap-next"
            disabled={weekStart >= currentWeek}
            onClick={() => setWeekStart(addDays(weekStart, 7))}
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {isError ? (
        <Card className="border-dashed border-2 border-muted" data-testid="card-recap-error">
          <CardContent className="flex flex-col items-center justify-center py-16 gap-4 text-center">
            <WifiOff className="h-8 w-8 text-muted-foreground" />
            <div>
              <h2 className="text-lg font-semibold">The recap didn't load.</h2>
              <p className="text-muted-foreground text-sm mt-1">
                Not a bad beat — just a connection problem. Try again, or flip to another week.
              </p>
              {fictionalLabel}
            </div>
            <Button
              variant="outline"
              data-testid="button-recap-retry"
              disabled={isRefetching}
              onClick={() => refetch()}
            >
              <RotateCw className={`h-4 w-4 mr-2 ${isRefetching ? "animate-spin" : ""}`} />
              {isRefetching ? "Retrying…" : "Retry"}
            </Button>
          </CardContent>
        </Card>
      ) : isLoading || !recap ? (
        <div className="space-y-4">
          {[1, 2, 3].map((i) => (
            <Card key={i} className="animate-pulse bg-muted/50 h-32" data-testid={`card-recap-loading-${i}`}>
              <CardContent className="p-4">{fictionalLabel}</CardContent>
            </Card>
          ))}
        </div>
      ) : quietWeek ? (
        <Card className="border-dashed border-2 border-muted" data-testid="card-recap-empty">
          <CardContent className="flex flex-col items-center justify-center py-16 gap-3 text-center">
            <Sparkles className="h-8 w-8 text-muted-foreground" />
            <div>
              <h2 className="text-lg font-semibold">{demo ? "No fictional decisions graded." : "You didn't bet."}</h2>
              <p className="text-muted-foreground text-sm mt-1">{demo ? "A quiet week is a decision too. Passing counts the same as a play." : "Your bankroll thanks you."}</p>
              {fictionalLabel}
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {/* Your record */}
          <Card data-testid="card-recap-record" className="border-primary/30 bg-primary/10 glow-primary relative overflow-hidden">
            <div className="absolute top-0 right-0 p-8 opacity-10 pointer-events-none">
              <Trophy className="h-32 w-32" />
            </div>
            <CardHeader className="pb-2">
              <CardDescription className="uppercase tracking-wider text-[11px] text-primary/80 font-bold">{demo ? "Decisions graded (fictional)" : "Your week"}</CardDescription>
              <CardTitle className="text-4xl font-mono text-glow-primary">
                {demo ? p!.decisionCount : <>{p!.wins}-{p!.losses}{p!.pushes > 0 ? `-${p!.pushes}` : ""}</>}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {demo ? (
                <div className="space-y-1" data-testid="text-demo-recap-process">
                  <p className="text-sm text-foreground/90">
                    {p!.settledCount} settled decision{p!.settledCount === 1 ? "" : "s"} graded · {p!.passCount} considered pass{p!.passCount === 1 ? "" : "es"} counted
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Calibration sample n={p!.sampleN} decisions ({p!.settledCount} settled + {p!.passCount} passes = {p!.decisionCount} graded). {p!.sampleN < 50 ? "Too early to read calibration at this weekly sample, so no calibration score from a thin week. The crew title below is a separate rolling 28-day process title with its own denominator, not a weekly calibration crown." : "Sample shown beside every rate, never a score without its n."}
                  </p>
                  {fictionalLabel}
                </div>
              ) : (
              <div className="flex items-baseline gap-3 flex-wrap font-mono">
                <span className={`text-2xl font-bold ${personalProfit != null && personalProfit > 0 ? "text-chart-1 text-glow-success" : personalProfit != null && personalProfit < 0 ? "text-chart-2 text-glow-destructive" : ""}`}>
                  {personalProfit == null ? "Hidden" : `${personalProfit > 0 ? "+" : ""}${formatCurrency(personalProfit)}`}
                </span>
                {p!.settledCount > 0 && personalRoi != null && (
                  <>
                    <span className="text-sm text-foreground/80">{units > 0 ? "+" : ""}{units.toFixed(1)}u</span>
                    <span className="text-sm text-foreground/80">{personalRoi > 0 ? "+" : ""}{personalRoi.toFixed(1)}% ROI</span>
                  </>
                )}
              </div>
              )}
              <p className="text-sm font-medium text-foreground/90">{recordLine}</p>
              <p className="text-xs text-muted-foreground" data-testid="text-recap-pass-counts">
                {p!.passCount} considered pass{p!.passCount === 1 ? "" : "es"} counted · n={p!.sampleN} decisions ({p!.settledCount} settled + {p!.passCount} passes). A pass counts the same as a play.
              </p>
            </CardContent>
          </Card>

          {/* The tape — AI-narrated decision review */}
          {tapeError ? (
            <Card className="border-dashed border-2 border-muted" data-testid="card-recap-tape-error">
              <CardHeader className="pb-2">
                <div className="flex items-center gap-2">
                  <Clapperboard className="h-4 w-4 text-muted-foreground" />
                  <CardDescription className="uppercase tracking-wider text-[11px]">{demo ? "The tape (fictional)" : "The tape"}</CardDescription>
                </div>
                <CardTitle className="text-base">Couldn't load your review.</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="text-sm text-muted-foreground">
                  The rest of the recap made it — this part didn't. Give it another go.
                </p>
                {fictionalLabel}
                <Button
                  variant="outline"
                  size="sm"
                  data-testid="button-recap-tape-retry"
                  disabled={tapeRefetching}
                  onClick={() => refetchTape()}
                >
                  <RotateCw className={`h-4 w-4 mr-2 ${tapeRefetching ? "animate-spin" : ""}`} />
                  {tapeRefetching ? "Retrying…" : "Retry"}
                </Button>
              </CardContent>
            </Card>
          ) : tapeLoading && !tape ? (
            <Card className="border-primary/20" data-testid="card-recap-tape-loading">
              <CardHeader className="pb-2">
                <div className="flex items-center gap-2">
                  <Clapperboard className="h-4 w-4 text-primary" />
                  <CardDescription className="uppercase tracking-wider text-[11px]">{demo ? "The tape (fictional)" : "The tape"}</CardDescription>
                </div>
              </CardHeader>
              <CardContent className="space-y-2">
                {fictionalLabel}
                <div className="h-3 rounded bg-muted/60 animate-pulse" />
                <div className="h-3 rounded bg-muted/60 animate-pulse w-11/12" />
                <div className="h-3 rounded bg-muted/60 animate-pulse w-4/5" />
              </CardContent>
            </Card>
          ) : tape && tape.narrative == null && p!.settledCount === 0 ? (
            <Card className="border-dashed border-2 border-muted" data-testid="card-recap-tape-empty">
              <CardHeader className="pb-2">
                <div className="flex items-center gap-2">
                  <Clapperboard className="h-4 w-4 text-muted-foreground" />
                  <CardDescription className="uppercase tracking-wider text-[11px]">{demo ? "The tape (fictional)" : "The tape"}</CardDescription>
                </div>
                <CardTitle className="text-base">No tape this week.</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm text-muted-foreground">
                  {demo ? "Nothing graded in this fictional week yet. Settled decisions and counted passes will fill the tape." : "Nothing graded yet — once your first bets settle, the review shows up here."}
                </p>
                {fictionalLabel}
              </CardContent>
            </Card>
          ) : demo && tape?.narrative ? (
            <Card className="border-primary/20 bg-primary/5 animate-in fade-in-50 duration-500" data-testid="card-recap-tape">
              <CardHeader className="pb-2">
                <div className="flex items-center gap-2">
                  <Clapperboard className="h-4 w-4 text-primary" />
                  <CardDescription className="uppercase tracking-wider text-[11px]">The tape (fictional)</CardDescription>
                </div>
                <CardTitle className="text-base">The fictional week, graded on process.</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="text-sm leading-relaxed text-foreground/90">
                  {p!.decisionCount} decisions graded in this fictional tape: {p!.settledCount} settled and {p!.passCount} considered passes, sample n={p!.sampleN}. The signed-in review narrates your own locked reasoning week by week.
                </p>
                {fictionalLabel}
              </CardContent>
            </Card>
          ) : tape?.narrative ? (
            <Card className="border-primary/20 bg-primary/5 animate-in fade-in-50 duration-500" data-testid="card-recap-tape">
              <CardHeader className="pb-2">
                <div className="flex items-center gap-2">
                  <Clapperboard className="h-4 w-4 text-primary" />
                  <CardDescription className="uppercase tracking-wider text-[11px]">{demo ? "The tape (fictional)" : "The tape"}</CardDescription>
                </div>
                <CardTitle className="text-base">Your week, reviewed.</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {tape.narrative.split(/\n{2,}|\n/).filter((s) => s.trim().length > 0).map((para, i) => (
                  <p key={i} className="text-sm leading-relaxed text-foreground/90">{para}</p>
                ))}
              </CardContent>
            </Card>
          ) : tape?.limitReached ? (
            <Card className="border-dashed border-2 border-muted" data-testid="card-recap-tape-limit">
              <CardHeader className="pb-2">
                <div className="flex items-center gap-2">
                  <Clapperboard className="h-4 w-4 text-muted-foreground" />
                  <CardDescription className="uppercase tracking-wider text-[11px]">{demo ? "The tape (fictional)" : "The tape"}</CardDescription>
                </div>
              </CardHeader>
              <CardContent>
                <p className="text-sm text-muted-foreground">
                  You've hit today's limit for generating older weeks' reviews. Weeks you've
                  already reviewed still load instantly — this one will be ready tomorrow.
                </p>
                {fictionalLabel}
              </CardContent>
            </Card>
          ) : null}

          {/* Best win */}
          {p!.bestWin && (
            <Card className="border-chart-1/40 bg-chart-1/10 glow-success" data-testid="card-recap-best-win">
              <CardHeader className="pb-2">
                <div className="flex items-center gap-2">
                  <Trophy className="h-5 w-5 text-chart-1 drop-shadow-[0_0_8px_hsl(var(--chart-1)/0.8)]" />
                  <CardDescription className="uppercase tracking-wider text-[11px] font-bold text-chart-1/80">{demo ? "Best sound call (fictional)" : "Best sound call"}</CardDescription>
                </div>
                <CardTitle className="text-lg">{demo ? "A fictional sound call, graded on reasoning" : p!.bestWin.title}</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="font-mono text-sm font-bold text-chart-1 text-glow-success">Sound reasoning, graded honestly.</p>
                {fictionalLabel}
                <p className="text-xs text-foreground/80 mt-2">
                  {p!.bestWin.reasoningQuality === 'flawed'
                    ? <>At {formatOdds(p!.bestWin.odds)}. You graded your own reasoning flawed on this one — that's called luck, and luck doesn't do encores.</>
                    : <>At {formatOdds(p!.bestWin.odds)}. Receipts ready.</>}
                </p>
              </CardContent>
            </Card>
          )}

          {/* Sound loss */}
          {p!.worstBeat && (
            <Card className="border-chart-2/40 bg-chart-2/10 glow-destructive" data-testid="card-recap-worst-beat">
              <CardHeader className="pb-2">
                <div className="flex items-center gap-2">
                  <Skull className="h-5 w-5 text-chart-2 drop-shadow-[0_0_8px_hsl(var(--chart-2)/0.8)]" />
                  <CardDescription className="uppercase tracking-wider text-[11px] font-bold text-chart-2/80">{demo ? "Sound loss (fictional)" : "Sound loss"}</CardDescription>
                </div>
                <CardTitle className="text-lg">{demo ? "A fictional sound loss, graded on reasoning" : p!.worstBeat.title}</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="font-mono text-sm font-bold text-chart-2 text-glow-destructive">Good process, bad bounce.</p>
                {fictionalLabel}
                <p className="text-xs text-foreground/80 mt-2">
                  {p!.worstBeat.reasoningQuality === 'sound'
                    ? <>At {formatOdds(p!.worstBeat.odds)}. You called your reasoning sound, and it was. Bad beat, not a bad call — keep making this bet.</>
                    : <>At {formatOdds(p!.worstBeat.odds)}. We don't have to talk about it. But it's staying in the record.</>}
                </p>
              </CardContent>
            </Card>
          )}

          {/* The leak */}
          {p!.leak && (
            <Card className="border-[#ff9900]/40 bg-[#ff9900]/10 glow-amber" data-testid="card-recap-leak">
              <CardHeader className="pb-2">
                <div className="flex items-center gap-2">
                  <Droplets className="h-5 w-5 text-[#ff9900] drop-shadow-[0_0_8px_rgba(255,153,0,0.8)]" />
                  <CardDescription className="uppercase tracking-wider text-[11px] font-bold text-[#ff9900]/80">{demo ? "The repeat pattern (fictional)" : "The leak"}</CardDescription>
                </div>
                <CardTitle className="text-lg text-glow-warning text-[#ff9900]">
                  {demo ? (
                    <>
                      {p!.leak.kind === "sport" && <>One fictional market keeps showing up in the graded losses.</>}
                      {p!.leak.kind === "parlays" && <>Parlays keep showing up in the graded losses.</>}
                      {p!.leak.kind === "miss_reason" && <>The graded losses keep naming {MISS_REASON_PHRASES[p!.leak.label] ?? "a repeat miss reason"}.</>}
                    </>
                  ) : (
                    <>
                      {p!.leak.kind === "sport" && <>You lose money on {p!.leak.label}.</>}
                      {p!.leak.kind === "parlays" && <>Parlays are not your friend.</>}
                      {p!.leak.kind === "miss_reason" && <>Your money is leaking to {MISS_REASON_PHRASES[p!.leak.label] ?? p!.leak.label}.</>}
                    </>
                  )}
                </CardTitle>
              </CardHeader>
              <CardContent>
                {demo ? (
                  <>
                    <p className="font-mono text-2xl font-bold text-[#ff9900] text-glow-warning" data-testid="text-demo-recap-leak-count">{p!.leak.count}</p>
                    <p className="text-xs text-foreground/80 mt-2">
                      of {p!.losses} graded {p!.losses === 1 ? "loss" : "losses"} this fictional week ({p!.settledCount} settled, weekly sample n={p!.sampleN} incl. passes). Name the habit before the next play.
                    </p>
                    {fictionalLabel}
                  </>
                ) : (
                  <>
                    <p className="font-mono text-2xl font-bold text-[#ff9900] text-glow-warning">{leakAmount == null ? "Hidden" : formatCurrency(leakAmount)}</p>
                    <p className="text-xs text-foreground/80 mt-2">
                      {p!.leak.count} losing {p!.leak.count === 1 ? "play" : "plays"} this week. Plainly stated so you can't unsee it.
                    </p>
                  </>
                )}
              </CardContent>
            </Card>
          )}

          {/* Crew section */}
          <div className="flex items-center gap-2 pt-2">
            <Users className="h-5 w-5 text-primary" />
            <h2 className="text-xl font-semibold tracking-tight">{demo ? "The Crew (fictional)" : "The Crew"}</h2>
          </div>

          {!recap.crew.winner && !recap.crew.biggestUpset && !recap.crew.worstBeat && !recap.crew.bestPass ? (
            <Card className="border-dashed border-2 border-muted" data-testid="card-recap-crew-empty">
              <CardContent className="py-8 text-center text-sm text-muted-foreground">
                Nobody graded anything this week. A rare outbreak of discipline.
                {fictionalLabel}
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-3">
              {recap.crew.winner && (
                <Card data-testid="card-recap-crew-winner" className="border-chart-1/30 bg-chart-1/5 glow-success transition-all hover:bg-chart-1/10">
                  <CardContent className="flex items-center gap-4 py-5">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-chart-1/15 ring-1 ring-chart-1/40">
                      <Crown className="h-6 w-6 text-chart-1 drop-shadow-[0_0_8px_hsl(var(--chart-1)/0.8)]" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-base font-bold truncate text-chart-1 text-glow-success">
                        {demo ? "A fictional crew member holds Sharpest, rolling 28 days" : <>{recap.crew.winner.userName} holds Sharpest, rolling 28 days{recap.crew.winner.userId === activeUser.id ? " (that's you)" : ""}</>}
                      </div>
                      <div className="text-xs text-foreground/80 font-mono mt-1">
                        {recap.crew.winner.wins}-{recap.crew.winner.losses} over 28 days · denominator n={recap.crew.winner.wins + recap.crew.winner.losses} settled in that 28-day window (separate from the weekly sample above) · title needs 3+ settled, graded on process, not profit
                      </div>
                      {fictionalLabel}
                    </div>
                  </CardContent>
                </Card>
              )}
              {recap.crew.bestPass && (
                <Card data-testid="card-recap-best-pass" className="border-primary/30 bg-primary/5">
                  <CardContent className="p-4">
                    <p className="text-sm font-semibold">
                      {demo ? "Best Pass: a fictional crew member locked a considered pass" : <>Best Pass: {recap.crew.bestPass.userName} locked a pass on {recap.crew.bestPass.title}</>}
                    </p>
                    <p className="text-xs text-muted-foreground mt-1">
                      {recap.crew.passCount} crew pass{recap.crew.passCount === 1 ? "" : "es"} counted this week · graded on process, not picks · amounts hidden
                    </p>
                    {fictionalLabel}
                  </CardContent>
                </Card>
              )}
              {recap.crew.biggestUpset && (
                <Card data-testid="card-recap-crew-upset" className="border-[#ff9900]/30 bg-[#ff9900]/5 glow-amber transition-all hover:bg-[#ff9900]/10">
                  <CardContent className="flex items-center gap-4 py-5">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#ff9900]/15 ring-1 ring-[#ff9900]/40">
                      <Rocket className="h-6 w-6 text-[#ff9900] drop-shadow-[0_0_8px_rgba(255,153,0,0.8)]" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-base font-bold truncate text-[#ff9900] text-glow-warning">
                        {demo ? <>A fictional crew member had the Best Read Against the Grain at {formatOdds(recap.crew.biggestUpset.odds)}</> : <>{recap.crew.biggestUpset.userName} had the Best Read Against the Grain at {formatOdds(recap.crew.biggestUpset.odds)}</>}
                      </div>
                      <div className="text-xs text-foreground/80 mt-1 truncate">
                        {demo ? "Fictional grain read" : recap.crew.biggestUpset.title} · sound reasoning, amounts hidden
                      </div>
                      {fictionalLabel}
                    </div>
                  </CardContent>
                </Card>
              )}
              {recap.crew.worstBeat && (
                <Card data-testid="card-recap-crew-beat" className="border-chart-2/30 bg-chart-2/5 glow-destructive transition-all hover:bg-chart-2/10">
                  <CardContent className="flex items-center gap-4 py-5">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-chart-2/15 ring-1 ring-chart-2/40">
                      <CloudRain className="h-6 w-6 text-chart-2 drop-shadow-[0_0_8px_hsl(var(--chart-2)/0.8)]" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-base font-bold truncate text-chart-2 text-glow-destructive">
                        {demo ? "A fictional crew member owns the Sound Loss of the Week" : <>{recap.crew.worstBeat.userName} owns the Sound Loss of the Week</>}
                      </div>
                      <div className="text-xs text-foreground/80 mt-1 truncate">
                        {demo ? "Fictional crew sound loss" : recap.crew.worstBeat.title} · good process, bad bounce
                      </div>
                      {fictionalLabel}
                    </div>
                  </CardContent>
                </Card>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
