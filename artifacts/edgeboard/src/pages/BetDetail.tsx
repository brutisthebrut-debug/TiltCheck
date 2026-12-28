import { Link, useLocation, useParams } from "wouter"
import { useGetBet, useSettleBet, useUnsettleBet, useUpdateBet, useDeleteBet, getListBetsQueryKey, getGetBetQueryKey, getGetStatsSummaryQueryKey, getGetBankrollQueryKey, getGetRecentActivityQueryKey, getGetNeedsSettlingQueryKey, getGetUserBadgesQueryKey, getGetStreaksQueryKey } from "@workspace/api-client-react"
import { useQueryClient } from "@tanstack/react-query"
import { useUser } from "@/contexts/UserContext"
import { useState } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { formatCurrency, formatOdds, formatDate } from "@/lib/format"
import { formatOddsAs } from "@workspace/odds"
import { useOddsFormat } from "@/hooks/use-odds-format"
import { isDeadZoneOdds } from "@/lib/odds"
import { getApiErrorMessage } from "@/lib/api-error"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { ArrowLeft, Calendar, DollarSign, Brain, Check, X, Minus, Ban, Lock, AlertTriangle, RotateCcw, Lightbulb, Trash2 } from "lucide-react"
import { SettleMoment, type SettleMomentData } from "@/components/SettleMoment"
import { QueryErrorCard } from "@/components/QueryErrorCard"
import { CorrectionComposer } from "@/components/CorrectionComposer"

type SettleStatus = 'won' | 'lost' | 'push' | 'void'

const MISS_REASONS = [
  { value: 'bad_read', label: 'Bad read — misread the matchup' },
  { value: 'bad_price', label: 'Bad price — right read, wrong number' },
  { value: 'lineup_injury', label: 'Lineup/injury — info unavailable at bet time' },
  { value: 'emotional', label: 'Emotional / impulse bet' },
  { value: 'misunderstood_market', label: 'Misunderstood market or line' },
  { value: 'normal_variance', label: 'Normal variance — right process, wrong result' },
  { value: 'na', label: 'N/A' },
]

export default function BetDetail() {
  const { id } = useParams()
  const [oddsFormat] = useOddsFormat()
  const betId = Number(id)
  const [, setLocation] = useLocation()
  const { activeUser } = useUser()
  const queryClient = useQueryClient()
  
  const { data: bet, isLoading, isError, refetch, isRefetching } = useGetBet(betId, { 
    query: { enabled: !!betId, queryKey: getGetBetQueryKey(betId) } 
  })
  
  const settleBet = useSettleBet()
  const unsettleBet = useUnsettleBet()
  const updateBet = useUpdateBet()
  const deleteBet = useDeleteBet()
  const [deleteOpen, setDeleteOpen] = useState(false)

  const invalidateBetQueries = () => {
    queryClient.invalidateQueries({ queryKey: getGetBetQueryKey(betId) })
    queryClient.invalidateQueries({ queryKey: getListBetsQueryKey() })
    queryClient.invalidateQueries({ queryKey: getGetNeedsSettlingQueryKey() })
    if (activeUser) {
      queryClient.invalidateQueries({ queryKey: getGetStatsSummaryQueryKey({ userId: activeUser.id }) })
      queryClient.invalidateQueries({ queryKey: getGetBankrollQueryKey({ userId: activeUser.id }) })
      queryClient.invalidateQueries({ queryKey: getGetRecentActivityQueryKey() })
      queryClient.invalidateQueries({ queryKey: getGetUserBadgesQueryKey(activeUser.id) })
      queryClient.invalidateQueries({ queryKey: getGetStreaksQueryKey({ userId: activeUser.id }) })
    }
  }

  const handleReopen = () => {
    unsettleBet.mutate({ id: betId }, {
      onSuccess: invalidateBetQueries,
    })
  }

  const handleDelete = () => {
    deleteBet.mutate({ id: betId }, {
      onSuccess: () => {
        invalidateBetQueries()
        setDeleteOpen(false)
        setLocation('/bets')
      },
    })
  }

  // Odds re-entry (dead-zone repair) state
  const [fixOpen, setFixOpen] = useState(false)
  const [newOdds, setNewOdds] = useState('')
  const [fixError, setFixError] = useState<string | null>(null)

  const handleFixOdds = () => {
    const parsed = Number(newOdds)
    if (!Number.isInteger(parsed) || isDeadZoneOdds(parsed)) {
      setFixError('Enter valid American odds: -100 or lower, or +100 or higher.')
      return
    }
    setFixError(null)
    updateBet.mutate({ id: betId, data: { odds: parsed } }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getGetBetQueryKey(betId) })
        queryClient.invalidateQueries({ queryKey: getListBetsQueryKey() })
        if (activeUser) {
          queryClient.invalidateQueries({ queryKey: getGetStatsSummaryQueryKey({ userId: activeUser.id }) })
        }
        setFixOpen(false)
        setNewOdds('')
      },
      onError: (err: any) => {
        setFixError(err?.message ?? 'Could not update the odds. Please try again.')
      },
    })
  }

  // Modal state
  const [pendingStatus, setPendingStatus] = useState<SettleStatus | null>(null)
  const [reasoningQuality, setReasoningQuality] = useState<'sound' | 'flawed' | ''>('')
  const [whatHappened, setWhatHappened] = useState('')
  const [missReason, setMissReason] = useState('')
  const [actualPayoutOverride, setActualPayoutOverride] = useState('')
  const [moment, setMoment] = useState<SettleMomentData | null>(null)

  const resetModal = () => {
    setPendingStatus(null)
    setReasoningQuality('')
    setWhatHappened('')
    setMissReason('')
    setActualPayoutOverride('')
  }

  const handleGradeClick = (status: SettleStatus) => {
    setPendingStatus(status)
  }

  const handleSubmitReview = () => {
    if (!bet || !pendingStatus) return

    settleBet.mutate({
      id: betId,
      data: {
        status: pendingStatus,
        reasoningQuality: reasoningQuality || undefined,
        whatHappened: whatHappened || undefined,
        missReason: (missReason as any) || undefined,
        actualPayoutOverride: actualPayoutOverride ? Number(actualPayoutOverride) : undefined,
      }
    }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getGetBetQueryKey(betId) })
        queryClient.invalidateQueries({ queryKey: getListBetsQueryKey() })
        if (activeUser) {
          queryClient.invalidateQueries({ queryKey: getGetStatsSummaryQueryKey({ userId: activeUser.id }) })
          queryClient.invalidateQueries({ queryKey: getGetBankrollQueryKey({ userId: activeUser.id }) })
          queryClient.invalidateQueries({ queryKey: getGetUserBadgesQueryKey(activeUser.id) })
          queryClient.invalidateQueries({ queryKey: getGetStreaksQueryKey({ userId: activeUser.id }) })
        }
        queryClient.invalidateQueries({ queryKey: getGetRecentActivityQueryKey({ limit: 5 }) })
        queryClient.invalidateQueries({ queryKey: getGetNeedsSettlingQueryKey() })
        // The result is saved — this is just the moment. Skippable, never blocking.
        if (pendingStatus === 'won') {
          const payout = actualPayoutOverride ? Number(actualPayoutOverride) : bet.potentialPayout
          setMoment({ kind: 'won', profit: Math.max(0, payout - bet.stake) })
        } else if (pendingStatus === 'lost') {
          setMoment({ kind: 'lost', lost: bet.stake })
        }
        resetModal()
      }
    })
  }

  if (isError) {
    return (
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex items-center gap-4">
          <Button variant="ghost" size="icon" onClick={() => setLocation("/bets")} className="rounded-full" aria-label="Back to bets">
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <h1 className="text-3xl font-bold tracking-tight">Bet Detail</h1>
        </div>
        <QueryErrorCard
          title="This bet didn't load."
          message="Not a bad beat — just a connection problem. The play is still on the record."
          onRetry={() => refetch()}
          isRetrying={isRefetching}
          testId="card-bet-detail-error"
        />
      </div>
    )
  }

  if (isLoading) {
    return <div className="p-8 text-center animate-pulse">Loading bet details...</div>
  }

  if (!bet) {
    return <div className="p-8 text-center text-destructive">Bet not found</div>
  }

  const isPending = bet.status === 'pending'
  const canSettle = isPending && activeUser?.id === bet.userId
  const isSettled = !isPending
  const hasDeadZoneOdds = isDeadZoneOdds(bet.odds)
  const isOwner = activeUser?.id === bet.userId

  // Delete-impact math: a settled bet already moved the bankroll by
  // (actualPayout - stake). Deleting appends a correction entry of the
  // opposite sign — this is the number the confirm dialog must show.
  const settledNetImpact = isSettled && bet.actualPayout !== null && bet.actualPayout !== undefined
    ? bet.actualPayout - bet.stake
    : 0
  const deleteMovesMoney = isSettled && Math.abs(settledNetImpact) >= 0.005

  const statusLabel: Record<SettleStatus, string> = { won: 'Won ✓', lost: 'Lost ✗', push: 'Push', void: 'Void' }
  const statusColor: Record<SettleStatus, string> = {
    won: 'bg-green-500/10 text-green-500 border-green-500/20',
    lost: 'bg-red-500/10 text-red-500 border-red-500/20',
    push: 'bg-muted text-foreground border-border',
    void: 'bg-blue-500/10 text-blue-400 border-blue-400/20',
  }

  return (
    <div className="max-w-3xl mx-auto space-y-6 animate-in slide-in-from-bottom-4 duration-500">
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="icon" onClick={() => setLocation("/bets")} className="rounded-full" aria-label="Back to bets">
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Bet Detail</h1>
          <p className="text-muted-foreground mt-1">Logged by {bet.userName}</p>
        </div>
      </div>

      {hasDeadZoneOdds && (
        <Alert className="border-amber-500/40 bg-amber-500/10 [&>svg]:text-amber-500">
          <AlertTriangle className="h-4 w-4" />
          <AlertTitle className="text-amber-500">These odds aren't a real price — please re-enter them</AlertTitle>
          <AlertDescription className="text-muted-foreground">
            <p>
              American odds are never between -99 and +99, so <span className="font-mono text-amber-500">{formatOdds(bet.odds)}</span> can't
              be right. This bet is left out of your stats until the odds are corrected — once fixed, it counts again automatically.
            </p>
            {isOwner ? (
              <Button
                variant="outline"
                size="sm"
                className="mt-3 border-amber-500/40 text-amber-500 hover:bg-amber-500/20"
                onClick={() => { setFixError(null); setNewOdds(''); setFixOpen(true) }}
              >
                Re-enter odds
              </Button>
            ) : (
              <p className="mt-2 text-xs">Only {bet.userName} knows the real price, so only they can correct it.</p>
            )}
          </AlertDescription>
        </Alert>
      )}

      <div className="grid gap-6 md:grid-cols-3">
        <Card className="md:col-span-2 bg-card">
          <CardHeader className="flex flex-row items-start justify-between">
            <div>
              <div className="flex items-center gap-2 mb-1 flex-wrap">
                <Badge variant="outline">{bet.sport}</Badge>
                <Badge variant="outline">{bet.betType}</Badge>
                {bet.sportsbook && <Badge variant="outline" className="text-xs">{bet.sportsbook}</Badge>}
              </div>
              <CardTitle className="text-2xl mt-2">{bet.event}</CardTitle>
            </div>
            <Badge variant={bet.status as any} className="text-base px-3 py-1 shrink-0">
              {bet.status.toUpperCase()}
            </Badge>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="p-4 bg-muted/30 rounded-lg border border-border/50">
              <div className="text-sm text-muted-foreground mb-1">The Pick</div>
              <div className="text-xl font-bold flex justify-between items-center">
                <span>{bet.pick}</span>
                <span className="font-mono text-primary">{formatOddsAs(bet.odds, oddsFormat)}</span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1">
                <div className="text-sm text-muted-foreground flex items-center gap-1"><DollarSign className="h-3 w-3"/> Stake</div>
                <div className="font-mono font-medium">{formatCurrency(bet.stake)}</div>
              </div>
              <div className="space-y-1">
                <div className="text-sm text-muted-foreground">Potential Payout</div>
                <div className="font-mono font-medium">{formatCurrency(bet.potentialPayout)}</div>
              </div>
              <div className="space-y-1">
                <div className="text-sm text-muted-foreground flex items-center gap-1"><Calendar className="h-3 w-3"/> Game Date</div>
                <div className="font-medium">{formatDate(bet.gameDate)}</div>
              </div>
              <div className="space-y-1">
                <div className="text-sm text-muted-foreground flex items-center gap-1">
                  <Brain className="h-3 w-3"/> Confidence
                  {isSettled && <Lock className="h-3 w-3 text-muted-foreground/50 ml-1" />}
                </div>
                <div className="font-mono font-medium">{bet.confidenceScore} / 10</div>
              </div>
            </div>

            {bet.actualPayout !== null && bet.actualPayout !== undefined && (
              <div className={`p-4 rounded-lg border flex justify-between items-center ${bet.actualPayout > bet.stake ? 'bg-green-500/10 border-green-500/20' : bet.actualPayout < bet.stake ? 'bg-red-500/10 border-red-500/20' : 'bg-muted/50 border-border'}`}>
                <div className="font-medium">Actual Payout</div>
                <div className={`font-mono text-xl font-bold ${bet.actualPayout > bet.stake ? 'text-green-500' : bet.actualPayout < bet.stake ? 'text-red-500' : ''}`}>
                  {formatCurrency(bet.actualPayout)}
                </div>
              </div>
            )}

            {bet.promoNote && (
              <div className="flex items-center gap-2 text-sm text-muted-foreground px-3 py-2 rounded bg-muted/30 border border-dashed border-muted-foreground/20">
                <span className="shrink-0">🎁</span>
                <span>{bet.promoNote}</span>
              </div>
            )}

            {/* The why — always shown, first-class. An honest empty state beats
                quietly hiding the fact that no reasoning was recorded. */}
            <div className="space-y-2 pt-2 border-t" data-testid="section-rationale">
              <div className="text-sm font-semibold flex items-center gap-2">
                <Lightbulb className="h-3.5 w-3.5 text-primary" />
                The Why
                {isSettled && <Lock className="h-3 w-3 text-muted-foreground/50" />}
              </div>
              {(bet.correctionCount ?? 0) > 0 && (
                <p className="text-xs text-muted-foreground" data-testid="text-correction-count">
                  {bet.correctionCount} append-only correction{bet.correctionCount === 1 ? "" : "s"} on record. Original why stands; correction text is owner-only.
                </p>
              )}
              {bet.rationale ? (
                <p className="text-sm leading-relaxed whitespace-pre-wrap bg-primary/5 border-primary/20 p-3 rounded border">
                  {bet.rationale}
                </p>
              ) : (
                <p className="text-sm text-muted-foreground italic bg-background p-3 rounded border border-dashed" data-testid="text-no-rationale">
                  No rationale was written for this one. The record remembers that too.
                </p>
              )}
            </div>
            
            <CorrectionComposer
              kind="bet"
              id={bet.id}
              notes={bet.correctionNotes}
              correctionCount={bet.correctionCount}
              everSettled={isSettled || !!bet.firstSettledAt || (bet.correctionCount ?? 0) > 0}
              isOwner={isOwner}
              onAdded={invalidateBetQueries}
            />

            {/* Post-game review (settled) */}
            {isSettled && (bet.reasoningQuality || bet.whatHappened || bet.missReason) && (
              <div className="space-y-3 pt-2 border-t">
                <div className="text-sm font-semibold">Post-result Review</div>
                {bet.reasoningQuality && (
                  <div className="flex items-center gap-2 text-sm">
                    <span className="text-muted-foreground">Reasoning:</span>
                    <Badge variant={bet.reasoningQuality === 'sound' ? 'default' : 'destructive'} className="capitalize">
                      {bet.reasoningQuality}
                    </Badge>
                  </div>
                )}
                {bet.missReason && bet.missReason !== 'na' && (
                  <div className="flex items-center gap-2 text-sm">
                    <span className="text-muted-foreground">Miss reason:</span>
                    <span className="font-medium">{MISS_REASONS.find(r => r.value === bet.missReason)?.label ?? bet.missReason}</span>
                  </div>
                )}
                {bet.whatHappened && (
                  <p className="text-sm text-muted-foreground leading-relaxed whitespace-pre-wrap bg-background p-3 rounded border border-primary/20">
                    {bet.whatHappened}
                  </p>
                )}
                <Link href="/lessons" className="inline-flex items-center gap-1 text-xs text-primary hover:underline underline-offset-4" data-testid="link-bet-lesson-library">
                  See every lesson in the library
                  <ArrowLeft className="h-3 w-3 rotate-180" />
                </Link>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Grade panel */}
        {canSettle && (
          <Card className="border-primary/20 bg-primary/5 h-fit">
            <CardHeader>
              <CardTitle className="text-lg">Grade Result</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-xs text-muted-foreground">Select the outcome to open the review form.</p>
              <Button 
                variant="outline" 
                className="w-full bg-green-500/10 text-green-500 border-green-500/20 hover:bg-green-500/20"
                onClick={() => handleGradeClick('won')}
              >
                <Check className="mr-2 h-4 w-4" /> Won
              </Button>
              <Button 
                variant="outline" 
                className="w-full bg-red-500/10 text-red-500 border-red-500/20 hover:bg-red-500/20"
                onClick={() => handleGradeClick('lost')}
              >
                <X className="mr-2 h-4 w-4" /> Lost
              </Button>
              <Button 
                variant="outline" 
                className="w-full"
                onClick={() => handleGradeClick('push')}
              >
                <Minus className="mr-2 h-4 w-4" /> Push
              </Button>
              <Button 
                variant="outline" 
                className="w-full bg-blue-500/10 text-blue-400 border-blue-400/20 hover:bg-blue-500/20"
                onClick={() => handleGradeClick('void')}
              >
                <Ban className="mr-2 h-4 w-4" /> Void
              </Button>
              <p className="text-[10px] text-muted-foreground">Void returns your stake and removes this bet from record counts.</p>
            </CardContent>
          </Card>
        )}

        {/* Fix a wrong result — reopen the bet so it can be graded again.
            The bankroll ledger gets a compensating adjustment; nothing is
            silently rewritten. */}
        {isSettled && isOwner && (
          <Card className="border-border/60 bg-card h-fit">
            <CardHeader>
              <CardTitle className="text-lg">Wrong result?</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-xs text-muted-foreground">
                Reopening returns this bet to pending and reverses its bankroll impact with a
                correction entry, so you can grade it again with the right result. Your bankroll
                history keeps both entries — nothing is erased.
              </p>
              {unsettleBet.isError && (
                <p className="text-xs text-destructive" role="alert">
                  {getApiErrorMessage(unsettleBet.error, "Couldn't reopen this bet. Please try again.")}
                </p>
              )}
              <Button
                variant="outline"
                className="w-full"
                onClick={handleReopen}
                disabled={unsettleBet.isPending}
                data-testid="button-reopen-bet"
              >
                <RotateCcw className="mr-2 h-4 w-4" />
                {unsettleBet.isPending ? 'Reopening...' : 'Reopen to fix result'}
              </Button>
            </CardContent>
          </Card>
        )}

        {/* Delete — owner only. Settled bets moved money, so the confirm
            dialog spells out exactly what the reversal does to the balance. */}
        {isOwner && (isSettled || bet.firstSettledAt || (bet.correctionCount ?? 0) > 0) && (
          <Card className="border-border/60 bg-card h-fit md:col-span-3">
            <CardContent className="pt-6">
              <p className="text-xs text-muted-foreground" data-testid="text-ever-settled-locked">
                This bet has settled once, so it stays on your tape permanently. Reopening fixes the result only; it cannot unlock the pick, odds, stake, or why, and delete-and-re-log is closed. Corrections are append-only notes.
              </p>
            </CardContent>
          </Card>
        )}
        {isOwner && !isSettled && !bet.firstSettledAt && (bet.correctionCount ?? 0) === 0 && (
          <Card className="border-destructive/20 bg-card h-fit md:col-span-3">
            <CardContent className="pt-6 flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
              <p className="text-xs text-muted-foreground">
                This bet has never settled — no money has moved, so deleting it leaves your bankroll untouched.
              </p>
              <Button
                variant="outline"
                className="border-destructive/40 text-destructive hover:bg-destructive/10 shrink-0"
                onClick={() => setDeleteOpen(true)}
                data-testid="button-delete-bet"
              >
                <Trash2 className="mr-2 h-4 w-4" /> Delete this bet
              </Button>
            </CardContent>
          </Card>
        )}
      </div>

      {/* Delete confirmation — the warning contract. Before anything is
          removed, the bettor sees exactly what happens to the balance. */}
      <Dialog open={deleteOpen} onOpenChange={(open) => { if (!open) setDeleteOpen(false) }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Delete this bet?</DialogTitle>
            <DialogDescription>
              {bet.pick} · {formatCurrency(bet.stake)} stake
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-1 text-sm" data-testid="text-delete-impact">
            {!isSettled ? (
              <p className="text-muted-foreground">
                This bet hasn't settled, so it never touched your bankroll. Deleting removes it
                from the record — your balance doesn't change.
              </p>
            ) : deleteMovesMoney ? (
              <>
                <p className="text-muted-foreground">
                  This bet already settled and moved your bankroll by{' '}
                  <span className={`font-mono font-semibold ${settledNetImpact > 0 ? 'text-green-500' : 'text-red-500'}`}>
                    {settledNetImpact > 0 ? '+' : '−'}{formatCurrency(Math.abs(settledNetImpact))}
                  </span>.
                </p>
                <p className="text-muted-foreground">
                  Deleting it adds a correction entry, so your balance will change by{' '}
                  <span className={`font-mono font-semibold ${settledNetImpact > 0 ? 'text-red-500' : 'text-green-500'}`}>
                    {settledNetImpact > 0 ? '−' : '+'}{formatCurrency(Math.abs(settledNetImpact))}
                  </span>. The ledger keeps both entries — nothing is silently rewritten.
                </p>
              </>
            ) : (
              <p className="text-muted-foreground">
                This bet settled as a wash — your stake came back, so deleting it won't change
                your balance. It only disappears from the record.
              </p>
            )}
            <p className="text-muted-foreground">This can't be undone.</p>
          </div>
          {deleteBet.isError && (
            <p className="text-sm text-chart-2" role="alert" data-testid="text-delete-error">
              {getApiErrorMessage(deleteBet.error, "Couldn't delete this bet. Nothing was removed — try again.")}
            </p>
          )}
          <DialogFooter className="gap-2 flex-col sm:flex-row">
            <Button variant="outline" onClick={() => setDeleteOpen(false)} className="sm:w-auto w-full">Cancel</Button>
            <Button
              variant="destructive"
              onClick={handleDelete}
              disabled={deleteBet.isPending}
              className="sm:w-auto w-full"
              data-testid="button-confirm-delete-bet"
            >
              {deleteBet.isPending ? 'Deleting...' : 'Delete bet'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Odds re-entry modal (dead-zone repair) */}
      <Dialog open={fixOpen} onOpenChange={(open) => { if (!open) setFixOpen(false) }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Re-enter the real odds</DialogTitle>
            <DialogDescription>
              {bet.pick} · currently recorded as <span className="font-mono text-amber-500">{formatOdds(bet.odds)}</span>, which isn't a
              real American price. Enter the odds you actually got — the potential payout recalculates automatically.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label htmlFor="fix-odds">Correct American odds</Label>
            <Input
              id="fix-odds"
              type="number"
              step="1"
              placeholder="e.g. -110 or +150"
              value={newOdds}
              onChange={e => setNewOdds(e.target.value)}
              className="bg-background font-mono"
              autoFocus
            />
            <p className="text-xs text-muted-foreground">Must be -100 or lower, or +100 or higher.</p>
            {fixError && <p className="text-xs text-destructive">{fixError}</p>}
          </div>
          <DialogFooter className="gap-2 flex-col sm:flex-row">
            <Button variant="outline" onClick={() => setFixOpen(false)} className="sm:w-auto w-full">Cancel</Button>
            <Button onClick={handleFixOdds} disabled={updateBet.isPending || newOdds.trim() === ''} className="sm:w-auto w-full">
              {updateBet.isPending ? 'Saving...' : 'Save corrected odds'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Post-result review modal */}
      <Dialog open={pendingStatus !== null} onOpenChange={(open) => { if (!open) resetModal() }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Post-result Review</DialogTitle>
            <DialogDescription>
              Grading as: <span className={`font-semibold ${pendingStatus === 'won' ? 'text-green-500' : pendingStatus === 'lost' ? 'text-red-500' : pendingStatus === 'void' ? 'text-blue-400' : ''}`}>
                {pendingStatus ? statusLabel[pendingStatus] : ''}
              </span>
              {' '}— {bet.pick} · {formatOddsAs(bet.odds, oddsFormat)}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-5 py-2">
            {/* Replay the pre-game reasoning so the grade is about the call
                actually made, not the call remembered. */}
            <div className="space-y-1.5 rounded-md border border-primary/20 bg-primary/5 px-3 py-2.5" data-testid="replay-rationale">
              <div className="text-xs font-semibold flex items-center gap-1.5 text-primary">
                <Lightbulb className="h-3.5 w-3.5" />
                What you said going in
                <span className="ml-auto font-mono text-muted-foreground font-normal">Confidence {bet.confidenceScore}/10</span>
              </div>
              {bet.rationale ? (
                <p className="text-sm leading-relaxed whitespace-pre-wrap">{bet.rationale}</p>
              ) : (
                <p className="text-sm text-muted-foreground italic">
                  Nothing. No rationale was written — grade the decision as honestly as you can remember it.
                </p>
              )}
            </div>

            {/* Actual payout override (won + any promo) */}
            {pendingStatus === 'won' && (
              <div className="space-y-2">
                <Label>
                  Actual Payout Override 
                  <span className="text-muted-foreground font-normal"> (optional — use for promo boosts)</span>
                </Label>
                <div className="flex items-center gap-2">
                  <Input 
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder={`Default: ${formatCurrency(bet.potentialPayout)}`}
                    value={actualPayoutOverride}
                    onChange={e => setActualPayoutOverride(e.target.value)}
                    className="bg-background"
                  />
                </div>
                <p className="text-xs text-muted-foreground">Leave blank to use calculated payout.</p>
              </div>
            )}

            {/* Reasoning quality */}
            <div className="space-y-2">
              <Label>Was your reasoning sound?</Label>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setReasoningQuality('sound')}
                  className={`flex-1 py-2 px-3 rounded-md border text-sm font-medium transition-colors ${
                    reasoningQuality === 'sound' 
                      ? 'bg-green-500/10 text-green-500 border-green-500/30' 
                      : 'bg-card border-border hover:border-primary/30'
                  }`}
                >
                  ✓ Sound
                </button>
                <button
                  type="button"
                  onClick={() => setReasoningQuality('flawed')}
                  className={`flex-1 py-2 px-3 rounded-md border text-sm font-medium transition-colors ${
                    reasoningQuality === 'flawed' 
                      ? 'bg-red-500/10 text-red-500 border-red-500/30' 
                      : 'bg-card border-border hover:border-primary/30'
                  }`}
                >
                  ✗ Flawed
                </button>
              </div>
              <p className="text-xs text-muted-foreground">
                "Sound" = right process even if wrong result. "Flawed" = bad decision-making regardless of outcome.
              </p>
            </div>

            {/* What happened */}
            <div className="space-y-2">
              <Label>What happened? <span className="text-muted-foreground font-normal">(optional)</span></Label>
              <Textarea 
                placeholder="Briefly describe what played out. What did you learn?"
                value={whatHappened}
                onChange={e => setWhatHappened(e.target.value)}
                className="bg-background h-20 resize-none"
              />
            </div>

            {/* Miss / result reason */}
            <div className="space-y-2">
              <Label>
                {pendingStatus === 'won' ? 'Win category' : 'Miss reason'} 
                <span className="text-muted-foreground font-normal"> (optional)</span>
              </Label>
              <Select value={missReason} onValueChange={setMissReason}>
                <SelectTrigger className="bg-background">
                  <SelectValue placeholder="Select..." />
                </SelectTrigger>
                <SelectContent>
                  {MISS_REASONS.map(r => (
                    <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {settleBet.isError && (
            <p className="text-sm text-chart-2" data-testid="text-settle-error">
              {getApiErrorMessage(settleBet.error, "Couldn't save this result. Nothing was recorded — try again.")}
            </p>
          )}
          <DialogFooter className="gap-2 flex-col sm:flex-row">
            <Button variant="outline" onClick={resetModal} className="sm:w-auto w-full">Cancel</Button>
            <Button 
              onClick={handleSubmitReview} 
              disabled={settleBet.isPending}
              className={`sm:w-auto w-full ${pendingStatus === 'won' ? 'bg-green-600 hover:bg-green-700' : pendingStatus === 'lost' ? 'bg-red-600 hover:bg-red-700' : ''}`}
            >
              {settleBet.isPending ? 'Saving...' : `Confirm — ${pendingStatus ? statusLabel[pendingStatus] : ''}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <SettleMoment moment={moment} onDone={() => setMoment(null)} />
    </div>
  )
}
