import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import {
  useListPasses,
  useCreatePass,
  useSharePass,
  getListPassesQueryKey,
  type ConsideredPass,
  type ConsideredPassInput,
} from "@workspace/api-client-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Badge } from "@/components/ui/badge"
import { formatOdds } from "@/lib/format"
import { Hand } from "lucide-react"

const PASS_REASONS: { value: ConsideredPassInput["passReason"]; label: string }[] = [
  { value: "no_edge", label: "No edge" },
  { value: "price_too_short", label: "Price too short" },
  { value: "limit_hit", label: "Limit hit" },
  { value: "no_time_to_research", label: "No time to research" },
  { value: "crew_inactive", label: "Crew inactive" },
  { value: "big_event_only", label: "Big event only" },
  { value: "boredom_override", label: "Boredom override" },
  { value: "tilt_pause", label: "Tilt pause" },
]

const SPORTS = ["NFL", "NBA", "MLB", "NHL", "NCAAF", "NCAAB", "Soccer", "Tennis", "MMA", "Golf", "Other"]

function PassReceipt({
  pass,
  isOwn,
  onToggleShare,
  sharePending,
}: {
  pass: ConsideredPass
  isOwn: boolean
  onToggleShare: (pass: ConsideredPass) => void
  sharePending: boolean
}) {
  return (
    <li
      className="rounded-lg border border-border/60 bg-background/60 px-3 py-3"
      data-testid={`row-pass-${pass.id}`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="outline" className="uppercase" data-testid={`badge-pass-status-${pass.id}`}>
          Pass counts
        </Badge>
        <span className="font-bold text-sm">{pass.pickConsidered}</span>
        <span className="text-xs text-muted-foreground">
          {pass.event} · {formatOdds(pass.oddsConsidered)} considered
        </span>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        {pass.userName} passed before it started · {pass.passReasonLabel} · locked{" "}
        {new Date(pass.createdAt).toLocaleString()}
      </p>
      {pass.ifThenRule && (
        <p className="mt-1 text-sm" data-testid={`text-pass-rule-${pass.id}`}>
          {pass.ifThenRule}
        </p>
      )}
      {pass.rationale && (
        <p className="mt-1 text-sm text-muted-foreground" data-testid={`text-pass-rationale-${pass.id}`}>
          {pass.rationale}
        </p>
      )}
      {!pass.ifThenRule && !isOwn && (
        <p className="mt-1 text-xs text-muted-foreground">Rationale private. The receipt still counts.</p>
      )}
      {isOwn && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="mt-1 h-7 px-2 text-xs"
          disabled={sharePending}
          onClick={() => onToggleShare(pass)}
          data-testid={`button-pass-share-${pass.id}`}
        >
          {pass.rationaleShared ? "Unshare my rationale" : "Share my rationale with the crew"}
        </Button>
      )}
    </li>
  )
}

/**
 * Pass Counts: a considered pass locked before the event starts counts as
 * a decision with the same status as a play. No amounts, no outcome, no
 * would-have-won. Rationale stays private unless the owner shares it.
 */
export function PassCountsSection({ activeUserId }: { activeUserId?: number | null }) {
  const demo =
    typeof window !== "undefined" && window.location.pathname.startsWith("/demo/")
  const queryClient = useQueryClient()
  const { data: passes, isLoading, isError } = useListPasses({ limit: 50 })
  const createPass = useCreatePass()
  const sharePass = useSharePass()
  const [formError, setFormError] = useState<string | null>(null)
  const [sport, setSport] = useState("NFL")
  const [event, setEvent] = useState("")
  const [betType, setBetType] = useState<ConsideredPassInput["betType"]>("spread")
  const [pickConsidered, setPickConsidered] = useState("")
  const [oddsConsidered, setOddsConsidered] = useState("-110")
  const [eventStartsAt, setEventStartsAt] = useState("")
  const [passReason, setPassReason] =
    useState<ConsideredPassInput["passReason"]>("price_too_short")
  const [ifThenRule, setIfThenRule] = useState("")
  const [rationale, setRationale] = useState("")
  const [rationaleShared, setRationaleShared] = useState(false)

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: getListPassesQueryKey({ limit: 50 }) })

  const submit = async () => {
    setFormError(null)
    const odds = parseInt(oddsConsidered, 10)
    if (!Number.isFinite(odds)) {
      setFormError("Odds considered must be American odds like -110 or +150.")
      return
    }
    if (!eventStartsAt) {
      setFormError("Add the event start time. Passes lock before it starts.")
      return
    }
    try {
      await createPass.mutateAsync({
        data: {
          sport,
          event: event.trim(),
          betType,
          pickConsidered: pickConsidered.trim(),
          oddsConsidered: odds,
          eventStartsAt: new Date(eventStartsAt).toISOString(),
          passReason,
          ifThenRule: ifThenRule.trim(),
          ...(rationale.trim() ? { rationale: rationale.trim() } : {}),
          rationaleShared,
        },
      })
      setEvent("")
      setPickConsidered("")
      setIfThenRule("")
      setRationale("")
      setRationaleShared(false)
      await invalidate()
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : "That pass did not lock. Check the considered bet and start time.",
      )
    }
  }

  const toggleShare = async (pass: ConsideredPass) => {
    try {
      await sharePass.mutateAsync({
        id: pass.id,
        data: { rationaleShared: !pass.rationaleShared },
      })
      await invalidate()
    } catch {
      setFormError("Sharing did not update. Your rationale stays as it was.")
    }
  }

  const count = passes?.length ?? 0

  return (
    <Card data-testid="section-pass-counts">
      <CardHeader className="pb-3">
        <div className="flex items-center gap-2">
          <Hand className="h-5 w-5 text-primary" />
          <CardTitle className="text-base">Pass Counts</CardTitle>
          <Badge variant="outline" data-testid="badge-pass-sample-n">
            n={count} pass{count === 1 ? "" : "es"}
          </Badge>
        </div>
        <CardDescription>
          Considered it, locked the why before it started, passed. That counts as a
          decision with the same status as a play. No amounts, no outcome, no
          would-have-won. Rationale is private unless you share it.
          {demo && " Fictional demo crew; the demo board is read-only."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {!demo && (
          <div className="grid gap-3 sm:grid-cols-2" data-testid="form-pass-counts">
            <label className="text-xs font-medium">
              Sport
              <select
                className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                value={sport}
                onChange={(e) => setSport(e.target.value)}
                data-testid="select-pass-sport"
              >
                {SPORTS.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </label>
            <label className="text-xs font-medium">
              Bet type considered
              <select
                className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                value={betType}
                onChange={(e) => setBetType(e.target.value as ConsideredPassInput["betType"])}
                data-testid="select-pass-bet-type"
              >
                <option value="moneyline">Moneyline</option>
                <option value="spread">Spread</option>
                <option value="total">Total (O/U)</option>
                <option value="prop">Prop</option>
                <option value="futures">Futures</option>
              </select>
            </label>
            <label className="text-xs font-medium">
              Event you considered
              <Input
                className="mt-1"
                placeholder="e.g. Chiefs at Bills"
                value={event}
                onChange={(e) => setEvent(e.target.value)}
                data-testid="input-pass-event"
              />
            </label>
            <label className="text-xs font-medium">
              Pick you considered
              <Input
                className="mt-1"
                placeholder="e.g. Chiefs -3"
                value={pickConsidered}
                onChange={(e) => setPickConsidered(e.target.value)}
                data-testid="input-pass-pick"
              />
            </label>
            <label className="text-xs font-medium">
              Odds you saw
              <Input
                className="mt-1"
                inputMode="numeric"
                placeholder="-110"
                value={oddsConsidered}
                onChange={(e) => setOddsConsidered(e.target.value)}
                data-testid="input-pass-odds"
              />
            </label>
            <label className="text-xs font-medium">
              Event starts
              <Input
                className="mt-1"
                type="datetime-local"
                value={eventStartsAt}
                onChange={(e) => setEventStartsAt(e.target.value)}
                data-testid="input-pass-starts-at"
              />
            </label>
            <label className="text-xs font-medium">
              Pass reason
              <select
                className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                value={passReason}
                onChange={(e) =>
                  setPassReason(e.target.value as ConsideredPassInput["passReason"])
                }
                data-testid="select-pass-reason"
              >
                {PASS_REASONS.map((r) => (
                  <option key={r.value} value={r.value}>{r.label}</option>
                ))}
              </select>
            </label>
            <label className="flex items-end gap-2 pb-2 text-xs font-medium">
              <input
                type="checkbox"
                checked={rationaleShared}
                onChange={(e) => setRationaleShared(e.target.checked)}
                data-testid="checkbox-pass-share"
              />
              Share my rationale and rule with the crew
            </label>
            <label className="text-xs font-medium sm:col-span-2">
              Your if-then rule
              <Input
                className="mt-1"
                placeholder="If the price is worse than -120, I pass."
                value={ifThenRule}
                onChange={(e) => setIfThenRule(e.target.value)}
                data-testid="input-pass-rule"
              />
            </label>
            <label className="text-xs font-medium sm:col-span-2">
              Rationale (private unless shared)
              <Textarea
                className="mt-1"
                placeholder="Why you considered it, and why you are passing."
                value={rationale}
                onChange={(e) => setRationale(e.target.value)}
                data-testid="input-pass-rationale"
              />
            </label>
            {formError && (
              <p className="text-sm text-destructive sm:col-span-2" data-testid="text-pass-error">
                {formError}
              </p>
            )}
            <div className="sm:col-span-2">
              <Button
                type="button"
                onClick={submit}
                disabled={createPass.isPending}
                data-testid="button-lock-pass"
              >
                {createPass.isPending ? "Locking…" : "Lock this pass"}
              </Button>
              <p className="mt-2 text-xs text-muted-foreground">
                Locked passes are permanent receipts: no editing, deleting, or
                settling after the result. One per considered bet, up to 5 a day,
                so passes stay decisions instead of farmed status.
              </p>
            </div>
          </div>
        )}

        {isError ? (
          <p className="text-sm text-muted-foreground" data-testid="text-pass-load-error">
            Pass receipts did not load. Locked passes are still on the record.
          </p>
        ) : isLoading ? (
          <p className="text-sm text-muted-foreground">Loading pass receipts…</p>
        ) : count === 0 ? (
          <p className="text-sm text-muted-foreground" data-testid="text-pass-empty">
            No passes locked yet. The next bet you consider and skip can count here,
            locked before it starts.
          </p>
        ) : (
          <ul className="space-y-2" data-testid="list-passes">
            {passes!.map((pass) => (
              <PassReceipt
                key={pass.id}
                pass={pass}
                isOwn={activeUserId != null && pass.userId === activeUserId}
                onToggleShare={toggleShare}
                sharePending={sharePass.isPending}
              />
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}
