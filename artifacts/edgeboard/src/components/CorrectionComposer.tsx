import { useState } from "react"
import {
  useAddBetCorrection,
  useAddParlayCorrection,
  type CorrectionNote,
} from "@workspace/api-client-react"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import { getApiErrorMessage } from "@/lib/api-error"
import { History, Lock } from "lucide-react"

/**
 * Append-only correction composer for ever-settled bets and parlays.
 * The original why is permanently locked after first settlement; a
 * correction is a new timestamped note beside it, never a rewrite.
 * Correction text is owner-only (it can quote the private rationale);
 * crew sees only the count honesty receipt. Demo is read-only.
 */
export function CorrectionComposer({
  kind,
  id,
  notes,
  correctionCount,
  everSettled,
  isOwner,
  onAdded,
}: {
  kind: "bet" | "parlay"
  id: number
  notes?: CorrectionNote[]
  correctionCount?: number
  everSettled: boolean
  isOwner: boolean
  onAdded: () => void
}) {
  const addBetCorrection = useAddBetCorrection()
  const addParlayCorrection = useAddParlayCorrection()
  const [note, setNote] = useState("")
  const [error, setError] = useState<string | null>(null)
  const demo =
    typeof window !== "undefined" && window.location.pathname.startsWith("/demo/")
  const pending = addBetCorrection.isPending || addParlayCorrection.isPending
  const count = correctionCount ?? notes?.length ?? 0
  const trimmed = note.trim()
  const full = count >= 100

  if (!everSettled) return null

  const submit = async () => {
    setError(null)
    if (trimmed.length === 0 || trimmed.length > 1000) {
      setError("Correction note must be between 1 and 1000 characters.")
      return
    }
    try {
      if (kind === "bet") {
        await addBetCorrection.mutateAsync({ id, data: { note: trimmed } })
      } else {
        await addParlayCorrection.mutateAsync({ id, data: { note: trimmed } })
      }
      setNote("")
      onAdded()
    } catch (err) {
      setError(
        getApiErrorMessage(
          err,
          "That correction did not append. The original record is unchanged.",
        ),
      )
    }
  }

  return (
    <div className="space-y-3 pt-2 border-t" data-testid="section-corrections">
      <div className="text-sm font-semibold flex items-center gap-2">
        <History className="h-3.5 w-3.5 text-primary" />
        Corrections
        <Lock className="h-3 w-3 text-muted-foreground/50" />
      </div>
      <p className="text-xs text-muted-foreground">
        Original why stands. Corrections append beside it with a timestamp and
        cannot be edited or deleted. Correction text is owner-only; your crew
        sees only that {count} correction{count === 1 ? "" : "s"} exist
        {count === 1 ? "s" : ""}.
      </p>
      {isOwner && notes && notes.length > 0 && (
        <ul className="space-y-2" data-testid="list-correction-history">
          {notes.map((entry, index) => (
            <li
              key={`${entry.createdAt}-${index}`}
              className="text-sm leading-relaxed whitespace-pre-wrap bg-background p-3 rounded border border-border/60"
              data-testid={`row-correction-${index}`}
            >
              <span className="block text-xs text-muted-foreground mb-1">
                {new Date(entry.createdAt).toLocaleString()}
              </span>
              {entry.note}
            </li>
          ))}
        </ul>
      )}
      {!isOwner && count > 0 && (
        <p className="text-xs text-muted-foreground" data-testid="text-correction-crew-receipt">
          {count} append-only correction{count === 1 ? "" : "s"} on record.
          Text stays with the owner.
        </p>
      )}
      {isOwner && !demo && (
        <div className="space-y-2">
          <Label htmlFor={`correction-note-${kind}-${id}`}>
            Add a correction note
          </Label>
          <Textarea
            id={`correction-note-${kind}-${id}`}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            maxLength={1000}
            rows={3}
            placeholder="What was wrong, missing, or learned later? The original stays visible to you."
            disabled={pending || full}
            data-testid="input-correction-note"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-muted-foreground">
              {trimmed.length}/1000 · append-only, owner-only text
            </span>
            <Button
              type="button"
              size="sm"
              onClick={submit}
              disabled={pending || full || trimmed.length === 0}
              data-testid="button-add-correction"
            >
              {pending ? "Appending..." : "Append correction"}
            </Button>
          </div>
          {full && (
            <p className="text-xs text-muted-foreground" role="status">
              Correction history is full for this {kind} (100 notes).
            </p>
          )}
          {error && (
            <p className="text-xs text-destructive" role="alert">
              {error}
            </p>
          )}
        </div>
      )}
      {demo && (
        <p className="text-xs text-muted-foreground" data-testid="text-correction-demo-readonly">
          Demo is read-only. In a real tape, the owner appends corrections here;
          nobody rewrites the original why.
        </p>
      )}
    </div>
  )
}
