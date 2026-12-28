import { Link, useLocation, useParams } from "wouter"
import { useGetParlay, useSettleParlay, useUnsettleParlay, useUpdateParlayLeg, useRecomputeParlayOdds, useDeleteParlay, getListParlaysQueryKey, getGetParlayQueryKey, getGetStatsSummaryQueryKey, getGetBankrollQueryKey, getGetRecentActivityQueryKey, getGetNeedsSettlingQueryKey, getGetUserBadgesQueryKey, getGetStreaksQueryKey } from "@workspace/api-client-react"
import { useQueryClient } from "@tanstack/react-query"
import { useUser } from "@/contexts/UserContext"
import { useEffect, useRef, useState } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { formatCurrency, formatOdds, formatDate } from "@/lib/format"
import { formatOddsAs, combineAmerican, parlayPayoutExact } from "@workspace/odds"
import { useOddsFormat } from "@/hooks/use-odds-format"
import { isDeadZoneOdds } from "@/lib/odds"
import { getApiErrorMessage } from "@/lib/api-error"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { ArrowLeft, Brain, Check, X, Minus, Ban, Lock, AlertTriangle, RotateCcw, Lightbulb, Trash2 } from "lucide-react"
import { SettleMoment, type SettleMomentData } from "@/components/SettleMoment"
import { QueryErrorCard } from "@/components/QueryErrorCard"
import { CorrectionComposer } from "@/components/CorrectionComposer"
import type { LegResult } from "@workspace/api-client-react"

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

export default function ParlayDetail() {
  const { id } = useParams()
  const [oddsFormat] = useOddsFormat()
  const parlayId = Number(id)
  const [, setLocation] = useLocation()
  const { activeUser } = useUser()
  const queryClient = useQueryClient()
  
  const { data: parlay, isLoading, isError, refetch, isRefetching } = useGetParlay(parlayId, { 
    query: { enabled: !!parlayId, queryKey: getGetParlayQueryKey(parlayId) } 
  })
  
  const settleParlay = useSettleParlay()
  const unsettleParlay = useUnsettleParlay()
  const updateParlayLeg = useUpdateParlayLeg()
  const deleteParlay = useDeleteParlay()
  const [deleteOpen, setDeleteOpen] = useState(false)

  const handleDelete = () => {
    deleteParlay.mutate({ id: parlayId }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListParlaysQueryKey() })
        queryClient.invalidateQueries({ queryKey: getGetNeedsSettlingQueryKey() })
        if (activeUser) {
          queryClient.invalidateQueries({ queryKey: getGetStatsSummaryQueryKey({ userId: activeUser.id }) })
          queryClient.invalidateQueries({ queryKey: getGetBankrollQueryKey({ userId: activeUser.id }) })
          queryClient.invalidateQueries({ queryKey: getGetRecentActivityQueryKey() })
          queryClient.invalidateQueries({ queryKey: getGetUserBadgesQueryKey(activeUser.id) })
          queryClient.invalidateQueries({ queryKey: getGetStreaksQueryKey({ userId: activeUser.id }) })
        }
        setDeleteOpen(false)
        setLocation('/parlays')
      },
    })
  }

  const handleReopen = () => {
    unsettleParlay.mutate({ id: parlayId }, {
      onSuccess: () => {
        setLegResults({})
        queryClient.invalidateQueries({ queryKey: getGetParlayQueryKey(parlayId) })
        queryClient.invalidateQueries({ queryKey: getListParlaysQueryKey() })
        queryClient.invalidateQueries({ queryKey: getGetNeedsSettlingQueryKey() })
        if (activeUser) {
          queryClient.invalidateQueries({ queryKey: getGetStatsSummaryQueryKey({ userId: activeUser.id }) })
          queryClient.invalidateQueries({ queryKey: getGetBankrollQueryKey({ userId: activeUser.id }) })
          queryClient.invalidateQueries({ queryKey: getGetRecentActivityQueryKey() })
          queryClient.invalidateQueries({ queryKey: getGetUserBadgesQueryKey(activeUser.id) })
          queryClient.invalidateQueries({ queryKey: getGetStreaksQueryKey({ userId: activeUser.id }) })
        }
      },
    })
  }
  const recomputeOdds = useRecomputeParlayOdds()
  const [recomputeError, setRecomputeError] = useState<string | null>(null)

  const handleRecomputeOdds = () => {
    setRecomputeError(null)
    recomputeOdds.mutate({ id: parlayId }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getGetParlayQueryKey(parlayId) })
        queryClient.invalidateQueries({ queryKey: getListParlaysQueryKey() })
        if (activeUser) {
          queryClient.invalidateQueries({ queryKey: getGetStatsSummaryQueryKey({ userId: activeUser.id }) })
        }
      },
      onError: (err: unknown) => {
        setRecomputeError(getApiErrorMessage(err, "Couldn't recompute the odds. Please try again."))
      },
    })
  }
  const [legResults, setLegResults] = useState<Record<number, 'won' | 'lost' | 'push' | 'void'>>({})

  // Leg odds re-entry (dead-zone repair) state
  const [fixLegId, setFixLegId] = useState<number | null>(null)
  const [newOdds, setNewOdds] = useState('')
  const [fixError, setFixError] = useState<string | null>(null)

  const openFixDialog = (legId: number) => {
    setFixError(null)
    setNewOdds('')
    setFixLegId(legId)
  }

  const handleFixLegOdds = () => {
    if (fixLegId == null) return
    const parsed = Number(newOdds)
    if (!Number.isInteger(parsed) || isDeadZoneOdds(parsed)) {
      setFixError('Enter valid American odds: -100 or lower, or +100 or higher.')
      return
    }
    setFixError(null)
    updateParlayLeg.mutate({ id: parlayId, legId: fixLegId, data: { odds: parsed } }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getGetParlayQueryKey(parlayId) })
        queryClient.invalidateQueries({ queryKey: getListParlaysQueryKey() })
        if (activeUser) {
          queryClient.invalidateQueries({ queryKey: getGetStatsSummaryQueryKey({ userId: activeUser.id }) })
        }
        setFixLegId(null)
        setNewOdds('')
      },
      onError: (err: any) => {
        setFixError(err?.message ?? 'Could not update the odds. Please try again.')
      },
    })
  }

  // Modal state
  const [pendingStatus, setPendingStatus] = useState<SettleStatus | null>(null)
  // Tracks whether we've already auto-opened the grade modal for the current
  // "all legs marked" state. Prevents a close→reopen loop: once the user
  // dismisses the modal the ref stays true until leg outcomes change back to
  // incomplete, at which point it resets so the next completion re-opens it.
  const autoOpenedRef = useRef(false)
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

  // When any leg is marked push/void, the ticket settles like a shorter
  // parlay: pushed legs come off and the remaining legs recombine. This
  // mirrors the server's math exactly so the preview matches the payout.
  const getReducedPreview = () => {
    if (!parlay) return null
    const eff = parlay.legs.map(leg =>
      legResults[leg.id] ?? (leg.status !== 'pending' ? leg.status : null)
    )
    const activeLegs = parlay.legs.filter((_, i) => eff[i] !== 'push' && eff[i] !== 'void')
    if (activeLegs.length === parlay.legs.length) return null
    const activeOdds = activeLegs.map(l => l.odds)
    return {
      removed: parlay.legs.length - activeLegs.length,
      remaining: activeLegs.length,
      odds: activeOdds.length > 0 ? combineAmerican(activeOdds) : null,
      payout: activeOdds.length > 0 ? parlayPayoutExact(activeOdds, parlay.stake) : parlay.stake,
    }
  }

  const handleSubmitReview = () => {
    if (!parlay || !pendingStatus) return
    const formattedLegResults: LegResult[] = Object.entries(legResults).map(([legId, status]) => ({
      legId: Number(legId),
      status
    }))

    settleParlay.mutate({
      id: parlayId,
      data: {
        status: pendingStatus,
        reasoningQuality: reasoningQuality || undefined,
        whatHappened: whatHappened || undefined,
        missReason: (missReason as any) || undefined,
        actualPayoutOverride: actualPayoutOverride ? Number(actualPayoutOverride) : undefined,
        legResults: formattedLegResults.length > 0 ? formattedLegResults : undefined
      }
    }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getGetParlayQueryKey(parlayId) })
        queryClient.invalidateQueries({ queryKey: getListParlaysQueryKey() })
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
          const payout = actualPayoutOverride ? Number(actualPayoutOverride) : (getReducedPreview()?.payout ?? parlay.potentialPayout)
          setMoment({ kind: 'won', profit: Math.max(0, payout - parlay.stake) })
        } else if (pendingStatus === 'lost') {
          setMoment({ kind: 'lost', lost: parlay.stake })
        }
        resetModal()
      }
    })
  }

  const handleLegResult = (legId: number, status: 'won' | 'lost' | 'push' | 'void') => {
    setLegResults(prev => ({ ...prev, [legId]: status }))
  }

  // Derive the only grade the leg results allow, so the overall result can't
  // contradict the legs (the server rejects contradictions too — this keeps
  // the impossible buttons from being pressable in the first place).
  // Effective status per leg: the local pick, or the already-settled status.
  const effectiveLegStatuses = (parlay?.legs ?? []).map(leg =>
    legResults[leg.id] ?? (leg.status !== 'pending' ? (leg.status as 'won' | 'lost' | 'push' | 'void') : null)
  )
  const anyLegLost = effectiveLegStatuses.includes('lost')
  const allLegsMarked = effectiveLegStatuses.length > 0 && effectiveLegStatuses.every(s => s !== null)
  const derivedStatus: SettleStatus | null = !parlay ? null : anyLegLost
    ? 'lost'
    : allLegsMarked
      ? effectiveLegStatuses.includes('won')
        ? 'won'
        : effectiveLegStatuses.every(s => s === 'void')
          ? 'void'
          : 'push'
      : null
  // Step 7: When all legs have been marked and the result is unambiguous,
  // auto-open the grade modal so the bettor only has to confirm, not hunt for
  // the right button. The modal can still be cancelled; this just removes one
  // tap from the happy path.
  // Reset the auto-open guard whenever legs go back to being incomplete so the
  // next time the bettor marks all legs the modal will open again.
  useEffect(() => {
    if (!allLegsMarked) {
      autoOpenedRef.current = false
    }
  }, [allLegsMarked])

  // Auto-open the grade modal exactly once per "all-legs-marked" transition.
  // The guard prevents a dismiss→reopen loop: closing the modal sets
  // pendingStatus to null, but autoOpenedRef stays true so the effect skips.
  useEffect(() => {
    if (derivedStatus !== null && allLegsMarked && pendingStatus === null && !autoOpenedRef.current) {
      autoOpenedRef.current = true
      setPendingStatus(derivedStatus)
    }
  }, [derivedStatus, allLegsMarked, pendingStatus])

  if (isError) {
    return (
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex items-center gap-4">
          <Button variant="ghost" size="icon" onClick={() => setLocation("/parlays")} className="rounded-full" aria-label="Back to parlays">
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <h1 className="text-3xl font-bold tracking-tight">Parlay Detail</h1>
        </div>
        <QueryErrorCard
          title="This parlay didn't load."
          message="Not a bad beat — just a connection problem. Every leg is still on the record."
          onRetry={() => refetch()}
          isRetrying={isRefetching}
          testId="card-parlay-detail-error"
        />
      </div>
    )
  }

  if (isLoading) {
    return <div className="p-8 text-center animate-pulse">Loading parlay details...</div>
  }

  if (!parlay) {
    return <div className="p-8 text-center text-destructive">Parlay not found</div>
  }

  const isPending = parlay.status === 'pending'
  const canSettle = isPending && activeUser?.id === parlay.userId
  const isSettled = !isPending
  const deadZoneLegs = parlay.legs.filter(leg => isDeadZoneOdds(leg.odds))
  const hasDeadZoneCombined = isDeadZoneOdds(parlay.odds)
  const hasDeadZoneIssue = deadZoneLegs.length > 0 || hasDeadZoneCombined
  const isOwner = activeUser?.id === parlay.userId

  // Delete-impact math: a settled parlay already moved the bankroll by
  // (actualPayout - stake). Deleting appends a correction entry of the
  // opposite sign — this is the number the confirm dialog must show.
  const settledNetImpact = isSettled && parlay.actualPayout !== null && parlay.actualPayout !== undefined
    ? parlay.actualPayout - parlay.stake
    : 0
  const deleteMovesMoney = isSettled && Math.abs(settledNetImpact) >= 0.005

  const statusLabel: Record<SettleStatus, string> = { won: 'Won ✓', lost: 'Lost ✗', push: 'Push', void: 'Void' }

  const gradeDisabled = (status: SettleStatus) => derivedStatus !== null && status !== derivedStatus

  // Step 6: For settled parlays with push/void legs, compute the reduced ticket
  // so the UI can show "Reduced to N legs" — same math the server used.
  const settledReducedTicket = (() => {
    if (!parlay || !isSettled) return null
    const nonActiveLegs = parlay.legs.filter(
      (leg) => leg.status === 'push' || leg.status === 'void'
    )
    if (nonActiveLegs.length === 0) return null
    const activeLegs = parlay.legs.filter(
      (leg) => leg.status !== 'push' && leg.status !== 'void'
    )
    const activeOdds = activeLegs.map((l) => l.odds).filter((o) => !isDeadZoneOdds(o))
    return {
      removed: nonActiveLegs.length,
      remaining: activeLegs.length,
      reducedOdds: activeOdds.length > 0 ? combineAmerican(activeOdds) : null,
    }
  })()

  return (
    <div className="max-w-4xl mx-auto space-y-6 animate-in slide-in-from-bottom-4 duration-500">
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="icon" onClick={() => setLocation("/parlays")} className="rounded-full" aria-label="Back to parlays">
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Parlay Detail</h1>
          <p className="text-muted-foreground mt-1">Logged by {parlay.userName}</p>
        </div>
      </div>

      {hasDeadZoneIssue && (
        <Alert className="border-amber-500/40 bg-amber-500/10 [&>svg]:text-amber-500">
          <AlertTriangle className="h-4 w-4" />
          <AlertTitle className="text-amber-500">
            {deadZoneLegs.length > 0
              ? `${deadZoneLegs.length === 1 ? 'One leg carries' : `${deadZoneLegs.length} legs carry`} odds that aren't a real price`
              : "The combined odds aren't a real price"}
          </AlertTitle>
          <AlertDescription className="text-muted-foreground">
            <p>
              American odds are never between -99 and +99.{' '}
              {deadZoneLegs.length > 0
                ? 'The flagged legs below need their odds re-entered — until then, the combined odds and payout can\'t be trusted, and this parlay is left out of your stats.'
                : 'The stored combined odds are impossible, so this parlay is left out of your stats until they are corrected.'}
              {' '}Once corrected, it counts in your stats again automatically.
            </p>
            <p className="mt-2 text-xs">
              {isOwner
                ? isPending
                  ? deadZoneLegs.length > 0
                    ? 'Only you know the real prices. Click "Re-enter odds" on a flagged leg below to correct it — the combined odds and payout recalculate automatically.'
                    : 'Every leg carries a valid price — the stored total is the only thing wrong. Recompute it from the legs below.'
                  : 'This parlay is already settled, so its recorded payout is part of your bankroll history and the odds can no longer be edited.'
                : `Only ${parlay.userName} knows the real prices, so only they can correct this parlay.`}
            </p>
            {isOwner && isPending && deadZoneLegs.length === 0 && hasDeadZoneCombined && (
              <div className="mt-3 space-y-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={handleRecomputeOdds}
                  disabled={recomputeOdds.isPending}
                  className="border-amber-500/40 bg-amber-500/10 text-amber-500 hover:bg-amber-500/25"
                  data-testid="button-recompute-odds"
                >
                  {recomputeOdds.isPending ? 'Recomputing...' : 'Recompute odds from legs'}
                </Button>
                {recomputeError && (
                  <p className="text-xs text-chart-2" data-testid="text-recompute-error">{recomputeError}</p>
                )}
              </div>
            )}
          </AlertDescription>
        </Alert>
      )}

      <div className="grid gap-6 md:grid-cols-3">
        <div className="md:col-span-2 space-y-6">
          <Card className="bg-card">
            <CardHeader className="flex flex-row items-start justify-between pb-4 border-b">
              <div>
                <CardTitle className="text-2xl">{parlay.name}</CardTitle>
                <div className="text-sm text-muted-foreground mt-1 flex items-center gap-2 flex-wrap">
                  <span>{parlay.legs.length} Legs · Logged {formatDate(parlay.createdAt)}</span>
                  {parlay.sportsbook && <Badge variant="outline" className="text-xs">{parlay.sportsbook}</Badge>}
                </div>
              </div>
              <Badge variant={parlay.status as any} className="text-base px-3 py-1 shrink-0">
                {parlay.status.toUpperCase()}
              </Badge>
            </CardHeader>
            <CardContent className="p-0">
              {/* Reduced ticket notice — settled parlays where any leg pushed
                  or voided settle like a shorter parlay. This tells the bettor
                  at a glance that the book applied that reduction. */}
              {settledReducedTicket && (
                <div
                  className="flex items-center gap-2 px-4 py-2.5 bg-muted/40 border-b text-xs text-muted-foreground"
                  data-testid="banner-reduced-ticket"
                >
                  <Minus className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                  <span>
                    <span className="font-medium text-foreground">
                      Reduced to {settledReducedTicket.remaining} leg{settledReducedTicket.remaining === 1 ? "" : "s"}
                    </span>
                    {" "}— {settledReducedTicket.removed} leg{settledReducedTicket.removed === 1 ? "" : "s"} pushed/voided off the ticket.
                    {settledReducedTicket.reducedOdds !== null && (
                      <> Settled at <span className="font-mono font-medium text-foreground">{formatOddsAs(settledReducedTicket.reducedOdds, oddsFormat)}</span>.</>
                    )}
                  </span>
                </div>
              )}
              <div className="divide-y">
                {parlay.legs.map((leg, index) => (
                  <div
                    key={leg.id}
                    className={`p-4 ${
                      leg.status === 'won' ? 'bg-green-500/5' :
                      leg.status === 'lost' ? 'bg-red-500/5' :
                      (leg.status === 'push' || leg.status === 'void') && isSettled ? 'opacity-50' : ''
                    }`}
                  >
                    <div className="flex justify-between items-start mb-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Leg {index + 1}</span>
                        <Badge variant="outline" className="text-xs">{leg.sport}</Badge>
                        <Badge variant="outline" className="text-xs">{leg.betType}</Badge>
                        {isDeadZoneOdds(leg.odds) && (
                          isOwner && isPending ? (
                            <button
                              type="button"
                              onClick={() => openFixDialog(leg.id)}
                              title="These odds aren't a real American price — click to re-enter them."
                              className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-xs font-semibold text-amber-500 transition-colors hover:bg-amber-500/25 hover:border-amber-500/70"
                            >
                              <AlertTriangle className="h-3 w-3" /> Re-enter odds
                            </button>
                          ) : (
                            <Badge
                              variant="outline"
                              className="text-xs border-amber-500/40 bg-amber-500/10 text-amber-500 gap-1"
                              title="These odds aren't a real American price — they need to be re-entered."
                            >
                              <AlertTriangle className="h-3 w-3" /> Re-enter odds
                            </Badge>
                          )
                        )}
                      </div>
                      <Badge variant={leg.status as any} className="text-xs shrink-0">{leg.status.toUpperCase()}</Badge>
                    </div>
                    
                    <div className="ml-0 sm:ml-14">
                      <div className="font-medium text-muted-foreground text-sm">{leg.event}</div>
                      <div className="flex justify-between items-center mt-1">
                        <span className="text-lg font-bold">{leg.pick}</span>
                        <span className={`font-mono font-medium ${isDeadZoneOdds(leg.odds) ? 'text-amber-500' : 'text-primary'}`}>{isDeadZoneOdds(leg.odds) ? formatOdds(leg.odds) : formatOddsAs(leg.odds, oddsFormat)}</span>
                      </div>
                      <div className="text-xs text-muted-foreground mt-2">{formatDate(leg.gameDate)}</div>
                      
                      {canSettle && (
                        <div className="mt-3 flex gap-1.5">
                          {(['won', 'lost', 'push', 'void'] as const).map(s => (
                            <button
                              key={s}
                              data-testid={`button-leg-${leg.id}-${s}`}
                              onClick={() => handleLegResult(leg.id, s)}
                              className={`px-2.5 py-1 rounded text-xs font-medium border transition-colors ${
                                legResults[leg.id] === s
                                  ? s === 'won' ? 'bg-green-500 text-white border-green-600'
                                  : s === 'lost' ? 'bg-red-500 text-white border-red-600'
                                  : s === 'void' ? 'bg-blue-500 text-white border-blue-600'
                                  : 'bg-secondary text-secondary-foreground border-secondary'
                                : 'bg-card text-muted-foreground border-border hover:border-primary/30'
                              }`}
                            >
                              {s === 'won' ? 'W' : s === 'lost' ? 'L' : s === 'push' ? 'P' : 'V'}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
          
          <Card className="bg-card">
              <CardContent className="p-6 space-y-6">
                {parlay.promoNote && (
                  <div className="flex items-center gap-2 text-sm text-muted-foreground px-3 py-2 rounded bg-muted/30 border border-dashed border-muted-foreground/20">
                    <span className="shrink-0">🎁</span>
                    <span>{parlay.promoNote}</span>
                  </div>
                )}

                {/* The why — always shown, first-class. An honest empty state
                    beats quietly hiding that no reasoning was recorded. */}
                <div className="space-y-2" data-testid="section-rationale">
                  <div className="text-sm font-semibold flex items-center gap-2">
                    <Lightbulb className="h-3.5 w-3.5 text-primary" />
                    The Why
                    {isSettled && <Lock className="h-3 w-3 text-muted-foreground/50" />}
                  </div>
                  {(parlay.correctionCount ?? 0) > 0 && (
                    <p className="text-xs text-muted-foreground" data-testid="text-correction-count">
                      {parlay.correctionCount} append-only correction{parlay.correctionCount === 1 ? "" : "s"} on record. Original why stands; correction text is owner-only.
                    </p>
                  )}
                  {parlay.rationale ? (
                    <p className="text-sm leading-relaxed whitespace-pre-wrap bg-primary/5 border-primary/20 p-4 rounded-md border">
                      {parlay.rationale}
                    </p>
                  ) : (
                    <p className="text-sm text-muted-foreground italic bg-background p-4 rounded-md border border-dashed" data-testid="text-no-rationale">
                      No rationale was written for this ticket. The record remembers that too.
                    </p>
                  )}
                </div>
                
                <CorrectionComposer
                  kind="parlay"
                  id={parlay.id}
                  notes={parlay.correctionNotes}
                  correctionCount={parlay.correctionCount}
                  everSettled={isSettled || !!parlay.firstSettledAt || (parlay.correctionCount ?? 0) > 0}
                  isOwner={isOwner}
                  onAdded={() => {
                    queryClient.invalidateQueries({ queryKey: getGetParlayQueryKey(parlayId) })
                    queryClient.invalidateQueries({ queryKey: getListParlaysQueryKey() })
                  }}
                />

                {isSettled && (parlay.reasoningQuality || parlay.whatHappened || parlay.missReason) && (
                  <div className="space-y-3 pt-2 border-t">
                    <div className="text-sm font-semibold flex items-center gap-2">
                      <Brain className="h-4 w-4" /> Post-result Review
                    </div>
                    {parlay.reasoningQuality && (
                      <div className="flex items-center gap-2 text-sm">
                        <span className="text-muted-foreground">Reasoning:</span>
                        <Badge variant={parlay.reasoningQuality === 'sound' ? 'default' : 'destructive'} className="capitalize">
                          {parlay.reasoningQuality}
                        </Badge>
                      </div>
                    )}
                    {parlay.missReason && parlay.missReason !== 'na' && (
                      <div className="flex items-center gap-2 text-sm">
                        <span className="text-muted-foreground">Miss reason:</span>
                        <span className="font-medium">{MISS_REASONS.find(r => r.value === parlay.missReason)?.label ?? parlay.missReason}</span>
                      </div>
                    )}
                    {parlay.whatHappened && (
                      <p className="text-sm text-muted-foreground leading-relaxed whitespace-pre-wrap bg-background p-4 rounded-md border border-primary/20">
                        {parlay.whatHappened}
                      </p>
                    )}
                    <Link href="/lessons" className="inline-flex items-center gap-1 text-xs text-primary hover:underline underline-offset-4" data-testid="link-parlay-lesson-library">
                      See every lesson in the library
                      <ArrowLeft className="h-3 w-3 rotate-180" />
                    </Link>
                  </div>
                )}
              </CardContent>
            </Card>
        </div>

        <div className="space-y-6">
          <Card className="bg-card">
            <CardHeader>
              <CardTitle className="text-lg">Parlay Summary</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex justify-between items-center py-2 border-b">
                <span className="text-muted-foreground">Combined Odds</span>
                <span className={`font-mono font-bold text-lg flex items-center gap-1.5 ${hasDeadZoneCombined || deadZoneLegs.length > 0 ? 'text-amber-500' : 'text-primary'}`}>
                  {(hasDeadZoneCombined || deadZoneLegs.length > 0) && <AlertTriangle className="h-4 w-4" />}
                  {hasDeadZoneCombined || deadZoneLegs.length > 0 ? formatOdds(parlay.odds) : formatOddsAs(parlay.odds, oddsFormat)}
                </span>
              </div>
              <div className="flex justify-between items-center py-2 border-b">
                <span className="text-muted-foreground">Stake</span>
                <span className="font-mono font-medium text-lg">{formatCurrency(parlay.stake)}</span>
              </div>
              <div className="flex justify-between items-center py-2 border-b">
                <span className="text-muted-foreground">Pot. Payout</span>
                <span className="font-mono font-medium text-lg">{formatCurrency(parlay.potentialPayout)}</span>
              </div>
              <div className="flex justify-between items-center py-2 border-b">
                <span className="text-muted-foreground">Confidence</span>
                <span className="font-mono font-medium text-lg flex items-center gap-1">
                  {parlay.confidenceScore} / 10
                  {isSettled && <Lock className="h-3 w-3 text-muted-foreground/50" />}
                </span>
              </div>

              {parlay.actualPayout !== null && parlay.actualPayout !== undefined && (
                <div className={`mt-4 p-4 rounded-lg border flex justify-between items-center ${parlay.actualPayout > parlay.stake ? 'bg-green-500/10 border-green-500/20' : parlay.actualPayout < parlay.stake ? 'bg-red-500/10 border-red-500/20' : 'bg-muted/50 border-border'}`}>
                  <div className="font-medium text-sm">Actual Payout</div>
                  <div className={`font-mono text-xl font-bold ${parlay.actualPayout > parlay.stake ? 'text-green-500' : parlay.actualPayout < parlay.stake ? 'text-red-500' : ''}`}>
                    {formatCurrency(parlay.actualPayout)}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {canSettle && (
            <Card className="border-primary/20 bg-primary/5">
              <CardHeader>
                <CardTitle className="text-lg">Grade Parlay</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="text-xs text-muted-foreground">Mark leg results above, then grade the overall parlay.</p>
                {derivedStatus !== null && (
                  <p className="text-xs text-primary" data-testid="text-derived-grade">
                    {anyLegLost && !allLegsMarked
                      ? 'A leg is down — the only honest grade left is Lost.'
                      : `Leg results say this parlay ${derivedStatus === 'won' ? 'hit' : derivedStatus === 'lost' ? 'is toast' : derivedStatus === 'void' ? 'is a wash' : 'pushed'} — grade locked to ${statusLabel[derivedStatus]}.`}
                  </p>
                )}
                <Button 
                  variant="outline" 
                  className="w-full bg-green-500/10 text-green-500 border-green-500/20 hover:bg-green-500/20"
                  onClick={() => handleGradeClick('won')}
                  disabled={settleParlay.isPending || gradeDisabled('won')}
                  data-testid="button-grade-won"
                >
                  <Check className="mr-2 h-4 w-4" /> Won
                </Button>
                <Button 
                  variant="outline" 
                  className="w-full bg-red-500/10 text-red-500 border-red-500/20 hover:bg-red-500/20"
                  onClick={() => handleGradeClick('lost')}
                  disabled={settleParlay.isPending || gradeDisabled('lost')}
                  data-testid="button-grade-lost"
                >
                  <X className="mr-2 h-4 w-4" /> Lost
                </Button>
                <Button 
                  variant="outline" 
                  className="w-full"
                  onClick={() => handleGradeClick('push')}
                  disabled={settleParlay.isPending || gradeDisabled('push')}
                  data-testid="button-grade-push"
                >
                  <Minus className="mr-2 h-4 w-4" /> Push
                </Button>
                <Button 
                  variant="outline" 
                  className="w-full bg-blue-500/10 text-blue-400 border-blue-400/20 hover:bg-blue-500/20"
                  onClick={() => handleGradeClick('void')}
                  disabled={settleParlay.isPending || gradeDisabled('void')}
                  data-testid="button-grade-void"
                >
                  <Ban className="mr-2 h-4 w-4" /> Void
                </Button>
                <p className="text-[10px] text-muted-foreground">Void returns your stake and removes this parlay from record counts.</p>
              </CardContent>
            </Card>
          )}

          {/* Fix a wrong result — reopen the parlay so it can be graded
              again. Legs go back to pending and the bankroll ledger gets a
              compensating adjustment; nothing is silently rewritten. */}
          {isSettled && isOwner && (
            <Card className="border-border/60 bg-card">
              <CardHeader>
                <CardTitle className="text-lg">Wrong result?</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="text-xs text-muted-foreground">
                  Reopening returns this parlay and all its legs to pending and reverses its
                  bankroll impact with a correction entry, so you can grade it again with the
                  right results. Your bankroll history keeps both entries — nothing is erased.
                </p>
                {unsettleParlay.isError && (
                  <p className="text-xs text-destructive" role="alert">
                    {getApiErrorMessage(unsettleParlay.error, "Couldn't reopen this parlay. Please try again.")}
                  </p>
                )}
                <Button
                  variant="outline"
                  className="w-full"
                  onClick={handleReopen}
                  disabled={unsettleParlay.isPending}
                  data-testid="button-reopen-parlay"
                >
                  <RotateCcw className="mr-2 h-4 w-4" />
                  {unsettleParlay.isPending ? 'Reopening...' : 'Reopen to fix result'}
                </Button>
              </CardContent>
            </Card>
          )}

          {/* Delete — owner only. Settled parlays moved money, so the confirm
              dialog spells out exactly what the reversal does to the balance. */}
          {isOwner && (isSettled || parlay.firstSettledAt || (parlay.correctionCount ?? 0) > 0) && (
            <Card className="border-border/60 bg-card">
              <CardContent className="pt-6">
                <p className="text-xs text-muted-foreground" data-testid="text-ever-settled-locked">
                  This parlay has settled once, so it stays on your tape permanently. Reopening fixes the result only; delete-and-re-log is closed. Corrections are append-only notes.
                </p>
              </CardContent>
            </Card>
          )}
          {isOwner && !isSettled && !parlay.firstSettledAt && (parlay.correctionCount ?? 0) === 0 && (
            <Card className="border-destructive/20 bg-card">
              <CardContent className="pt-6 space-y-3">
                <p className="text-xs text-muted-foreground">
                  This parlay has never settled — no money has moved, so deleting it leaves your bankroll untouched.
                </p>
                <Button
                  variant="outline"
                  className="w-full border-destructive/40 text-destructive hover:bg-destructive/10"
                  onClick={() => setDeleteOpen(true)}
                  data-testid="button-delete-parlay"
                >
                  <Trash2 className="mr-2 h-4 w-4" /> Delete this parlay
                </Button>
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      {/* Delete confirmation — the warning contract. Before anything is
          removed, the bettor sees exactly what happens to the balance. */}
      <Dialog open={deleteOpen} onOpenChange={(open) => { if (!open) setDeleteOpen(false) }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Delete this parlay?</DialogTitle>
            <DialogDescription>
              {parlay.name} · {parlay.legs.length} legs · {formatCurrency(parlay.stake)} stake
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-1 text-sm" data-testid="text-delete-impact">
            {!isSettled ? (
              <p className="text-muted-foreground">
                This parlay hasn't settled, so it never touched your bankroll. Deleting removes it
                and all its legs from the record — your balance doesn't change.
              </p>
            ) : deleteMovesMoney ? (
              <>
                <p className="text-muted-foreground">
                  This parlay already settled and moved your bankroll by{' '}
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
                This parlay settled as a wash — your stake came back, so deleting it won't change
                your balance. It only disappears from the record.
              </p>
            )}
            <p className="text-muted-foreground">This can't be undone.</p>
          </div>
          {deleteParlay.isError && (
            <p className="text-sm text-chart-2" role="alert" data-testid="text-delete-error">
              {getApiErrorMessage(deleteParlay.error, "Couldn't delete this parlay. Nothing was removed — try again.")}
            </p>
          )}
          <DialogFooter className="gap-2 flex-col sm:flex-row">
            <Button variant="outline" onClick={() => setDeleteOpen(false)} className="sm:w-auto w-full">Cancel</Button>
            <Button
              variant="destructive"
              onClick={handleDelete}
              disabled={deleteParlay.isPending}
              className="sm:w-auto w-full"
              data-testid="button-confirm-delete-parlay"
            >
              {deleteParlay.isPending ? 'Deleting...' : 'Delete parlay'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Leg odds re-entry (dead-zone repair) modal */}
      <Dialog open={fixLegId !== null} onOpenChange={(open) => { if (!open) setFixLegId(null) }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Re-enter the real odds</DialogTitle>
            <DialogDescription>
              {(() => {
                const leg = parlay.legs.find(l => l.id === fixLegId)
                return leg
                  ? <>Leg: <span className="font-medium text-foreground">{leg.pick}</span> — {leg.event}. The stored odds ({formatOdds(leg.odds)}) aren't a real American price. Enter the correct odds; the parlay's combined odds and potential payout will recalculate from all legs.</>
                  : 'Enter the correct American odds for this leg.'
              })()}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label htmlFor="fix-leg-odds">Correct American odds</Label>
            <Input
              id="fix-leg-odds"
              type="number"
              step="1"
              placeholder="e.g. -110 or +150"
              value={newOdds}
              onChange={e => setNewOdds(e.target.value)}
              className="bg-background"
              autoFocus
            />
            {fixError && <p className="text-xs text-destructive">{fixError}</p>}
            <p className="text-xs text-muted-foreground">American odds are -100 or lower, or +100 or higher.</p>
          </div>
          <DialogFooter className="gap-2 flex-col sm:flex-row">
            <Button variant="outline" onClick={() => setFixLegId(null)} className="sm:w-auto w-full">Cancel</Button>
            <Button onClick={handleFixLegOdds} disabled={updateParlayLeg.isPending || newOdds.trim() === ''} className="sm:w-auto w-full">
              {updateParlayLeg.isPending ? 'Saving...' : 'Save corrected odds'}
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
              {' '}— {parlay.name}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-5 py-2">
            {/* Replay the pre-game reasoning so the grade is about the call
                actually made, not the call remembered. */}
            <div className="space-y-1.5 rounded-md border border-primary/20 bg-primary/5 px-3 py-2.5" data-testid="replay-rationale">
              <div className="text-xs font-semibold flex items-center gap-1.5 text-primary">
                <Lightbulb className="h-3.5 w-3.5" />
                What you said going in
                <span className="ml-auto font-mono text-muted-foreground font-normal">Confidence {parlay.confidenceScore}/10</span>
              </div>
              {parlay.rationale ? (
                <p className="text-sm leading-relaxed whitespace-pre-wrap">{parlay.rationale}</p>
              ) : (
                <p className="text-sm text-muted-foreground italic">
                  Nothing. No rationale was written — grade the decision as honestly as you can remember it.
                </p>
              )}
            </div>

            {pendingStatus === 'won' && (() => {
              const reduced = getReducedPreview()
              const defaultPayout = reduced?.payout ?? parlay.potentialPayout
              return (
                <div className="space-y-2">
                  {reduced && (
                    <div className="rounded-md border border-blue-400/30 bg-blue-400/5 px-3 py-2.5 text-sm" data-testid="text-reduced-payout">
                      <span className="font-medium text-blue-400">
                        {reduced.removed === 1 ? '1 leg comes off the ticket' : `${reduced.removed} legs come off the ticket`}
                      </span>
                      {' '}— pushed and voided legs don't count, so this pays like a {reduced.remaining}-leg parlay
                      {reduced.odds != null && <> at <span className="font-mono">{formatOddsAs(reduced.odds, oddsFormat)}</span></>}:
                      {' '}<span className="font-mono font-medium">{formatCurrency(reduced.payout)}</span> instead of {formatCurrency(parlay.potentialPayout)}.
                    </div>
                  )}
                  <Label>
                    Actual Payout Override 
                    <span className="text-muted-foreground font-normal"> (optional — use for promo boosts)</span>
                  </Label>
                  <Input 
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder={`Default: ${formatCurrency(defaultPayout)}`}
                    value={actualPayoutOverride}
                    onChange={e => setActualPayoutOverride(e.target.value)}
                    className="bg-background"
                  />
                  <p className="text-xs text-muted-foreground">Leave blank to use calculated payout.</p>
                </div>
              )
            })()}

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
                "Sound" = right process even if wrong result. "Flawed" = bad decision-making.
              </p>
            </div>

            <div className="space-y-2">
              <Label>What happened? <span className="text-muted-foreground font-normal">(optional)</span></Label>
              <Textarea 
                placeholder="Briefly describe what played out. What did you learn?"
                value={whatHappened}
                onChange={e => setWhatHappened(e.target.value)}
                className="bg-background h-20 resize-none"
              />
            </div>

            <div className="space-y-2">
              <Label>
                Miss reason 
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

          {settleParlay.isError && (
            <p className="text-sm text-chart-2" data-testid="text-settle-error">
              {getApiErrorMessage(settleParlay.error, "Couldn't save this result. Nothing was recorded — try again.")}
            </p>
          )}
          <DialogFooter className="gap-2 flex-col sm:flex-row">
            <Button variant="outline" onClick={resetModal} className="sm:w-auto w-full">Cancel</Button>
            <Button 
              onClick={handleSubmitReview} 
              disabled={settleParlay.isPending}
              className={`sm:w-auto w-full ${pendingStatus === 'won' ? 'bg-green-600 hover:bg-green-700' : pendingStatus === 'lost' ? 'bg-red-600 hover:bg-red-700' : ''}`}
            >
              {settleParlay.isPending ? 'Saving...' : `Confirm — ${pendingStatus ? statusLabel[pendingStatus] : ''}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <SettleMoment moment={moment} onDone={() => setMoment(null)} />
    </div>
  )
}
